import { Module } from '@nestjs/common';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { AuthSignInUseCase } from './use-cases/auth-login.use-case';
import { UsersModule } from '../users/users.module';
import { JwtModule } from '@nestjs/jwt';
import { JwtStrategy } from './strategies/jwt.strategy';
import { PassportModule } from '@nestjs/passport';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { parseExpiresInToSeconds } from 'src/common/utils/time.util';
import { PasswordResetModule } from './password-reset/password-reset.module';
import { TwoFactorController } from './two-factor/two-factor.controller';
import { TwoFactorService } from './two-factor/two-factor.service';
import { GoogleAuthService } from './google/google-auth.service';
import { GoogleSignInUseCase } from './google/google-sign-in.use-case';

@Module({
  imports: [
    ConfigModule,
    UsersModule,
    PasswordResetModule,
    PassportModule.register({ defaultStrategy: 'jwt' }),
    JwtModule.registerAsync({
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => {
        const jwtSecret = configService.get<string>('JWT_SECRET');
        if (!jwtSecret) {
          throw new Error('JWT_SECRET is not configured.');
        }

        return {
          secret: jwtSecret,
          signOptions: {
            expiresIn: parseExpiresInToSeconds(
              configService.get<string>('JWT_ACCESS_TOKEN_EXPIRES_IN', '1h'),
            ),
          },
        };
      },
    }),
  ],
  controllers: [AuthController, TwoFactorController],
  providers: [
    AuthService,
    AuthSignInUseCase,
    TwoFactorService,
    JwtStrategy,
    GoogleAuthService,
    GoogleSignInUseCase,
  ],
  exports: [AuthService, TwoFactorService],
})
export class AuthModule {}
