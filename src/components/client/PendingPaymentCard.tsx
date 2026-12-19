'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { toast } from 'sonner';
import { CreditCard, ChevronRight } from 'lucide-react';
import { socketClient } from '@/lib/realtime/socket-client';
import { SOCKET_EVENTS } from '@/lib/realtime/socket-events';
import { isOpenLink, openPaymentPage, payUrlOf, type PaymentLink } from '@/lib/payments/client-pay-link';

// Most clients have no phone notification token, so a payment request must also be visible
// inside the app: this card stays on the home screen while a payment link is still open.
const RUPEE = '\u20b9';
const amountOf = (link: PaymentLink) => Number(link.finalAmount ?? link.amount ?? 0);
const money = (value: number) => RUPEE + value.toLocaleString('en-IN', { maximumFractionDigits: 2 });

export function PendingPaymentCard() {
  const [open, setOpen] = useState<PaymentLink[]>([]);
  const known = useRef<Set<string> | null>(null);

  const load = useCallback(async (announce = false) => {
    try {
      const response = await fetch('/api/payment-links?limit=20', { cache: 'no-store' });
      const data = response.ok ? await response.json() : null;
      if (!data?.success || !Array.isArray(data.paymentLinks)) return;
      const rows = (data.paymentLinks as PaymentLink[]).filter(isOpenLink);
      // A link that arrives while the app is open also gets a short pop-up.
      if (announce && known.current) {
        const fresh = rows.find((row) => !known.current!.has(row._id));
        if (fresh) {
          toast('New payment request', {
            description: `${fresh.planName || 'Your plan'} \u00b7 ${money(amountOf(fresh))}`,
            action: { label: 'Pay now', onClick: () => { const url = payUrlOf(fresh); if (url) openPaymentPage(url); } },
          });
        }
      }
      known.current = new Set(rows.map((row) => row._id));
      setOpen(rows);
    } catch {
      // The card simply stays hidden if the list cannot load.
    }
  }, []);

  useEffect(() => {
    void load();
    const refresh = () => void load(true);
    const onFocus = () => { if (document.visibilityState !== 'hidden') void load(); };
    const offLink = socketClient.on(SOCKET_EVENTS.PAYMENT_LINK_UPDATED, refresh);
    const offPayment = socketClient.on(SOCKET_EVENTS.PAYMENT_UPDATED, refresh);
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onFocus);
    return () => {
      offLink();
      offPayment();
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onFocus);
    };
  }, [load]);

  if (!open.length) return null;
  const first = open[0];

  return (
    <div role="region" aria-label="Payment pending" className="rounded-2xl border border-orange-200 bg-linear-to-r from-orange-50 to-amber-50 p-4 shadow-sm dark:border-orange-900 dark:from-orange-950 dark:to-amber-950">
      <div className="flex items-center gap-3">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#E06A26]/15">
          <CreditCard className="h-5 w-5 text-[#E06A26]" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-gray-900 dark:text-white">Payment pending</p>
          <p className="truncate text-xs text-gray-600 dark:text-gray-300">
            {first.planName || 'Your plan'}{' \u00b7 '}{money(amountOf(first))}
          </p>
        </div>
        <button
          type="button"
          onClick={() => { const url = payUrlOf(first); if (url) openPaymentPage(url); }}
          className="shrink-0 rounded-full bg-[#E06A26] px-4 py-2 text-xs font-semibold text-white shadow-sm active:scale-95"
        >
          Pay now
        </button>
      </div>
      {open.length > 1 && (
        <Link href="/user/payments" className="mt-3 flex items-center justify-end gap-1 text-xs font-medium text-[#E06A26]">
          {open.length} payments pending, view all <ChevronRight className="h-3.5 w-3.5" />
        </Link>
      )}
    </div>
  );
}
