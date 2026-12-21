import React from 'react';
import '@testing-library/jest-dom';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { toast } from 'sonner';
import BookingsSection from '@/components/clientDashboard/BookingsSection';

let role = 'admin';
jest.mock('next-auth/react', () => ({ useSession: () => ({ data: { user: { id: 'me', role } } }) }));
jest.mock('sonner', () => ({ toast: { error: jest.fn(), success: jest.fn() } }));

function setup(dietitianId?: string) {
  global.fetch = jest.fn(async () => ({ ok: true, json: async () => ({ success: true, appointments: [] }) })) as any;
  return render(<BookingsSection clientId="client-1" clientName="Test Client" userRole={role as any} dietitianId={dietitianId} />);
}
async function fillAndBook() {
  fireEvent.click(await screen.findByRole('button', { name: /Quick Book/ }));
  fireEvent.change(document.querySelector('input[type="date"]')!, { target: { value: '2040-01-10' } });
  fireEvent.change(document.querySelector('input[type="time"]')!, { target: { value: '10:00' } });
  fireEvent.click(screen.getByRole('button', { name: /Book Appointment/ }));
}
const posts = () => (global.fetch as jest.Mock).mock.calls.filter(([, o]) => o?.method === 'POST');

test('admin on a client profile never books as themselves when the client has no dietitian', async () => {
  role = 'admin';
  setup(undefined);
  await fillAndBook();
  await waitFor(() => expect(toast.error).toHaveBeenCalledWith(expect.stringContaining('no dietitian assigned')));
  expect(posts()).toHaveLength(0);
});

test('admin books with the client\'s assigned dietitian', async () => {
  role = 'admin';
  setup('client-dietitian');
  await fillAndBook();
  await waitFor(() => expect(posts()).toHaveLength(1));
  expect(JSON.parse(posts()[0][1].body)).toMatchObject({ dietitianId: 'client-dietitian', clientId: 'client-1' });
});

test('dietitian still books as themselves', async () => {
  role = 'dietitian';
  setup('client-dietitian');
  await fillAndBook();
  await waitFor(() => expect(posts()).toHaveLength(1));
  expect(JSON.parse(posts()[0][1].body).dietitianId).toBe('me');
});

test('Advanced Booking opens the booking page that works for every staff role, with the client pre-selected', async () => {
  role = 'health_counselor';
  setup('client-dietitian');
  const link = await screen.findByRole('link', { name: /Advanced Booking/ });
  expect(link).toHaveAttribute('href', '/appointments/unified-booking?clientId=client-1');
});
