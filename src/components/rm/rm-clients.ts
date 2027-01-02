// The RM's own clients from /api/rm/clients. View-only data, shared by the RM pages.
export interface RmClientRow {
  _id: string; name: string; code: string; phone: string; status: string;
  plan: { name: string; start: string | null; end: string | null } | null;
  enrolledAt: string | null; rmAssignedAt: string | null;
  dietitian: string | null; healthCounselor: string | null;
}
export async function fetchRmClients(signal?: AbortSignal): Promise<RmClientRow[]> {
  const res = await fetch('/api/rm/clients', { cache: 'no-store', signal });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error || 'Unable to load clients');
  return body.clients || [];
}
