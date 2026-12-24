# Booking Chat Editing Design

## Intent

While chatting with the assistant, the owner can change any detail of a proposed booking before confirming it. The assistant must not re-ask for details already present in the conversation or the pending draft.

## Goals

- One live booking draft per assistant conversation, preserved across chat turns.
- Before confirmation, the owner can edit guest, contact, apartment, check-in, check-out, total price, payment status, and notes.
- Editing works two ways against that same draft:
  - Follow-up chat messages, e.g. “change price to $150” or “guest is Alex Morgan”.
  - Inline fields in the draft picker and an **Edit booking** action on the review card.
- The chat composer stays available while a draft or reservation review is open.
- The owner can abandon the booking at any point before confirming (draft picker, edit mode, or confirmation box). Abandoning clears the pending draft and proposal locally, sends no write request, leaves any existing booking untouched, and the next chat message starts fresh without the abandoned draft.
- The owner can also abandon from chat while the booking is in process, e.g. “abandon booking”, “discard draft”, “never mind”, or “start over”. The assistant replies that the draft was abandoned and drops it; existing saved-booking cancellation keeps using the existing cancel action.
- The backend merges follow-up changes into the pending draft, preserves every unchanged field, and asks only for genuinely missing or ambiguous details.
- Confirmed bookings still go through the existing owner-scoped `POST /api/booking/reservation` endpoint.

## Non-goals

- No persistence of drafts on the server or in the database.
- No automatic payment recording; payment status stays manual as today.
- No new booking write paths and no changes to validation rules in `bookingInput`.

## Current behavior found in code

- `AssistantPanel.tsx` hides the chat composer whenever `proposal.bookingDraft` exists, so the owner cannot chat to adjust an incomplete draft.
- `BookingPicker.tsx` holds local state initialized once from the draft, hides known fields (`guest`, `priceCents`, and sometimes `checkIn`), and does not expose status, contact, or notes.
- Complete proposals render read-only `ProposalDetails` with only Confirm / Discard; there is no edit action.
- `use-assistant.ts` sends only `message`, `history`, and `today` to `/assistant`. Structured edits made in the picker never reach the backend. `reviewStay` injects synthetic history turns (`name(propertyId)` and “Review this booking before saving it.”) that contain none of the actual values.
- `assistant.controller.ts` passes only the model’s fresh `reservation` object into `validateProposal` / `bookingConversation`. With no pending draft, follow-up messages rebuild from scratch, can lose the selected apartment (when multiple exist and the latest message does not name it), and may trigger repeated questions.
- `bookingDraft` responses omit `existingBookingId` and `checkoutTime`, so an in-progress edit of an existing booking cannot round-trip safely.

## Approaches considered

1. **Chat-only patches.** The model reads the pending draft and returns an updated reservation. Minimal UI work, but the owner cannot directly correct fields in the card and model mistakes are hard to correct precisely.
2. **Inline form only.** Make the existing picker and review form fully editable. Predictable, but “change the price to $150” in chat still rebuilds and can repeat questions.
3. **Shared draft with both chat and inline editing (chosen).** Keep one pending draft in frontend state, send it with every assistant message, merge server-side, and let the picker/review edit that same draft.

## Decided behavior

- The assistant request accepts an optional validated `draft` (the pending reservation draft) and includes it in the model input as `pendingDraft`. The prompt tells the model these values are already known and must be preserved unless the owner asks to change them.
- Backend merge baseline is the pending draft. Model-proposed values update it; empty/missing fields fall back to the pending draft. The selected apartment is preserved unless the latest message explicitly asks for a different apartment, reusing the existing ambiguity check. `existingBookingId` and `checkoutTime` survive the round trip.
- Incomplete drafts return an updated `bookingDraft`; complete drafts return the reservation proposal. Both retain the draft for editing.
- In the UI, the picker is controlled by the shared draft, shows all booking fields prefilled and editable, and no longer injects fake conversation turns. The review card gains **Edit booking**, which reopens the same picker prefilled from the draft.
- The UI shows **Abandon booking** in the picker, edit mode, and booking confirmation card; it calls `discardBooking()`, clearing both `proposal` and `bookingDraft` with no API request. The label remains **Discard** for non-booking proposals.
- Backend chat abandon: when a `draft` is present and the message matches an abandon phrase (`abandon`/`discard` + booking/reservation/draft, `cancel draft`, `never mind`, `forget it`, `start over`), `/assistant` returns `action: 'abandon'`, message `Booking draft abandoned.`, `reservation: null`, `data: ''`, before calling the model. The frontend appends that message, clears proposal/draft/editing state, and shows no confirmation card. With no pending draft, or for phrases like “cancel Alex’s booking”, existing normal and cancel handling is unchanged.
- Confirmation sends a clean `{ data }` or `{ id, data }` payload through the existing endpoint, never internal draft-only fields.

## Example flow

1. Owner writes in chat: “Guest Alex will come at 11 AM today.”
2. The assistant asks only for missing details (for example, the total price) via the inline draft form; the chat composer remains available.
3. The owner says in chat: “She will pay $800.”
4. The backend merges the new price into the existing draft and returns a complete reservation proposal. The UI replaces the picker with the confirmation box showing the guest, dates, apartment, and $800 total — without asking again for the guest, apartment, date, or 11 AM note.
5. Before confirming, the owner can either:
   - Type another chat change (for example “make it 3 nights”); the assistant updates the draft and shows a new confirmation box.
   - Click **Edit booking** and adjust fields inline; clicking **Review booking** shows the updated confirmation box again.
   - Click **Abandon booking** (or type “abandon booking” in chat) to throw the draft away; no booking is created or modified and the next chat starts fresh.
6. Only **Confirm change** writes the booking.
