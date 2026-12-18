import React from 'react';
import '@testing-library/jest-dom';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import BookingsSection from '@/components/clientDashboard/BookingsSection';

let role = 'health_counselor';
jest.mock('next-auth/react', () => ({ useSession: () => ({ data: { user: { id: 'me', role } } }) }));
jest.mock('sonner', () => ({ toast: { error: jest.fn(), success: jest.fn() } }));

async function quickBook(dietitianId?: string) {
  global.fetch = jest.fn(async () => ({ ok: true, json: async () => ({ success: true, appointments: [] }) })) as any;
  const { container } = render(<BookingsSection clientId="client-1" clientName="Test Client" userRole="health_counselor" dietitianId={dietitianId} />);
  fireEvent.click(await screen.findByRole('button', { name: /Quick Book/ }));
  fireEvent.change(document.querySelector('input[type="date"]')!, { target: { value: '2040-01-10' } });
  fireEvent.change(document.querySelector('input[type="time"]')!, { target: { value: '10:00' } });
  fireEvent.click(screen.getByRole('button', { name: /Book Appointment/ }));
  await waitFor(() => expect((global.fetch as jest.Mock).mock.calls.some(([, o]) => o?.method === 'POST')).toBe(true));
  const [, init] = (global.fetch as jest.Mock).mock.calls.find(([, o]) => o?.method === 'POST');
  container.remove();
  return JSON.parse(init.body);
}

test('health counselor quick-books as themselves, not as the client\'s dietitian', async () => {
  role = 'health_counselor';
  expect((await quickBook('client-dietitian')).dietitianId).toBe('me');
});

test('admin still books for the given dietitian', async () => {
  role = 'admin';
  expect((await quickBook('client-dietitian')).dietitianId).toBe('client-dietitian');
});
