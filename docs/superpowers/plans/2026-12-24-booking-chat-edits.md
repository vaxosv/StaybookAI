# Booking Chat Edits Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let the owner change any detail of a booking proposal through chat or inline editing before confirmation, while the assistant preserves known details and asks only for missing ones.

**Architecture:** The frontend keeps one pending `bookingDraft` and sends it as `draft` on each `/assistant` request. The backend validates it, shows it to the model as `pendingDraft`, and merges the model’s proposed reservation onto it before validation. Both incomplete drafts and complete reservation reviews render from that same draft and are editable inline or by follow-up chat.

**Tech Stack:** React 19 + TypeScript + Vite + Playwright (frontend); NestJS + Zod + Node test runner (backend).

**Spec:** `docs/superpowers/specs/2026-12-24-booking-chat-edits-design.md`

## Global Constraints

- Booking writes must continue through the existing owner-scoped `POST /api/booking/reservation` endpoint and `bookingInput` validation.
- Drafts are never saved server-side or in the database.
- Booking form limits remain unchanged: text fields max 500 chars, dates `YYYY-MM-DD`, price integer cents `>= 0` and `<= 10000000000`, checkout after check-in.
- Existing behavior is preserved: complete apartment selection can still jump straight to review; incomplete booking proposals show the picker; non-booking proposals remain read-only review cards.

## Review Focus

- Pending draft has an apartment — follow-up says only “change price to $150”: the apartment must stay selected.
- Pending draft has edited form values — follow-up chat message must send those edited values in `draft`, not stale server values.
- In-progress edit of an existing booking via chat — `existingBookingId` must survive follow-ups and confirmation must update that booking instead of creating a new one.
- Pending draft fields are filled — model omits a field in its next reservation object: the merge must retain the pending value rather than dropping it.
- User asks to switch apartments with multiple similar names (e.g. “Studio” and “Studio 2”) — the merge must null the apartment and ask, not silently keep the old one.

---

### Task 1: Backend draft-aware merge

**Files:**
- Modify: `backend/src/booking/booking-conversation.ts`
- Modify: `backend/src/booking/apartment-options.ts`
- Modify: `backend/src/booking/reservation-proposal.ts`
- Modify: `backend/src/booking/assistant-prompt.ts`
- Modify: `backend/src/booking/assistant.controller.ts`
- Test: `backend/test/reservation-proposal.test.ts`
- Test: `backend/test/apartment-options.test.ts`

**Interfaces:**
- Consumes: existing `reservationDraft` and `prepareReservation`.
- Produces:
  - `bookingConversation(draft: Draft | null, context: Context, text: string, today: string, showOptions = false, pendingDraft: Draft | null = null)`
  - `apartmentOptions(draft: Draft | null, records: Context, text: string, today: string, pendingDraft: Draft | null = null)`
  - `AssistantController.ask` accepts optional `draft: reservationDraft.nullable()` and passes it to both the model input (`pendingDraft`) and `validateProposal`.
  - Every `bookingDraft` returned to the frontend includes `existingBookingId` and `checkoutTime`.

- [ ] **Step 1: Write failing backend tests for draft preservation**

Add to `backend/test/reservation-proposal.test.ts`:

```ts
test('follow-up edits merge into the pending draft and preserve untouched fields', () => {
  const pending = { ...stay, propertyId: 'studio', guest: 'Alex', priceCents: 15000 };
  const context2 = { properties: [studio, { id: 'loft', name: 'Loft' }], bookings: [] };
  const update = { ...stay, propertyId: null, guest: '', priceCents: 20000 };
  const result = bookingConversation(update, context2, 'change price to 200', '2026-12-31', false, pending);
  assert.equal(result.action, 'reservation');
  assert.deepEqual(JSON.parse(result.data), {
    data: { ...pending, priceCents: 20000, propertyId: 'studio' },
  });
});

test('follow-up explicitly changing apartment still uses the ambiguity guard', () => {
  const pending = { ...stay, propertyId: 'studio' };
  const context2 = { properties: [studio, { id: 'studio2', name: 'Studio 2' }], bookings: [] };
  const result = bookingConversation(
    { ...stay, propertyId: 'studio2' },
    context2,
    'change to the studio',
    '2026-12-31',
    false,
    pending,
  );
  assert.ok('bookingDraft' in result);
  assert.equal(result.bookingDraft?.propertyId, '');
});

test('existing booking edits keep existingBookingId and checkoutTime in the draft', () => {
  const pending = { ...stay, existingBookingId: 'prior', propertyId: 'studio', guest: '', checkoutTime: '11:00 AM' };
  const result = bookingConversation(
    { ...stay, existingBookingId: 'prior', propertyId: 'studio', guest: 'Alex' },
    { ...context, bookings: [{ id: 'prior', canceled: 0 }] },
    'guest is Alex',
    '2026-12-31',
    false,
    pending,
  );
  assert.ok('bookingDraft' in result);
  assert.equal(result.bookingDraft?.existingBookingId, 'prior');
  assert.equal(result.bookingDraft?.guest, 'Alex');
});
```

- [ ] **Step 2: Run the backend test file and confirm the new tests fail**

Run: `npm --prefix backend test -- --test-name-pattern="follow-up|existing booking edits"`
Expected: FAIL because `bookingConversation` ignores `pendingDraft` and the draft omits the new fields.

- [ ] **Step 3: Implement the merge in `booking-conversation.ts`**

- Add `pendingDraft` as the sixth argument; keep its default `null` so existing callers work.
- Merge rules:
  - Start from `pendingDraft` when present.
  - Apply model `draft` values when non-empty/present; preserve pending values for empty strings and `null` price.
  - For `paymentStatus`, keep the pending status when the model returns the default `'unpaid'` and the message does not mention `unpaid`; otherwise apply the model value.
  - For `propertyId`, keep the pending property unless the model proposes a different one; if different, require its name to appear in the current message and reject shared-prefix ambiguity by setting `propertyId` to `''`.
  - Preserve `existingBookingId` from the pending draft unless the model explicitly provides one, and preserve `checkoutTime`.
  - Apply the existing text extraction (`guest will stay`, relative dates, `paidAmount`) only to fields still empty after the merge.
- Include `existingBookingId`, `checkoutTime`, and all merged fields in every returned `bookingDraft`.
- For existing-booking edits, merge before `prepareReservation` instead of early-returning on `draft.existingBookingId`.
- In `apartment-options.ts`, pass `pendingDraft` as the baseline into `bookingConversation` so an availability request keeps guest, dates, price, status, notes, and existing id while resetting only the apartment choice.

- [ ] **Step 4: Extend `assistant.controller.ts` and `assistant-prompt.ts`**

- Add `'abandon'` to the `answer` action enum.
- In `booking-conversation.ts`, export `isAbandonRequest(text: string): boolean` matching trimmed lowercase messages starting with or equal to `abandon`/`discard` followed by booking/reservation/draft/stay wording, `cancel draft`, or `never mind` / `nevermind` / `forget it` / `start over`; it must return false for saved-booking cancellation like `cancel Alex booking`.
- Add backend tests for `isAbandonRequest`: true for `abandon booking`, `discard this draft`, `never mind`, `start over`; false for `cancel Alex booking` and normal booking messages.
- In `validateProposal`, before booking/model action handling: when `pendingDraft` exists and `isAbandonRequest(text)` is true, return `{ action: 'abandon', message: 'Booking draft abandoned.', reservation: null, data: '' }`. Do not let an `'abandon'` action from the model take effect when no `pendingDraft` exists.
- Add prompt guidance: `"For action abandon return message 'Booking draft abandoned.', reservation null, empty data; only for discarding an unfinished draft, never to cancel a saved booking"`.
- Add `draft: reservationDraft.nullable().optional()` to the `ask` request schema and include it in the `input` sent to `model.request$` as `pendingDraft: input.draft ?? null`.
- Pass `input.draft ?? null` into `validateProposal` and from there into `bookingConversation` and `apartmentOptions`.
- Update `bookingAssistantPrompt` with:
  - `"pendingDraft contains details the owner already provided; preserve every pendingDraft field unless the owner asks to change it"`
  - `"Never ask again for a non-empty field in pendingDraft"`
  - `"For a follow-up change return the complete updated reservation object"`
  - `"For action abandon return message 'Booking draft abandoned.', reservation null, empty data; only for discarding an unfinished draft, never to cancel a saved booking"`

- [ ] **Step 5: Run backend tests and build**

Run: `npm --prefix backend test` and `npm --prefix backend run build`
Expected: all backend tests pass and TypeScript builds cleanly.

- [ ] **Step 6: Commit**

```bash
git add backend/src/booking backend/test
git commit -m "Merge pending booking drafts across assistant turns"
```

---

### Task 2: Frontend shared draft state and follow-up requests

**Files:**
- Modify: `frontend/src/features/workspace/types/models.ts`
- Modify: `frontend/src/features/workspace/hooks/use-assistant.ts`
- Test: `frontend/tests/booking.spec.ts`

**Interfaces:**
- Consumes: `Proposal`, `ChatBooking`, `request` from `services/client`.
- Produces from `useAssistant` (via `workspace`):
  - `bookingDraft: ChatBooking | null`
  - `setBookingDraft: React.Dispatch<React.SetStateAction<ChatBooking | null>>`
  - `updateBookingDraft(patch: Partial<ChatBooking>): void`
  - `discardBooking(): void`
  - `editingDraft: boolean`
  - `setEditingDraft(value: boolean): void`
  - `reviewStay(booking: ChatBooking): void`

- [ ] **Step 1: Write a failing frontend test for draft round-tripping**

Add to `frontend/tests/booking.spec.ts` a test that:
- Routes `/api/booking/assistant` to return `{ action: 'none', message: 'Complete the missing details below.', data: '', bookingDraft: { guest: 'Alex', contact: '', checkIn: '2027-04-12', checkOut: '2027-04-13', priceCents: null, paymentStatus: 'unpaid', notes: 'Checkout: 11:00 AM', propertyId: 'p1', existingBookingId: null, checkoutTime: '11:00 AM' } }` on the first call.
- Asserts the Guest input is visible with `Alex`, the picker is editable, and the chat composer is visible.
- Fills `Total price (USD)` with `150` and sends a follow-up chat message “she will pay $800”.
- Captures the second `/assistant` request body and asserts its `draft` has `propertyId: 'p1'`, `guest: 'Alex'`, `priceCents: 15000`, and `checkoutTime: '11:00 AM'`.
- Returns a second response with `{ action: 'reservation', message: 'Review this booking before saving it.', data: JSON.stringify({ data: { propertyId: 'p1', guest: 'Alex', contact: '', checkIn: '2027-04-12', checkOut: '2027-04-13', priceCents: 80000, paymentStatus: 'unpaid', notes: 'Checkout: 11:00 AM' } }), bookingDraft: { ...sameFields, priceCents: 80000 } }`.
- Asserts the confirmation box `ProposalDetails` shows `$800.00`, includes `Checkout: 11:00 AM`, does not show a repeated guest/date question, and the price field is no longer shown.
- Sends another follow-up “make the guest Alex Morgan” and asserts a third request contains `draft.priceCents === 80000`, then returns an updated reservation and asserts the confirmation box updates to `Alex Morgan`.

- [ ] **Step 2: Run the test to verify it fails**

Run: `npm --prefix frontend exec playwright test tests/booking.spec.ts -- --grep "follow-up"`
Expected: FAIL because no `draft` is sent and the composer is hidden.

- [ ] **Step 3: Extend `ChatBooking` in `types/models.ts`**

```ts
export type ChatBooking = Omit<Booking, 'id' | 'canceled' | 'priceCents'> & {
  existingBookingId?: string | null;
  checkoutTime?: string;
  priceCents: number | null;
};
```

- [ ] **Step 4: Update `useAssistant`**

- Add `'abandon'` to the `Proposal` action union in `types/models.ts`.
- Add `bookingDraft`, `setBookingDraft`, `updateBookingDraft`, `editingDraft`, and `discardBooking`.
- In `ask`, include `...(bookingDraft ? { draft: bookingDraft } : {})` in the `/assistant` body.
- On response:
  - If `result.action === 'abandon'`, append the assistant message to history, clear `proposal`, `bookingDraft`, and `editingDraft`, and return without showing a proposal card.
  - If `result.bookingDraft` exists, store it as `bookingDraft`.
  - If `result.action === 'reservation'`, parse `result.data.data` into a draft (preserving `existingBookingId` from `result.data.id` when present) and store it.
  - Keep the existing draft when an unrelated response arrives, but only render booking editing UI when the current proposal is booking-related.
  - When a response arrives while `editingDraft` is true, set `editingDraft` false so a completed follow-up shows the fresh confirmation box.
- `confirm` must return early for `action === 'abandon'` as well as `'none'`.
- Change `reviewStay` to accept the current draft, remove the synthetic history turns, and build a clean payload:
  - `{ data }` for new bookings with `existingBookingId` and `checkoutTime` stripped.
  - `{ id, data }` for existing bookings using `existingBookingId`.
  - Set `proposal` message to `'Review this booking before saving it.'` or `'Review these changes before saving them.'`.
- `confirm` clears both `proposal` and `bookingDraft` on success; `discardBooking` clears both without saving.
- Avoid clashing with `useBookingEditor`’s `draft` field already spread into `Workspace`; the assistant uses `bookingDraft`.

- [ ] **Step 5: Commit**

```bash
git add frontend/src/features/workspace/types/models.ts frontend/src/features/workspace/hooks/use-assistant.ts frontend/tests/booking.spec.ts
git commit -m "Send pending booking draft with assistant messages"
```

---

### Task 3: Editable draft picker and review edit flow

**Files:**
- Modify: `frontend/src/features/workspace/components/AssistantPanel/BookingPicker.tsx`
- Modify: `frontend/src/features/workspace/components/AssistantPanel/AssistantPanel.tsx`
- Modify: `frontend/src/features/workspace/components/AssistantPanel/AssistantPanel.module.css` (only if needed for layout)
- Test: `frontend/tests/booking.spec.ts`

**Interfaces:**
- Consumes: `workspace.bookingDraft`, `workspace.updateBookingDraft`, `workspace.reviewStay`, `workspace.editingDraft`, `workspace.setEditingDraft`, `workspace.discardBooking`.
- Produces: controlled `BookingPicker` with no local field state; review card with **Edit booking**.

- [ ] **Step 1: Write failing UI tests**

Add Playwright tests covering:
- The example flow: incomplete draft picker shows prefilled editable Guest, Check-in, Check-out, Total price, Payment status, Contact, and Notes with the chat composer visible; the user sends “she will pay $800” in chat; the UI replaces the picker with the confirmation box showing `$800.00` and all preserved details, without re-asking known fields.
- Incomplete draft picker: changing guest/price/status and clicking **Review booking** shows the updated values in `ProposalDetails`, and **Confirm change** posts the edited values.
- Complete reservation review shows an **Edit booking** button; clicking it opens the prefilled picker; editing price and dates and clicking **Review booking** updates the review; confirmation posts the new values.
- **Abandon booking** is visible in the draft picker, edit mode, and confirmation box: clicking it removes the picker/review, sends no `/reservation` request, leaves existing booking records unchanged, and the next assistant request omits `draft`.
- In-process chat abandon: while draft picker or confirmation box is open, sending “abandon booking” (mocked `/assistant` returns `{ action: 'abandon', message: 'Booking draft abandoned.', data: '', reservation: null }`) shows the assistant reply, removes the picker/review, sends no `/reservation` request, and the next assistant request omits `draft`.
- A complete review receiving a follow-up chat change (e.g. “change the guest to Alex Morgan”) updates the confirmation box in place while preserving price/dates/apartment.
- The chat composer is visible both while an incomplete draft and a complete review are shown.

- [ ] **Step 2: Run those tests and confirm they fail**

Run: `npm --prefix frontend exec playwright test tests/booking.spec.ts`
Expected: FAIL on missing Edit booking and missing editable fields/composer.

- [ ] **Step 3: Rewrite `BookingPicker` as a controlled form**

- Read `bookingDraft` and call `updateBookingDraft` instead of keeping mirrored `useState` copies.
- Always render prefilled inputs for Guest, Check-in, Check-out, Total price, Payment status, Contact, and Notes.
- Keep the existing apartment chooser (`Choose an apartment` list / name-or-number input / `{name} · Change`), availability summary, conflict message, and date validation.
- Keep auto-review when picking an apartment with a complete draft, but preserve existing test behavior for `tap`/`first one`/typed choices.
- Render **Review booking** only when `complete` and a valid available apartment is selected; call `reviewStay(bookingDraft)`.
- Replace **Discard draft** with `discardBooking()`.

- [ ] **Step 4: Update `AssistantPanel`**

- Always render the composer when the booking UI is visible (remove the `!proposal?.bookingDraft` gate). Keep the composer hidden only if another flow requires it; a visible composer during drafts is required.
- Show `BookingPicker` when:
  - `proposal?.bookingDraft` exists and `proposal.action === 'none'`, or
  - `proposal?.action === 'reservation'` and `editingDraft` is true (prefilled from `bookingDraft`).
- On reservation review (`proposal.action === 'reservation'` and not editing), render `ProposalDetails` with **Confirm change**, **Edit booking** (sets `editingDraft` true), and **Discard** (`discardBooking`).
- Non-reservation proposals keep the existing Confirm/Discard card without Edit.
- Ensure live draft response changes update the picker or review because the draft is controlled.

- [ ] **Step 5: Run frontend verification**

Run: `npm --prefix frontend run build`, `npm --prefix frontend run lint`, and `npm --prefix frontend exec playwright test tests/booking.spec.ts tests/navigation-redesign.spec.ts tests/workspace-state.spec.ts`
Expected: build passes, lint clean, all tests pass.

- [ ] **Step 6: Commit**

```bash
git add frontend/src/features/workspace/components/AssistantPanel frontend/tests/booking.spec.ts
git commit -m "Allow editing booking drafts before confirmation"
```

---

### Task 4: End-to-end verification and cleanup

- [ ] **Step 1: Run the complete test suites**

Run: `npm --prefix backend test && npm --prefix backend run build && npm --prefix frontend run build && npm --prefix frontend run lint && npm --prefix frontend exec playwright test`
Expected: all backend tests, frontend tests, lint, and builds pass.

- [ ] **Step 2: Manually verify the two review-focus flows with Playwright mocks**

- Follow-up chat change from a draft that already has a selected apartment preserves that apartment and does not ask for it again.
- Edit an existing booking draft, follow up with a chat change, then confirm: the `/reservation` payload contains the original booking `id` plus edited values.

- [ ] **Step 3: Commit any test fixes and report results**

```bash
git add -A
git commit -m "Verify booking draft editing end to end"
```
