'use client';

import { useParams } from 'next/navigation';
import { ClientJourney } from '@/components/rm/ClientJourney';

export default function RmClientJourneyPage() {
  const params = useParams<{ clientId: string }>();
  return <ClientJourney clientId={String(params?.clientId || '')} />;
}
