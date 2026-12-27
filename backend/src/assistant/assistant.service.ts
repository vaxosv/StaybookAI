import { Injectable } from '@nestjs/common';
import { concatMap, from, map, Observable, of } from 'rxjs';
import type { Session as StaybookSession } from '../auth/session.types';
import { PostgresBookingStore } from '../booking/postgres-booking.store';
import { AnalysisAccessService } from './analysis/analysis-access.service';
import { AiConfigService } from './assistant.config';
import type { AssistantRequest } from './assistant.schemas';
import { responseFormat } from './model/model-request';
import { bookingAssistantPrompt } from './proposals/assistant-prompt';
import { answer } from './proposals/assistant-response.schema';
import { bookingSelection } from './proposals/booking-conversation';
import { propertySelection } from './proposals/property-proposal';
import { validateProposal } from './proposals/validate-proposal';
import { UsageStore } from './usage/usage-store';

@Injectable()
export class AssistantService {
  constructor(
    private readonly access: AnalysisAccessService,
    private readonly usage: UsageStore,
    private readonly store: PostgresBookingStore,
    private readonly config: AiConfigService,
  ) {}

  async currentUsage(userId: string) {
    const unlimited = await this.usage.isSuperuser(userId);
    const subscribed = !unlimited && (await this.usage.isSubscribed(userId));
    return {
      used: await this.usage.current(userId),
      limit: unlimited
        ? null
        : subscribed
          ? this.config.subscriberDailyLimit
          : this.config.ownerDailyLimit,
      resets: 'UTC',
    };
  }

  ask(
    session: StaybookSession,
    input: AssistantRequest,
    idempotencyKey: string,
    signal: AbortSignal,
  ): Observable<unknown> {
    const today = input.today ?? new Date().toISOString().slice(0, 10);
    return this.access.run$({ session, idempotencyKey, signal }, (model) => {
      return from(this.store.list(session.user.id)).pipe(concatMap((records) => {
        if (input.selection) {
          if (input.propertyDraft && input.propertyDraft.operation !== 'create')
            return of(propertySelection(input.propertyDraft, input.selection, records));
          return of(bookingSelection(
            input.draft ?? null,
            input.selection,
            records,
          ));
        }
        return model
          .request$({
            prompt: bookingAssistantPrompt,
            input: {
              message: input.message,
              history: input.history,
              today,
              records,
              pendingDraft: input.draft ?? null,
              pendingPropertyDraft: input.propertyDraft ?? null,
            },
            format: responseFormat('booking_assistant', answer),
            maxTokens: 1200,
          })
          .pipe(map((value) => validateProposal(
            answer.parse(value),
            records,
            input.draft ?? null,
            input.propertyDraft ?? null,
          )));
      }));
    });
  }
}
