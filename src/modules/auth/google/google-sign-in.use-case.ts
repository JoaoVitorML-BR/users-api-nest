import {
  ConflictException,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { randomInt } from 'crypto';
import { GoogleAuthService } from './google-auth.service';
import { UserService } from 'src/modules/users/user.service';
import { AuthService } from '../auth.service';
import { ResponseGoogleAuthDto } from './dto/response-google-auth.dto';
import { hashRefreshToken } from '../utils/refresh-token.util';
import { AUTH_PROVIDER, ROLE } from 'src/modules/users/user.entity';

/**
 * Subset of User fields returned by findByGoogleId / createGoogleUser
 * (password, refreshToken and twoFactorSecret are intentionally excluded).
 */
interface GoogleUserResult {
  id: string;
  name: string;
  username: string;
  email: string;
  role: ROLE;
  isActive: boolean;
  authProvider: AUTH_PROVIDER;
  googleId: string | null;
  createdAt: Date;
  updatedAt: Date;
}

@Injectable()
export class GoogleSignInUseCase {
  private readonly logger = new Logger(GoogleSignInUseCase.name);

  constructor(
    private readonly googleAuthService: GoogleAuthService,
    private readonly userService: UserService,
    private readonly authService: AuthService,
  ) {}

  async execute(idToken: string): Promise<ResponseGoogleAuthDto> {
    // 1. Validate Google id_token
    const payload = await this.googleAuthService.verifyIdToken(idToken);

    const { sub: googleId, email, name, email_verified } = payload;

    if (!email || !googleId) {
      this.logger.warn('Google token missing required fields (email or sub)');
      throw new UnauthorizedException('Invalid Google token payload');
    }

    if (!email_verified) {
      throw new UnauthorizedException('Google account email is not verified.');
    }

    // 2. Try to find user by googleId (returning user)
    let user: GoogleUserResult | null =
      await this.userService.findByGoogleId(googleId);
    let needsProfileCompletion = false;

    if (!user) {
      // 3. Try to find user by email (account linking: user had local account)
      const existingByEmail = await this.userService.findByEmailForAuth(email);

      if (existingByEmail) {
        if (
          existingByEmail.authProvider === AUTH_PROVIDER.LOCAL &&
          existingByEmail.googleId === null
        ) {
          // Link Google to existing local account
          this.logger.log(
            `Linking Google account to existing local user id ${existingByEmail.id}`,
          );
          await this.userService.linkGoogleAccount(
            existingByEmail.id,
            googleId,
          );
          user = await this.userService.findByGoogleId(googleId);
        } else {
          this.logger.warn(
            `Google sign-in conflict for email ${email}: account already linked to another provider`,
          );
          throw new ConflictException(
            'An account with this email already exists with a different provider.',
          );
        }
      } else {
        // 4. Create new user from Google
        this.logger.log(
          `Creating new user from Google sign-in for email ${email}`,
        );
        const tempUsername = await this.generateUniqueUsername(email);
        user = await this.userService.createGoogleUser({
          name: name ?? email.split('@')[0],
          email,
          googleId,
          username: tempUsername,
        });
        needsProfileCompletion = true;
      }
    }

    if (!user) {
      throw new UnauthorizedException('Failed to authenticate with Google');
    }

    // 5. Generate tokens (same flow as local login)
    const tokens = this.authService.generateAccessToken({
      id: user.id,
      username: user.username,
      email: user.email,
      role: user.role,
    });

    const hashedRefreshToken = hashRefreshToken(tokens.refreshToken);
    await this.userService.updateRefreshToken(user.id, hashedRefreshToken);

    this.logger.log(
      `Google sign-in successful for user id ${user.id} (needsProfileCompletion=${needsProfileCompletion})`,
    );

    return {
      user: {
        id: user.id,
        name: user.name,
        username: user.username,
        email: user.email,
        role: user.role,
      },
      accessToken: tokens.accessToken,
      refreshToken: tokens.refreshToken,
      expiresIn: tokens.expiresIn,
      needsProfileCompletion,
    };
  }

  /**
   * Generates a unique username derived from the email prefix,
   * appending a random 4-digit suffix if the base username is already taken.
   */
  private async generateUniqueUsername(email: string): Promise<string> {
    const base = email
      .split('@')[0]
      .toLowerCase()
      .replace(/[^a-z0-9._-]/g, '')
      .slice(0, 11);

    const candidate = await this.userService.findByUsername(base);
    if (!candidate) {
      return base.length >= 5
        ? base
        : base + randomInt(1000, 10000).toString();
    }

    const suffix = randomInt(1000, 10000).toString();
    return `${base.slice(0, 11)}${suffix}`;
  }
}
