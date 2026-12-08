'use client';

import type { ConfirmationResult, RecaptchaVerifier } from 'firebase/auth';
import { initializeFirebaseApp } from '@/lib/firebase/fcmHelper';
import { COUNTRY_CODE_OPTIONS } from '@/lib/constants/countries';

export type PhoneOtpProvider = 'firebase' | 'whatsapp';

export const NATIVE_IOS_WHATSAPP_REASON = 'ios-native-app';

let recaptchaVerifier: RecaptchaVerifier | null = null;

interface NativeAppWindow extends Window {
    deviceType?: string;
    isNativeApp?: boolean;
}

/**
 * The native iOS wrapper cannot complete Firebase Web reCAPTCHA without
 * leaving older App Store builds. Keep Safari/PWA users on Firebase; only the
 * DTPS native iOS shell uses WhatsApp as its primary OTP channel.
 */
export function isNativeIosApp(): boolean {
    if (typeof window === 'undefined' || typeof navigator === 'undefined') return false;

    const nativeWindow = window as NativeAppWindow;
    return /DTPSApp\/iOS/i.test(navigator.userAgent)
        || (nativeWindow.isNativeApp === true && nativeWindow.deviceType === 'ios');
}

export function buildSignupPhonePrefillUrl(countryCode: string, phone: string): string {
    const params = new URLSearchParams({
        countryCode,
        phone: phone.replace(/\D/g, '').slice(0, 15),
    });
    return `/client-auth/signup?${params.toString()}`;
}

export function readSignupPhonePrefill(search: string): { countryCode: string; phone: string } | null {
    const params = new URLSearchParams(search);
    const countryCode = params.get('countryCode') || '';
    const phone = (params.get('phone') || '').replace(/\D/g, '').slice(0, 15);
    const supportedCountryCode = COUNTRY_CODE_OPTIONS.some((country) => country.code === countryCode);

    return supportedCountryCode && phone ? { countryCode, phone } : null;
}

export interface FirebasePhoneAuthError extends Error {
    code?: string;
}

export function getFirebaseErrorCode(error: unknown): string {
    if (error && typeof error === 'object' && 'code' in error) {
        return String((error as { code?: unknown }).code || 'firebase-service-unavailable');
    }
    return 'firebase-service-unavailable';
}

export function shouldFallbackToWhatsapp(error: unknown): boolean {
    return getWhatsappFallbackReason(error) !== null;
}

/**
 * Firebase adds client error codes over time. WhatsApp fallback must not stop
 * working merely because a service/configuration failure has a code this build
 * has not seen before. Only errors that need user correction or an abuse-limit
 * cooldown stay on the Firebase path.
 */
export function getWhatsappFallbackReason(error: unknown): string | null {
    const code = getFirebaseErrorCode(error);
    const nonFallbackReasons = new Set([
        'auth/invalid-phone-number',
        'auth/too-many-requests',
        'auth/invalid-verification-code',
        'auth/code-expired',
        'auth/session-expired',
    ]);

    if (nonFallbackReasons.has(code)) return null;

    const explicitReasons = new Set([
        'auth/billing-not-enabled',
        'auth/captcha-check-failed',
        'auth/configuration-not-found',
        'auth/internal-error',
        'auth/invalid-api-key',
        'auth/invalid-app-credential',
        'auth/missing-recaptcha-token',
        'auth/network-request-failed',
        'auth/operation-not-allowed',
        'auth/quota-exceeded',
        'auth/unauthorized-domain',
        'firebase-client-incompatible',
        'firebase-config-unavailable',
        'firebase-service-unavailable',
    ]);

    return explicitReasons.has(code) ? code : 'firebase-service-unavailable';
}

export function getPhoneAuthErrorMessage(error: unknown): string {
    switch (getFirebaseErrorCode(error)) {
        case 'auth/invalid-phone-number':
            return 'Please enter a valid phone number, including the correct country code.';
        case 'auth/invalid-verification-code':
            return 'The SMS code is incorrect. Please check it and try again.';
        case 'auth/code-expired':
        case 'auth/session-expired':
            return 'The SMS code has expired. Please request a new one.';
        case 'auth/too-many-requests':
            return 'Too many verification attempts. Please wait before trying again.';
        case 'auth/captcha-check-failed':
        case 'auth/missing-recaptcha-token':
            return 'Security verification failed. Please refresh the page and try again.';
        default:
            return 'SMS verification is temporarily unavailable.';
    }
}

export async function requestFirebasePhoneOtp(
    phone: string,
    recaptchaContainerId: string,
): Promise<ConfirmationResult> {
    clearFirebaseRecaptcha();
    const app = await initializeFirebaseApp();
    if (!app) {
        const error = new Error('Firebase client configuration is unavailable') as FirebasePhoneAuthError;
        error.code = 'firebase-config-unavailable';
        throw error;
    }

    const { getAuth, inMemoryPersistence, RecaptchaVerifier, setPersistence, signInWithPhoneNumber } = await import('firebase/auth');
    const auth = getAuth(app);
    auth.useDeviceLanguage();
    await setPersistence(auth, inMemoryPersistence);
    // Render every attempt into a fresh element. Reusing the same element after clear()
    // makes a resend fail with a reCAPTCHA error, which then wrongly pushes the client to WhatsApp.
    const host = typeof document === 'undefined' ? null : document.getElementById(recaptchaContainerId);
    if (host) host.innerHTML = '';
    const slot = host ? host.appendChild(document.createElement('div')) : recaptchaContainerId;
    recaptchaVerifier = new RecaptchaVerifier(auth, slot, {
        size: 'invisible',
    });

    try {
        return await signInWithPhoneNumber(auth, phone, recaptchaVerifier);
    } catch (error) {
        clearFirebaseRecaptcha();
        throw error;
    }
}

export async function confirmFirebasePhoneOtp(
    confirmationResult: ConfirmationResult,
    code: string,
): Promise<string> {
    const credential = await confirmationResult.confirm(code);
    const idToken = await credential.user.getIdToken(true);
    // DTPS uses NextAuth for the durable session; Firebase is only the proof of
    // phone ownership, so keep its browser session ephemeral.
    const { getAuth, signOut } = await import('firebase/auth');
    await signOut(getAuth()).catch(() => undefined);
    return idToken;
}

export function clearFirebaseRecaptcha(): void {
    if (recaptchaVerifier) {
        recaptchaVerifier.clear();
        recaptchaVerifier = null;
    }
}
