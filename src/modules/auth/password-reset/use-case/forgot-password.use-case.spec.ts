import { TokenGeneratorService } from 'src/common/services/token-generator.service';
import { PasswordResetService } from '../password-reset.service';
import { PasswordForgotUseCase } from './forgot-password.use-case';
import { Test, TestingModule } from '@nestjs/testing';
import { getQueueToken } from '@nestjs/bull';
import { ServiceUnavailableException } from '@nestjs/common';

describe('PasswordForgotUseCase', () => {
  let passwordForgotUseCase: PasswordForgotUseCase;
  let passwordResetService: jest.Mocked<PasswordResetService>;
  let tokenGeneratorService: jest.Mocked<TokenGeneratorService>;
  let emailQueue: { add: jest.Mock; isReady: jest.Mock };

  const mockPasswordResetService = {
    findUserByEmail: jest.fn(),
    removeOldTokens: jest.fn(),
    saveResetToken: jest.fn(),
    consumeToken: jest.fn(),
    resetPassword: jest.fn(),
  };

  const mockTokenGeneratorService = {
    generate: jest.fn(),
  };

  const mockEmailQueue = {
    add: jest.fn(),
    isReady: jest.fn(),
  };

  beforeEach(async () => {
    mockEmailQueue.isReady.mockResolvedValue(mockEmailQueue);
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        PasswordForgotUseCase,
        {
          provide: PasswordResetService,
          useValue: mockPasswordResetService,
        },
        {
          provide: TokenGeneratorService,
          useValue: mockTokenGeneratorService,
        },
        {
          provide: getQueueToken('email'),
          useValue: mockEmailQueue,
        },
      ],
    }).compile();

    passwordForgotUseCase = module.get<PasswordForgotUseCase>(
      PasswordForgotUseCase,
    );
    passwordResetService = module.get(PasswordResetService);
    tokenGeneratorService = module.get(TokenGeneratorService);
    emailQueue = module.get(getQueueToken('email'));
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.clearAllMocks();
  });

  describe('forgotPassword', () => {
    it('should find user, generate token, save token and enqueue email', async () => {
      const email = 'user@example.com';
      const user = {
        id: 'user-id',
        email: 'user@example.com',
        username: 'user1',
        isActive: true,
      };
      const generatedToken = 'generated-token';

      passwordResetService.findUserByEmail.mockResolvedValue(user as any);
      passwordResetService.removeOldTokens.mockResolvedValue(undefined);
      tokenGeneratorService.generate.mockReturnValue(generatedToken);
      passwordResetService.saveResetToken.mockResolvedValue({} as any);
      emailQueue.add.mockResolvedValue({ id: 'job-id' });

      await passwordForgotUseCase.forgotPassword(email);

      expect(passwordResetService.findUserByEmail).toHaveBeenCalledWith(email);
      expect(passwordResetService.removeOldTokens).toHaveBeenCalledWith(
        'user-id',
      );
      expect(tokenGeneratorService.generate).toHaveBeenCalled();
      expect(passwordResetService.saveResetToken).toHaveBeenCalledWith(
        'user-id',
        generatedToken,
      );
      expect(emailQueue.add).toHaveBeenCalledWith(
        {
          email: 'user@example.com',
          token: generatedToken,
          userName: 'user1',
          type: 'password-reset',
        },
        {
          attempts: 3,
          backoff: { type: 'exponential', delay: 2000 },
          removeOnComplete: true,
          removeOnFail: false,
        },
      );
    });

    it('does not create a reset token when the email queue is unavailable', async () => {
      emailQueue.isReady.mockRejectedValue(new Error('Redis unavailable'));

      await expect(
        passwordForgotUseCase.forgotPassword('user@example.com'),
      ).rejects.toThrow(ServiceUnavailableException);

      expect(passwordResetService.findUserByEmail).not.toHaveBeenCalled();
      expect(passwordResetService.saveResetToken).not.toHaveBeenCalled();
      expect(emailQueue.add).not.toHaveBeenCalled();
    });

    it('returns a service error when the email queue does not become ready in time', async () => {
      jest.useFakeTimers();
      emailQueue.isReady.mockReturnValue(new Promise(() => {}));

      const request = passwordForgotUseCase.forgotPassword('user@example.com');
      const rejection = expect(request).rejects.toThrow(
        ServiceUnavailableException,
      );
      await jest.advanceTimersByTimeAsync(3000);

      await rejection;
      expect(passwordResetService.findUserByEmail).not.toHaveBeenCalled();
    });

    it('invalidates the newly saved reset token when enqueueing fails', async () => {
      const user = {
        id: 'user-id',
        email: 'user@example.com',
        username: 'user1',
        isActive: true,
      };
      passwordResetService.findUserByEmail.mockResolvedValue(user as any);
      passwordResetService.removeOldTokens.mockResolvedValue(undefined);
      passwordResetService.saveResetToken.mockResolvedValue({} as any);
      passwordResetService.consumeToken.mockResolvedValue(undefined);
      tokenGeneratorService.generate.mockReturnValue('generated-token');
      emailQueue.add.mockRejectedValue(new Error('Redis unavailable'));

      await expect(
        passwordForgotUseCase.forgotPassword('user@example.com'),
      ).rejects.toThrow(ServiceUnavailableException);

      expect(passwordResetService.consumeToken).toHaveBeenCalledWith(
        'generated-token',
      );
    });

    it('bounds time spent enqueueing without invalidating a possibly queued token', async () => {
      jest.useFakeTimers();
      const user = {
        id: 'user-id',
        email: 'user@example.com',
        username: 'user1',
        isActive: true,
      };
      passwordResetService.findUserByEmail.mockResolvedValue(user as any);
      passwordResetService.removeOldTokens.mockResolvedValue(undefined);
      passwordResetService.saveResetToken.mockResolvedValue({} as any);
      passwordResetService.consumeToken.mockResolvedValue(undefined);
      tokenGeneratorService.generate.mockReturnValue('generated-token');
      emailQueue.add.mockReturnValue(new Promise(() => {}));

      const request = passwordForgotUseCase.forgotPassword('user@example.com');
      const rejection = expect(request).rejects.toThrow(
        ServiceUnavailableException,
      );
      await jest.advanceTimersByTimeAsync(3000);

      await rejection;
      expect(passwordResetService.consumeToken).not.toHaveBeenCalled();
    });
  });
});
