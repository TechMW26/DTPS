import React from 'react';
import {render, screen, fireEvent, waitFor} from '@testing-library/react';

jest.mock('sonner', () => ({toast: {success: jest.fn(), error: jest.fn()}}));
jest.mock('@/components/ui/select', () => {
  const R = require('react');
  const Ctx = R.createContext({value: '', onValueChange: (_: string) => undefined});
  return {
    Select: ({value, onValueChange, children}: any) => <Ctx.Provider value={{value, onValueChange}}>{children}</Ctx.Provider>,
    SelectTrigger: () => null,
    SelectValue: () => null,
    SelectContent: ({children}: any) => { const ctx = R.useContext(Ctx); return <select aria-label="Transfer to" value={ctx.value} onChange={(e: any) => ctx.onValueChange(e.target.value)}><option value="">pick</option>{children}</select>; },
    SelectItem: ({value, children}: any) => <option value={value}>{children}</option>,
  };
});
import {BulkTransferDialog} from '@/components/admin/BulkTransferDialog';

const clients = Array.from({length: 30}, (_, i) => ({_id: String(i).padStart(24, '0'), name: `Client ${i}`, clientCode: `C-${i}`, clientStatus: 'active', isPrimary: true}));
const options = {staff: {_id: 'a'.repeat(24), name: 'Old Dt', role: 'dietitian', status: 'inactive'}, clients, targets: [{_id: 'b'.repeat(24), name: 'New Dt', email: 'new@x.com'}]};

test('loads the clients, moves them in batches of 25 and keeps failures selected for a retry', async () => {
  const posts: any[] = [];
  global.fetch = jest.fn(async (_url: string, init?: any) => {
    if (!init) return {ok: true, json: async () => options};
    const body = JSON.parse(init.body);
    posts.push(body);
    const failed = body.clientIds.includes(clients[29]._id) ? [{clientId: clients[29]._id, error: 'Client is no longer assigned to this professional'}] : [];
    return {ok: true, json: async () => ({success: true, transferred: body.clientIds.filter((id: string) => !failed.some(f => f.clientId === id)), failed})};
  }) as any;
  window.confirm = jest.fn(() => true);
  const onDone = jest.fn();
  render(<BulkTransferDialog staffId={'a'.repeat(24)} open onOpenChange={() => undefined} onDone={onDone} />);

  expect(await screen.findByText('30 of 30 clients selected')).toBeTruthy();
  const button = screen.getByRole('button', {name: 'Transfer 30 clients'}) as HTMLButtonElement;
  expect(button.disabled).toBe(true);
  fireEvent.change(screen.getByLabelText('Transfer to'), {target: {value: 'b'.repeat(24)}});
  fireEvent.click(screen.getByRole('button', {name: 'Transfer 30 clients'}));

  await waitFor(() => expect(onDone).toHaveBeenCalled());
  expect(posts.map(p => p.clientIds.length)).toEqual([25, 5]);
  expect(posts.every(p => p.toId === 'b'.repeat(24))).toBe(true);
  expect(await screen.findByText(/Client 29: Client is no longer assigned/)).toBeTruthy();
  expect(screen.getByText('1 of 1 clients selected')).toBeTruthy();
});

test('unticked clients are not sent', async () => {
  const posts: any[] = [];
  global.fetch = jest.fn(async (_url: string, init?: any) => {
    if (!init) return {ok: true, json: async () => ({...options, clients: clients.slice(0, 3)})};
    const body = JSON.parse(init.body); posts.push(body);
    return {ok: true, json: async () => ({success: true, transferred: body.clientIds, failed: []})};
  }) as any;
  window.confirm = jest.fn(() => true);
  const onOpenChange = jest.fn();
  render(<BulkTransferDialog staffId={'a'.repeat(24)} open onOpenChange={onOpenChange} />);
  fireEvent.click(await screen.findByLabelText('Select Client 1'));
  fireEvent.change(screen.getByLabelText('Transfer to'), {target: {value: 'b'.repeat(24)}});
  fireEvent.click(screen.getByRole('button', {name: 'Transfer 2 clients'}));
  await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
  expect(posts[0].clientIds).toEqual([clients[0]._id, clients[2]._id]);
});
