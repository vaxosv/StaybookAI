import { Injectable } from '@nestjs/common';

export interface FirebaseWebConfig {
  projectId: string;
  apiKey: string;
  authDomain: string;
  appId?: string;
}

interface FirebaseEnv {
  projectId?: string;
  apiKey?: string;
  authDomain?: string;
  appId?: string;
}

@Injectable()
export class AppConfigService {
  private firebaseEnv(): FirebaseEnv {
    return {
      projectId: process.env.FIREBASE_PROJECT_ID?.trim(),
      apiKey: process.env.FIREBASE_API_KEY?.trim(),
      authDomain: process.env.FIREBASE_AUTH_DOMAIN?.trim(),
      appId: process.env.FIREBASE_APP_ID?.trim(),
    };
  }

  get origin(): string {
    return new URL(process.env.APP_ORIGIN || 'http://localhost:4200').origin;
  }

  get port(): number {
    return Number(process.env.PORT || 3000);
  }

  get local(): boolean {
    return (
      process.env.NODE_ENV !== 'production' &&
      ['localhost', '127.0.0.1'].includes(new URL(this.origin).hostname)
    );
  }

  /** Explicit allowlist of Firebase web settings exposed to the browser via /api/session. */
  get firebase(): FirebaseWebConfig | null {
    const { projectId, apiKey, authDomain, appId } = this.firebaseEnv();
    return projectId && apiKey
      ? {
          projectId,
          apiKey,
          authDomain: authDomain || projectId + '.firebaseapp.com',
          appId: appId || undefined,
        }
      : null;
  }

  get preview(): boolean {
    const { projectId, apiKey, authDomain, appId } = this.firebaseEnv();
    return (
      this.local &&
      !projectId &&
      !apiKey &&
      !authDomain &&
      !appId &&
      process.env.LOCAL_PREVIEW === 'true'
    );
  }

  get sessionSecret(): string {
    const secret = process.env.SESSION_SECRET;
    if (!secret || secret.length < 32) {
      throw new Error('SESSION_SECRET must contain at least 32 characters');
    }
    return secret;
  }

  get maintenance(): boolean {
    return process.env.STAYBOOK_MAINTENANCE === 'true';
  }

  get host(): string {
    return process.env.HOST || '127.0.0.1';
  }

  assertStartup(): void {
    void this.sessionSecret;
    if (!this.local && (!this.firebase || !this.origin.startsWith('https:'))) {
      throw new Error(
        'Hosted mode requires FIREBASE_PROJECT_ID, FIREBASE_API_KEY and an HTTPS APP_ORIGIN',
      );
    }
  }
}
