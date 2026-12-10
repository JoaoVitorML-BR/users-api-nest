import { TokenGeneratorService } from 'src/common/services/token-generator.service';
import { PasswordResetService } from '../password-reset.service';
import { InjectQueue } from '@nestjs/bull';
import type { Queue } from 'bull';
import {
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';

const EMAIL_QUEUE_TIMEOUT_MS = 3000;

class QueueOperationTimeoutError extends Error {
  constructor(message: string) {
    super(message);
    this.name = QueueOperationTimeoutError.name;
  }
}

@Injectable()
export class PasswordForgotUseCase {
  private readonly logger = new Logger(PasswordForgotUseCase.name);
  constructor(
    private readonly tokenGeneratorResetPassword: TokenGeneratorService,
    private readonly passwordResetService: PasswordResetService,
    @InjectQueue('email') private readonly emailQueue: Queue,
  ) {}

  async forgotPassword(email: string): Promise<void> {
    try {
      await this.withTimeout(
        this.emailQueue.isReady(),
        'Email queue is unavailable',
      );
    } catch (error) {
      this.logger.warn(
        `Password reset email queue unavailable: ${this.getErrorMessage(error)}`,
      );
      throw new ServiceUnavailableException(
        'Password reset service is temporarily unavailable. Please try again later.',
      );
    }

    const userByEmailExists =
      await this.passwordResetService.findUserByEmail(email);
    if (!userByEmailExists) {
      this.logger.warn(
        `Password reset attempted for non-existent email: ${email}`,
      );
      return;
    }

    if (!userByEmailExists.isActive) {
      this.logger.warn(
        `Password reset attempted for inactive user email: ${email}`,
      );
      return;
    }

    await this.passwordResetService.removeOldTokens(userByEmailExists.id);

    const tokenGenerated = this.tokenGeneratorResetPassword.generate();
    await this.passwordResetService.saveResetToken(
      userByEmailExists.id,
      tokenGenerated,
    );

    try {
      await this.withTimeout(
        this.emailQueue.add(
          {
            email: userByEmailExists.email,
            token: tokenGenerated,
            userName: userByEmailExists.username,
            type: 'password-reset',
          },
          {
            attempts: 3,
            backoff: { type: 'exponential', delay: 2000 },
            removeOnComplete: true,
            removeOnFail: false,
          },
        ),
        'Password reset email enqueue timed out',
      );
    } catch (error) {
      if (!(error instanceof QueueOperationTimeoutError)) {
        try {
          await this.passwordResetService.consumeToken(tokenGenerated);
        } catch (cleanupError) {
          this.logger.error(
            `Failed to invalidate an unqueued password reset token: ${this.getErrorMessage(cleanupError)}`,
          );
        }
      }

      this.logger.warn(
        `Password reset email could not be queued: ${this.getErrorMessage(error)}`,
      );
      throw new ServiceUnavailableException(
        'Password reset service is temporarily unavailable. Please try again later.',
      );
    }

    this.logger.log(`Password reset token queued for email: ${email}`);
  }

  private async withTimeout<T>(
    operation: Promise<T>,
    timeoutMessage: string,
  ): Promise<T> {
    let timeout: ReturnType<typeof setTimeout> | undefined;

    try {
      return await Promise.race([
        operation,
        new Promise<T>((_, reject) => {
          timeout = setTimeout(
            () => reject(new QueueOperationTimeoutError(timeoutMessage)),
            EMAIL_QUEUE_TIMEOUT_MS,
          );
        }),
      ]);
    } finally {
      if (timeout) {
        clearTimeout(timeout);
      }
    }
  }

  private getErrorMessage(error: unknown): string {
    return error instanceof Error ? error.message : 'Unknown queue error';
  }
}
