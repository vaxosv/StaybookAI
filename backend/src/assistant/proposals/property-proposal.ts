import { z } from 'zod';
import { propertyEditInput, propertyInput } from '../../booking/booking.schemas';

export const propertyProposal = z.object({
  existingPropertyId: z.string().nullable(),
  name: z.string(),
  address: z.string(),
  notes: z.string(),
});

export const propertyDraft = propertyProposal.extend({
  operation: z.enum(['create', 'edit', 'archive']),
});

export type PropertyProposal = z.infer<typeof propertyProposal>;
export type PropertyDraft = z.infer<typeof propertyDraft>;
export type PropertyOperation = PropertyDraft['operation'];

type PropertyFields = { name: string; address: string; notes: string };
type PropertyRecordInput = PropertyFields & { id: string };
type NormalizedProperty = PropertyFields & { id: string };

export interface PropertyContext {
  properties: PropertyRecordInput[];
  archivedProperties?: PropertyRecordInput[];
  bookings?: { propertyId?: string; canceled: number }[];
}

type PropertyChoices = {
  field: 'propertyId';
  options: { label: string; value: string }[];
};

const clean = (value: string | null | undefined) => (value ?? '').trim();

function fieldsOf(value: PropertyProposal | PropertyDraft | null | undefined): PropertyFields {
  return {
    name: clean(value?.name),
    address: clean(value?.address),
    notes: clean(value?.notes),
  };
}

function makeDraft(
  operation: PropertyOperation,
  existingPropertyId: string | null,
  fields: PropertyFields,
): PropertyDraft {
  return {
    operation,
    existingPropertyId,
    name: clean(fields.name),
    address: clean(fields.address),
    notes: clean(fields.notes),
  };
}

function activeRecords(context: PropertyContext): NormalizedProperty[] {
  return context.properties.map((property) => ({
    id: property.id,
    name: property.name,
    address: property.address ?? '',
    notes: property.notes ?? '',
  }));
}

function recordFields(record: NormalizedProperty): PropertyFields {
  return { name: record.name, address: record.address, notes: record.notes };
}

function emptyFields(): PropertyFields {
  return { name: '', address: '', notes: '' };
}

function sameFields(left: PropertyFields, right: PropertyFields) {
  return (
    left.name === right.name &&
    left.address === right.address &&
    left.notes === right.notes
  );
}

function mergeOnto(record: NormalizedProperty, changes: PropertyFields): PropertyFields {
  const base = recordFields(record);
  return {
    name: clean(changes.name) || base.name,
    address: clean(changes.address) || base.address,
    notes: clean(changes.notes) || base.notes,
  };
}

function activeChoices(properties: NormalizedProperty[]): PropertyChoices | undefined {
  if (!properties.length) return undefined;
  return {
    field: 'propertyId',
    options: properties.map((property) => ({ label: property.name, value: property.id })),
  };
}

function question(
  message: string,
  propertyDraftValue: PropertyDraft,
  choices?: PropertyChoices,
) {
  return {
    action: 'none' as const,
    message,
    data: '',
    propertyDraft: propertyDraftValue,
    ...(choices ? { choices } : {}),
  };
}

function proposal(
  action: 'property' | 'property-edit' | 'property-archive',
  message: string,
  payload: unknown,
  propertyDraftValue: PropertyDraft,
) {
  return {
    action,
    message,
    data: JSON.stringify(payload),
    propertyDraft: propertyDraftValue,
  };
}

function createFlow(
  model: PropertyProposal | null,
  pendingDraft: PropertyDraft | null,
) {
  const prior = pendingDraft?.operation === 'create' ? pendingDraft : null;
  const modelFields = fieldsOf(model);
  const priorFields = fieldsOf(prior);
  const fields = {
    name: modelFields.name || priorFields.name,
    address: modelFields.address || priorFields.address,
    notes: modelFields.notes || priorFields.notes,
  };
  const draft = makeDraft('create', null, fields);
  if (!draft.name) return question('What should I name the apartment?', draft);
  const parsed = propertyInput.safeParse(draft);
  if (!parsed.success)
    return question('Could you shorten the apartment details to 500 characters?', draft);
  return proposal(
    'property',
    'Review this apartment before adding it.',
    parsed.data,
    makeDraft('create', null, parsed.data),
  );
}

function editOutcome(record: NormalizedProperty, fields: PropertyFields) {
  const requested = {
    name: clean(fields.name) || record.name,
    address: clean(fields.address),
    notes: clean(fields.notes),
  };
  const parsed = propertyEditInput.safeParse({ id: record.id, data: requested });
  const draft = makeDraft(
    'edit',
    record.id,
    parsed.success ? parsed.data.data : requested,
  );
  if (!parsed.success)
    return question('Could you shorten the apartment details to 500 characters?', draft);
  if (sameFields(parsed.data.data, recordFields(record)))
    return question(`What should I change about ${record.name}?`, draft);
  return proposal(
    'property-edit',
    'Review these apartment changes before saving them.',
    parsed.data,
    draft,
  );
}

function editFlow(
  model: PropertyProposal | null,
  context: PropertyContext,
  pendingDraft: PropertyDraft | null,
) {
  const active = activeRecords(context);
  const modelTargetId = clean(model?.existingPropertyId);
  const pendingTargetId =
    pendingDraft && pendingDraft.operation !== 'create'
      ? clean(pendingDraft.existingPropertyId)
      : '';
  const modelTarget = modelTargetId
    ? active.find((property) => property.id === modelTargetId)
    : undefined;
  const fallbackTarget = pendingTargetId
    ? active.find((property) => property.id === pendingTargetId)
    : undefined;
  const record = modelTarget ?? fallbackTarget;
  const pendingChanges =
    pendingDraft && (pendingDraft.operation === 'edit' || pendingDraft.operation === 'archive')
      ? pendingDraft
      : null;
  const invalidModelTarget = Boolean(modelTargetId) && !modelTarget;
  const invalidPendingTarget = Boolean(pendingTargetId) && !fallbackTarget;
  const modelFields = invalidModelTarget ? emptyFields() : fieldsOf(model);
  const pendingFields = invalidPendingTarget ? emptyFields() : fieldsOf(pendingChanges);
  const requestedChanges: PropertyFields = {
    name: modelFields.name || pendingFields.name,
    address: modelFields.address || pendingFields.address,
    notes: modelFields.notes || pendingFields.notes,
  };
  const explicitTargetSupplied = Boolean(modelTargetId || pendingTargetId);

  if (!record) {
    if (active.length === 1 && !explicitTargetSupplied)
      return editOutcome(active[0], mergeOnto(active[0], requestedChanges));
    const draft = makeDraft('edit', null, requestedChanges);
    if (!active.length) return question('There are no apartments to edit.', draft);
    return question('Which apartment should I edit?', draft, activeChoices(active));
  }

  const modelHasFields = Boolean(modelFields.name || modelFields.address || modelFields.notes);
  const fields =
    modelTarget && modelHasFields
      ? {
          name: modelFields.name || record.name,
          address: modelFields.address,
          notes: modelFields.notes,
        }
      : mergeOnto(record, requestedChanges);
  return editOutcome(record, fields);
}

function archiveProposal(record: NormalizedProperty, context: PropertyContext) {
  const count = (context.bookings ?? []).filter(
    (booking) => !booking.canceled && booking.propertyId === record.id,
  ).length;
  const message =
    count > 0
      ? `Removing ${record.name} archives it. ${count} non-canceled ${count === 1 ? 'booking' : 'bookings'} will keep this apartment name.`
      : `Review before removing ${record.name}.`;
  return proposal(
    'property-archive',
    message,
    { id: record.id },
    makeDraft('archive', record.id, recordFields(record)),
  );
}

function archiveFlow(
  model: PropertyProposal | null,
  context: PropertyContext,
  pendingDraft: PropertyDraft | null,
) {
  const active = activeRecords(context);
  const modelTargetId = clean(model?.existingPropertyId);
  const pendingTargetId =
    pendingDraft && pendingDraft.operation !== 'create'
      ? clean(pendingDraft.existingPropertyId)
      : '';
  const record =
    active.find((property) => property.id === modelTargetId) ??
    active.find((property) => property.id === pendingTargetId);
  if (record) return archiveProposal(record, context);
  const explicitTargetSupplied = Boolean(modelTargetId || pendingTargetId);
  if (active.length === 1 && !explicitTargetSupplied) return archiveProposal(active[0], context);
  const draft = makeDraft('archive', null, { name: '', address: '', notes: '' });
  if (!active.length) return question('There are no apartments to remove.', draft);
  return question('Which apartment should I remove?', draft, activeChoices(active));
}

export function propertyConversation(
  action: 'property' | 'property-edit' | 'property-archive',
  model: PropertyProposal | null,
  context: PropertyContext,
  pendingDraft: PropertyDraft | null = null,
) {
  if (action === 'property') return createFlow(model, pendingDraft);
  if (action === 'property-edit') return editFlow(model, context, pendingDraft);
  return archiveFlow(model, context, pendingDraft);
}

export function propertySelection(
  draft: PropertyDraft,
  selection: { field: 'propertyId'; value: string },
  context: PropertyContext,
) {
  const active = activeRecords(context);
  const record = active.find((property) => property.id === selection.value);
  if (!record) {
    const message =
      draft.operation === 'archive'
        ? 'That apartment is no longer available. Which apartment should I remove?'
        : 'That apartment is no longer available. Which apartment should I edit?';
    const nextFields = draft.existingPropertyId ? emptyFields() : fieldsOf(draft);
    const next = makeDraft(draft.operation, null, nextFields);
    if (!active.length)
      return question(
        draft.operation === 'archive'
          ? 'There are no apartments to remove.'
          : 'There are no apartments to edit.',
        next,
      );
    return question(message, next, activeChoices(active));
  }
  if (draft.operation === 'archive') return archiveProposal(record, context);
  const draftTargetMismatch =
    Boolean(draft.existingPropertyId) && draft.existingPropertyId !== selection.value;
  const changes = draftTargetMismatch ? emptyFields() : fieldsOf(draft);
  return editOutcome(record, mergeOnto(record, changes));
}
