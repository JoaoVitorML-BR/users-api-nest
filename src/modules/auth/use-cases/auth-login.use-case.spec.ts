import { Test, TestingModule } from '@nestjs/testing';
import { AuthSignInUseCase } from './auth-login.use-case';
import { UserService } from '../../users/user.service';
import { AuthService } from '../auth.service';
import { UnauthorizedException } from '@nestjs/common';
import { SignInDto } from '../dto/sign-in.dto';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';
import {
  compareRefreshToken,
  hashRefreshToken,
} from '../utils/refresh-token.util';
import { AUTH_PROVIDER, ROLE } from '../../users/user.entity';

jest.mock('bcrypt');

describe('AuthSignInUseCase', () => {
  let useCase: AuthSignInUseCase;

  const mockUserService = {
    findByUsernameOrEmail: jest.fn(),
    updateRefreshToken: jest.fn(),
    findById: jest.fn(),
    findByIdForRefreshValidation: jest.fn(),
    clearRefreshTokenIfPresent: jest.fn(),
  };

  const mockAuthService = {
    generateAccessToken: jest.fn(),
    generateTwoFactorPendingToken: jest.fn(),
  };

  const mockJwtService = {
    sign: jest.fn(),
    verifyAsync: jest.fn(),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthSignInUseCase,
        {
          provide: UserService,
          useValue: mockUserService,
        },
        {
          provide: AuthService,
          useValue: mockAuthService,
        },
        {
          provide: JwtService,
          useValue: mockJwtService,
        },
      ],
    }).compile();
    useCase = module.get<AuthSignInUseCase>(AuthSignInUseCase);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  it('should be defined', () => {
    expect(useCase).toBeDefined();
  });

  describe('signIn', () => {
    it('should return user data on successful login when 2FA is disabled', async () => {
      const signInDto: SignInDto = {
        login: 'testuser',
        password: 'password123',
      };
      const mockUser = {
        id: '123',
        username: 'testuser',
        email: 'testuser@example.com',
        name: 'Test User',
        role: 'USER',
        password: '$2b$10$hashedPassword',
        isActive: true,
        emailConfirmed: true,
        isTwoFactorEnabled: false,
      };

      const mockTokens = {
        accessToken: 'mock.access.token',
        refreshToken: 'mock.refresh.token',
        expiresIn: 3600,
      };

      mockUserService.findByUsernameOrEmail.mockResolvedValue(mockUser);
      (bcrypt.compare as jest.Mock).mockResolvedValue(true);
      mockAuthService.generateAccessToken.mockReturnValue(mockTokens);
      mockUserService.updateRefreshToken.mockResolvedValue(undefined);

      const result = await useCase.signIn(signInDto);

      expect(mockUserService.findByUsernameOrEmail).toHaveBeenCalledWith(
        'testuser',
      );
      expect(bcrypt.compare).toHaveBeenCalledWith(
        'password123',
        '$2b$10$hashedPassword',
      );
      expect(mockAuthService.generateAccessToken).toHaveBeenCalled();
      expect(mockUserService.updateRefreshToken).toHaveBeenCalledWith(
        '123',
        hashRefreshToken('mock.refresh.token'),
      );
      expect(result).toEqual({
        user: {
          id: '123',
          name: 'Test User',
          username: 'testuser',
          email: 'testuser@example.com',
          role: 'USER',
        },
        accessToken: 'mock.access.token',
        refreshToken: 'mock.refresh.token',
        expiresIn: 3600,
        requires2FA: false,
      });
    });

    it('should return requires2FA: true and twoFactorToken when 2FA is enabled', async () => {
      const signInDto: SignInDto = {
        login: 'testuser',
        password: 'password123',
      };
      const mockUser = {
        id: '123',
        username: 'testuser',
        email: 'testuser@example.com',
        name: 'Test User',
        role: 'USER',
        password: '$2b$10$hashedPassword',
        isActive: true,
        emailConfirmed: true,
        isTwoFactorEnabled: true,
      };

      mockUserService.findByUsernameOrEmail.mockResolvedValue(mockUser);
      (bcrypt.compare as jest.Mock).mockResolvedValue(true);
      mockAuthService.generateTwoFactorPendingToken.mockReturnValue(
        'mock.2fa.pending.token',
      );

      const result = await useCase.signIn(signInDto);

      expect(
        mockAuthService.generateTwoFactorPendingToken,
      ).toHaveBeenCalledWith({
        id: '123',
        username: 'testuser',
        email: 'testuser@example.com',
        name: 'Test User',
        role: 'USER',
        isActive: true,
        emailConfirmed: true,
        isTwoFactorEnabled: true,
      });
      expect(result).toEqual({
        requires2FA: true,
        twoFactorToken: 'mock.2fa.pending.token',
        user: null,
        accessToken: null,
        refreshToken: null,
        expiresIn: null,
      });
    });

    it('should throw UnauthorizedException if account is not active or email is unconfirmed', async () => {
      const signInDto: SignInDto = {
        login: 'testuser',
        password: 'password123',
      };
      const mockUser = {
        id: '123',
        username: 'testuser',
        email: 'testuser@example.com',
        password: '$2b$10$hashedPassword',
        isActive: false,
        emailConfirmed: false,
      };

      mockUserService.findByUsernameOrEmail.mockResolvedValue(mockUser);
      (bcrypt.compare as jest.Mock).mockResolvedValue(true);

      await expect(useCase.signIn(signInDto)).rejects.toThrow(
        UnauthorizedException,
      );
      await expect(useCase.signIn(signInDto)).rejects.toThrow(
        'Account is not activated. Please verify your email.',
      );
    });

    it('should throw UnauthorizedException if login or password is missing', async () => {
      const signInDto: SignInDto = { login: '', password: '' };

      await expect(useCase.signIn(signInDto)).rejects.toThrow(
        UnauthorizedException,
      );
      await expect(useCase.signIn(signInDto)).rejects.toThrow(
        'username or email with password are required',
      );
    });

    it('should throw UnauthorizedException if user does not exist', async () => {
      const signInDto: SignInDto = {
        login: 'nonexistent',
        password: 'password123',
      };
      mockUserService.findByUsernameOrEmail.mockResolvedValue(null);

      await expect(useCase.signIn(signInDto)).rejects.toThrow(
        UnauthorizedException,
      );
      await expect(useCase.signIn(signInDto)).rejects.toThrow('User incorrect');
    });

    it('should only suggest Google sign-in for accounts using the Google provider', async () => {
      mockUserService.findByUsernameOrEmail.mockResolvedValue({
        id: '123',
        username: 'googleuser',
        authProvider: AUTH_PROVIDER.GOOGLE,
        googleId: 'google-sub-123',
        password: null,
      });

      await expect(
        useCase.signIn({ login: 'googleuser', password: 'password123' }),
      ).rejects.toThrow(
        'This account uses Google Sign-In. Please sign in with Google.',
      );
      expect(bcrypt.compare).not.toHaveBeenCalled();
    });

    it('should allow a linked Google account to use its existing local password', async () => {
      const mockUser = {
        id: '123',
        username: 'linkeduser',
        email: 'linkeduser@example.com',
        name: 'Linked User',
        role: ROLE.ADMIN_MASTER,
        authProvider: AUTH_PROVIDER.GOOGLE,
        googleId: 'google-sub-123',
        password: '$2b$10$hashedPassword',
        isActive: true,
        emailConfirmed: true,
        isTwoFactorEnabled: false,
      };
      mockUserService.findByUsernameOrEmail.mockResolvedValue(mockUser);
      (bcrypt.compare as jest.Mock).mockResolvedValue(true);
      mockAuthService.generateAccessToken.mockReturnValue({
        accessToken: 'mock.access.token',
        refreshToken: 'mock.refresh.token',
        expiresIn: 3600,
      });

      const result = await useCase.signIn({
        login: 'linkeduser',
        password: 'password123',
      });

      expect(bcrypt.compare).toHaveBeenCalledWith(
        'password123',
        '$2b$10$hashedPassword',
      );
      expect(result.user).toMatchObject({
        id: '123',
        role: ROLE.ADMIN_MASTER,
      });
    });

    it('should reject a local admin without a stored password instead of treating it as Google', async () => {
      mockUserService.findByUsernameOrEmail.mockResolvedValue({
        id: '123',
        username: 'localadmin',
        role: ROLE.ADMIN_MASTER,
        authProvider: AUTH_PROVIDER.LOCAL,
        googleId: null,
        password: null,
      });

      await expect(
        useCase.signIn({ login: 'localadmin', password: 'password123' }),
      ).rejects.toThrow('Invalid credentials or password');
      expect(bcrypt.compare).not.toHaveBeenCalled();
      expect(mockAuthService.generateAccessToken).not.toHaveBeenCalled();
    });

    it('should throw UnauthorizedException if password is incorrect', async () => {
      const signInDto: SignInDto = {
        login: 'testuser',
        password: 'wrongpassword',
      };
      const mockUser = {
        id: '123',
        username: 'testuser',
        email: 'testuser@example.com',
        password: '$2b$10$hashedPassword',
      };

      mockUserService.findByUsernameOrEmail.mockResolvedValue(mockUser);
      (bcrypt.compare as jest.Mock).mockResolvedValue(false);

      await expect(useCase.signIn(signInDto)).rejects.toThrow(
        UnauthorizedException,
      );
      await expect(useCase.signIn(signInDto)).rejects.toThrow(
        'Invalid credentials or password',
      );
    });
  });

  describe('refreshToken', () => {
    it('should return new tokens on successful refresh', async () => {
      const refreshDto = { refreshToken: 'valid.refresh.token' };
      const mockPayload = {
        sub: '123',
        username: 'testuser',
        email: 'testuser@example.com',
        role: 'USER',
        tokenType: 'refresh',
      };
      const mockUser = {
        id: '123',
        username: 'testuser',
        email: 'testuser@example.com',
        name: 'Test User',
        role: 'USER',
        password: '$2b$10$hashedPassword',
        refreshToken: 'valid.refresh.token',
        isActive: true,
      };
      const mockNewTokens = {
        accessToken: 'new.access.token',
        refreshToken: 'new.refresh.token',
        expiresIn: 3600,
      };

      mockJwtService.verifyAsync.mockResolvedValue(mockPayload);
      mockUserService.findByIdForRefreshValidation.mockResolvedValue(mockUser);
      mockAuthService.generateAccessToken.mockReturnValue(mockNewTokens);
      mockUserService.updateRefreshToken.mockResolvedValue(undefined);

      mockUser.refreshToken = hashRefreshToken('valid.refresh.token');

      const result = await useCase.refreshToken(refreshDto);

      expect(mockJwtService.verifyAsync).toHaveBeenCalledWith(
        'valid.refresh.token',
      );
      expect(mockUserService.findByIdForRefreshValidation).toHaveBeenCalledWith(
        '123',
      );
      expect(
        compareRefreshToken('valid.refresh.token', mockUser.refreshToken),
      ).toBe(true);
      expect(mockAuthService.generateAccessToken).toHaveBeenCalled();
      expect(mockUserService.updateRefreshToken).toHaveBeenCalledWith(
        '123',
        hashRefreshToken('new.refresh.token'),
      );
      expect(result).toEqual({
        accessToken: 'new.access.token',
        refreshToken: 'new.refresh.token',
        expiresIn: 3600,
      });
    });

    it('should throw UnauthorizedException if refresh token is invalid', async () => {
      const refreshDto = { refreshToken: 'invalid.refresh.token' };
      mockJwtService.verifyAsync.mockRejectedValue(
        new UnauthorizedException('Invalid refresh token'),
      );

      await expect(useCase.refreshToken(refreshDto)).rejects.toThrow(
        UnauthorizedException,
      );
      await expect(useCase.refreshToken(refreshDto)).rejects.toThrow(
        'Invalid or expired refresh token',
      );
      expect(mockJwtService.verifyAsync).toHaveBeenCalledWith(
        'invalid.refresh.token',
      );
    });
  });

  describe('logout', () => {
    it('should clear refresh token on logout', async () => {
      mockUserService.clearRefreshTokenIfPresent.mockResolvedValue({
        affected: 1,
      });

      const result = await useCase.logout({ id: '123' });

      expect(mockUserService.clearRefreshTokenIfPresent).toHaveBeenCalledWith(
        '123',
      );
      expect(result).toBeUndefined();
    });
  });
});
