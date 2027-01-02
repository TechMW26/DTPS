import { redirect } from 'next/navigation';

export default function RmHome() {
  redirect('/rm/dashboard');
}
