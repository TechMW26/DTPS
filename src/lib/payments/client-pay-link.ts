// Which payment links a client can still pay, and the safe Razorpay page to open for one.
export type PaymentLink = {
  _id: string;
  planName?: string;
  description?: string;
  amount?: number;
  finalAmount?: number;
  status?: string;
  expireDate?: string | null;
  createdAt?: string | null;
  razorpayPaymentLinkShortUrl?: string;
  razorpayPaymentLinkUrl?: string;
  durationLabel?: string;
};

export const ID = /^[a-f0-9]{24}$/i;

/** Only real Razorpay payment pages are opened. */
export function payUrlOf(link: PaymentLink): string {
  for (const raw of [link.razorpayPaymentLinkShortUrl, link.razorpayPaymentLinkUrl]) {
    try {
      const url = new URL(String(raw || ''));
      if (url.protocol === 'https:' && (url.hostname === 'rzp.io' || url.hostname === 'razorpay.com' || url.hostname.endsWith('.razorpay.com'))) return url.toString();
    } catch {
      // not a URL
    }
  }
  return '';
}

export function isOpenLink(link: PaymentLink): boolean {
  const status = String(link.status || '').toLowerCase();
  if (['paid', 'cancelled', 'canceled', 'expired', 'failed'].includes(status)) return false;
  if (link.expireDate && new Date(link.expireDate).getTime() < Date.now()) return false;
  return Boolean(payUrlOf(link));
}

/** Same-window navigation: the Android and iOS apps hand Razorpay pages to the browser. */
export function openPaymentPage(url: string) {
  window.location.assign(url);
}
