// RM appointments from /api/rm/appointments: view-only rows for the RM's own clients.
export interface RmAppointment {
  _id: string; scheduledAt: string; duration: number | null; status: string; type: string;
  client: { _id: string; name: string; code: string };
  dietitian: string | null; healthCounselor: string | null;
}
export async function fetchRmAppointments(signal?: AbortSignal): Promise<RmAppointment[]> {
  const res = await fetch('/api/rm/appointments', { cache: 'no-store', signal });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error || 'Unable to load appointments');
  return body.appointments || [];
}
/** Calendar day in India (YYYY-MM-DD), so "today" matches what the RM sees on the clock. */
export const istDay = (iso: string | Date) => new Date(iso).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
export const APPT_STATUS: Record<string, string> = {
  scheduled: 'bg-sky-50 text-sky-700 ring-sky-200', confirmed: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
  completed: 'bg-gray-100 text-gray-700 ring-gray-200', cancelled: 'bg-rose-50 text-rose-700 ring-rose-200',
  rescheduled: 'bg-amber-50 text-amber-700 ring-amber-200', pending: 'bg-violet-50 text-violet-700 ring-violet-200',
};
export function ApptStatus({ status }: { status: string }) {
  const label = status ? status.replace(/[-_]/g, ' ').replace(/^\w/, (c) => c.toUpperCase()) : 'Unknown';
  return <span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ${APPT_STATUS[status] || 'bg-gray-50 text-gray-600 ring-gray-200'}`}>{label}</span>;
}
