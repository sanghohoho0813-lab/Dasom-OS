'use client';
import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { todayKst } from './dates';
import { createRetryId } from './factory';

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

/** active가 잠깐(0.8초) 넘게 이어질 때만 true. 빠른 저장에서는 버튼 글자가 깜빡이지 않게 한다 */
export function useSlow(active: boolean, ms = 800): boolean {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (!active) return;
    const t = window.setTimeout(() => setSlow(true), ms);
    return () => {
      window.clearTimeout(t);
      setSlow(false);
    };
  }, [active, ms]);
  return slow;
}

/**
 * 작은 입력칸(단계·링크·연락처)의 저장을 한 번씩만 처리한다.
 * - 저장이 끝나기 전에 또 누르면 무시한다(연타로 같은 항목이 두 번 생기지 않게).
 * - 실패 뒤 같은 내용(content)을 다시 누르면 같은 번호(rowId)로 보낸다(앞 저장이 서버에 이미 도착해 있어도 하나만, D59).
 */
export function useSubmitOnce() {
  const busy = useRef(false);
  const [saving, setSaving] = useState(false);
  const [retry] = useState(createRetryId);
  const submit = useCallback(
    async (content: string, run: (rowId: string) => Promise<boolean>, onSaved: () => void) => {
      if (busy.current) return;
      busy.current = true;
      setSaving(true);
      try {
        if (await run(retry.idFor(content))) {
          retry.saved(content);
          onSaved();
        }
      } finally {
        busy.current = false;
        setSaving(false);
      }
    },
    [retry],
  );
  return [submit, saving] as const;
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

/** 옆으로 넘기는 칩 줄: 고른 칩이 화면 밖이나 끝에 걸려 있으면 보이게 옮긴다 */
export function useRevealSelected<T extends HTMLElement>(selector: string, selected: unknown) {
  const ref = useRef<T>(null);
  useLayoutEffect(() => {
    const box = ref.current;
    const on = box?.querySelector<HTMLElement>(selector);
    if (!box || !on) return;
    const [b, c] = [box.getBoundingClientRect(), on.getBoundingClientRect()];
    if (c.right > b.right) box.scrollLeft += c.right - b.right + 24; // 다음 칩이 조금 보이게
    else if (c.left < b.left) box.scrollLeft -= b.left - c.left + 24;
  }, [selector, selected]);
  return ref;
}
