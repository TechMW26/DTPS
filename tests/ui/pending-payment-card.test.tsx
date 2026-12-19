/** @jest-environment jsdom */
import React from 'react';
import {render, screen, fireEvent, waitFor, cleanup, act} from '@testing-library/react';
import '@testing-library/jest-dom';

const assign = jest.fn();
const toastFn = jest.fn();
const handlers = new Map<string, () => void>();
jest.mock('@/lib/payments/client-pay-link', () => ({...jest.requireActual('@/lib/payments/client-pay-link'), openPaymentPage: (url: string) => assign(url)}));
jest.mock('sonner', () => ({toast: (...args: unknown[]) => toastFn(...args)}));
jest.mock('@/lib/realtime/socket-client', () => ({socketClient: {on: (event: string, cb: () => void) => { handlers.set(event, cb); return () => handlers.delete(event); }}}));
import {PendingPaymentCard} from '@/components/client/PendingPaymentCard';

const A = 'a'.repeat(24), B = 'b'.repeat(24), C = 'c'.repeat(24);
const open = (id: string, name: string, amount: number) => ({_id: id, planName: name, finalAmount: amount, status: 'pending', razorpayPaymentLinkShortUrl: 'https://rzp.io/i/' + id.slice(0, 6)});
let rows: unknown[] = [];

beforeEach(() => {
  assign.mockClear(); toastFn.mockClear(); handlers.clear();
  rows = [];
  global.fetch = jest.fn(async () => ({ok: true, json: async () => ({success: true, paymentLinks: rows})})) as any;
});
afterEach(cleanup);

describe('pending payment card on the client home', () => {
  it('stays hidden when nothing is pending', async () => {
    rows = [{...open(A, 'Old plan', 999), status: 'paid'}];
    render(<PendingPaymentCard />);
    await waitFor(() => expect(global.fetch).toHaveBeenCalled());
    expect(screen.queryByRole('region', {name: 'Payment pending'})).not.toBeInTheDocument();
  });

  it('shows an open payment link and pays it in one tap', async () => {
    rows = [open(A, 'Weight Loss 3 Months', 4999)];
    render(<PendingPaymentCard />);
    expect(await screen.findByText('Payment pending')).toBeInTheDocument();
    expect(screen.getByText(/Weight Loss 3 Months/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', {name: 'Pay now'}));
    expect(assign).toHaveBeenCalledWith('https://rzp.io/i/aaaaaa');
  });

  it('links to all payments when more than one is pending', async () => {
    rows = [open(A, 'Plan A', 1000), open(B, 'Plan B', 2000)];
    render(<PendingPaymentCard />);
    expect(await screen.findByText(/2 payments pending/)).toHaveAttribute('href', '/user/payments');
  });

  it('pops up a new request that arrives while the app is open', async () => {
    rows = [open(A, 'Plan A', 1000)];
    render(<PendingPaymentCard />);
    await screen.findByText('Payment pending');
    rows = [open(C, 'New Plan', 3000), open(A, 'Plan A', 1000)];
    await act(async () => { handlers.get('payment_link_updated')!(); });
    await waitFor(() => expect(toastFn).toHaveBeenCalledWith('New payment request', expect.objectContaining({description: expect.stringContaining('New Plan')})));
  });
});
