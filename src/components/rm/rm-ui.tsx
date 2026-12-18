import type { ComponentType } from 'react';
import { Activity, ClipboardCheck, HeartHandshake, PauseCircle, Salad, Sprout, StickyNote, Users, Wallet } from 'lucide-react';

// Shared look for the RM panel: status chips and the small round icons of the journey.

export const STATUS_CHIP: Record<string, { label: string; cls: string; dot: string }> = {
  active: { label: 'Active', cls: 'bg-emerald-50 text-emerald-700 ring-emerald-200', dot: 'bg-emerald-500' },
  inactive: { label: 'Expired', cls: 'bg-rose-50 text-rose-700 ring-rose-200', dot: 'bg-rose-500' },
  hold: { label: 'On hold', cls: 'bg-violet-50 text-violet-700 ring-violet-200', dot: 'bg-violet-500' },
  lead: { label: 'Lead', cls: 'bg-pink-50 text-pink-700 ring-pink-200', dot: 'bg-pink-400' },
};

export function StatusChip({ status }: { status: string }) {
  const s = STATUS_CHIP[status] || STATUS_CHIP.lead;
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ${s.cls}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${s.dot}`} />
      {s.label}
    </span>
  );
}

export type JourneyKind = 'enrolled' | 'assignment' | 'rm' | 'plan' | 'payment' | 'hold' | 'status' | 'note' | 'followup' | 'activity';

export const KIND_STYLE: Record<JourneyKind, { label: string; icon: ComponentType<{ className?: string }>; bubble: string }> = {
  enrolled: { label: 'Enrolment', icon: Sprout, bubble: 'bg-emerald-100 text-emerald-600' },
  assignment: { label: 'Team & transfers', icon: Users, bubble: 'bg-sky-100 text-sky-600' },
  rm: { label: 'RM', icon: HeartHandshake, bubble: 'bg-pink-100 text-pink-600' },
  plan: { label: 'Diet plans', icon: Salad, bubble: 'bg-orange-100 text-orange-600' },
  payment: { label: 'Payments', icon: Wallet, bubble: 'bg-teal-100 text-teal-600' },
  hold: { label: 'Hold / freeze', icon: PauseCircle, bubble: 'bg-violet-100 text-violet-600' },
  status: { label: 'Status', icon: Activity, bubble: 'bg-gray-100 text-gray-600' },
  note: { label: 'Notes', icon: StickyNote, bubble: 'bg-amber-100 text-amber-600' },
  followup: { label: 'Follow-ups', icon: ClipboardCheck, bubble: 'bg-cyan-100 text-cyan-600' },
  activity: { label: 'Activity', icon: Activity, bubble: 'bg-gray-100 text-gray-600' },
};

export const fmtDate = (iso?: string | null) =>
  iso ? new Date(iso).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' }) : '-';
export const fmtDateTime = (iso?: string | null) =>
  iso ? new Date(iso).toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' }) : '-';
export const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]?.toUpperCase()).join('') || '?';
