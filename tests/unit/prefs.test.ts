/** 화면 설정을 서버로 보내기(LIVE): 실패한 뒤 다시 보낼 때 지금 화면의 값을 보낸다 */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { bindServerSave, setPref, usePrefs } from '@/lib/prefs';
import type { SyncedPrefs } from '@/lib/types';

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('window', { setTimeout, clearTimeout, addEventListener: () => {} });
  vi.stubGlobal('document', { documentElement: { dataset: {} } });
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {} });
});
afterEach(() => {
  bindServerSave(null);
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('먼저 고른 것의 저장이 늦게 실패해도, 다음에 보낼 때 예전 선택을 되살리지 않는다', async () => {
  const sent: Partial<SyncedPrefs>[] = [];
  const answers: ((ok: boolean) => void)[] = [];
  bindServerSave((p) => {
    sent.push(p);
    return new Promise((r) => answers.push(r));
  });
  setPref('theme', 'deep-navy-blue');
  await vi.advanceTimersByTimeAsync(700);
  setPref('theme', 'emerald-gold');
  await vi.advanceTimersByTimeAsync(700);
  expect(sent).toEqual([{ theme: 'deep-navy-blue' }, { theme: 'emerald-gold' }]);
  answers[0](false);
  answers[1](true);
  await vi.advanceTimersByTimeAsync(0);
  setPref('font', 'lg');
  await vi.advanceTimersByTimeAsync(700);
  expect(sent[2]).toEqual({ font: 'lg', theme: 'emerald-gold' });
  expect(usePrefs.getState().theme).toBe('emerald-gold');
  // 성공한 뒤에는 바꾼 것만 보낸다
  answers[2](true);
  await vi.advanceTimersByTimeAsync(0);
  setPref('density', 'simple');
  await vi.advanceTimersByTimeAsync(700);
  expect(sent[3]).toEqual({ density: 'simple' });
});
