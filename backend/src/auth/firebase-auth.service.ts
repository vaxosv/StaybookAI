import { Injectable, UnauthorizedException } from '@nestjs/common';
import { getApps, initializeApp } from 'firebase-admin/app';
import { getAuth, type Auth, type DecodedIdToken } from 'firebase-admin/auth';
import { catchError, defer, map } from 'rxjs';
import { AppConfigService } from '../config/app-config.service';

export function googleAccount(token: DecodedIdToken) {
  const now = Math.floor(Date.now() / 1000);
  const profile = token.firebase;
  // Preserve the existing google:<sub> primary key. Firebase uid is a different identifier.
  const ids: unknown = profile?.identities?.['google.com'];
  if (
    profile?.sign_in_provider !== 'google.com' ||
    profile.tenant ||
    !Array.isArray(ids) ||
    ids.length !== 1 ||
    typeof ids[0] !== 'string' ||
    !ids[0].trim() ||
    !Number.isInteger(token.auth_time) ||
    token.auth_time > now + 60
  ) {
    throw new UnauthorizedException();
  }
  const email =
    token.email_verified === true && typeof token.email === 'string' && token.email.trim()
      ? token.email.trim().toLowerCase()
      : undefined;
  return {
    id: 'google:' + ids[0],
    name: typeof token.name === 'string' && token.name.trim() ? token.name.trim() : 'Google user',
    ...(email ? { email } : {}),
  };
}

@Injectable()
export class FirebaseAuthService {
  private readonly auth: Auth | null;

  constructor(config: AppConfigService) {
    const firebase = config.firebase;
    if (!firebase) {
      this.auth = null;
      return;
    }
    const app = getApps().find(existing => existing.name === '[DEFAULT]')
      ?? initializeApp({ projectId: firebase.projectId });
    this.auth = getAuth(app);
  }

  verifyGoogle$(idToken: string) {
    return defer(() => {
      // The Admin SDK accepts unsigned tokens when its emulator is enabled.
      if (!this.auth || process.env.FIREBASE_AUTH_EMULATOR_HOST) throw new UnauthorizedException();
      return this.auth.verifyIdToken(idToken);
    }).pipe(
      map(googleAccount),
      catchError(() => {
        throw new UnauthorizedException('Google sign-in could not be verified. Please sign in again.');
      }),
    );
  }
}
