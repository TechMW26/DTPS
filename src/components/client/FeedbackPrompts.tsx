'use client';

import {useCallback, useEffect, useRef, useState} from 'react';
import {usePathname} from 'next/navigation';
import {CheckCircle2, ChevronRight, ClipboardList, Heart, Loader2, Sparkles, Star, X} from 'lucide-react';
import EmbeddedFeedbackForm, {embeddedFormUrl} from '@/components/client/EmbeddedFeedbackForm';
import {useTheme} from '@/contexts/ThemeContext';

type FeedbackPrompts = {
  onboardingDue: boolean;
  feedbackDue: boolean;
  feedbackDueFrom: string | null;
  showPopup: boolean;
  nextPopupAt: string | null;
};

/** Sections where opening them can bring up the popup (same 24-hour window for all). */
const POPUP_SECTIONS = ['/user/plan', '/user/messages', '/user/profile'];
/** Never cover the forms themselves. */
const FORM_PAGES = ['/user/feedback', '/user/onboarding-feedback'];
/** Window event that opens the popup on demand (the home-screen reminder card). */
export const OPEN_FEEDBACK_EVENT = 'dtps:open-feedback';

async function loadPrompts(): Promise<FeedbackPrompts | null> {
  try {
    const response = await fetch('/api/user/feedback/prompts', {cache: 'no-store'});
    if (!response.ok) return null;
    return (await response.json()) as FeedbackPrompts;
  } catch {
    return null;
  }
}

function inSection(pathname: string, sections: string[]) {
  return sections.some((section) => pathname === section || pathname.startsWith(section + '/'));
}

/**
 * Onboarding / feedback popup. Shows when the app opens and when the client opens
 * Meal, Messages or Profile, at most once every 24 hours across all of them.
 * It never blocks the app: the client can close it with the cross.
 */
export function FeedbackPopup() {
  const pathname = usePathname();
  const {isDarkMode} = useTheme();
  const [prompts, setPrompts] = useState<FeedbackPrompts | null>(null);
  const [open, setOpen] = useState(false);
  const firstCheck = useRef(true);
  const waitUntil = useRef(0);
  const checking = useRef(false);

  const check = useCallback(async () => {
    if (checking.current || Date.now() < waitUntil.current) return;
    checking.current = true;
    try {
      const data = await loadPrompts();
      if (!data) return;
      if (!data.onboardingDue && !data.feedbackDue) {
        // Nothing to ask for; look again after a while in case the 10th day arrives.
        waitUntil.current = Date.now() + 60 * 60 * 1000;
        return;
      }
      if (!data.showPopup) {
        waitUntil.current = data.nextPopupAt ? new Date(data.nextPopupAt).getTime() : Date.now() + 60 * 60 * 1000;
        return;
      }
      setPrompts(data);
      setOpen(true);
      const shown = await fetch('/api/user/feedback/prompts', {method: 'POST', cache: 'no-store'}).catch(() => null);
      const after = shown?.ok ? ((await shown.json()) as FeedbackPrompts) : null;
      waitUntil.current = after?.nextPopupAt ? new Date(after.nextPopupAt).getTime() : Date.now() + 24 * 60 * 60 * 1000;
    } finally {
      checking.current = false;
    }
  }, []);

  useEffect(() => {
    if (inSection(pathname, FORM_PAGES)) {
      setOpen(false);
      return;
    }
    // App open (first screen) or one of the three sections.
    if (firstCheck.current || inSection(pathname, POPUP_SECTIONS)) {
      firstCheck.current = false;
      void check();
    }
  }, [pathname, check]);

  // The home-screen reminder card asks the popup to open (with the form inside it).
  useEffect(() => {
    const openNow = async () => {
      const data = await loadPrompts();
      if (!data || (!data.onboardingDue && !data.feedbackDue)) return;
      setPrompts(data);
      setOpen(true);
    };
    window.addEventListener(OPEN_FEEDBACK_EVENT, openNow);
    return () => window.removeEventListener(OPEN_FEEDBACK_EVENT, openNow);
  }, []);

  if (!open || !prompts) return null;
  return <FeedbackSheet prompts={prompts} isDarkMode={isDarkMode} onClose={() => setOpen(false)} />;
}

type FormKind = 'initial' | 'recurring';
const FORM_INFO: Record<FormKind, {start: string; title: string; label: string; hint: string}> = {
  initial: {start: '/api/user/onboarding-feedback', title: 'DTPS onboarding feedback form', label: 'Onboarding form', hint: 'Tell us about yourself'},
  recurring: {start: '/api/user/feedback', title: 'DTPS feedback form', label: 'Feedback form', hint: 'Share how your plan is going'},
};

/**
 * The popup itself: pick a form (when two are due), then fill it right here.
 * Closing with the cross, "Maybe later", Escape or a tap outside never blocks the app.
 */
export function FeedbackSheet({prompts, isDarkMode, onClose}: {prompts: FeedbackPrompts; isDarkMode: boolean; onClose: () => void}) {
  const due: FormKind[] = [...(prompts.onboardingDue ? ['initial' as const] : []), ...(prompts.feedbackDue ? ['recurring' as const] : [])];
  const [kind, setKind] = useState<FormKind | null>(null);
  const [formSrc, setFormSrc] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState('');
  const [thanks, setThanks] = useState(false);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const start = async (next: FormKind) => {
    if (starting) return;
    setKind(next);
    setStarting(true);
    setError('');
    try {
      const response = await fetch(FORM_INFO[next].start, {method: 'POST', cache: 'no-store'});
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data.formUrl) throw new Error(data.error || 'This form is not available right now.');
      setFormSrc(embeddedFormUrl(String(data.formUrl)));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'This form is not available right now.');
    } finally {
      setStarting(false);
    }
  };

  const submitted = () => {
    if (!kind) return;
    // Save that this client filled the form, so it is not offered again.
    void fetch('/api/user/feedback/complete', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({formType: kind}),
      cache: 'no-store',
    }).catch(() => undefined);
    setThanks(true);
  };

  const card = isDarkMode ? 'bg-gray-900 text-gray-100 border-gray-800' : 'bg-white text-gray-900 border-gray-100';
  const muted = isDarkMode ? 'text-gray-400' : 'text-gray-500';
  const row = isDarkMode ? 'border-gray-800 hover:bg-white/5' : 'border-gray-100 hover:bg-gray-50';
  const showingForm = Boolean(formSrc) && !thanks;

  return (
    <div
      className="fixed inset-0 z-[60] flex items-end justify-center bg-black/50 p-0 sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="feedback-popup-title"
      onClick={onClose}
    >
      <div
        className={`relative flex max-h-[94vh] w-full flex-col overflow-hidden rounded-t-3xl border shadow-xl sm:rounded-3xl ${showingForm ? 'max-w-2xl' : 'max-w-md'} ${card}`}
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-start gap-3 px-5 pb-3 pt-5">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-linear-to-br from-[#3AB1A0]/20 to-[#E06A26]/20 text-[#E06A26]">
            {thanks ? <Heart className="h-5 w-5" /> : <Sparkles className="h-5 w-5" />}
          </span>
          <div className="min-w-0 flex-1 pr-10">
            <h2 id="feedback-popup-title" className="text-lg font-bold">
              {thanks ? 'Thank you!' : kind ? FORM_INFO[kind].label : 'A quick request from your dietitian'}
            </h2>
            <p className={`mt-0.5 text-sm ${muted}`}>
              {thanks ? 'Your answers help us guide you better.' : 'It takes just a few minutes and helps us guide you better.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className={`absolute right-3 top-3 flex h-10 w-10 items-center justify-center rounded-full ${isDarkMode ? 'hover:bg-white/10' : 'hover:bg-gray-100'}`}
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto">
          {thanks ? (
            <div className="px-5 pb-6 text-center">
              <CheckCircle2 className="mx-auto mb-3 h-14 w-14 text-[#3AB1A0]" />
              <button type="button" onClick={onClose} className="w-full rounded-xl bg-[#3AB1A0] py-3 text-sm font-semibold text-white">
                Done
              </button>
            </div>
          ) : showingForm ? (
            <div className="px-6 py-7 sm:px-8">
              <EmbeddedFeedbackForm src={formSrc!} title={FORM_INFO[kind!].title} onClose={onClose} onSubmitted={submitted} />
            </div>
          ) : (
            <div className="px-5 pb-5">
              {error && (
                <p role="alert" className="mb-3 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
                  {error}
                </p>
              )}
              <div className="space-y-2">
                {due.map((item) => (
                  <button
                    key={item}
                    type="button"
                    disabled={starting}
                    onClick={() => void start(item)}
                    className={`flex w-full items-center gap-3 rounded-2xl border p-3 text-left transition disabled:opacity-60 ${row}`}
                  >
                    <span className={`flex h-10 w-10 items-center justify-center rounded-xl ${item === 'initial' ? 'bg-[#3AB1A0]/15 text-[#3AB1A0]' : 'bg-[#E06A26]/15 text-[#E06A26]'}`}>
                      {item === 'initial' ? <ClipboardList className="h-5 w-5" /> : <Star className="h-5 w-5" />}
                    </span>
                    <span className="flex-1">
                      <span className="block text-sm font-semibold">{FORM_INFO[item].label}</span>
                      <span className={`block text-xs ${muted}`}>{FORM_INFO[item].hint}</span>
                    </span>
                    {starting && kind === item ? <Loader2 className={`h-5 w-5 animate-spin ${muted}`} /> : <span className="rounded-full bg-[#E06A26] px-3 py-1 text-xs font-semibold text-white">Fill now</span>}
                  </button>
                ))}
              </div>
              <button type="button" onClick={onClose} className={`mt-4 w-full rounded-xl py-2.5 text-sm font-medium ${muted}`}>
                Maybe later
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/**
 * Friendly reminder card on the home screen. Shows from the 10th day until the feedback
 * form is submitted. Tapping it opens the feedback popup with the form inside.
 */
export function FeedbackReminderBanner() {
  const [due, setDue] = useState(false);

  useEffect(() => {
    let active = true;
    void loadPrompts().then((data) => {
      if (active) setDue(Boolean(data?.feedbackDue));
    });
    return () => {
      active = false;
    };
  }, []);

  if (!due) return null;

  return (
    <button
      type="button"
      onClick={() => window.dispatchEvent(new Event(OPEN_FEEDBACK_EVENT))}
      className="flex w-full items-center gap-3 rounded-2xl border border-[#E06A26]/30 bg-linear-to-r from-[#E06A26]/10 to-[#3AB1A0]/10 px-4 py-3 text-left text-gray-800 transition-colors hover:from-[#E06A26]/15 dark:text-gray-100"
    >
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#E06A26]/15 text-[#E06A26]">
        <Star className="h-5 w-5" />
      </span>
      <span className="flex-1 text-sm font-semibold">Your feedback form is waiting. Tap to fill it now.</span>
      <ChevronRight className="h-5 w-5 shrink-0" />
    </button>
  );
}
