'use client';

import { useParams } from 'next/navigation';
import { ClientJourney } from '@/components/rm/ClientJourney';

/** Team panel: one team client's full journey. View only. */
export default function TeamClientJourneyPage() {
  const params = useParams<{ clientId: string }>();
  return <ClientJourney clientId={String(params?.clientId || '')} apiBase="/api/team/clients" backHref="/team" backLabel="My team" />;
}
