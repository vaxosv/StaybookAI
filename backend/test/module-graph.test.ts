import 'reflect-metadata';
import test from 'node:test';
import assert from 'node:assert/strict';
import { Global, Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AccountController } from '../src/account/account.controller';
import { AccountModule } from '../src/account/account.module';
import { AccountService } from '../src/account/account.service';
import { PostgresAccountStore } from '../src/account/postgres-account.store';
import { AnalysisAccessService } from '../src/assistant/analysis/analysis-access.service';
import { SessionOperations } from '../src/assistant/analysis/session-operations';
import { AiConfigService } from '../src/assistant/assistant.config';
import { AssistantController } from '../src/assistant/assistant.controller';
import { AssistantModule } from '../src/assistant/assistant.module';
import { AssistantService } from '../src/assistant/assistant.service';
import { SharedModelClient } from '../src/assistant/model/shared-model-client';
import { TracingShutdown } from '../src/assistant/model/tracing';
import { UsageStore } from '../src/assistant/usage/usage-store';
import { AuthController } from '../src/auth/auth.controller';
import { AuthModule } from '../src/auth/auth.module';
import { AuthService } from '../src/auth/auth.service';
import { FirebaseAuthService } from '../src/auth/firebase-auth.service';
import { PostgresSessionStore } from '../src/auth/postgres-session-store';
import { SessionModule } from '../src/auth/session.module';
import { SessionService } from '../src/auth/session.service';
import { BillingController } from '../src/billing/billing.controller';
import { BillingModule } from '../src/billing/billing.module';
import { BillingService } from '../src/billing/billing.service';
import { PostgresBillingStore } from '../src/billing/postgres-billing.store';
import { BookingController } from '../src/booking/booking.controller';
import { BookingModule } from '../src/booking/booking.module';
import { PostgresBookingStore } from '../src/booking/postgres-booking.store';
import { AppConfigService } from '../src/config/app-config.service';
import { ConfigModule } from '../src/config/config.module';
import { DATABASE_POOL } from '../src/database/database.constants';
import { EmailModule } from '../src/email/email.module';
import { EmailService } from '../src/email/email.service';

const fakePool = {
  query: async () => ({ rows: [], rowCount: 0 }),
  connect: async () => { throw new Error('module graph smoke must not query the database'); },
  end: async () => {},
};

@Global()
@Module({
  providers: [{ provide: DATABASE_POOL, useValue: fakePool }],
  exports: [DATABASE_POOL],
})
class FakeDatabaseModule {}

@Module({
  imports: [
    ConfigModule,
    FakeDatabaseModule,
    SessionModule,
    EmailModule,
    AccountModule,
    BillingModule,
    AuthModule,
    BookingModule,
    AssistantModule,
  ],
})
class ModuleGraphSmoke {}

test('real feature module graph compiles and resolves providers and controllers', async (t) => {
  const envKeys = [
    'APP_ORIGIN', 'SESSION_SECRET', 'LOCAL_PREVIEW', 'FIREBASE_PROJECT_ID', 'FIREBASE_API_KEY',
    'FIREBASE_AUTH_DOMAIN', 'FIREBASE_APP_ID', 'LANGFUSE_PUBLIC_KEY', 'LANGFUSE_SECRET_KEY', 'LANGFUSE_BASE_URL',
  ] as const;
  const previous = new Map(envKeys.map(key => [key, process.env[key]]));
  t.after(() => {
    for (const [key, value] of previous) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });
  process.env.APP_ORIGIN = 'http://localhost:4200';
  process.env.SESSION_SECRET = 'x'.repeat(32);
  process.env.LOCAL_PREVIEW = 'false';
  for (const key of envKeys.slice(3)) delete process.env[key];

  const app = await NestFactory.create(ModuleGraphSmoke, { logger: false });
  try {
    const providers = [
      AppConfigService, SessionService, PostgresSessionStore, EmailService, AccountService,
      PostgresAccountStore, BillingService, PostgresBillingStore, AuthService, FirebaseAuthService,
      PostgresBookingStore, AssistantService, AnalysisAccessService, SessionOperations, UsageStore,
      SharedModelClient, AiConfigService, TracingShutdown,
    ];
    for (const provider of providers) {
      assert.ok(app.get(provider), `resolves ${provider.name}`);
    }
    const controllers = [
      AuthController, AccountController, BillingController, BookingController, AssistantController,
    ];
    for (const controller of controllers) {
      assert.ok(app.get(controller), `resolves ${controller.name}`);
    }
  } finally {
    await app.close();
  }
});
