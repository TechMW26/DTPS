'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { CalendarClock, ChevronRight, HeartHandshake, Sparkles, Users } from 'lucide-react';
import DashboardLayout from '@/components/layout/DashboardLayout';
import { StatusChip, fmtDate, fmtDateTime } from '@/components/rm/rm-ui';
import { fetchRmClients, type RmClientRow } from '@/components/rm/rm-clients';
import { ApptStatus, fetchRmAppointments, istDay, type RmAppointment } from '@/components/rm/rm-appointments';

const CARDS = [
  { key: '', label: 'Total clients', cls: 'text-gray-900' },
  { key: 'active', label: 'Active', cls: 'text-emerald-600' },
  { key: 'lead', label: 'Lead', cls: 'text-pink-600' },
  { key: 'inactive', label: 'Expired', cls: 'text-rose-600' },
  { key: 'hold', label: 'On hold', cls: 'text-violet-600' },
];
const daysLeft = (end?: string | null) => (end ? Math.ceil((new Date(end).getTime() - Date.now()) / 86400000) : null);

/** RM dashboard: numbers and today's schedule for the clients assigned to this RM. View only. */
export default function RmDashboardPage() {
  const [clients, setClients] = useState<RmClientRow[] | null>(null);
  const [appts, setAppts] = useState<RmAppointment[] | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    fetchRmClients(controller.signal).then(setClients).catch((e) => { if (!controller.signal.aborted) { setClients([]); setError(e.message); } });
    fetchRmAppointments(controller.signal).then(setAppts).catch((e) => { if (!controller.signal.aborted) { setAppts([]); setError(e.message); } });
    return () => controller.abort();
  }, []);

  const counts = useMemo(() => {
    const c: Record<string, number> = { '': (clients || []).length };
    for (const row of clients || []) c[row.status] = (c[row.status] || 0) + 1;
    return c;
  }, [clients]);
  const ending = (clients || []).filter((c) => c.status === 'active' && (daysLeft(c.plan?.end) ?? 99) <= 7).sort((a, b) => String(a.plan?.end).localeCompare(String(b.plan?.end)));
  const today = istDay(new Date());
  const todays = (appts || []).filter((a) => istDay(a.scheduledAt) === today);
  const weekAhead = (appts || []).filter((a) => { const t = new Date(a.scheduledAt).getTime(); return t >= Date.now() && t < Date.now() + 7 * 86400000; }).length;
  const recent = [...(clients || [])].sort((a, b) => String(b.rmAssignedAt || b.enrolledAt).localeCompare(String(a.rmAssignedAt || a.enrolledAt))).slice(0, 5);

  return (
    <DashboardLayout>
      <div className="mx-auto max-w-6xl space-y-5 p-4 md:p-6">
        <div className="relative overflow-hidden rounded-3xl bg-linear-to-br from-pink-500 via-rose-400 to-orange-300 p-6 text-white shadow-lg">
          <HeartHandshake className="absolute -right-3 -top-3 h-28 w-28 opacity-15" />
          <p className="flex items-center gap-2 text-sm text-white/85"><Sparkles className="h-4 w-4" /> RM panel</p>
          <h1 className="mt-1 text-2xl font-bold md:text-3xl">Dashboard</h1>
          <p className="mt-1 text-sm text-white/85">Your clients at a glance. View only.</p>
        </div>

        {error && <p role="alert" className="rounded-2xl bg-red-50 p-4 text-sm text-red-700">{error}</p>}

        <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
          {CARDS.map((c) => (
            <Link key={c.key || 'all'} href="/rm/clients" className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-gray-100 hover:ring-rose-200">
              <p className="text-xs text-gray-500">{c.label}</p>
              <p className={`mt-1 text-2xl font-bold ${c.cls}`}>{clients === null ? '-' : counts[c.key] || 0}</p>
            </Link>
          ))}
        </div>

        <div className="grid gap-5 lg:grid-cols-2">
          <section className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-gray-100">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="flex items-center gap-2 font-semibold text-gray-900"><CalendarClock className="h-4 w-4 text-rose-500" /> Today&rsquo;s appointments</h2>
              <Link href="/rm/appointments" className="text-sm text-rose-600 hover:underline">{weekAhead} in the next 7 days</Link>
            </div>
            {appts === null ? <p className="text-sm text-gray-500">Loading...</p> : todays.length === 0 ? <p className="text-sm text-gray-500">No appointments today.</p> : (
              <ul className="divide-y">
                {todays.map((a) => (
                  <li key={a._id} className="flex items-center gap-3 py-2">
                    <span className="w-36 shrink-0 text-sm text-gray-700">{fmtDateTime(a.scheduledAt)}</span>
                    <Link href={`/rm/clients/${a.client._id}`} className="min-w-0 flex-1 truncate text-sm font-medium text-gray-900 hover:text-rose-600">{a.client.name}</Link>
                    <ApptStatus status={a.status} />
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-gray-100">
            <h2 className="mb-3 font-semibold text-gray-900">Plans ending in 7 days</h2>
            {clients === null ? <p className="text-sm text-gray-500">Loading...</p> : ending.length === 0 ? <p className="text-sm text-gray-500">No plans ending this week.</p> : (
              <ul className="divide-y">
                {ending.map((c) => (
                  <li key={c._id}>
                    <Link href={`/rm/clients/${c._id}`} className="flex items-center gap-3 py-2 hover:text-rose-600">
                      <span className="min-w-0 flex-1 truncate text-sm font-medium text-gray-900">{c.name}</span>
                      <span className="text-sm font-semibold text-orange-600">{daysLeft(c.plan?.end)}d left</span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        <section className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-gray-100">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="flex items-center gap-2 font-semibold text-gray-900"><Users className="h-4 w-4 text-rose-500" /> Recently assigned</h2>
            <Link href="/rm/clients" className="text-sm text-rose-600 hover:underline">All clients</Link>
          </div>
          {clients === null ? <p className="text-sm text-gray-500">Loading...</p> : recent.length === 0 ? <p className="text-sm text-gray-500">No clients assigned yet.</p> : (
            <ul className="divide-y">
              {recent.map((c) => (
                <li key={c._id}>
                  <Link href={`/rm/clients/${c._id}`} className="group flex items-center gap-3 py-2">
                    <span className="min-w-0 flex-1">
                      <span className="text-sm font-medium text-gray-900 group-hover:text-rose-600">{c.name}</span>
                      <span className="ml-2 text-xs text-gray-500">{c.code}</span>
                    </span>
                    <StatusChip status={c.status} />
                    <span className="hidden text-xs text-gray-400 md:inline">Since {fmtDate(c.rmAssignedAt || c.enrolledAt)}</span>
                    <ChevronRight className="h-4 w-4 text-gray-300" />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </DashboardLayout>
  );
}
