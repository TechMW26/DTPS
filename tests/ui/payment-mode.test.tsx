import React from 'react';
import '@testing-library/jest-dom';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';

jest.mock('next-auth/react', () => ({ useSession: () => ({ data: { user: { id: 'd'.repeat(24), role: 'dietitian' } }, status: 'authenticated' }) }));
jest.mock('@/hooks/useRealtime', () => ({ useRealtime: () => ({}) }));
jest.mock('@/lib/events/useDataRefresh', () => ({ useDataRefresh: () => {}, DataEventTypes: new Proxy({}, { get: (_t, k) => String(k) }) }));
jest.mock('sonner', () => ({ toast: { success: jest.fn(), error: jest.fn(), info: jest.fn() } }));
import PaymentsSection from '@/components/clientDashboard/PaymentsSection';
import { toast } from 'sonner';

const client = { _id: 'c'.repeat(24), firstName: 'Kavya', lastName: 'Rao', phone: '+919000000011' };
const plans = [{ _id: 'p'.repeat(24), name: 'PCOS', category: 'pcos', isActive: true, maxDiscountPercent: 10,
  pricingTiers: [{ _id: 't'.repeat(24), durationDays: 10, durationLabel: '10 Days', amount: 999, isActive: true }] }];
const link = { _id: 'l'.repeat(24), amount: 1999, finalAmount: 1999, planName: 'Weight Loss', status: 'pending', createdAt: '2026-12-20T10:00:00Z', dietitian: { _id: 'd'.repeat(24), firstName: 'Meera', lastName: 'Bansal' } };
const manualPurchase = { _id: 'm'.repeat(24), amount: 999, finalAmount: 999, planName: 'PCOS', status: 'paid', paymentStatus: 'paid', otherPlatformPayment: 'o'.repeat(24), createdAt: '2026-12-21T10:00:00Z', dietitian: { _id: 'e'.repeat(24), firstName: 'Ananya', lastName: 'Mehta' } };
const websitePurchase = { _id: 'w'.repeat(24), amount: 499, finalAmount: 499, planName: 'Detox', status: 'paid', paymentStatus: 'paid', createdAt: '2026-12-19T10:00:00Z', dietitian: { _id: 'e'.repeat(24), firstName: 'Ananya', lastName: 'Mehta' } };

let posted: { url: string; body: any } | null = null;
function mockFetch(autoApproved: boolean) {
  posted = null;
  global.fetch = jest.fn(async (url: string, init?: any) => {
    const u = String(url);
    if (init?.method === 'POST') { posted = { url: u, body: init.body }; return { ok: true, status: 201, json: async () => ({ success: true, payment: { status: autoApproved ? 'approved' : 'pending' } }) }; }
    const json = u.startsWith('/api/admin/service-plans') ? { success: true, plans }
      : u.startsWith('/api/payment-links') ? { success: true, paymentLinks: [link], total: 1 }
      : u.startsWith('/api/client-purchases') ? { success: true, purchases: [manualPurchase, websitePurchase], data: [manualPurchase, websitePurchase] }
      : u.startsWith('/api/other-platform-payments') ? { success: true, payments: [] }
      : { success: true };
    return { ok: true, status: 200, json: async () => json };
  }) as any;
}

test('payment list shows Mode and Created By for links, manual and website payments', async () => {
  mockFetch(false);
  render(<PaymentsSection client={client} />);
  const row = (await screen.findByText('Weight Loss')).closest('tr')!;
  expect(within(row).getByText('Direct')).toBeInTheDocument();
  expect(within(row).getByText('Meera Bansal')).toBeInTheDocument();
  const manual = (await screen.findByText('PCOS')).closest('tr')!;
  expect(within(manual).getByText('Manual')).toBeInTheDocument();
  expect(within(manual).getByText('Ananya Mehta')).toBeInTheDocument();
  const web = screen.getByText('Detox').closest('tr')!;
  expect(within(web).getByText('Direct')).toBeInTheDocument();
  expect(within(web).getByText('Website')).toBeInTheDocument();
});

test('Manual mode records the offline payment with proof instead of creating a link', async () => {
  mockFetch(true);
  render(<PaymentsSection client={client} />);
  fireEvent.click(await screen.findByRole('button', { name: /Generate Link/ }));
  fireEvent.change(screen.getByLabelText('Payment Mode'), { target: { value: 'manual' } });
  expect(screen.getByText('Record Manual Payment')).toBeInTheDocument();
  expect(screen.queryByText('Link Expire Date *')).not.toBeInTheDocument();
  await waitFor(() => expect(screen.getByDisplayValue('-- Select Category --')).toBeInTheDocument());
  fireEvent.change(screen.getByDisplayValue('-- Select Category --'), { target: { value: 'pcos' } });
  fireEvent.change(screen.getByDisplayValue('-- Select Plan --'), { target: { value: 'p'.repeat(24) } });
  fireEvent.change(screen.getByDisplayValue('-- Select Duration --'), { target: { value: 't'.repeat(24) } });
  fireEvent.change(screen.getByLabelText('Payment Platform'), { target: { value: 'upi' } });
  fireEvent.change(screen.getByLabelText('Transaction / UTR ID'), { target: { value: '412345678901' } });
  const file = new File(['x'], 'receipt.png', { type: 'image/png' });
  fireEvent.change(screen.getByLabelText('Payment Screenshot'), { target: { files: [file] } });
  fireEvent.click(screen.getByRole('button', { name: 'Record Payment' }));
  await waitFor(() => expect(posted?.url).toBe('/api/other-platform-payments'));
  const body = posted!.body as FormData;
  expect(body.get('platform')).toBe('upi');
  expect(body.get('transactionId')).toBe('412345678901');
  expect(body.get('durationDays')).toBe('10');
  expect(body.get('receiptImage')).toBeInstanceOf(File);
  expect(body.get('paymentLinkId')).toBeNull();
  await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Payment recorded and marked Paid (auto-approved)'));
});
