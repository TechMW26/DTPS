'use client';

import { useRef } from 'react';
import DashboardLayout from '@/components/layout/DashboardLayout';
import { ClientChatsReader, type ClientHit } from '@/components/chats/ClientChatsReader';
import { fetchRmClients, type RmClientRow } from '@/components/rm/rm-clients';

/** RM, read-only: chats of the clients assigned to this RM with their dietitians and health counselors. */
export default function RmMessagesPage() {
  const clients = useRef<Promise<RmClientRow[]> | null>(null);
  async function searchClients(term: string): Promise<ClientHit[]> {
    // One read per visit; a failed read is retried on the next search.
    const load = clients.current ?? fetchRmClients().catch((e: unknown) => { clients.current = null; throw e; });
    clients.current = load;
    const q = term.toLowerCase();
    return (await load)
      .filter((c) => !q || `${c.name} ${c.code} ${c.phone}`.toLowerCase().includes(q))
      .map((c) => ({ _id: c._id, firstName: c.name, clientId: c.code, phone: c.phone }));
  }
  return (
    <DashboardLayout>
      <ClientChatsReader
        title="Messages"
        intro="Read the chats of your clients with their dietitians and health counselors. View only: you cannot send messages here."
        searchClients={searchClients}
        chatUrl={(id) => `/api/rm/chats/${id}`}
        minChars={0}
        searchHint="Your assigned clients. Search by name, client ID or phone."
      />
    </DashboardLayout>
  );
}
