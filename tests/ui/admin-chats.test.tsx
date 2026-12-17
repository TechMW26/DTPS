import React from 'react';
import {render, screen, fireEvent, waitFor} from '@testing-library/react';
import '@testing-library/jest-dom';

jest.mock('@/components/layout/DashboardLayout', () => ({__esModule: true, default: ({children}: any) => <main>{children}</main>}));
import AdminClientChatsPage from '@/app/admin/chats/page';

const CLIENT = '9'.repeat(24), DT = '2'.repeat(24), OLD = '1'.repeat(24);
const chat = (who: string) => ({
  total: 2, pagination: {page: 1, hasMore: false},
  messages: who === 'dietitian' ? [
    {_id: 'a', content: 'Hello from earlier', createdAt: '2026-11-01T05:00:00Z', sender: {_id: OLD, firstName: 'Old', lastName: 'Dt'}, receiver: {_id: CLIENT, firstName: 'Neeta'}},
    {_id: 'b', content: 'Thanks', createdAt: '2026-11-02T05:00:00Z', sender: {_id: CLIENT, firstName: 'Neeta'}, receiver: {_id: DT, firstName: 'New'}},
  ] : [],
});
let urls: string[] = [];
beforeEach(() => {
  urls = [];
  Element.prototype.scrollIntoView = jest.fn();
  global.fetch = jest.fn(async (url: string) => {
    urls.push(url);
    if (url.startsWith('/api/users?')) return {ok: true, json: async () => ({users: [{_id: CLIENT, firstName: 'Neeta', lastName: 'S', clientId: 'C-1001'}]})};
    return {ok: true, json: async () => chat(new URL('http://x' + url).searchParams.get('with')!)};
  }) as any;
});

test('search a client, read dietitian chats including an earlier dietitian, switch to HC chats', async () => {
  render(<AdminClientChatsPage />);
  fireEvent.change(screen.getByLabelText('Search clients'), {target: {value: 'Nee'}});
  fireEvent.click(await screen.findByText('Neeta S'));
  expect(await screen.findByText('Hello from earlier')).toBeInTheDocument();
  expect(screen.getByText('Old Dt \u2192 Neeta')).toBeInTheDocument();
  expect(screen.getByText('Neeta (client)')).toBeInTheDocument();
  expect(urls.some(u => u.startsWith(`/api/admin/chats/${CLIENT}?with=dietitian`))).toBe(true);
  fireEvent.click(screen.getByRole('tab', {name: 'Health counselor chats'}));
  expect(await screen.findByText('No health counselor chats for this client.')).toBeInTheDocument();
  await waitFor(() => expect(urls.some(u => u.includes('with=health_counselor'))).toBe(true));
});
