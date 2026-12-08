'use client';

import {readOtpResponse} from '@/lib/auth/otp-response';
import { useState, useEffect, useRef } from 'react';
import { signIn, getSession, useSession } from 'next-auth/react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Alert, AlertDescription } from '@/components/ui/alert';
import './signin.css';
import { Eye, EyeOff, Mail, Lock, ArrowLeft, ShieldCheck, Phone, MessageSquare, Flag } from 'lucide-react';
import { signInSchema, SignInInput } from '@/lib/validations/auth';
import { validateLoginPhone, loginPhoneMaxLength, loginPhoneLengths, cleanLoginPhoneInput } from '@/lib/validations/login-phone';
import { COUNTRY_CODE_OPTIONS } from '@/lib/constants/countries';
import Image from 'next/image';
import type { ConfirmationResult } from 'firebase/auth';
import {
  buildSignupPhonePrefillUrl,
  clearFirebaseRecaptcha,
  confirmFirebasePhoneOtp,
  getPhoneAuthErrorMessage,
  getWhatsappFallbackReason,
  isNativeIosApp,
  NATIVE_IOS_WHATSAPP_REASON,
  requestFirebasePhoneOtp,
  type PhoneOtpProvider,
} from '@/lib/firebase/phoneAuthClient';

type LoginMode = 'otp' | 'email';
type OTPStep = 'phone' | 'verify';

export default function ClientSignInPage() {
  const router = useRouter();
  const { data: session, status } = useSession();
  const [isLoading, setIsLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [mounted, setMounted] = useState(false);
  const redirectAttemptedRef = useRef(false);

  // OTP login state
  const [loginMode, setLoginMode] = useState<LoginMode>('otp');
  const [otpStep, setOtpStep] = useState<OTPStep>('phone');
  const [countryCode, setCountryCode] = useState('+91');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [otp, setOtp] = useState(Array(6).fill(''));
  const [otpSent, setOtpSent] = useState(false);
  const [resendTimer, setResendTimer] = useState(0);
  const [otpProvider, setOtpProvider] = useState<PhoneOtpProvider>('firebase');
  const [authIntent, setAuthIntent] = useState('');
  const [deliveryNotice, setDeliveryNotice] = useState('');
  const [nativeIosApp, setNativeIosApp] = useState(false);
  const [registrationPrompt, setRegistrationPrompt] = useState<{ message: string; href: string } | null>(null);
  const otpInputRefs = useRef<(HTMLInputElement | null)[]>([]);
  const confirmationResultRef = useRef<ConfirmationResult | null>(null);
  const firebaseIdTokenRef = useRef('');

  useEffect(() => {
    setNativeIosApp(isNativeIosApp());
    setMounted(true);
    return () => clearFirebaseRecaptcha();
  }, []);

  // Resend timer countdown
  useEffect(() => {
    if (resendTimer > 0) {
      const timer = setTimeout(() => setResendTimer(resendTimer - 1), 1000);
      return () => clearTimeout(timer);
    }
  }, [resendTimer]);

  // Redirect if already logged in
  useEffect(() => {
    if (!mounted) return;
    if (status !== 'authenticated' || !session?.user) return;
    if (redirectAttemptedRef.current) return;

    // Prevent navigation ping-pong loops (common in mobile/webview when cookies/session fail)
    const now = Date.now();
    const lockUntil = Number(sessionStorage.getItem('dtps:authRedirectLockUntil') || '0');
    if (lockUntil && now < lockUntil) {
      return;
    }

    redirectAttemptedRef.current = true;
    sessionStorage.setItem('dtps:authRedirectLockUntil', String(now + 2000));

    const role = (session.user.role || '').toLowerCase();
    if (role === 'client') {
      router.replace('/user');
    } else if (role.includes('admin')) {
      router.replace('/dashboard/admin');
    } else if (role === 'dietitian') {
      router.replace('/dashboard/dietitian');
    } else if (role === 'health_counselor') {
      router.replace('/health-counselor/clients');
    }
  }, [mounted, status, session?.user, router]);

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<SignInInput>({
    resolver: zodResolver(signInSchema),
  });

  // Handle OTP input change
  const handleOtpChange = (index: number, value: string) => {
    if (value.length > 1) {
      const pastedDigits = value.replace(/\D/g, '').slice(0, otp.length).split('');
      const newOtp = [...otp];
      pastedDigits.forEach((digit, i) => {
        if (index + i < otp.length) {
          newOtp[index + i] = digit;
        }
      });
      setOtp(newOtp);
      const nextIndex = Math.min(index + pastedDigits.length, otp.length - 1);
      otpInputRefs.current[nextIndex]?.focus();
      return;
    }

    if (!/^\d*$/.test(value)) return; // Only allow digits

    const newOtp = [...otp];
    newOtp[index] = value;
    setOtp(newOtp);

    // Auto-focus next input
    if (value && index < otp.length - 1) {
      otpInputRefs.current[index + 1]?.focus();
    }
  };

  // Handle OTP input keydown
  const handleOtpKeyDown = (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace' && !otp[index] && index > 0) {
      otpInputRefs.current[index - 1]?.focus();
    }
  };

  const requestWhatsappFallback = async (intent: string, fallbackReason: string) => {
    const response = await fetch('/api/auth/otp/send', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        channel: 'whatsapp-fallback',
        authIntent: intent,
        fallbackReason,
      }),
    });
    const data = await readOtpResponse(response);
    if (!response.ok || !data.success) throw new Error(data.error || 'Unable to send a verification code.');
    confirmationResultRef.current = null;
    setOtpProvider('whatsapp');
    setOtp(Array(data.codeLength || 4).fill(''));
    setDeliveryNotice(data.message);
  };

  const handleSendOtp = async () => {
    // Strip non-digits and remove leading zeros (e.g. UK local 07911... → 7911...)
    const localDigits = phoneNumber.replace(/\D/g, '');
    const phoneValidation = validateLoginPhone(`${countryCode}${localDigits}`, countryCode);
    if (!phoneValidation.isValid) {
      setError(phoneValidation.error || 'Please enter a valid phone number');
      return;
    }

    setIsLoading(true);
    setError('');
    setRegistrationPrompt(null);

    try {
      const response = await fetch('/api/auth/otp/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone: phoneValidation.normalized }),
      });

      const data = await readOtpResponse(response);

      if (!response.ok || !data.success) {
        if (response.status === 404 && data.code === 'client-not-found') {
          setRegistrationPrompt({
            message: data.error,
            href: buildSignupPhonePrefillUrl(countryCode, localDigits),
          });
          return;
        }
        setError(data.error || 'Failed to send OTP. Please try again.');
        return;
      }

      setAuthIntent(data.authIntent);
      firebaseIdTokenRef.current = '';
      if (nativeIosApp) {
        await requestWhatsappFallback(data.authIntent, NATIVE_IOS_WHATSAPP_REASON);
      } else {
        try {
          if (!data.firebaseAvailable) {
            const configError = Object.assign(new Error('Firebase is unavailable'), {
              code: 'firebase-config-unavailable',
            });
            throw configError;
          }
          confirmationResultRef.current = await requestFirebasePhoneOtp(
            phoneValidation.normalized!,
            'signin-firebase-recaptcha',
          );
          setOtpProvider('firebase');
          setOtp(Array(data.codeLength || 6).fill(''));
          setDeliveryNotice('We sent a 6-digit verification code by SMS. Standard messaging rates may apply.');
        } catch (firebaseError) {
          const fallbackReason = getWhatsappFallbackReason(firebaseError);
          if (!fallbackReason) {
            setError(getPhoneAuthErrorMessage(firebaseError));
            return;
          }
          await requestWhatsappFallback(data.authIntent, fallbackReason);
        }
      }

      setOtpSent(true);
      setOtpStep('verify');
      setResendTimer(60);
    } catch (err) {
      console.error('Send OTP error:', err);
      const sendError = (err instanceof Error
        ? err.message
        : 'Failed to send OTP. Please check your connection and try again.');
      // A failed resend does not cancel the code that was already sent, so the client can still use it.
      setError(otpStep === 'verify'
        ? `${sendError} If you already received a code, you can still enter it and tap Verify & Login.`
        : sendError);
    } finally {
      setIsLoading(false);
    }
  };

  // Verify OTP
  const handleVerifyOtp = async () => {
    const otpValue = otp.join('');
    if (otpValue.length !== otp.length) {
      setError(`Please enter the complete ${otp.length}-digit code.`);
      return;
    }

    const localDigitsVerify = phoneNumber.replace(/\D/g, '');
    const phoneValidation = validateLoginPhone(`${countryCode}${localDigitsVerify}`, countryCode);
    if (!phoneValidation.isValid) {
      setError(phoneValidation.error || 'Please enter a valid phone number');
      return;
    }

    setIsLoading(true);
    setError('');

    try {
      let idToken = firebaseIdTokenRef.current;
      if (otpProvider === 'firebase' && !idToken) {
        if (!confirmationResultRef.current) {
          setError('This SMS verification session has expired. Please request a new code.');
          return;
        }
        try {
          idToken = await confirmFirebasePhoneOtp(confirmationResultRef.current, otpValue);
          firebaseIdTokenRef.current = idToken;
        } catch (firebaseError) {
          setError(getPhoneAuthErrorMessage(firebaseError));
          return;
        }
      }

      const response = await fetch('/api/auth/otp/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          provider: otpProvider,
          authIntent,
          ...(otpProvider === 'firebase' ? { idToken } : { otp: otpValue }),
        }),
      });

      const data = await readOtpResponse(response);

      if (!response.ok || !data.success) {
        setError(data.error || 'Invalid OTP. Please try again.');
        return;
      }

      // OTP verified - now sign in with the token
      // We'll use NextAuth credentials provider with a special OTP token
      const result = await signIn('credentials', {
        email: data.user.email,
        otpToken: data.token, // Special token for OTP login
        loginContext: 'client',
        redirect: false,
        callbackUrl: '/user',
      });

      if (result?.error) {
        setError('Login failed. Please try again.');
        return;
      }

      if (result?.ok) {
        redirectAttemptedRef.current = true;
        sessionStorage.setItem('dtps:authRedirectLockUntil', String(Date.now() + 3000));
        window.location.href = data.redirectUrl || '/user';
        return;
      }
    } catch (err) {
      console.error('Verify OTP error:', err);
      setError('Verification failed. Please check your connection and try again.');
    } finally {
      setIsLoading(false);
    }
  };

  // Resend OTP
  const handleResendOtp = async () => {
    if (resendTimer > 0) return;
    await handleSendOtp();
  };

  // Switch login mode
  const switchToEmailLogin = () => {
    setLoginMode('email');
    setError('');
    setOtpStep('phone');
    setOtpSent(false);
    setOtp(Array(6).fill(''));
    setDeliveryNotice('');
    setRegistrationPrompt(null);
    clearFirebaseRecaptcha();
  };

  const switchToOtpLogin = () => {
    setLoginMode('otp');
    setError('');
  };

  const onSubmit = async (data: SignInInput) => {
    setIsLoading(true);
    setError('');

    try {
      const result = await signIn('credentials', {
        email: data.email,
        password: data.password,
        loginContext: 'client',
        redirect: false,
        callbackUrl: '/user',
      });

      if (result?.error) {
        // Handle specific error types
        if (result.error === 'CredentialsSignin') {
          setError('Wrong email or password. Please try again.');
        } else if (result.error === 'Configuration') {
          setError('Server configuration error. Please try again later.');
        } else {
          setError(result.error || 'Wrong email or password');
        }
        return;
      }

      if (result?.ok) {
        // Login succeeded! Mark that we're redirecting to prevent loops
        redirectAttemptedRef.current = true;
        sessionStorage.setItem('dtps:authRedirectLockUntil', String(Date.now() + 3000));

        // Try to get session to verify role, but don't block on it
        try {
          const sessionData = await Promise.race([
            getSession(),
            new Promise<null>((resolve) => setTimeout(() => resolve(null), 1000))
          ]) as any;

          // If we got session and user is NOT a client, show error
          if (sessionData?.user && sessionData.user.role !== 'client') {
            setError('This login is for clients only. Please use the main login page.');
            setIsLoading(false);
            return;
          }
        } catch {
          // Ignore - we'll navigate anyway
        }

        // Use window.location for reliable full page navigation
        // This ensures cookies are properly set and session is established
        // Works better than router.replace() in webviews and avoids "stuck loading" issue
        window.location.href = '/user';
        return;
      }
    } catch (err) {
      console.error('Sign in error:', err);
      setError('An unexpected error occurred. Please check your connection and try again.');
    } finally {
      setIsLoading(false);
    }
  };

  // Show loading while checking session
  if (!mounted || status === 'loading') {
    return (
      <div className="flex items-center justify-center min-h-screen bg-white">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-t-2 border-b-2 border-[#E06A26] mx-auto mb-4"></div>
          <p className="text-gray-600">Loading...</p>
        </div>
      </div>
    );
  }

  // If already authenticated, redirect effect will run; don't show any intermediate UI.
  if (status === 'authenticated') {
    return (
      <div className="flex items-center justify-center min-h-screen bg-white">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-t-2 border-b-2 border-[#E06A26] mx-auto mb-4"></div>
          <p className="text-gray-600">Loading...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="client-signin">
      <main className="signin-stage">
        <section className="signin-card" aria-labelledby="signin-title">
          <div className="signin-brand">
            <Image src="/images/dtps-logo.png" alt="DTPS" width={64} height={64} priority className="rounded-2xl" />
            <span>DTPS <span className="signin-brand-caption">Your wellness companion</span></span>
          </div>
          <div className="signin-intro">
            <span className="signin-eyebrow">A little care, every day</span>
            <h1 id="signin-title">Welcome back<span>.</span></h1>
            <p>Your next healthy step starts here.</p>
          </div>

          {error && (
            <Alert variant="destructive" className="mb-4 text-red-700 border-red-200 bg-red-50">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}

          {registrationPrompt && (
            <Alert className="mb-4 border-[#3AB1A0]/30 bg-[#3AB1A0]/5 text-gray-700">
              <AlertDescription className="space-y-3">
                <p>{registrationPrompt.message}</p>
                <Link
                  href={registrationPrompt.href}
                  className="inline-flex min-h-11 w-full items-center justify-center rounded-xl bg-[#61a035] px-4 py-2.5 font-semibold text-white transition-colors hover:bg-[#60953a] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#61a035] focus-visible:ring-offset-2"
                >
                  Create Account
                </Link>
              </AlertDescription>
            </Alert>
          )}

          {/* OTP Login (Default) */}
          {loginMode === 'otp' && (
            <div className="signin-form w-full space-y-5" key="phone">
              <div id="signin-firebase-recaptcha" className="h-0 overflow-hidden" />
              {otpStep === 'phone' && (
                <>
                  {/* Phone Input */}
                  <div className="space-y-2">
                    <label htmlFor="signin-phone" className="text-sm font-medium text-gray-700">Phone number</label>
                    <div className="signin-phone-field flex items-center h-12 sm:h-14 bg-[#3AB1A0]/5 border border-[#3AB1A0]/20 rounded-xl overflow-hidden px-2">
                      <Select value={countryCode} onValueChange={(code) => { setCountryCode(code); setPhoneNumber(''); setError(''); setRegistrationPrompt(null); }}>
                        <SelectTrigger aria-label="Country calling code" className="w-24 h-full border-0 bg-transparent px-2 focus:ring-0 focus:outline-none text-sm">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent className="max-h-60">
                          {COUNTRY_CODE_OPTIONS.map((country) => (
                            <SelectItem key={`${country.code}-${country.country}`} value={country.code}>
                              <span className="flex items-center gap-2">
                                <Flag aria-hidden="true" className="h-4 w-4 text-gray-500" />
                                <span>{country.code}</span>
                              </span>
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>

                      <div className="w-px h-6 bg-[#3AB1A0]/20 mx-2" />
                      <Phone className="w-5 h-5 text-gray-500 mr-2 shrink-0" />

                      <Input
                        id="signin-phone"
                        type="tel"
                        autoComplete="tel-national"
                        inputMode="tel"
                        aria-describedby="signin-phone-help signin-phone-length"
                        placeholder="Phone number"
                        value={phoneNumber}
                        onChange={(e) => {
                          setPhoneNumber(cleanLoginPhoneInput(e.target.value, countryCode));
                          setRegistrationPrompt(null);
                        }}
                        onPaste={(e) => {
                          // Normalize the complete clipboard before the browser applies maxLength.
                          e.preventDefault();
                          setPhoneNumber(cleanLoginPhoneInput(e.clipboardData.getData('text'), countryCode));
                          setRegistrationPrompt(null);
                        }}
                        className="flex-1 h-full border-0 outline-none bg-transparent text-black placeholder:text-gray-400 focus:outline-none focus:ring-0 focus-visible:ring-0 focus-visible:outline-none shadow-none"
                        maxLength={loginPhoneMaxLength(countryCode)}
                      />
                    </div>
                    <p id="signin-phone-length" className="text-xs text-gray-500" aria-live="polite">
                      {loginPhoneLengths(countryCode).length === 1 ? `${loginPhoneMaxLength(countryCode)} digits` : `Up to ${loginPhoneMaxLength(countryCode)} digits`} excluding {countryCode}. {phoneNumber.length}/{loginPhoneMaxLength(countryCode)}
                    </p>
                    <p id="signin-phone-help" className="text-xs text-gray-500 flex items-start gap-1.5 leading-5">
                      <MessageSquare aria-hidden="true" className="mt-1 h-3 w-3 shrink-0" />
                      {nativeIosApp
                        ? 'We will send your verification code on WhatsApp'
                        : 'We’ll send a secure verification code by SMS.'}
                    </p>
                  </div>

                  {/* Send OTP Button */}
                  <Button
                    type="button"
                    onClick={handleSendOtp}
                    aria-busy={isLoading}
                    className="signin-primary w-full h-12 text-white font-semibold text-base rounded-xl"
                    disabled={isLoading || !validateLoginPhone(`${countryCode}${phoneNumber}`,countryCode).isValid}
                  >
                    {isLoading ? 'Sending OTP...' : 'Send OTP'}
                  </Button>
                </>
              )}

              {otpStep === 'verify' && (
                <>
                  <div className="space-y-2 text-center">
                    <p className="text-sm text-gray-600">
                      Enter the {otp.length}-digit code sent by {otpProvider === 'firebase' ? 'SMS' : 'WhatsApp'} to
                      <br />
                      <span className="font-semibold text-gray-800">{countryCode} {phoneNumber}</span>
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setOtpStep('phone');
                        setError('');
                        setDeliveryNotice('');
                        clearFirebaseRecaptcha();
                      }}
                      className="mx-auto inline-flex min-h-11 items-center justify-center gap-1.5 rounded-lg px-3 text-sm font-medium text-gray-600 transition-colors hover:bg-gray-50 hover:text-gray-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3AB1A0]"
                    >
                      <ArrowLeft className="h-4 w-4" />
                      Change number
                    </button>
                  </div>

                  {/* OTP Input */}
                  <div className="flex justify-center gap-2 sm:gap-3">
                    {otp.map((digit, index) => (
                      <Input
                        key={index}
                        ref={(el) => { otpInputRefs.current[index] = el; }}
                        type="text"
                        inputMode="numeric"
                        autoComplete={index === 0 ? 'one-time-code' : 'off'}
                        aria-label={`Verification code digit ${index + 1}`}
                        maxLength={index === 0 ? otp.length : 1}
                        value={digit}
                        onChange={(e) => handleOtpChange(index, e.target.value)}
                        onKeyDown={(e) => handleOtpKeyDown(index, e)}
                        className="min-w-0 w-full max-w-12 h-12 text-center text-xl font-bold bg-[#3AB1A0]/5 border-[#3AB1A0]/20 text-black rounded-xl focus:border-[#3AB1A0] focus:ring-[#3AB1A0] focus:bg-white"
                      />
                    ))}
                  </div>

                  {/* Verify OTP Button */}
                  <Button
                    type="button"
                    onClick={handleVerifyOtp}
                    aria-busy={isLoading}
                    className="signin-primary w-full h-12 text-white font-semibold text-base rounded-xl"
                    disabled={isLoading || otp.join('').length !== otp.length}
                  >
                    {isLoading ? 'Verifying...' : 'Verify & Login'}
                  </Button>

                  {deliveryNotice && (
                    <p className="text-center text-xs leading-5 text-gray-500">{deliveryNotice}</p>
                  )}

                  {/* Resend OTP */}
                  <div className="text-center">
                    {resendTimer > 0 ? (
                      <p className="text-sm text-gray-500">
                        Resend OTP in <span className="font-semibold">{resendTimer}s</span>
                      </p>
                    ) : (
                      <button
                        type="button"
                        onClick={handleResendOtp}
                        disabled={isLoading}
                        className="min-h-11 rounded-lg px-3 text-sm font-semibold text-[#E06A26] hover:bg-orange-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E06A26]"
                      >
                        Resend OTP
                      </button>
                    )}
                  </div>
                </>
              )}

              {/* Divider */}
              <div className="relative my-6">
                <div className="absolute inset-0 flex items-center">
                  <div className="w-full border-t border-gray-200"></div>
                </div>
                <div className="relative flex justify-center text-sm">
                  <span className="px-4 bg-white text-gray-500">or</span>
                </div>
              </div>

              {/* Switch to Email Login */}
              <button
                type="button"
                disabled={isLoading}
                onClick={switchToEmailLogin}
                className="w-full h-12 sm:h-14 border-2 border-gray-200 text-gray-700 font-semibold text-base rounded-xl hover:bg-gray-50 transition-colors flex items-center justify-center gap-2"
              >
                <Mail className="w-5 h-5" />
                Login with Email
              </button>
            </div>
          )}

          {/* Email Login (Alternative) */}
          {loginMode === 'email' && (
            <form onSubmit={handleSubmit(onSubmit)} className="signin-form w-full space-y-4" key="email" aria-busy={isLoading}>
              {/* Email Input */}
              <div className="space-y-2">
                <label htmlFor="signin-email" className="text-sm font-medium text-gray-700">Email</label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 flex items-center pl-4 pointer-events-none">
                    <Mail className="w-5 h-5 text-gray-500" />
                  </div>
                  <Input
                    id="signin-email"
                    autoComplete="email"
                    aria-invalid={!!errors.email}
                    aria-describedby={errors.email ? "signin-email-error" : undefined}
                    type="email"
                    placeholder="Enter your email"
                    {...register('email')}
                    className={`h-12 sm:h-14 pl-12 bg-[#3AB1A0]/5 border-[#3AB1A0]/20 text-black placeholder:text-gray-400 rounded-xl focus:border-[#3AB1A0] focus:ring-[#3AB1A0] focus:bg-white ${errors.email ? 'border-red-500' : ''}`}
                  />
                </div>
                {errors.email && (
                  <p id="signin-email-error" role="alert" className="text-sm text-red-700">{errors.email.message}</p>
                )}
              </div>

              {/* Password Input */}
              <div className="space-y-2">
                <label htmlFor="signin-password" className="text-sm font-medium text-gray-700">Password</label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 flex items-center pl-4 pointer-events-none">
                    <Lock className="w-5 h-5 text-gray-500" />
                  </div>
                  <Input
                    id="signin-password"
                    autoComplete="current-password"
                    aria-invalid={!!errors.password}
                    aria-describedby={errors.password ? 'signin-password-error' : undefined}
                    type={showPassword ? 'text' : 'password'}
                    placeholder="••••••••"
                    {...register('password')}
                    className={`h-12 sm:h-14 pl-12 pr-12 bg-[#3AB1A0]/5 border-[#3AB1A0]/20 text-black placeholder:text-gray-400 rounded-xl focus:border-[#3AB1A0] focus:ring-[#3AB1A0] focus:bg-white ${errors.password ? 'border-red-500' : ''}`}
                  />
                  <button
                    type="button"
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    aria-pressed={showPassword}
                    className="absolute inset-y-0 right-0 flex min-w-11 items-center justify-center"
                    onClick={() => setShowPassword(!showPassword)}
                  >
                    {showPassword ? (
                      <Eye className="w-5 h-5 text-gray-500" />
                    ) : (
                      <EyeOff className="w-5 h-5 text-gray-500" />
                    )}
                  </button>
                </div>
                {errors.password && (
                  <p id="signin-password-error" role="alert" className="text-sm text-red-700">{errors.password.message}</p>
                )}
              </div>

              {/* Forgot Password */}
              <div className="text-right">
                <Link
                  href="/client-auth/forget-password"
                  className="text-[#E06A26] text-sm hover:underline"
                >
                  Forgot Password?
                </Link>
              </div>

              {/* Login Button */}
              <Button
                type="submit"
                aria-busy={isLoading}
                    className="signin-primary w-full h-12 text-white font-semibold text-base rounded-xl"
                disabled={isLoading}
              >
                {isLoading ? 'Logging in...' : 'Log In'}
              </Button>

              {/* Divider */}
              <div className="relative my-6">
                <div className="absolute inset-0 flex items-center">
                  <div className="w-full border-t border-gray-200"></div>
                </div>
                <div className="relative flex justify-center text-sm">
                  <span className="px-4 bg-white text-gray-500">or</span>
                </div>
              </div>

              {/* Switch to OTP Login */}
              <button
                type="button"
                disabled={isLoading}
                onClick={switchToOtpLogin}
                className="w-full h-12 sm:h-14 border-2 border-gray-200 text-gray-700 font-semibold text-base rounded-xl hover:bg-gray-50 transition-colors flex items-center justify-center gap-2"
              >
                <MessageSquare className="w-5 h-5" />
                Login with Phone OTP
              </button>
            </form>
          )}

          {/* Sign Up Link */}
          <p className="mt-6 text-center text-gray-500 text-sm">
            Don't have an account?{' '}
            <Link href="/client-auth/signup" className="text-[#E06A26] font-semibold hover:underline">
              Sign up for free
            </Link>
          </p>
          <p className="signin-trust"><ShieldCheck aria-hidden="true" size={15} /> Secure sign in. Personal care.</p>
        </section>
      </main>
    </div>
  );
}
