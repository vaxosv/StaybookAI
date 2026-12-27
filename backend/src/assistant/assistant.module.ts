import { Module } from '@nestjs/common';
import { SessionModule } from '../auth/session.module';
import { BookingModule } from '../booking/booking.module';
import { AnalysisAccessService } from './analysis/analysis-access.service';
import { SessionOperations } from './analysis/session-operations';
import { AiConfigService } from './assistant.config';
import { AssistantController } from './assistant.controller';
import { AssistantService } from './assistant.service';
import { SharedModelClient } from './model/shared-model-client';
import { TracingShutdown } from './model/tracing';
import { UsageStore } from './usage/usage-store';

@Module({
  imports: [SessionModule, BookingModule],
  controllers: [AssistantController],
  providers: [
    AssistantService,
    AnalysisAccessService,
    SessionOperations,
    UsageStore,
    AiConfigService,
    TracingShutdown,
    {
      provide: SharedModelClient,
      useFactory: (usage: UsageStore, config: AiConfigService) =>
        new SharedModelClient(usage, config.groqApiKey, config.userSalt, config.limits),
      inject: [UsageStore, AiConfigService],
    },
  ],
})
export class AssistantModule {}
