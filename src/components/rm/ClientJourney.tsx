'use client';

import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import Link from 'next/link';
import {
  ArrowLeft, ArrowRightLeft, CalendarHeart, ClipboardCheck, Eye, Footprints, HeartHandshake, Phone, RefreshCw, Salad,
  Sparkles, StickyNote, UserRound, Wallet,
} from 'lucide-react';
import DashboardLayout from '@/components/layout/DashboardLayout';
import { KIND_STYLE, StatusChip, fmtDate, fmtDateTime, initials, type JourneyKind } from './rm-ui';

type Person = { name: string; role: string } | null;
type JourneyEvent = { at: string; kind: JourneyKind; title: string; detail?: string; by?: Person };
type Journey = {
  client: { _id: string; name: string; code: string; phone: string; email: string; status: string; enrolledAt: string | null; source: string | null; onHold: boolean; currentPlan: { name: string; start: string | null; end: string | null } | null };
  team: { originalHealthCounselor: string | null; healthCounselor: string | null; secondaryHealthCounselors: string[]; dietitian: string | null; secondaryDietitians: string[]; dietitianAssignedAt: string | null; rm: string | null; rmAssignedAt: string | null };
  events: JourneyEvent[];
  plans: Array<{ _id: string; name: string; status: string; phase: number | null; start: string | null; end: string | null; createdAt: string | null; firstPublishedAt: string | null; lastPublishedAt: string | null; republishCount: number; updatedAt: string | null; isExtendedPlan: boolean; frozenDays: number; freezeCount: number; deletedAt: string | null; deletionReason: string | null; dietitian: string | null }>;
  purchases: Array<{ _id: string; plan: string; category: string; duration: string; paidAt: string | null; start: string | null; end: string | null; amount: number; renewal: boolean }>;
  notes: Array<{ _id: string; topic: string; content: string; createdAt: string | null; by: Person }>;
  followUps: Array<{ _id: string; title: string; type: string; status: string; date: string | null; createdAt: string | null; by: Person }>;
  transfers: Array<{ at: string; by: string; change: string }>;
};

type Tab = 'journey' | 'plans' | 'payments' | 'notes' | 'transfers';
const TABS: Array<{ key: Tab; label: string; icon: typeof Footprints }> = [
  { key: 'journey', label: 'Journey', icon: Footprints },
  { key: 'plans', label: 'Diet plans', icon: Salad },
  { key: 'payments', label: 'Payments', icon: Wallet },
  { key: 'notes', label: 'Notes & follow-ups', icon: StickyNote },
  { key: 'transfers', label: 'Transfers', icon: ArrowRightLeft },
];
const rupees = (v: number) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(v);
const monthOf = (iso: string) => new Date(iso).toLocaleDateString('en-IN', { month: 'long', year: 'numeric', timeZone: 'Asia/Kolkata' });

function Card({ title, icon: Icon, children, className = '' }: { title: string; icon: typeof Footprints; children: ReactNode; className?: string }) {
  return (
    <section className={`rounded-3xl bg-white p-5 shadow-sm ring-1 ring-gray-100 ${className}`}>
      <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold text-gray-800"><Icon className="h-4 w-4 text-rose-400" />{title}</h3>
      {children}
    </section>
  );
}

function TeamMember({ label, name, note, tone }: { label: string; name: string | null; note?: string; tone: string }) {
  return (
    <div className="flex items-center gap-3">
      <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-xs font-bold ${tone}`}>{name ? initials(name) : '-'}</span>
      <span className="min-w-0">
        <span className="block text-[11px] uppercase tracking-wide text-gray-400">{label}</span>
        <span className="block truncate text-sm font-medium text-gray-800">{name || 'Not assigned'}</span>
        {note && <span className="block text-[11px] text-gray-500">{note}</span>}
      </span>
    </div>
  );
}

function Empty({ text }: { text: string }) {
  return <p className="rounded-2xl bg-gray-50 px-4 py-8 text-center text-sm text-gray-500">{text}</p>;
}

/** RM view of one client's complete journey. Nothing on this page can change the client. */
export function ClientJourney({ clientId, apiBase = '/api/rm/clients', backHref = '/rm/clients', backLabel = 'My clients' }: { clientId: string; apiBase?: string; backHref?: string; backLabel?: string }) {
  const [data, setData] = useState<Journey | null>(null);
  const [error, setError] = useState('');
  const [tab, setTab] = useState<Tab>('journey');
  const [kinds, setKinds] = useState<JourneyKind[]>([]);

  const load = useCallback(async () => {
    setError('');
    try {
      const res = await fetch(`${apiBase}/${clientId}`, { cache: 'no-store' });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error || 'Could not load the journey');
      setData(body as Journey);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load the journey');
    }
  }, [clientId, apiBase]);
  useEffect(() => { void load(); }, [load]);

  const kindCounts = useMemo(() => {
    const map = new Map<JourneyKind, number>();
    for (const e of data?.events || []) map.set(e.kind, (map.get(e.kind) || 0) + 1);
    return [...map.entries()];
  }, [data]);
  const events = useMemo(() => (data?.events || []).filter((e) => !kinds.length || kinds.includes(e.kind)), [data, kinds]);
  const grouped = useMemo(() => {
    const out: Array<{ month: string; items: JourneyEvent[] }> = [];
    for (const e of events) {
      const month = monthOf(e.at);
      if (out.at(-1)?.month !== month) out.push({ month, items: [] });
      out.at(-1)!.items.push(e);
    }
    return out;
  }, [events]);

  const plan = data?.client.currentPlan;
  const progress = useMemo(() => {
    if (!plan?.start || !plan?.end) return null;
    const start = new Date(plan.start).getTime(), end = new Date(plan.end).getTime(), now = Date.now();
    if (!(end > start)) return null;
    const total = Math.round((end - start) / 86400000), left = Math.max(0, Math.ceil((end - now) / 86400000));
    return { pct: Math.min(100, Math.max(0, ((now - start) / (end - start)) * 100)), total, left };
  }, [plan]);

  return (
    <DashboardLayout>
      <div className="mx-auto max-w-6xl space-y-5 p-4 md:p-6">
        <div className="flex items-center justify-between">
          <Link href={backHref} className="flex items-center gap-1.5 text-sm text-gray-600 hover:text-rose-500"><ArrowLeft className="h-4 w-4" /> {backLabel}</Link>
          <span className="flex items-center gap-1.5 rounded-full bg-gray-100 px-3 py-1 text-xs text-gray-600"><Eye className="h-3.5 w-3.5" /> View only</span>
        </div>

        {error ? (
          <div role="alert" className="rounded-3xl bg-red-50 p-6 text-center text-sm text-red-700">
            {error}
            <button type="button" onClick={() => void load()} className="ml-3 font-semibold underline">Try again</button>
          </div>
        ) : !data ? (
          <div className="space-y-3" aria-label="Loading journey">
            <div className="h-40 animate-pulse rounded-3xl bg-white shadow-sm" />
            <div className="h-64 animate-pulse rounded-3xl bg-white shadow-sm" />
          </div>
        ) : (
          <>
            <div className="relative overflow-hidden rounded-3xl bg-linear-to-br from-rose-50 via-white to-orange-50 p-5 shadow-sm ring-1 ring-rose-100">
              <Sparkles className="absolute right-4 top-4 h-6 w-6 text-rose-200" />
              <div className="flex flex-wrap items-center gap-4">
                <span className="flex h-16 w-16 items-center justify-center rounded-3xl bg-linear-to-br from-rose-400 to-orange-300 text-xl font-bold text-white shadow">{initials(data.client.name)}</span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h1 className="text-xl font-bold text-gray-900">{data.client.name}</h1>
                    <StatusChip status={data.client.status} />
                  </div>
                  <p className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-gray-500">
                    {data.client.code && <span>ID {data.client.code}</span>}
                    {data.client.phone && <span className="flex items-center gap-1"><Phone className="h-3.5 w-3.5" />{data.client.phone}</span>}
                    <span className="flex items-center gap-1"><CalendarHeart className="h-3.5 w-3.5" />Joined {fmtDate(data.client.enrolledAt)}</span>
                    <span>Source: {data.client.source || 'not recorded'}</span>
                  </p>
                </div>
                <button type="button" onClick={() => void load()} aria-label="Refresh journey" className="flex h-9 w-9 items-center justify-center rounded-xl bg-white ring-1 ring-gray-200"><RefreshCw className="h-4 w-4 text-gray-600" /></button>
              </div>
              {plan && (
                <div className="mt-4 rounded-2xl bg-white/80 p-3 ring-1 ring-rose-100">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                    <span className="font-medium text-gray-800">{plan.name}</span>
                    <span className="text-gray-500">{fmtDate(plan.start)} to {fmtDate(plan.end)}{progress ? ` \u00b7 ${progress.left} of ${progress.total} days left` : ''}</span>
                  </div>
                  {progress && <div className="mt-2 h-2 rounded-full bg-rose-100"><div className="h-2 rounded-full bg-linear-to-r from-rose-400 to-orange-300" style={{ width: `${progress.pct}%` }} /></div>}
                </div>
              )}
            </div>

            <Card title="Care team" icon={HeartHandshake}>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                <TeamMember label="First health counselor" name={data.team.originalHealthCounselor} tone="bg-sky-100 text-sky-700" />
                <TeamMember label="Current health counselor" name={data.team.healthCounselor} note={data.team.secondaryHealthCounselors.length ? `Also: ${data.team.secondaryHealthCounselors.join(', ')}` : undefined} tone="bg-sky-100 text-sky-700" />
                <TeamMember label="Primary dietitian" name={data.team.dietitian} note={data.team.dietitianAssignedAt ? `Assigned ${fmtDate(data.team.dietitianAssignedAt)}` : undefined} tone="bg-orange-100 text-orange-700" />
                <TeamMember label="Secondary dietitians" name={data.team.secondaryDietitians.join(', ') || null} tone="bg-orange-50 text-orange-600" />
                <TeamMember label="RM" name={data.team.rm} note={data.team.rmAssignedAt ? `Since ${fmtDate(data.team.rmAssignedAt)}` : undefined} tone="bg-pink-100 text-pink-700" />
              </div>
            </Card>

            <div className="flex flex-wrap gap-2" role="tablist" aria-label="Journey sections">
              {TABS.map((t) => (
                <button key={t.key} type="button" role="tab" aria-selected={tab === t.key} onClick={() => setTab(t.key)} className={`flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-sm transition ${tab === t.key ? 'bg-rose-500 text-white shadow' : 'bg-white text-gray-600 ring-1 ring-gray-200 hover:ring-rose-300'}`}>
                  <t.icon className="h-4 w-4" /> {t.label}
                </button>
              ))}
            </div>

            {tab === 'journey' && (
              <Card title={`Journey (${data.events.length} events)`} icon={Footprints}>
                <div className="mb-4 flex flex-wrap gap-1.5">
                  {kindCounts.map(([kind, count]) => {
                    const style = KIND_STYLE[kind], on = kinds.includes(kind);
                    return (
                      <button key={kind} type="button" aria-pressed={on} onClick={() => setKinds((k) => (on ? k.filter((x) => x !== kind) : [...k, kind]))} className={`flex items-center gap-1 rounded-full px-2.5 py-1 text-xs transition ${on ? 'bg-gray-900 text-white' : 'bg-gray-50 text-gray-600 hover:bg-gray-100'}`}>
                        <style.icon className="h-3.5 w-3.5" /> {style.label} <span className="opacity-60">{count}</span>
                      </button>
                    );
                  })}
                </div>
                {grouped.length === 0 ? <Empty text="Nothing recorded yet." /> : grouped.map((g) => (
                  <div key={g.month} className="mb-4">
                    <p className="sticky top-0 z-10 mb-2 inline-block rounded-full bg-rose-50 px-3 py-0.5 text-xs font-semibold text-rose-500">{g.month}</p>
                    <ol className="relative ml-4 border-l-2 border-dashed border-rose-100">
                      {g.items.map((e, i) => {
                        const style = KIND_STYLE[e.kind] || KIND_STYLE.activity;
                        return (
                          <li key={`${e.at}-${i}`} className="relative mb-3 ml-6">
                            <span className={`absolute -left-[37px] flex h-8 w-8 items-center justify-center rounded-full ring-4 ring-white ${style.bubble}`}><style.icon className="h-4 w-4" /></span>
                            <div className="rounded-2xl bg-gray-50/70 px-3 py-2">
                              <div className="flex flex-wrap items-baseline justify-between gap-2">
                                <p className="text-sm font-medium text-gray-900">{e.title}</p>
                                <time className="text-[11px] text-gray-400">{fmtDateTime(e.at)}</time>
                              </div>
                              {e.detail && <p className="mt-0.5 whitespace-pre-line text-xs text-gray-600">{e.detail}</p>}
                              {e.by && <p className="mt-1 flex items-center gap-1 text-[11px] text-gray-400"><UserRound className="h-3 w-3" />{e.by.name}{e.by.role ? ` \u00b7 ${e.by.role}` : ''}</p>}
                            </div>
                          </li>
                        );
                      })}
                    </ol>
                  </div>
                ))}
              </Card>
            )}

            {tab === 'plans' && (
              <Card title="Diet plans (current and earlier)" icon={Salad}>
                {data.plans.length === 0 ? <Empty text="No diet plans yet." /> : (
                  <div className="grid gap-3 md:grid-cols-2">
                    {data.plans.map((p) => (
                      <div key={p._id} className={`rounded-2xl p-4 ring-1 ${p.status === 'deleted' ? 'bg-gray-50 ring-gray-200' : 'bg-orange-50/40 ring-orange-100'}`}>
                        <div className="flex items-start justify-between gap-2">
                          <p className="font-semibold text-gray-900">{p.name}</p>
                          <span className="rounded-full bg-white px-2 py-0.5 text-xs capitalize text-gray-600 ring-1 ring-gray-200">{p.status || '-'}</span>
                        </div>
                        <p className="mt-1 text-xs text-gray-500">{fmtDate(p.start)} to {fmtDate(p.end)}{p.isExtendedPlan ? ' \u00b7 Extension' : ''}{p.phase ? ` \u00b7 Phase ${p.phase}` : ''}</p>
                        <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-1 text-xs">
                          <dt className="text-gray-400">Dietitian</dt><dd className="text-gray-700">{p.dietitian || '-'}</dd>
                          <dt className="text-gray-400">Created</dt><dd className="text-gray-700">{fmtDateTime(p.createdAt)}</dd>
                          <dt className="text-gray-400">First published</dt><dd className="text-gray-700">{fmtDateTime(p.firstPublishedAt)}</dd>
                          <dt className="text-gray-400">Last published</dt><dd className="text-gray-700">{fmtDateTime(p.lastPublishedAt)}{p.republishCount > 1 ? ` (${p.republishCount}x)` : ''}</dd>
                          <dt className="text-gray-400">Last modified</dt><dd className="text-gray-700">{fmtDateTime(p.updatedAt)}</dd>
                          {p.freezeCount > 0 && (<><dt className="text-gray-400">Freeze / hold</dt><dd className="text-gray-700">{p.freezeCount}x, {p.frozenDays} days</dd></>)}
                          {p.deletedAt && (<><dt className="text-gray-400">Deleted</dt><dd className="text-gray-700">{fmtDateTime(p.deletedAt)}{p.deletionReason ? ` \u00b7 ${p.deletionReason}` : ''}</dd></>)}
                        </dl>
                      </div>
                    ))}
                  </div>
                )}
              </Card>
            )}

            {tab === 'payments' && (
              <Card title="Plans purchased" icon={Wallet}>
                {data.purchases.length === 0 ? <Empty text="No paid plans yet." /> : (
                  <div className="divide-y divide-gray-100">
                    {data.purchases.map((p) => (
                      <div key={p._id} className="flex flex-wrap items-center gap-3 py-3">
                        <span className={`flex h-9 w-9 items-center justify-center rounded-full ${p.renewal ? 'bg-orange-100 text-orange-600' : 'bg-teal-100 text-teal-600'}`}><Wallet className="h-4 w-4" /></span>
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-medium text-gray-900">{p.plan} {p.renewal && <span className="ml-1 rounded-full bg-orange-100 px-2 py-0.5 text-[11px] text-orange-700">Renewal</span>}</p>
                          <p className="text-xs text-gray-500">{[p.category, p.duration].filter(Boolean).join(' \u00b7 ')}{' \u00b7 '}{fmtDate(p.start)} to {fmtDate(p.end)}</p>
                        </div>
                        <div className="text-right"><p className="text-sm font-semibold">{rupees(p.amount)}</p><p className="text-xs text-gray-400">Paid {fmtDate(p.paidAt)}</p></div>
                      </div>
                    ))}
                  </div>
                )}
              </Card>
            )}

            {tab === 'notes' && (
              <div className="grid gap-4 lg:grid-cols-2">
                <Card title="Notes by HC and DT" icon={StickyNote}>
                  {data.notes.length === 0 ? <Empty text="No notes yet." /> : (
                    <div className="space-y-2">
                      {data.notes.map((n) => (
                        <div key={n._id} className="rounded-2xl bg-amber-50/60 p-3 ring-1 ring-amber-100">
                          <div className="flex justify-between gap-2 text-[11px] text-gray-500"><span className="font-medium text-amber-700">{n.topic}</span><span>{fmtDateTime(n.createdAt)}</span></div>
                          <p className="mt-1 whitespace-pre-line text-sm text-gray-800">{n.content}</p>
                          {n.by && <p className="mt-1 text-[11px] text-gray-400">{n.by.name}{' \u00b7 '}{n.by.role}</p>}
                        </div>
                      ))}
                    </div>
                  )}
                </Card>
                <Card title="Follow-ups" icon={ClipboardCheck}>
                  {data.followUps.length === 0 ? <Empty text="No follow-ups yet." /> : (
                    <div className="space-y-2">
                      {data.followUps.map((t) => (
                        <div key={t._id} className="flex items-start gap-3 rounded-2xl bg-cyan-50/50 p-3 ring-1 ring-cyan-100">
                          <ClipboardCheck className="mt-0.5 h-4 w-4 text-cyan-600" />
                          <div className="min-w-0 flex-1">
                            <p className="text-sm font-medium text-gray-900">{t.title}</p>
                            <p className="text-xs text-gray-500">{[t.type, t.status, fmtDate(t.date)].filter(Boolean).join(' \u00b7 ')}</p>
                            {t.by && <p className="text-[11px] text-gray-400">{t.by.name}{' \u00b7 '}{t.by.role}</p>}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </Card>
              </div>
            )}

            {tab === 'transfers' && (
              <Card title="Transfer and assignment history" icon={ArrowRightLeft}>
                {data.transfers.length === 0 ? <Empty text="No transfers recorded." /> : (
                  <div className="space-y-2">
                    {data.transfers.map((t, i) => (
                      <div key={`${t.at}-${i}`} className="rounded-2xl bg-sky-50/60 p-3 ring-1 ring-sky-100">
                        <div className="flex flex-wrap justify-between gap-2 text-xs text-gray-500"><span>By {t.by}</span><span>{fmtDateTime(t.at)}</span></div>
                        <p className="mt-1 text-sm text-gray-800">{t.change}</p>
                      </div>
                    ))}
                  </div>
                )}
              </Card>
            )}
          </>
        )}
      </div>
    </DashboardLayout>
  );
}
