'use client';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { todayKst } from './dates';

/* ───────────── 공통 시계 (앱 전체에 interval 1개) ───────────── */
let nowMs = 0;
const listeners = new Set<() => void>();
let timer: number | null = null;

function emit() {
  nowMs = Date.now();
  listeners.forEach((l) => l());
}

function schedule() {
  // 다음 정초에 맞춰 갱신 → 초 단위 표시가 밀리지 않음
  const delay = 1000 - (Date.now() % 1000) + 5;
  timer = window.setTimeout(() => {
    emit();
    schedule();
  }, delay);
}

function onVisible() {
  if (document.visibilityState === 'visible') emit();
}

function subscribeClock(cb: () => void) {
  listeners.add(cb);
  if (listeners.size === 1) {
    emit();
    schedule();
    document.addEventListener('visibilitychange', onVisible);
  }
  return () => {
    listeners.delete(cb);
    if (listeners.size === 0) {
      if (timer) window.clearTimeout(timer);
      timer = null;
      document.removeEventListener('visibilitychange', onVisible);
    }
  };
}

/** 현재 시각(ms). 서버 렌더링 시 null → 자리표시 후 클라이언트에서 채움(수화 불일치 방지) */
export function useNow(): number | null {
  return useSyncExternalStore(
    subscribeClock,
    () => nowMs || Date.now(),
    () => null,
  );
}

/* ───────────── 오늘 날짜 (자정에 자동 변경) ───────────── */
let todayCache = '';
const todayListeners = new Set<() => void>();
let todayTimer: number | null = null;

function checkToday() {
  const t = todayKst();
  if (t !== todayCache) {
    todayCache = t;
    todayListeners.forEach((l) => l());
  }
}

function subscribeToday(cb: () => void) {
  todayListeners.add(cb);
  if (todayListeners.size === 1) {
    todayCache = todayKst();
    todayTimer = window.setInterval(checkToday, 20_000);
    document.addEventListener('visibilitychange', checkToday);
  }
  return () => {
    todayListeners.delete(cb);
    if (todayListeners.size === 0) {
      if (todayTimer) window.clearInterval(todayTimer);
      document.removeEventListener('visibilitychange', checkToday);
    }
  };
}

export function useToday(): string {
  return useSyncExternalStore(
    subscribeToday,
    () => todayCache || todayKst(),
    () => todayKst(),
  );
}

export function useMediaQuery(query: string, fallback = false): boolean {
  return useSyncExternalStore(
    (cb) => {
      const m = window.matchMedia(query);
      m.addEventListener('change', cb);
      return () => m.removeEventListener('change', cb);
    },
    () => window.matchMedia(query).matches,
    () => fallback,
  );
}

export const useIsDesktop = () => useMediaQuery('(min-width: 1024px)', false);

export function useMounted() {
  const [m, setM] = useState(false);
  useEffect(() => setM(true), []);
  return m;
}

/** 미리보기 프레임 안인지 (같은 출처의 기기 보기 iframe) */
export function getRenderContext(): 'actual' | 'previewFrame' {
  if (typeof window === 'undefined') return 'actual';
  try {
    if (window.self !== window.top && window.name.startsWith('dasom-frame-') && window.parent.location.origin === window.location.origin) {
      return 'previewFrame';
    }
  } catch {
    /* 다른 출처의 부모 → 실제 화면으로 취급 */
  }
  return 'actual';
}

export function useRenderContext() {
  return useSyncExternalStore(
    () => () => undefined,
    getRenderContext,
    () => 'actual' as const,
  );
}
