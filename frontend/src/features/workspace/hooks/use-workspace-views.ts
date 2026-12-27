import { useState } from 'react';
import { useSearchParams } from 'react-router';
import { getOverview, localDate } from '../utils/overview';
import type { Records } from '../types/models';

const monthPattern = /^\d{4}-(0[1-9]|1[0-2])$/;
const datePattern = /^\d{4}-\d{2}-\d{2}$/;
const filterPattern = /^[0-3]$/;

/** Owns view controls and derives the calendar and property display data. */
export function useWorkspaceViews(records: Records) {
  const [searchParams, setSearchParams] = useSearchParams();
  const [property, setProperty] = useState({ name: '', address: '', notes: '' });
  const [propertyEdit, setPropertyEdit] = useState<string | null>(null);
  const [propertyFormOpen, setPropertyFormOpen] = useState(false);

  function updateParam(key: string, value: string | null) {
    setSearchParams(
      (current) => {
        const next = new URLSearchParams(current);
        if (value === null) next.delete(key);
        else next.set(key, value);
        return next;
      },
      { replace: true },
    );
  }

  const monthParam = searchParams.get('month');
  const month = monthParam && monthPattern.test(monthParam) ? monthParam : localDate().slice(0, 7);
  const setMonth = (value: string) => updateParam('month', value);

  const today = localDate();
  const year = today.slice(0, 4);
  const fromParam = searchParams.get('from');
  const toParam = searchParams.get('to');
  const reportFrom = fromParam && datePattern.test(fromParam) ? fromParam : year + '-01-01';
  const reportTo = toParam && datePattern.test(toParam) ? toParam : year + '-12-31';
  const setReportFrom = (value: string) => updateParam('from', value);
  const setReportTo = (value: string) => updateParam('to', value);

  const search = searchParams.get('q') ?? '';
  const setSearch = (value: string) => updateParam('q', value || null);

  const filterParam = searchParams.get('filter');
  const filter = filterParam && filterPattern.test(filterParam) ? Number(filterParam) : null;
  const setFilter = (value: number | null) => updateParam('filter', value === null ? null : String(value));

  const active = records.bookings.filter((booking) => !booking.canceled);
  const overview = getOverview(records.bookings, today);
  const monthStart = new Date(Number(month.slice(0, 4)), Number(month.slice(5)) - 1, 1);
  const days = new Date(monthStart.getFullYear(), monthStart.getMonth() + 1, 0).getDate();
  const name = (id: string) =>
    [...records.properties, ...records.archivedProperties].find((property) => property.id === id)
      ?.name ?? 'Apartment';
  return {
    property,
    setProperty,
    propertyEdit,
    setPropertyEdit,
    propertyFormOpen,
    setPropertyFormOpen,
    month,
    setMonth,
    reportFrom,
    setReportFrom,
    reportTo,
    setReportTo,
    search,
    setSearch,
    filter,
    setFilter,
    active,
    today,
    overview,
    monthStart,
    days,
    name,
  };
}
