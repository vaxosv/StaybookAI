import { BadRequestException, Body, Controller, Get, Headers, HttpCode, Inject, Post, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import { concatMap, from, map, of } from 'rxjs';
import { z } from 'zod';
import { responseFormat } from '../ai/model-request';
import { AnalysisAccessService } from '../ai/analysis-access.service';
import { ownerDailyLimit, UsageStore } from '../ai/usage-store';
import { SessionService } from '../auth/session.service';
import { withClientDisconnect$ } from '../http/client-request';
import { SchemaPipe } from '../http/schema.pipe';
import { BOOKING_STORE } from './booking-token';
import { apartmentOptions, optionContext } from './apartment-options';
import { bookingAssistantPrompt } from './assistant-prompt';
import { bookingConversation, bookingSelection, friendlyMessage, isAbandonRequest } from './booking-conversation';
import { reservationDraft } from './reservation-proposal';
import { expenseInput, propertyInput } from './booking-input';
import type { PostgresBookingStore } from './postgres-booking.store';

const answer = z.object({
  message: z.string(),
  action: z.enum([
    'none',
    'availability',
    'property',
    'property-edit',
    'reservation',
    'cancel',
    'expense',
    'expense-edit',
    'payment',
    'abandon',
  ]),
  reservation: reservationDraft.nullable(),
  data: z.string(),
});
@Controller('booking')
export class AssistantController {
  constructor(
    private readonly sessions: SessionService,
    private readonly access: AnalysisAccessService,
    private readonly usage: UsageStore,
    @Inject(BOOKING_STORE) private readonly store: PostgresBookingStore,
  ) {}
  @Get('assistant/usage')
  async currentUsage(@Req() req: Request) {
    const session = this.sessions.require(req);
    return { used: await this.usage.current(session.user.id), limit: ownerDailyLimit, resets: 'UTC' };
  }
  @Post('assistant')
  @HttpCode(200)
  ask(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
    @Headers('x-staybook-request') requestId: string | undefined,
    @Headers('x-staybook-session') marker: string | undefined,
    @Body(
      new SchemaPipe(
        z.object({
          message: z.string().trim().min(1).max(4000),
          today: z.iso.date().optional(),
          history: z
            .array(z.object({ role: z.enum(['user', 'assistant']), text: z.string().max(4000) }))
            .max(12)
            .default([]),
          draft: reservationDraft.nullable().optional(),
          selection: z
            .object({
              field: z.literal('propertyId'),
              value: z.string().min(1).max(100),
            })
            .optional(),
        }),
      ),
    )
    input: {
      message: string;
      today?: string;
      history: { role: 'user' | 'assistant'; text: string }[];
      draft?: z.infer<typeof reservationDraft> | null;
      selection?: { field: 'propertyId'; value: string };
    },
  ) {
    const session = this.sessions.require(req);
    if (!marker || marker !== session.sessionMarker) throw new BadRequestException('Your session changed. Reload before sending.');
    const parsedId = z.uuid().safeParse(requestId);
    if (!parsedId.success) throw new BadRequestException('A valid request ID is required.');
    const idempotencyKey = parsedId.data;
    const today = input.today ?? new Date().toISOString().slice(0, 10);
    return withClientDisconnect$(res, (signal) =>
      this.access.run$({ session, idempotencyKey, signal }, (model) => {
        return from(this.store.list(session.user.id)).pipe(concatMap((records) => {
          if (input.selection)
            return of(bookingSelection(
              input.draft ?? null,
              input.selection,
              records,
              input.message,
              today,
            ));
          return model
            .request$({
              prompt: bookingAssistantPrompt,
              input: {
                message: input.message,
                history: input.history,
                today,
                records,
                pendingDraft: input.draft ?? null,
              },
              format: responseFormat('booking_assistant', answer),
              maxTokens: 1200,
            })
            .pipe(map((value) => validateProposal(
              answer.parse(value),
              records,
              input.message,
              input.history,
              today,
              input.draft ?? null,
            )));
        }));
      }),
    );
  }
}

// Refuse malformed model actions before they reach the review screen. The normal
// owner-scoped write endpoints still validate ownership and conflicts on confirmation.
function validateProposal(
  { reservation, ...result }: z.infer<typeof answer>,
  records: Awaited<ReturnType<PostgresBookingStore['list']>>,
  text: string, history: { role: 'user' | 'assistant'; text: string }[], today: string,
  pendingDraft: z.infer<typeof reservationDraft> | null = null,
) {
  if (pendingDraft && isAbandonRequest(text))
    return { action: 'abandon' as const, message: 'Booking draft abandoned.', reservation: null, data: '' };
  if (result.action === 'abandon') {
    if (!pendingDraft)
      return { action: 'none' as const, message: 'There is no booking draft to abandon.', data: '' };
    return { action: 'abandon' as const, message: 'Booking draft abandoned.', reservation: null, data: '' };
  }
  const context = optionContext(text, history);
  if (result.action === 'availability' ||
    (result.action === 'none' && (context || /which (?:apartment|property)|choose (?:an|a) (?:apartment|property)/i.test(result.message)))) {
    return apartmentOptions(reservation, records, context ?? text, today, pendingDraft);
  }
  const bookingRequest = /^(?!who\b)[\p{L}’' -]{1,60}\s+will stay\b|\b(?:add|create|make) (?:a |an |new )?(?:booking|reservation)\b/iu.test(text);
  if (result.action === 'reservation' || (result.action === 'none' && (reservation || bookingRequest)))
    return bookingConversation(reservation, records, text, today, false, pendingDraft);
  result.message = friendlyMessage(result.message, records);
  if (result.action === 'none') return { ...result, data: '' };
  const schemas = {
    property: propertyInput,
    'property-edit': z.object({ id: z.string().min(1), data: propertyInput }),
    cancel: z.object({ id: z.string().min(1) }),
    expense: expenseInput,
    'expense-edit': z.object({ id: z.string().min(1), data: expenseInput }),
    payment: z.object({ bookingId: z.string().min(1), date: z.iso.date(), amountCents: z.number().int().positive().max(10000000000) }),
  };
  try {
    const parsed = schemas[result.action].safeParse(JSON.parse(result.data));
    if (parsed.success) return { ...result, data: JSON.stringify(parsed.data) };
  } catch { /* Ask for a new proposal below. */ }
  return { message: 'I could not prepare a complete change. Please check the details and ask again.', action: 'none', data: '' };
}
