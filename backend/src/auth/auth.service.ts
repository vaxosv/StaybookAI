import { ForbiddenException, Injectable } from '@nestjs/common';
import type { Request } from 'express';
import { firstValueFrom } from 'rxjs';
import { AppConfigService } from '../config/app-config.service';
import { AccountService } from '../account/account.service';
import { BillingService } from '../billing/billing.service';
import { FirebaseAuthService } from './firebase-auth.service';
import { SessionService } from './session.service';
import type { Session as StaybookSession } from './session.types';

@Injectable()
export class AuthService {
  constructor(
    private readonly sessions: SessionService,
    private readonly accounts: AccountService,
    private readonly billing: BillingService,
    private readonly config: AppConfigService,
    private readonly firebase: FirebaseAuthService,
  ) {}

  async describe(session?: StaybookSession) {
    const paypal = session ? this.billing.publicPayPalConfig() : null;
    // Both reads are independent; run them together instead of serially.
    const [email, subscription] = await Promise.all([
      session ? this.accounts.accountState(session.user.id) : Promise.resolve({ email: null, emailVerified: false }),
      session ? this.billing.subscription(session.user.id) : Promise.resolve(null),
    ]);
    return {
      firebase: this.config.firebase,
      preview: this.config.preview,
      paypal,
      sessionMarker: session?.sessionMarker ?? null,
      name: session?.user.name ?? null,
      email: email.email,
      emailVerified: email.emailVerified,
      emailVerificationAvailable: this.accounts.emailVerificationAvailable(),
      subscription,
    };
  }

  currentSession(request: Request) {
    return this.describe(this.sessions.lookup(request));
  }

  async signInWithGoogle(request: Request, idToken: string) {
    const user = await firstValueFrom(this.firebase.verifyGoogle$(idToken));
    await this.accounts.login(user.id, user.name, user.email);
    const session = await this.sessions.start(request, { id: user.id, name: user.name });
    return this.describe(session);
  }

  async signInLocal(request: Request) {
    if (!this.config.preview) throw new ForbiddenException();
    await this.accounts.login('local', 'Demo Owner');
    const session = await this.sessions.start(request, { id: 'local', name: 'Demo Owner' });
    return this.describe(session);
  }

  async logout(request: Request) {
    await this.sessions.logout(request);
    return this.describe();
  }
}
