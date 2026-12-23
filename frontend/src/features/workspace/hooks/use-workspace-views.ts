import { useState } from 'react';
import { getOverview, localDate } from '../utils/overview';
import type { Records } from '../types/models';

/** Owns local view controls and derives the calendar and property display data. */
export function useWorkspaceViews(records: Records) {
  const [property, setProperty] = useState({ name: '', address: '', notes: '' });
  const [propertyEdit, setPropertyEdit] = useState<string | null>(null);
  const [propertyFormOpen, setPropertyFormOpen] = useState(false);
  const [month, setMonth] = useState(() => localDate().slice(0, 7));
  const [reportFrom, setReportFrom] = useState(() => new Date().getFullYear() + '-01-01');
  const [reportTo, setReportTo] = useState(() => new Date().getFullYear() + '-12-31');
  const [search, setSearch] = useState('');
  const active = records.bookings.filter((booking) => !booking.canceled);
  const today = localDate();
  const overview = getOverview(records.bookings, today);
  const monthStart = new Date(Number(month.slice(0, 4)), Number(month.slice(5)) - 1, 1);
  const days = new Date(monthStart.getFullYear(), monthStart.getMonth() + 1, 0).getDate();
  const name = (id: string) =>
    records.properties.find((property) => property.id === id)?.name ?? 'Apartment';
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
    active,
    today,
    overview,
    monthStart,
    days,
    name,
  };
}
