import React from 'react';
import '@testing-library/jest-dom';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { TeamPanel } from '@/components/team/TeamPanel';

jest.mock('@/components/layout/DashboardLayout', () => ({ __esModule: true, default: ({ children }: any) => <main>{children}</main> }));

const counts = (total: number, active: number) => ({ total, active, lead: total - active, inactive: 0, hold: 0 });
const overview = (canEdit: boolean) => ({
  me: { id: 'me', name: 'Asha Lead', role: 'health_counselor', position: canEdit ? 'team_lead' : 'sales_head', positionLabel: canEdit ? 'Team Lead' : 'Sales Head' },
  canEdit, everyone: false, totals: counts(3, 2),
  members: [
    { id: 'a'.repeat(24), name: 'Ravi HC', email: 'r@x', role: 'health_counselor', position: null, positionLabel: 'Member', reportsTo: 'me', reportsToName: 'Asha Lead', counts: counts(2, 1) },
    { id: 'b'.repeat(24), name: 'Neha HC', email: 'n@x', role: 'health_counselor', position: null, positionLabel: 'Member', reportsTo: 'me', reportsToName: 'Asha Lead', counts: counts(1, 1) },
  ],
});

function mockFetch(canEdit: boolean) {
  global.fetch = jest.fn(async (url: string) => ({
    ok: true,
    json: async () => String(url).startsWith('/api/team/clients')
      ? { clients: [{ _id: 'c'.repeat(24), firstName: 'Pooja', lastName: 'Saxena', clientId: 'C-1', clientStatus: 'active', activePlanName: 'Weight Loss' }], pagination: { total: 1 } }
      : overview(canEdit),
  })) as any;
}

test('shows team totals, members with live counts, and the lead badge', async () => {
  mockFetch(true);
  render(<TeamPanel />);
  expect(await screen.findByText('Ravi HC')).toBeInTheDocument();
  expect(screen.getByText('Neha HC')).toBeInTheDocument();
  expect(screen.getByText('Full team access')).toBeInTheDocument();
  const tile = screen.getAllByText('Team members').find(el => el.tagName === 'P')!;
  expect(tile.nextSibling).toHaveTextContent('2');
  expect(screen.getByText('Clients').nextSibling).toHaveTextContent('3');
});

test('heads see the same panel marked view only', async () => {
  mockFetch(false);
  render(<TeamPanel />);
  expect(await screen.findByText('View only')).toBeInTheDocument();
});

test('a team lead\'s member clients open the full client profile for editing', async () => {
  mockFetch(true);
  render(<TeamPanel />);
  fireEvent.click(await screen.findByRole('button', { name: 'View clients of Ravi HC' }));
  const link = await screen.findByRole('link', { name: /Pooja Saxena/ });
  expect(link).toHaveAttribute('href', `/health-counselor/clients/${'c'.repeat(24)}`);
  await waitFor(() => expect((global.fetch as jest.Mock).mock.calls.some(([u]) => String(u).includes(`memberId=${'a'.repeat(24)}`))).toBe(true));
});

test('heads open team clients in the read-only journey', async () => {
  mockFetch(false);
  render(<TeamPanel />);
  fireEvent.click(await screen.findByRole('button', { name: 'View clients of Ravi HC' }));
  const link = await screen.findByRole('link', { name: /Pooja Saxena/ });
  expect(link).toHaveAttribute('href', `/team/clients/${'c'.repeat(24)}`);
});

test('the View button opens the member profile page (same page admin uses)', async () => {
  mockFetch(true);
  render(<TeamPanel />);
  const link = await screen.findByRole('link', { name: 'View profile of Ravi HC' });
  expect(link).toHaveAttribute('href', `/team/health-counselors/${'a'.repeat(24)}`);
});
