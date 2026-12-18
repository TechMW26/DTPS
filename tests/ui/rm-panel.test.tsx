/** @jest-environment jsdom */
import React from 'react';
import {render, screen, fireEvent, waitFor, cleanup} from '@testing-library/react';
import '@testing-library/jest-dom';
jest.mock('@/components/layout/DashboardLayout', () => ({__esModule: true, default: ({children}: any) => <main>{children}</main>}));
jest.mock('sonner', () => ({toast: {success: jest.fn(), error: jest.fn()}}));
import {RmClientList} from '@/components/rm/RmClientList';
import {ClientJourney} from '@/components/rm/ClientJourney';
import {AssignRmDialog} from '@/components/rm/AssignRmDialog';

afterEach(cleanup);
const ok = (body: unknown) => ({ok: true, json: async () => body});
const inDays = (n: number) => new Date(Date.now() + n * 86400000).toISOString();

test('RM sees their clients with status filters and links to the journey', async () => {
  global.fetch = jest.fn(async () => ok({clients: [
    {_id: 'c1', name: 'Asha K', code: 'C001', phone: '9', status: 'active', plan: {name: 'Weight Loss', start: inDays(-10), end: inDays(5)}, enrolledAt: inDays(-30), rmAssignedAt: inDays(-3), dietitian: 'Jyoti', healthCounselor: 'Hema'},
    {_id: 'c2', name: 'Bina', code: '', phone: '', status: 'inactive', plan: null, enrolledAt: inDays(-90), rmAssignedAt: null, dietitian: null, healthCounselor: 'Hema'},
  ]})) as any;
  render(<RmClientList />);
  expect(await screen.findByText('Asha K')).toBeInTheDocument();
  expect(screen.getByText('Asha K').closest('a')).toHaveAttribute('href', '/rm/clients/c1');
  expect(screen.getByText('5d left')).toBeInTheDocument();
  expect(screen.getByText(/1 ending in 7 days/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', {name: /^Expired/}));
  expect(screen.queryByText('Asha K')).toBeNull();
  expect(screen.getByText('Bina')).toBeInTheDocument();
});

test('journey shows team, timeline with filters, and the other sections', async () => {
  global.fetch = jest.fn(async () => ok({
    client: {_id: 'c1', name: 'Asha K', code: 'C001', phone: '9', email: '', status: 'active', enrolledAt: inDays(-30), source: 'Instagram', onHold: false, currentPlan: {name: 'Weight Loss', start: inDays(-10), end: inDays(20)}},
    team: {originalHealthCounselor: 'Hema', healthCounselor: 'Hema', secondaryHealthCounselors: [], dietitian: 'Neha', secondaryDietitians: [], dietitianAssignedAt: inDays(-29), rm: 'Riya', rmAssignedAt: inDays(-3)},
    events: [
      {at: inDays(-3), kind: 'rm', title: 'RM assigned', detail: 'RM: Riya', by: {name: 'Hema', role: 'Health Counselor'}},
      {at: inDays(-29), kind: 'assignment', title: 'Client transferred / team changed', detail: 'Primary dietitian: Jyoti -> Neha', by: {name: 'Admin', role: 'Admin'}},
      {at: inDays(-30), kind: 'enrolled', title: 'Client enrolled', detail: 'Source: Instagram', by: null},
    ],
    plans: [{_id: 'p1', name: 'Phase 1', status: 'active', phase: 1, start: inDays(-10), end: inDays(20), createdAt: inDays(-11), firstPublishedAt: inDays(-10), lastPublishedAt: inDays(-10), republishCount: 1, updatedAt: inDays(-5), isExtendedPlan: false, frozenDays: 0, freezeCount: 0, deletedAt: null, deletionReason: null, dietitian: 'Neha'}],
    purchases: [], notes: [{_id: 'n1', topic: 'General', content: 'Prefers evening calls', createdAt: inDays(-20), by: {name: 'Hema', role: 'Health Counselor'}}],
    followUps: [], transfers: [{at: inDays(-29), by: 'Admin (Admin)', change: 'Primary dietitian: Jyoti -> Neha'}],
  })) as any;
  render(<ClientJourney clientId="c1" />);
  expect(await screen.findByRole('heading', {name: 'Asha K'})).toBeInTheDocument();
  expect(screen.getByText('View only')).toBeInTheDocument();
  expect(screen.getByText('Riya')).toBeInTheDocument();
  expect(screen.getByText('Client enrolled')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', {name: /RM 1/}));
  expect(screen.queryByText('Client enrolled')).toBeNull();
  expect(screen.getByText('RM assigned')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('tab', {name: /Diet plans/}));
  expect(screen.getByText('Phase 1')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('tab', {name: /Notes/}));
  expect(screen.getByText('Prefers evening calls')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('tab', {name: /Transfers/}));
  expect(screen.getByText('Primary dietitian: Jyoti -> Neha')).toBeInTheDocument();
});

test('journey shows the reason when the RM may not open a client', async () => {
  global.fetch = jest.fn(async () => ({ok: false, json: async () => ({error: 'This client is not assigned to you'})})) as any;
  render(<ClientJourney clientId="c9" />);
  expect(await screen.findByRole('alert')).toHaveTextContent('This client is not assigned to you');
});

test('health counselor picks an RM for a client', async () => {
  const calls: any[] = [];
  global.fetch = jest.fn(async (url: string, init?: any) => {
    calls.push([url, init?.method || 'GET', init?.body]);
    return init?.method === 'PATCH' ? ok({success: true}) : ok({rms: [{_id: 'r1', name: 'Riya', email: 'riya@x.com'}], current: null});
  }) as any;
  const onOpenChange = jest.fn();
  render(<AssignRmDialog clientId="c1" clientName="Asha" open onOpenChange={onOpenChange} />);
  fireEvent.click(await screen.findByText('Riya'));
  await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
  expect(calls).toContainEqual(['/api/clients/c1/rm', 'PATCH', JSON.stringify({rmId: 'r1'})]);
});
