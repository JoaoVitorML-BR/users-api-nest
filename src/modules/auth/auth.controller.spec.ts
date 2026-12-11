import { Test, TestingModule } from '@nestjs/testing';

import { AuthController } from './auth.controller';
import { AuthSignInUseCase } from './use-cases/auth-login.use-case';
import { PasswordResetUseCase } from './password-reset/use-case/reset-password.use-case';
import { GoogleSignInUseCase } from './google/google-sign-in.use-case';

describe('AuthController', () => {
  let controller: AuthController;

  const mockAuthUseCase = {
    signIn: jest.fn(),
    refreshToken: jest.fn(),
    logout: jest.fn(),
  };

  const mockGoogleSignInUseCase = {
    execute: jest.fn(),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [AuthController],
      providers: [
        {
          provide: AuthSignInUseCase,
          useValue: mockAuthUseCase,
        },
        {
          provide: PasswordResetUseCase,
          useValue: mockAuthUseCase,
        },
        {
          provide: GoogleSignInUseCase,
          useValue: mockGoogleSignInUseCase,
        },
      ],
    }).compile();
    controller = module.get<AuthController>(AuthController);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  describe('signIn', () => {
    it('should return user data on successful login', async () => {
      const signInDto = { login: 'testuser', password: 'password123' };
      const mockLoginData = {
        user: {
          id: '123',
          username: 'testuser',
          email: 'testuser@example.com',
          name: 'Test User',
          role: 'USER',
        },
        accessToken: 'mock.access.token',
        refreshToken: 'mock.refresh.token',
        expiresIn: 3600,
      };
      mockAuthUseCase.signIn.mockResolvedValue(mockLoginData);

      const result = await controller.signIn(signInDto);

      expect(mockAuthUseCase.signIn).toHaveBeenCalledWith(signInDto);
      expect(result).toEqual({
        statusCode: 200,
        status: true,
        code: 'SUCCESS',
        message: 'Login successful',
        data: mockLoginData,
      });
      expect(result.data).toHaveProperty('accessToken');
      expect(result.data).toHaveProperty('refreshToken');
      expect(result.data).toHaveProperty('user');
    });
  });

  describe('refreshToken', () => {
    it('should return new tokens on successful refresh', async () => {
      const refreshDto = { refreshToken: 'mock.refresh.token' };
      const mockRefreshData = {
        accessToken: 'new.access.token',
        refreshToken: 'new.refresh.token',
        expiresIn: 3600,
      };

      mockAuthUseCase.refreshToken.mockResolvedValue(mockRefreshData);

      const result = await controller.refreshToken(refreshDto);

      expect(mockAuthUseCase.refreshToken).toHaveBeenCalledWith(refreshDto);
      expect(result).toEqual({
        statusCode: 200,
        status: true,
        code: 'SUCCESS',
        message: 'Token refreshed successfully',
        data: mockRefreshData,
      });
      expect(result.data).toHaveProperty('accessToken');
      expect(result.data).toHaveProperty('refreshToken');
    });
  });

  describe('logout', () => {
    it('should return success message on logout', async () => {
      const mockReq = {
        user: {
          id: '123',
          username: 'testuser',
          email: 'testuser@example.com',
          name: 'Test User',
          role: 'USER',
        },
      } as any;

      mockAuthUseCase.logout.mockResolvedValue(undefined);

      const result = await controller.logout(mockReq);

      expect(mockAuthUseCase.logout).toHaveBeenCalledWith(mockReq.user);
      expect(result).toEqual({
        statusCode: 200,
        status: true,
        code: 'SUCCESS',
        message: 'Logout successful',
        data: null,
      });
    });
  });

  describe('googleSignIn', () => {
    it('should return tokens on successful Google sign-in', async () => {
      const dto = { idToken: 'valid-google-id-token' };
      const mockGoogleData = {
        user: {
          id: '123',
          name: 'Test',
          username: 'test',
          email: 'test@gmail.com',
          role: 'user',
        },
        accessToken: 'mock.access.token',
        refreshToken: 'mock.refresh.token',
        expiresIn: 900,
        needsProfileCompletion: false,
      };

      mockGoogleSignInUseCase.execute.mockResolvedValue(mockGoogleData);

      const result = await controller.googleSignIn(dto);

      expect(mockGoogleSignInUseCase.execute).toHaveBeenCalledWith(
        'valid-google-id-token',
      );
      expect(result).toEqual({
        statusCode: 200,
        status: true,
        code: 'SUCCESS',
        message: 'Google authentication successful',
        data: mockGoogleData,
      });
    });

    it('should return needsProfileCompletion=true for new Google users', async () => {
      const dto = { idToken: 'new-user-token' };
      const mockGoogleData = {
        user: {
          id: '456',
          name: 'New',
          username: 'new1234',
          email: 'new@gmail.com',
          role: 'user',
        },
        accessToken: 'mock.access.token',
        refreshToken: 'mock.refresh.token',
        expiresIn: 900,
        needsProfileCompletion: true,
      };

      mockGoogleSignInUseCase.execute.mockResolvedValue(mockGoogleData);

      const result = await controller.googleSignIn(dto);

      expect(result.data.needsProfileCompletion).toBe(true);
    });
  });
});
