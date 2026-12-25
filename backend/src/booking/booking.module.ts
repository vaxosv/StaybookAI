import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { AnalysisAccessService } from '../ai/analysis-access.service';
import { AssistantController } from './assistant.controller';
import { BookingController } from './booking.controller';
import { PostgresBookingStore } from './postgres-booking.store';
import { POSTGRES } from '../database/database-token';
import { Pool } from 'pg';
import { SessionOperations } from '../ai/session-operations';
import { UsageReconciler } from '../ai/usage-reconciler';
import { globalDailyLimit, globalMinuteLimit, ownerDailyLimit, subscriberDailyLimit, UsageStore } from '../ai/usage-store';
import { SharedModelClient } from '../ai/shared-model-client';
import { BOOKING_STORE } from './booking-token';
@Module({
  imports: [AuthModule],
  controllers: [BookingController, AssistantController],
  providers: [{ provide: BOOKING_STORE, useFactory: (pool: Pool) => new PostgresBookingStore(pool), inject: [POSTGRES] }, { provide: SessionOperations, useFactory: (pool: Pool) => new SessionOperations(pool), inject: [POSTGRES] }, { provide: UsageStore, useFactory: (pool: Pool) => new UsageStore(pool), inject: [POSTGRES] }, { provide: SharedModelClient, useFactory: (usage: UsageStore) => { const provider = process.env.AI_PROVIDER || 'openrouter'; return new SharedModelClient(usage, (provider === 'groq' ? process.env.GROQ_API_KEY : process.env.OPENROUTER_API_KEY) || '', process.env.SESSION_SECRET || '', { ownerDaily: ownerDailyLimit, subscriberDaily: subscriberDailyLimit, globalDaily: globalDailyLimit, globalMinute: globalMinuteLimit }, provider); }, inject: [UsageStore] }, UsageReconciler, AnalysisAccessService],
})
export class BookingModule {}
