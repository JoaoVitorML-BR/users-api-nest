import { Test, TestingModule } from '@nestjs/testing';
import { GoogleAuthService } from './google-auth.service';
import { ConfigService } from '@nestjs/config';
import { UnauthorizedException } from '@nestjs/common';
import { OAuth2Client } from 'google-auth-library';

jest.mock('google-auth-library');

describe('GoogleAuthService', () => {
  let service: GoogleAuthService;

  const mockConfigService = {
    get: jest.fn((key: string) => {
      if (key === 'GOOGLE_CLIENT_ID') return 'test-google-client-id';
      return undefined;
    }),
  };

  const mockVerifyIdToken = jest.fn();

  beforeEach(async () => {
    (OAuth2Client as unknown as jest.Mock).mockImplementation(() => ({
      verifyIdToken: mockVerifyIdToken,
    }));

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        GoogleAuthService,
        { provide: ConfigService, useValue: mockConfigService },
      ],
    }).compile();

    service = module.get<GoogleAuthService>(GoogleAuthService);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('verifyIdToken', () => {
    it('should return the token payload on valid token', async () => {
      const mockPayload = {
        sub: 'google-sub-123',
        email: 'test@gmail.com',
        name: 'Test User',
        email_verified: true,
      };

      mockVerifyIdToken.mockResolvedValue({
        getPayload: () => mockPayload,
      });

      const result = await service.verifyIdToken('valid-id-token');

      expect(mockVerifyIdToken).toHaveBeenCalledWith({
        idToken: 'valid-id-token',
        audience: 'test-google-client-id',
      });
      expect(result).toEqual(mockPayload);
    });

    it('should throw UnauthorizedException when payload is null', async () => {
      mockVerifyIdToken.mockResolvedValue({
        getPayload: () => null,
      });

      await expect(
        service.verifyIdToken('token-with-null-payload'),
      ).rejects.toThrow(UnauthorizedException);
      await expect(
        service.verifyIdToken('token-with-null-payload'),
      ).rejects.toThrow('Invalid Google token');
    });

    it('should throw UnauthorizedException when email is not verified', async () => {
      const mockPayload = {
        sub: 'google-sub-123',
        email: 'test@gmail.com',
        email_verified: false,
      };

      mockVerifyIdToken.mockResolvedValue({
        getPayload: () => mockPayload,
      });

      await expect(
        service.verifyIdToken('unverified-email-token'),
      ).rejects.toThrow(UnauthorizedException);
      await expect(
        service.verifyIdToken('unverified-email-token'),
      ).rejects.toThrow('Google account email is not verified.');
    });

    it('should throw UnauthorizedException when verifyIdToken throws an error', async () => {
      mockVerifyIdToken.mockRejectedValue(new Error('Token signature invalid'));

      await expect(service.verifyIdToken('invalid-token')).rejects.toThrow(
        UnauthorizedException,
      );
      await expect(service.verifyIdToken('invalid-token')).rejects.toThrow(
        'Invalid or expired Google token',
      );
    });
  });
});
