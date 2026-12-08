const verifierTargets: unknown[] = [];
const cleared: number[] = [];
jest.mock('@/lib/firebase/fcmHelper', () => ({initializeFirebaseApp: async () => ({})}));
jest.mock('firebase/auth', () => ({
  getAuth: () => ({useDeviceLanguage: () => undefined}),
  inMemoryPersistence: {},
  setPersistence: async () => undefined,
  RecaptchaVerifier: class {
    constructor(_auth: unknown, target: unknown) {
      if (target instanceof HTMLElement && target.dataset.used) throw new Error('reCAPTCHA has already been rendered in this element');
      if (target instanceof HTMLElement) target.dataset.used = '1';
      verifierTargets.push(target);
    }
    clear() { cleared.push(1); }
  },
  signInWithPhoneNumber: async () => ({confirm: async () => undefined}),
}));
import {requestFirebasePhoneOtp} from '@/lib/firebase/phoneAuthClient';

test('resending an SMS code renders reCAPTCHA into a fresh element each time', async () => {
  document.body.innerHTML = '<div id="signin-firebase-recaptcha"></div>';
  await requestFirebasePhoneOtp('+918789282039', 'signin-firebase-recaptcha');
  await requestFirebasePhoneOtp('+918789282039', 'signin-firebase-recaptcha');
  const host = document.getElementById('signin-firebase-recaptcha')!;
  expect(verifierTargets).toHaveLength(2);
  expect(verifierTargets[0]).not.toBe(verifierTargets[1]);
  expect(verifierTargets.every((t) => t instanceof HTMLElement && host.contains(t) || t === verifierTargets[0])).toBe(true);
  expect(host.children).toHaveLength(1);
  expect(cleared).toHaveLength(1);
});
