import React from 'react';
import { render } from '@testing-library/react';
import { goBack, recordHistoryPop, recordRouteChange, resetNavigationHistory } from '@/lib/navigation/go-back';
import NavigationHistoryTracker from '@/components/providers/NavigationHistoryTracker';

let mockPath = '/user/recipes/1';
jest.mock('next/navigation', () => ({ usePathname: () => mockPath, useSearchParams: () => new URLSearchParams() }));

const router = () => ({ back: jest.fn(), push: jest.fn() });
beforeEach(() => {
  resetNavigationHistory();
  window.history.pushState({}, '', '/start');
  window.history.pushState({}, '', '/next'); // jsdom history has more than one entry
});

test('a page opened directly (link, notification, new tab) goes to its parent page', () => {
  recordRouteChange('/user/recipes/42');
  const r = router();
  goBack(r, '/user/recipes');
  expect(r.push).toHaveBeenCalledWith('/user/recipes');
  expect(r.back).not.toHaveBeenCalled();
});

test('after moving inside DTPS, Back returns to the previous page', () => {
  recordRouteChange('/user/recipes');
  recordRouteChange('/user/recipes/42');
  const r = router();
  goBack(r, '/user/recipes');
  expect(r.back).toHaveBeenCalled();
  expect(r.push).not.toHaveBeenCalled();
});

test('going back with the browser uses up the in-app history', () => {
  recordRouteChange('/user');
  recordRouteChange('/user/recipes');
  recordHistoryPop();
  recordRouteChange('/user'); // browser back to the first page of this tab
  const r = router();
  goBack(r, '/user');
  expect(r.push).toHaveBeenCalledWith('/user');
});

test('a reload keeps the history of the tab', () => {
  recordRouteChange('/user');
  recordRouteChange('/user/recipes');
  // Reload: module state is fresh, sessionStorage remembers the depth.
  jest.isolateModules(() => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const fresh = require('@/lib/navigation/go-back') as typeof import('@/lib/navigation/go-back');
    fresh.recordRouteChange('/user/recipes');
    const r = router();
    fresh.goBack(r, '/user');
    expect(r.back).toHaveBeenCalled();
  });
});

test('the tracker records route changes', () => {
  const { rerender } = render(<NavigationHistoryTracker />);
  mockPath = '/user/recipes/2';
  rerender(<NavigationHistoryTracker />);
  const r = router();
  goBack(r, '/user/recipes');
  expect(r.back).toHaveBeenCalled();
});
