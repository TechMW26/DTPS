/** @jest-environment jsdom */
import React from 'react';
import {render, screen, fireEvent, waitFor, cleanup} from '@testing-library/react';
import '@testing-library/jest-dom';
import {payUrlOf, isOpenLink} from '@/lib/payments/client-pay-link';
import {splitLinks, LinkifiedText} from '@/components/chat/LinkifiedText';

let search = new URLSearchParams();
const assign = jest.fn();
jest.mock('@/lib/payments/client-pay-link', () => ({...jest.requireActual('@/lib/payments/client-pay-link'), openPaymentPage: (url: string) => assign(url)}));
jest.mock('next/navigation', () => ({useSearchParams: () => search}));
jest.mock('@/contexts/ThemeContext', () => ({useTheme: () => ({isDarkMode: false})}));
import PaymentsPage from '@/app/user/payments/page';

const OPEN = 'a'.repeat(24), PAID = 'b'.repeat(24);
const links = [
  {_id: OPEN, planName: 'Weight Loss 3 Months', finalAmount: 4999, status: 'pending', razorpayPaymentLinkShortUrl: 'https://rzp.io/i/abc123', createdAt: '2026-12-10'},
  {_id: PAID, planName: 'Thyroid', finalAmount: 2999, status: 'paid', razorpayPaymentLinkShortUrl: 'https://rzp.io/i/old', createdAt: '2026-11-01'},
];

beforeEach(() => {
  search = new URLSearchParams();
  assign.mockClear();
  global.fetch = jest.fn(async () => ({ok: true, json: async () => ({success: true, paymentLinks: links})})) as any;
});
afterEach(cleanup);

describe('client payment links', () => {
  it('opens only real Razorpay pages that are still open', () => {
    expect(payUrlOf({_id: OPEN, razorpayPaymentLinkShortUrl: 'https://rzp.io/i/x'})).toBe('https://rzp.io/i/x');
    expect(payUrlOf({_id: OPEN, razorpayPaymentLinkUrl: 'https://pages.razorpay.com/pl_1'})).toBe('https://pages.razorpay.com/pl_1');
    expect(payUrlOf({_id: OPEN, razorpayPaymentLinkShortUrl: 'https://evil.example/rzp.io'})).toBe('');
    expect(payUrlOf({_id: OPEN, razorpayPaymentLinkShortUrl: 'javascript:alert(1)'})).toBe('');
    expect(isOpenLink(links[0])).toBe(true);
    expect(isOpenLink(links[1])).toBe(false);
    expect(isOpenLink({...links[0], expireDate: '2020-01-01'})).toBe(false);
  });

  it('shows the waiting payment with a Pay now button that opens Razorpay', async () => {
    render(<PaymentsPage />);
    expect(await screen.findByText('Weight Loss 3 Months')).toBeInTheDocument();
    expect(screen.getByText('Earlier requests')).toBeInTheDocument();
    expect(assign).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', {name: /Pay now/}));
    expect(assign).toHaveBeenCalledWith('https://rzp.io/i/abc123');
  });

  it('goes straight to pay when the notification names an open link, never for a paid one', async () => {
    search = new URLSearchParams({link: OPEN});
    render(<PaymentsPage />);
    await waitFor(() => expect(assign).toHaveBeenCalledWith('https://rzp.io/i/abc123'));
    cleanup(); assign.mockClear();
    search = new URLSearchParams({link: PAID});
    render(<PaymentsPage />);
    await screen.findByText('Weight Loss 3 Months');
    expect(assign).not.toHaveBeenCalled();
  });

  it('makes links in chat text tappable and leaves the rest as text', () => {
    expect(splitLinks('Pay here: https://rzp.io/i/abc123. Thanks')).toEqual([
      {text: 'Pay here: '}, {text: 'https://rzp.io/i/abc123', href: 'https://rzp.io/i/abc123'}, {text: '. Thanks'},
    ]);
    expect(splitLinks('no links here')).toEqual([{text: 'no links here'}]);
    render(<p><LinkifiedText text={'Pay: https://rzp.io/i/abc123'} /></p>);
    expect(screen.getByRole('link', {name: 'https://rzp.io/i/abc123'})).toHaveAttribute('href', 'https://rzp.io/i/abc123');
  });
});
