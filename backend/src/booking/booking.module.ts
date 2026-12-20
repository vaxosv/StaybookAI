import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { AiModule } from '../ai/ai.module';
import { AnalysisAccessService } from '../ai/analysis-access.service';
import { AssistantController } from './assistant.controller';
import { BookingController } from './booking.controller';
import { PostgresBookingStore } from './postgres-booking.store';
import { POSTGRES } from '../database/database-token';
import { Pool } from 'pg';
import { SessionOperations } from '../ai/session-operations';
import { BOOKING_STORE } from './booking-token';
@Module({
  imports: [AuthModule, AiModule],
  controllers: [BookingController, AssistantController],
  providers: [{ provide: BOOKING_STORE, useFactory: (pool: Pool) => new PostgresBookingStore(pool), inject: [POSTGRES] }, { provide: SessionOperations, useFactory: (pool: Pool) => new SessionOperations(pool), inject: [POSTGRES] }, AnalysisAccessService],
})
export class BookingModule {}
