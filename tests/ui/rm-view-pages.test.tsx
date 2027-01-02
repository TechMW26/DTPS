/** @jest-environment jsdom */
import React from 'react';
import {render, screen, fireEvent, waitFor, cleanup, act} from '@testing-library/react';
import '@testing-library/jest-dom';
jest.mock('@/components/layout/DashboardLayout', () => ({__esModule: true, default: ({children}: any) => <main>{children}</main>}));
import RmMessagesPage from '@/app/rm/messages/page';
import RmAppointmentsPage from '@/app/rm/appointments/page';
import RmDashboardPage from '@/app/rm/dashboard/page';

afterEach(cleanup);
const ok = (body: unknown) => ({ok: true, json: async () => body});
const inDays = (n: number) => new Date(Date.now() + n * 86400000).toISOString();
const inHours = (n: number) => new Date(Date.now() + n * 3600000).toISOString();
const clients = [
  {_id: 'c1', name: 'Asha K', code: 'C001', phone: '98', status: 'active', plan: {name: 'WL', start: inDays(-10), end: inDays(3)}, enrolledAt: inDays(-30), rmAssignedAt: inDays(-2), dietitian: 'Jyoti', healthCounselor: 'Hema'},
  {_id: 'c2', name: 'Bina R', code: 'C002', phone: '97', status: 'lead', plan: null, enrolledAt: inDays(-5), rmAssignedAt: inDays(-1), dietitian: null, healthCounselor: 'Hema'},
];
const appts = [
  {_id: 'a1', scheduledAt: inDays(-5), duration: 30, status: 'completed', type: 'follow-up', client: {_id: 'c1', name: 'Asha K', code: 'C001'}, dietitian: 'Jyoti', healthCounselor: null},
  {_id: 'a2', scheduledAt: inDays(2), duration: 30, status: 'scheduled', type: 'consultation', client: {_id: 'c2', name: 'Bina R', code: 'C002'}, dietitian: null, healthCounselor: 'Hema'},
];
let urls: string[] = [];
beforeEach(() => {
  urls = [];
  Element.prototype.scrollIntoView = jest.fn();
  global.fetch = jest.fn(async (url: string) => {
    urls.push(url);
    if (url === '/api/rm/clients') return ok({clients});
    if (url === '/api/rm/appointments') return ok({appointments: appts});
    if (url.startsWith('/api/rm/chats/')) return ok({total: 1, pagination: {page: 1, hasMore: false}, messages: [{_id: 'm', content: 'Hello Asha', createdAt: inDays(-1), sender: {_id: 'd', firstName: 'Jyoti'}, receiver: {_id: 'c1', firstName: 'Asha'}}]});
    return {ok: false, json: async () => ({error: 'unexpected ' + url})};
  }) as any;
});

test('RM messages: lists only their clients, reads a chat through the RM endpoint, and has no send box', async () => {
  render(<RmMessagesPage />);
  expect(await screen.findByText('Asha K')).toBeInTheDocument();
  expect(screen.getByText('Bina R')).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('Search clients'), {target: {value: 'C002'}});
  await waitFor(() => expect(screen.queryByText('Asha K')).toBeNull());
  fireEvent.change(screen.getByLabelText('Search clients'), {target: {value: ''}});
  fireEvent.click(await screen.findByText('Asha K'));
  expect(await screen.findByText('Hello Asha')).toBeInTheDocument();
  expect(urls.some(u => u.startsWith('/api/rm/chats/c1?with=dietitian'))).toBe(true);
  expect(urls.filter(u => u === '/api/rm/clients')).toHaveLength(1);
  expect(urls.some(u => u.startsWith('/api/users') || u.startsWith('/api/admin'))).toBe(false);
  expect(screen.queryByRole('textbox', {name: /message/i})).toBeNull();
  expect(screen.queryByRole('button', {name: /send/i})).toBeNull();
});

test('RM appointments: upcoming, past and search, with no action buttons', async () => {
  render(<RmAppointmentsPage />);
  expect(await screen.findByText('Bina R')).toBeInTheDocument();
  expect(screen.queryByText('Asha K')).toBeNull();
  fireEvent.click(screen.getByRole('tab', {name: 'Last 30 days'}));
  expect(screen.getByText('Asha K')).toBeInTheDocument();
  expect(screen.getByText('Asha K').closest('a')).toHaveAttribute('href', '/rm/clients/c1');
  fireEvent.change(screen.getByLabelText('Search appointments'), {target: {value: 'zzz'}});
  expect(screen.getByText('No appointments here.')).toBeInTheDocument();
  for (const name of [/cancel/i, /reschedule/i, /book/i, /edit/i, /delete/i]) expect(screen.queryByRole('button', {name})).toBeNull();
});

test('RM dashboard: client counts, plans ending soon and recent clients', async () => {
  render(<RmDashboardPage />);
  expect(await screen.findByText('3d left')).toBeInTheDocument();
  const total = screen.getByText('Total clients').parentElement!;
  expect(total).toHaveTextContent('2');
  const card = (label: string) => screen.getAllByText(label).find(el => el.tagName === 'P')!.parentElement!;
  expect(card('Active')).toHaveTextContent('1');
  expect(card('Lead')).toHaveTextContent('1');
  expect(card('Expired')).toHaveTextContent('0');
  expect(screen.getByText('1 in the next 7 days')).toBeInTheDocument();
  expect(screen.getAllByText('Bina R')[0].closest('a')).toHaveAttribute('href', '/rm/clients/c2');
});
