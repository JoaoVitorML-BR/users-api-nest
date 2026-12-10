import { Test, TestingModule } from '@nestjs/testing';
import { GoogleSignInUseCase } from './google-sign-in.use-case';
import { GoogleAuthService } from './google-auth.service';
import { UserService } from 'src/modules/users/user.service';
import { AuthService } from '../auth.service';
import { ConflictException, UnauthorizedException } from '@nestjs/common';
import { AUTH_PROVIDER, ROLE } from 'src/modules/users/user.entity';
import { hashRefreshToken } from '../utils/refresh-token.util';

describe('GoogleSignInUseCase', () => {
  let useCase: GoogleSignInUseCase;

  const mockGoogleAuthService = {
    verifyIdToken: jest.fn(),
  };

  const mockUserService = {
    findByGoogleId: jest.fn(),
    findByEmailForAuth: jest.fn(),
    findByUsername: jest.fn(),
    linkGoogleAccount: jest.fn(),
    createGoogleUser: jest.fn(),
    updateRefreshToken: jest.fn(),
  };

  const mockAuthService = {
    generateAccessToken: jest.fn(),
  };

  const mockTokens = {
    accessToken: 'mock.access.token',
    refreshToken: 'mock.refresh.token',
    expiresIn: 900,
  };

  const mockGooglePayload = {
    sub: 'google-sub-123',
    email: 'joao@gmail.com',
    name: 'Joao Vitor',
    email_verified: true,
  };

  const mockExistingGoogleUser = {
    id: 'uuid-123',
    name: 'Joao Vitor',
    username: 'joaovitor',
    email: 'joao@gmail.com',
    role: ROLE.USER,
    isActive: true,
    authProvider: AUTH_PROVIDER.GOOGLE,
    googleId: 'google-sub-123',
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        GoogleSignInUseCase,
        { provide: GoogleAuthService, useValue: mockGoogleAuthService },
        { provide: UserService, useValue: mockUserService },
        { provide: AuthService, useValue: mockAuthService },
      ],
    }).compile();

    useCase = module.get<GoogleSignInUseCase>(GoogleSignInUseCase);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('execute', () => {
    it('should return tokens for a returning Google user', async () => {
      mockGoogleAuthService.verifyIdToken.mockResolvedValue(mockGooglePayload);
      mockUserService.findByGoogleId.mockResolvedValue(mockExistingGoogleUser);
      mockAuthService.generateAccessToken.mockReturnValue(mockTokens);
      mockUserService.updateRefreshToken.mockResolvedValue(undefined);

      const result = await useCase.execute('valid-id-token');

      expect(mockGoogleAuthService.verifyIdToken).toHaveBeenCalledWith(
        'valid-id-token',
      );
      expect(mockUserService.findByGoogleId).toHaveBeenCalledWith(
        'google-sub-123',
      );
      expect(mockAuthService.generateAccessToken).toHaveBeenCalledWith({
        id: mockExistingGoogleUser.id,
        username: mockExistingGoogleUser.username,
        email: mockExistingGoogleUser.email,
        role: mockExistingGoogleUser.role,
      });
      expect(mockUserService.updateRefreshToken).toHaveBeenCalledWith(
        mockExistingGoogleUser.id,
        hashRefreshToken(mockTokens.refreshToken),
      );
      expect(result).toEqual({
        user: {
          id: mockExistingGoogleUser.id,
          name: mockExistingGoogleUser.name,
          username: mockExistingGoogleUser.username,
          email: mockExistingGoogleUser.email,
          role: mockExistingGoogleUser.role,
        },
        accessToken: mockTokens.accessToken,
        refreshToken: mockTokens.refreshToken,
        expiresIn: mockTokens.expiresIn,
        needsProfileCompletion: false,
      });
    });

    it('should create new user and needsProfileCompletion=true on first login', async () => {
      const newUser = { ...mockExistingGoogleUser };
      mockGoogleAuthService.verifyIdToken.mockResolvedValue(mockGooglePayload);
      mockUserService.findByGoogleId.mockResolvedValue(null);
      mockUserService.findByEmailForAuth.mockResolvedValue(null);
      mockUserService.findByUsername.mockResolvedValue(null);
      mockUserService.createGoogleUser.mockResolvedValue(newUser);
      mockAuthService.generateAccessToken.mockReturnValue(mockTokens);
      mockUserService.updateRefreshToken.mockResolvedValue(undefined);

      const result = await useCase.execute('valid-id-token');

      expect(mockUserService.createGoogleUser).toHaveBeenCalled();
      expect(result.needsProfileCompletion).toBe(true);
    });

    it('should link Google to existing local account', async () => {
      const localUser = {
        ...mockExistingGoogleUser,
        authProvider: AUTH_PROVIDER.LOCAL,
        googleId: null,
      };
      const linkedUser = { ...mockExistingGoogleUser };
      mockGoogleAuthService.verifyIdToken.mockResolvedValue(mockGooglePayload);
      mockUserService.findByGoogleId
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce(linkedUser);
      mockUserService.findByEmailForAuth.mockResolvedValue(localUser);
      mockUserService.linkGoogleAccount.mockResolvedValue(true);
      mockAuthService.generateAccessToken.mockReturnValue(mockTokens);
      mockUserService.updateRefreshToken.mockResolvedValue(undefined);

      const result = await useCase.execute('valid-id-token');

      expect(mockUserService.linkGoogleAccount).toHaveBeenCalledWith(
        localUser.id,
        'google-sub-123',
      );
      expect(result.needsProfileCompletion).toBe(false);
    });

    it('should throw ConflictException when email is linked to another provider', async () => {
      const conflictUser = {
        ...mockExistingGoogleUser,
        authProvider: AUTH_PROVIDER.GOOGLE,
        googleId: 'other-google-id',
      };
      mockGoogleAuthService.verifyIdToken.mockResolvedValue(mockGooglePayload);
      mockUserService.findByGoogleId.mockResolvedValue(null);
      mockUserService.findByEmailForAuth.mockResolvedValue(conflictUser);

      await expect(useCase.execute('valid-id-token')).rejects.toThrow(
        ConflictException,
      );
    });

    it('should throw UnauthorizedException on invalid Google token', async () => {
      mockGoogleAuthService.verifyIdToken.mockRejectedValue(
        new UnauthorizedException('Invalid or expired Google token'),
      );
      await expect(useCase.execute('invalid-token')).rejects.toThrow(
        UnauthorizedException,
      );
    });

    it('should throw UnauthorizedException when payload has no email', async () => {
      mockGoogleAuthService.verifyIdToken.mockResolvedValue({
        sub: 'google-sub-123',
        email: undefined,
        email_verified: true,
      });
      mockUserService.findByGoogleId.mockResolvedValue(null);
      await expect(useCase.execute('no-email-token')).rejects.toThrow(
        UnauthorizedException,
      );
    });
  });
});
