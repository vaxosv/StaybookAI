import { BadRequestException, Injectable, ServiceUnavailableException } from '@nestjs/common';
import { AppConfigService } from '../config/app-config.service';
import { EmailService } from '../email/email.service';
import { PostgresAccountStore } from './postgres-account.store';

@Injectable()
export class AccountService {
  constructor(
    private readonly store: PostgresAccountStore,
    private readonly email: EmailService,
    private readonly config: AppConfigService,
  ) {}

  login(id: string, name: string, email?: string) {
    return this.store.login(id, name, email);
  }

  accountState(userId: string) {
    return this.store.accountEmail(userId);
  }

  emailVerificationAvailable(): boolean {
    return this.email.isConfigured();
  }

  private sender() {
    if (!this.email.isConfigured()) {
      throw new ServiceUnavailableException('Email verification is currently unavailable.');
    }
    return (to: string, token: string) =>
      this.email.sendVerificationEmail(to, token, this.config.origin);
  }

  async updateEmail(userId: string, email: string) {
    const send = this.sender();
    const result = await this.store.updateEmail(userId, email, send);
    return { ...(await this.store.accountEmail(userId)), linkSent: result.linkSent };
  }

  async resendEmail(userId: string) {
    const send = this.sender();
    await this.store.resendEmailVerification(userId, send);
    return { ...(await this.store.accountEmail(userId)), linkSent: true };
  }

  async verifyEmail(token: string) {
    const state = await this.store.verifyEmail(token);
    if (!state) throw new BadRequestException('This verification link is invalid or has expired.');
    return state;
  }
}
