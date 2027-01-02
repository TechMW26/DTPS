'use client';

import DashboardLayout from '@/components/layout/DashboardLayout';
import { ClientChatsReader, type ClientHit } from '@/components/chats/ClientChatsReader';

async function searchClients(term: string, signal: AbortSignal): Promise<ClientHit[]> {
  const res = await fetch(`/api/users?${new URLSearchParams({ role: 'client', search: term, limit: '20', page: '1' })}`, { signal });
  const body = await res.json().catch(() => ({}));
  return res.ok ? (body.users || []) : [];
}

/** Admin, read-only: pick a client and read their chats with dietitians and health counselors. */
export default function AdminClientChatsPage() {
  return (
    <DashboardLayout>
      <ClientChatsReader
        title="Client Chats"
        intro="Read a client's chats with their dietitians and health counselors, including earlier ones before a transfer. Read-only."
        searchClients={searchClients}
        chatUrl={id => `/api/admin/chats/${id}`}
      />
    </DashboardLayout>
  );
}
