'use client';

import { useEffect } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';
import { recordHistoryPop, recordRouteChange } from '@/lib/navigation/go-back';

function Tracker() {
  const pathname = usePathname();
  const search = useSearchParams()?.toString() || '';
  useEffect(() => {
    window.addEventListener('popstate', recordHistoryPop);
    return () => window.removeEventListener('popstate', recordHistoryPop);
  }, []);
  useEffect(() => {
    recordRouteChange(`${pathname}${search ? `?${search}` : ''}`);
  }, [pathname, search]);
  return null;
}

/** Remembers whether this tab has moved within DTPS, so Back buttons know where to go. */
export default function NavigationHistoryTracker() {
  return <Tracker />;
}
