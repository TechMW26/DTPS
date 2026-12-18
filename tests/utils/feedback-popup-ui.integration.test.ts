/**
 * @jest-environment jsdom
 */
import {createElement} from 'react';
import {act, fireEvent, render, screen, waitFor} from '@testing-library/react';

let mockPath = '/user';
jest.mock('next/navigation', () => ({usePathname: () => mockPath}));
jest.mock('next/link', () => ({
  __esModule: true,
  default: ({href, children, ...rest}: {href: string; children: unknown}) => createElement('a', {href, ...rest}, children as never),
}));
jest.mock('@/contexts/ThemeContext', () => ({useTheme: () => ({isDarkMode: false})}));

import {FeedbackPopup, FeedbackReminderBanner} from '@/components/client/FeedbackPrompts';

type Prompts = {onboardingDue: boolean; feedbackDue: boolean; feedbackDueFrom: string | null; showPopup: boolean; nextPopupAt: string | null};
const later = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();

function mockApi(get: Prompts) {
  const calls: string[] = [];
  global.fetch = jest.fn(async (_url: unknown, init?: {method?: string}) => {
    calls.push(init?.method || 'GET');
    const body = init?.method === 'POST' ? {...get, showPopup: false, nextPopupAt: later} : get;
    return {ok: true, json: async () => body} as Response;
  }) as unknown as typeof fetch;
  return calls;
}

describe('feedback popup in the client app', () => {
  beforeEach(() => {
    mockPath = '/user';
  });

  it('shows both forms on app open, records it once, and closes with the cross', async () => {
    const calls = mockApi({onboardingDue: true, feedbackDue: true, feedbackDueFrom: null, showPopup: true, nextPopupAt: null});
    render(createElement(FeedbackPopup));
    expect(await screen.findByRole('dialog')).toBeTruthy();
    expect(screen.getByText('Onboarding form').closest('button')).toBeTruthy();
    expect(screen.getByText('Feedback form').closest('button')).toBeTruthy();
    await waitFor(() => expect(calls).toEqual(['GET', 'POST']));
    fireEvent.click(screen.getByLabelText('Close'));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('does not come back in Meals / Messages / Profile within 24 hours', async () => {
    const calls = mockApi({onboardingDue: true, feedbackDue: false, feedbackDueFrom: null, showPopup: true, nextPopupAt: null});
    const view = render(createElement(FeedbackPopup));
    await screen.findByRole('dialog');
    fireEvent.click(screen.getByLabelText('Close'));
    await waitFor(() => expect(calls).toEqual(['GET', 'POST']));
    for (const path of ['/user/plan', '/user/messages', '/user/profile']) {
      mockPath = path;
      await act(async () => view.rerender(createElement(FeedbackPopup)));
    }
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(calls).toEqual(['GET', 'POST']);
  });

  it('only shows the onboarding form before the 10th day', async () => {
    mockApi({onboardingDue: true, feedbackDue: false, feedbackDueFrom: null, showPopup: true, nextPopupAt: null});
    render(createElement(FeedbackPopup));
    await screen.findByRole('dialog');
    expect(screen.queryByText('Feedback form')).toBeNull();
  });

  it('stays hidden when the server says the 24 hours are not over', async () => {
    const calls = mockApi({onboardingDue: true, feedbackDue: true, feedbackDueFrom: null, showPopup: false, nextPopupAt: later});
    render(createElement(FeedbackPopup));
    await waitFor(() => expect(calls).toEqual(['GET']));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('never opens on the form pages', async () => {
    mockPath = '/user/feedback';
    const calls = mockApi({onboardingDue: true, feedbackDue: true, feedbackDueFrom: null, showPopup: true, nextPopupAt: null});
    render(createElement(FeedbackPopup));
    await act(async () => {});
    expect(calls).toEqual([]);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('keeps working (no popup, no crash) when the server is down', async () => {
    global.fetch = jest.fn(async () => {
      throw new Error('offline');
    }) as unknown as typeof fetch;
    render(createElement(FeedbackPopup));
    await act(async () => {});
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});

describe('feedback form inside the popup', () => {
  beforeEach(() => {
    mockPath = '/user';
  });

  it('opens and fills the form right inside the popup, then thanks the client', async () => {
    const calls: Array<[string, string]> = [];
    const prompts = {onboardingDue: false, feedbackDue: true, feedbackDueFrom: null, showPopup: true, nextPopupAt: null};
    global.fetch = jest.fn(async (url: unknown, init?: {method?: string}) => {
      calls.push([String(url), init?.method || 'GET']);
      if (String(url) === '/api/user/feedback') return {ok: true, json: async () => ({formUrl: 'https://docs.google.com/forms/d/e/x/viewform'})} as Response;
      return {ok: true, json: async () => (init?.method === 'POST' ? {...prompts, showPopup: false, nextPopupAt: later} : prompts)} as Response;
    }) as unknown as typeof fetch;
    render(createElement(FeedbackPopup));
    await screen.findByRole('dialog');
    fireEvent.click(screen.getByText('Feedback form'));
    const frame = (await screen.findByTitle('DTPS feedback form')) as HTMLIFrameElement;
    expect(frame.getAttribute('src')).toBe('https://docs.google.com/forms/d/e/x/viewform?embedded=true');
    expect(screen.getByRole('dialog')).toBeTruthy();
    // Google shows its "response recorded" page: the second load, a few seconds later.
    const now = Date.now();
    const spy = jest.spyOn(Date, 'now');
    spy.mockReturnValue(now);
    fireEvent.load(frame);
    spy.mockReturnValue(now + 10000);
    fireEvent.load(frame);
    spy.mockRestore();
    expect(await screen.findByText('Thank you!')).toBeTruthy();
    expect(calls).toContainEqual(['/api/user/feedback/complete', 'POST']);
    fireEvent.click(screen.getByLabelText('Close'));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('shows a gentle message when the form cannot be opened', async () => {
    const prompts = {onboardingDue: true, feedbackDue: false, feedbackDueFrom: null, showPopup: true, nextPopupAt: null};
    global.fetch = jest.fn(async (url: unknown, init?: {method?: string}) => {
      if (String(url) === '/api/user/onboarding-feedback') return {ok: false, json: async () => ({error: 'Already completed'})} as Response;
      return {ok: true, json: async () => (init?.method === 'POST' ? {...prompts, showPopup: false, nextPopupAt: later} : prompts)} as Response;
    }) as unknown as typeof fetch;
    render(createElement(FeedbackPopup));
    await screen.findByRole('dialog');
    fireEvent.click(screen.getByText('Onboarding form'));
    expect((await screen.findByRole('alert')).textContent).toBe('Already completed');
  });
});

describe('feedback reminder on home', () => {
  it('opens the feedback popup when tapped', async () => {
    mockApi({onboardingDue: false, feedbackDue: true, feedbackDueFrom: null, showPopup: false, nextPopupAt: later});
    render(createElement('div', null, createElement(FeedbackReminderBanner), createElement(FeedbackPopup)));
    fireEvent.click(await screen.findByText(/feedback form is waiting/i));
    expect(await screen.findByRole('dialog')).toBeTruthy();
    expect(screen.getByText('Feedback form')).toBeTruthy();
  });

  it('is not shown for the onboarding form alone or after submission', async () => {
    mockApi({onboardingDue: true, feedbackDue: false, feedbackDueFrom: null, showPopup: true, nextPopupAt: null});
    render(createElement(FeedbackReminderBanner));
    await act(async () => {});
    expect(screen.queryByText(/feedback form is waiting/i)).toBeNull();
  });
});
