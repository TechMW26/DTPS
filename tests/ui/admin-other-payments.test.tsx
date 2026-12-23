import React from 'react';
import '@testing-library/jest-dom';
import { render, screen, within } from '@testing-library/react';

const mockSession = { data: { user: { id: 'a'.repeat(24), role: 'admin' } }, status: 'authenticated' };
jest.mock('next-auth/react', () => ({ useSession: () => mockSession }));
const mockRouter = { push: jest.fn(), replace: jest.fn() };
jest.mock('next/navigation', () => ({ useRouter: () => mockRouter, usePathname: () => '/admin/other-platform-payments', useSearchParams: () => new URLSearchParams() }));
jest.mock('next/image', () => ({ __esModule: true, default: (p: { alt: string }) => <span>{p.alt}</span> }));
jest.mock('@/components/layout/DashboardLayout', () => ({ __esModule: true, default: ({ children }: { children: React.ReactNode }) => <main>{children}</main> }));
jest.mock('sonner', () => ({ toast: { success: jest.fn(), error: jest.fn() } }));
import OtherPlatformPaymentsPage from '@/app/admin/other-platform-payments/page';

const base = { platform: 'upi', planName: 'Weight Loss', durationDays: 10, paymentDate: '2026-12-23T00:00:00Z', createdAt: '2026-12-23T00:00:00Z' };
const payments = [
  { ...base, _id: '1'.repeat(24), client: { _id: 'c1', firstName: 'Mamta', lastName: '' }, dietitian: { _id: 'd1', firstName: 'Ananya', lastName: 'Mehta' }, transactionId: 'UTR111111', amount: 10200, status: 'pending' },
  { ...base, _id: '2'.repeat(24), client: { _id: 'c2', firstName: 'Ashlesha', lastName: 'Sawant' }, dietitian: { _id: 'd2', firstName: 'Meera', lastName: 'Bansal' }, transactionId: 'UTR222222', amount: 299, status: 'approved', autoApproved: true, reviewedBy: 'system' },
  { ...base, _id: '3'.repeat(24), client: { _id: 'c3', firstName: 'Priti', lastName: 'Kumari' }, platform: 'website', transactionId: 'WEB333333', amount: 199, status: 'pending' },
];

beforeEach(() => {
  global.fetch = jest.fn(async () => ({ ok: true, json: async () => ({ success: true, payments }) })) as unknown as typeof fetch;
});

test('shows who created each payment, Auto-approved for auto rows, Approve/Reject for pending ones', async () => {
  render(<OtherPlatformPaymentsPage />);
  const pending = (await screen.findByText('UTR111111')).closest('tr')!;
  expect(within(pending).getByText('Ananya Mehta')).toBeInTheDocument();
  expect(within(pending).getByRole('button', { name: /Approve/ })).toBeInTheDocument();
  expect(within(pending).getByRole('button', { name: /Reject/ })).toBeInTheDocument();

  const auto = screen.getByText('UTR222222').closest('tr')!;
  expect(within(auto).getByText('Meera Bansal')).toBeInTheDocument();
  expect(within(auto).getByText('Auto-approved')).toBeInTheDocument();
  expect(within(auto).queryByRole('button', { name: /Approve/ })).not.toBeInTheDocument();

  const web = screen.getByText('WEB333333').closest('tr')!;
  expect(within(web).getByText('Website')).toBeInTheDocument();
});
