import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { AiModule } from '../ai/ai.module';
import { AnalysisAccessService } from '../ai/analysis-access.service';
import { AssistantController } from './assistant.controller';
import { BookingController } from './booking.controller';
import { BookingStore } from './booking.store';
@Module({
  imports: [AuthModule, AiModule],
  controllers: [BookingController, AssistantController],
  providers: [BookingStore, AnalysisAccessService],
})
export class BookingModule {}
