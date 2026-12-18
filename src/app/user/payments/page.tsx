'use client';

import { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { ArrowLeft, CheckCircle2, Clock, CreditCard, ExternalLink, RefreshCw, ShieldCheck, Sparkles, XCircle } from 'lucide-react';
import { useTheme } from '@/contexts/ThemeContext';
import { ID, isOpenLink, openPaymentPage, payUrlOf, type PaymentLink } from '@/lib/payments/client-pay-link';

// "New payment request" notifications open this page. It lists the payment links the
// team shared with the client and opens the payment page with one tap. When the
// notification names a link (?link=<id>) and it is still open, it goes straight to pay.

const rupees = (value?: number) =>
  new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(Number(value || 0));
const shortDate = (value?: string | null) => {
  const date = value ? new Date(value) : null;
  return date && !Number.isNaN(date.getTime()) ? date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '';
};

function PaymentsScreen() {
  const { isDarkMode } = useTheme();
  const params = useSearchParams();
  const wanted = params.get('link');
  const [links, setLinks] = useState<PaymentLink[] | null>(null);
  const [error, setError] = useState(false);
  const opened = useRef(false);

  const load = useCallback(async () => {
    setError(false);
    try {
      const response = await fetch('/api/payment-links?limit=50', { cache: 'no-store' });
      const data = response.ok ? await response.json() : null;
      if (!data?.success) throw new Error('load failed');
      setLinks(Array.isArray(data.paymentLinks) ? data.paymentLinks : []);
    } catch {
      setError(true);
      setLinks([]);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const pay = useCallback((link: PaymentLink) => {
    const url = payUrlOf(link);
    if (url) openPaymentPage(url);
  }, []);

  // Coming from the notification for one link: open it straight away, once.
  useEffect(() => {
    if (opened.current || !links || !wanted || !ID.test(wanted)) return;
    const link = links.find((row) => row._id === wanted);
    if (link && isOpenLink(link)) {
      opened.current = true;
      pay(link);
    }
  }, [links, wanted, pay]);

  const open = (links || []).filter(isOpenLink);
  const done = (links || []).filter((row) => !isOpenLink(row));
  const card = isDarkMode ? 'bg-gray-900 border-gray-800' : 'bg-white border-gray-100';
  const text = isDarkMode ? 'text-white' : 'text-gray-900';
  const muted = isDarkMode ? 'text-gray-400' : 'text-gray-500';

  return (
    <div className={`min-h-screen transition-colors duration-300 ${isDarkMode ? 'bg-gray-950' : 'bg-gray-50'}`}>
      <div className={`sticky top-0 z-40 border-b ${isDarkMode ? 'bg-gray-800 border-gray-700' : 'bg-white border-gray-100'}`}>
        <div className="relative flex items-center justify-center px-4 py-4">
          <Link href="/user" aria-label="Back" className="absolute left-4 flex items-center justify-center w-10 h-10 rounded-full hover:bg-[#ff9500]/10 transition-colors">
            <ArrowLeft className={`w-5 h-5 ${isDarkMode ? 'text-gray-200' : 'text-gray-700'}`} />
          </Link>
          <h1 className={`text-lg font-bold ${text}`}>Payments</h1>
          <button aria-label="Refresh payments" onClick={load} className="absolute right-4 flex items-center justify-center w-10 h-10 rounded-full hover:bg-[#ff9500]/10 transition-colors">
            <RefreshCw className={`w-5 h-5 ${isDarkMode ? 'text-gray-200' : 'text-gray-700'}`} />
          </button>
        </div>
      </div>

      <div className="px-4 py-5 space-y-5 max-w-xl mx-auto">
        {links === null ? (
          <div className="space-y-3" aria-label="Loading payments">
            {[0, 1].map((i) => <div key={i} className={`h-32 rounded-2xl border animate-pulse ${card}`} />)}
          </div>
        ) : (
          <>
            {error && (
              <div className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
                Could not load your payments. Please check your internet and tap refresh.
              </div>
            )}

            <section>
              <h2 className={`mb-3 flex items-center gap-2 text-sm font-semibold ${text}`}>
                <Sparkles className="h-4 w-4 text-[#ff9500]" /> Waiting for payment
              </h2>
              {open.length === 0 ? (
                <div className={`rounded-2xl border p-6 text-center ${card}`}>
                  <CheckCircle2 className="mx-auto mb-2 h-10 w-10 text-[#3AB1A0]" />
                  <p className={`font-medium ${text}`}>You are all set</p>
                  <p className={`mt-1 text-sm ${muted}`}>There is no payment waiting right now.</p>
                </div>
              ) : (
                <div className="space-y-3">
                  {open.map((link) => (
                    <div key={link._id} className={`overflow-hidden rounded-2xl border shadow-sm ${card} ${link._id === wanted ? 'ring-2 ring-[#ff9500]' : ''}`}>
                      <div className="bg-linear-to-r from-[#ff9500]/15 to-[#3AB1A0]/10 px-4 py-3">
                        <p className={`text-xs ${muted}`}>Payment request</p>
                        <p className={`font-semibold ${text}`}>{link.planName || link.description || 'Your plan'}</p>
                      </div>
                      <div className="flex items-center justify-between gap-3 px-4 py-4">
                        <div>
                          <p className={`text-2xl font-bold ${text}`}>{rupees(link.finalAmount ?? link.amount)}</p>
                          <p className={`mt-0.5 flex items-center gap-1 text-xs ${muted}`}>
                            <Clock className="h-3.5 w-3.5" />
                            {link.expireDate ? `Pay by ${shortDate(link.expireDate)}` : `Sent ${shortDate(link.createdAt)}`}
                          </p>
                        </div>
                        <button
                          onClick={() => pay(link)}
                          className="flex items-center gap-2 rounded-xl bg-[#ff9500] px-5 py-3 text-sm font-semibold text-white shadow-md shadow-[#ff9500]/30 transition active:scale-95 hover:bg-[#e68600]"
                        >
                          <CreditCard className="h-4 w-4" /> Pay now
                        </button>
                      </div>
                      <p className={`flex items-center gap-1 border-t px-4 py-2 text-[11px] ${isDarkMode ? 'border-gray-800' : 'border-gray-100'} ${muted}`}>
                        <ShieldCheck className="h-3.5 w-3.5 text-[#3AB1A0]" /> Secure payment by Razorpay <ExternalLink className="ml-auto h-3 w-3" />
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {done.length > 0 && (
              <section>
                <h2 className={`mb-3 text-sm font-semibold ${text}`}>Earlier requests</h2>
                <div className={`divide-y rounded-2xl border ${card} ${isDarkMode ? 'divide-gray-800' : 'divide-gray-100'}`}>
                  {done.map((link) => {
                    const paid = String(link.status).toLowerCase() === 'paid';
                    return (
                      <div key={link._id} className="flex items-center gap-3 px-4 py-3">
                        {paid ? <CheckCircle2 className="h-5 w-5 shrink-0 text-[#3AB1A0]" /> : <XCircle className="h-5 w-5 shrink-0 text-gray-400" />}
                        <div className="min-w-0 flex-1">
                          <p className={`truncate text-sm font-medium ${text}`}>{link.planName || link.description || 'Payment'}</p>
                          <p className={`text-xs ${muted}`}>{shortDate(link.createdAt)}</p>
                        </div>
                        <div className="text-right">
                          <p className={`text-sm font-semibold ${text}`}>{rupees(link.finalAmount ?? link.amount)}</p>
                          <p className={`text-xs ${paid ? 'text-[#3AB1A0]' : muted}`}>{paid ? 'Paid' : 'Closed'}</p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            )}

            <Link href="/user/billing" className={`block text-center text-sm font-medium text-[#ff9500]`}>
              See invoices and billing
            </Link>
          </>
        )}
      </div>
    </div>
  );
}

export default function UserPaymentsPage() {
  return (
    <Suspense fallback={null}>
      <PaymentsScreen />
    </Suspense>
  );
}
