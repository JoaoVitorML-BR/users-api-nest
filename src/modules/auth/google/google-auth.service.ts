import { Injectable, Logger, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { OAuth2Client, TokenPayload } from 'google-auth-library';

@Injectable()
export class GoogleAuthService {
  private readonly client: OAuth2Client;
  private readonly clientId: string;
  private readonly logger = new Logger(GoogleAuthService.name);

  constructor(private readonly configService: ConfigService) {
    const clientId = this.configService.get<string>('GOOGLE_CLIENT_ID');
    if (!clientId) {
      throw new Error('GOOGLE_CLIENT_ID is not configured.');
    }
    this.clientId = clientId;
    this.client = new OAuth2Client(clientId);
  }

  async verifyIdToken(idToken: string): Promise<TokenPayload> {
    try {
      const ticket = await this.client.verifyIdToken({
        idToken,
        audience: this.clientId,
      });

      const payload = ticket.getPayload();

      if (!payload) {
        this.logger.warn('Google id_token verification returned empty payload');
        throw new UnauthorizedException('Invalid Google token');
      }

      if (!payload.email_verified) {
        this.logger.warn(
          `Google id_token rejected: email not verified for sub ${payload.sub}`,
        );
        throw new UnauthorizedException(
          'Google account email is not verified.',
        );
      }

      return payload;
    } catch (error) {
      if (error instanceof UnauthorizedException) {
        throw error;
      }
      this.logger.warn(
        `Google id_token verification failed: ${(error as Error).message}`,
      );
      throw new UnauthorizedException('Invalid or expired Google token');
    }
  }
}
