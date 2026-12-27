import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { resendConfig } from './email.config';
import { sendResendEmail } from './resend.client';
import { verificationEmail } from './verification-email';

@Injectable()
export class EmailService {
  isConfigured(): boolean {
    return Boolean(resendConfig());
  }

  async sendVerificationEmail(to: string, token: string, origin: string): Promise<string> {
    const config = resendConfig();
    if (!config) throw new ServiceUnavailableException('Email verification is currently unavailable.');
    return sendResendEmail(config, verificationEmail(origin, to, token));
  }
}
