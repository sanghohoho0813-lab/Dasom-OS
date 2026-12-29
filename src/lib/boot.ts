'use client';
/**
 * 앱 시작: 운영 모드 판별 → 화면 설정 적용 → 저장소 연결
 * - DEMO: 쿠키 dasom_mode=demo 이고 데모가 허용된 경우에만. 가상 데이터, 브라우저에만 저장.
 * - LIVE: Supabase 로그인 세션 + 허용 계정. 서버 DB 저장, 기기 간 동기화.
 */
import { create } from 'zustand';
import { adoptServerPrefs, bindServerSave, loadPrefs } from './prefs';
import { initData, rebindDemoRepo, refreshData, saveProfile, setRepoFactory, useData } from './store';
import { createDemoRepo, readExperience } from './repo/demo';
import { parsePreset, PRESET_FALLBACK, type PresetBusiness } from './preset';
import { createSupabaseRepo } from './repo/supabase';
import { getSupabase } from './supabase/client';
import { MODE_COOKIE, MODE_COOKIE_MAX_AGE, isDemoEnabled, isSupabaseConfigured, shouldAutoDemo } from './supabase/env';
import type { AppMode } from './types';

export const NOT_CONFIGURED = 'NOT_CONFIGURED';

export function readModeCookie(): AppMode {
  if (typeof document === 'undefined') return 'live';
  const demo = new RegExp(`(?:^|; )${MODE_COOKIE}=demo(?:;|$)`).test(document.cookie);
  return demo && isDemoEnabled() ? 'demo' : 'live';
}

let bootedMode: AppMode | null = null;

export function bootPrefs(): AppMode {
  if (bootedMode) return bootedMode;
  // 서버 미연결이면 로그인 화면 없이 DEMO로 연다(proxy와 같은 규칙). 쿠키가 없을 때만 새로 쓴다.
  if (shouldAutoDemo() && readModeCookie() !== 'demo') setDemoCookie(true);
  bootedMode = readModeCookie();
  loadPrefs(bootedMode);
  return bootedMode;
}

let dataStarted = false;

/**
 * 사업체 프리셋(실제 이름·AX 주소). 서버 환경변수에만 있으므로 앱 시작 때 /api/preset 에서 한 번 받는다.
 * - 받기 전·실패 시에는 자리표시 이름(PRESET_FALLBACK)을 쓴다.
 * - 화면(레이아웃)을 정적으로 두기 위해 서버 렌더링 대신 이 방식을 쓴다(화면 전환 속도).
 */
interface PresetState {
  list: readonly PresetBusiness[];
  custom: boolean;
  /** 서버 응답을 받았거나(성공·실패 모두) 더 기다리지 않기로 한 상태 */
  ready: boolean;
}
export const usePreset = create<PresetState>(() => ({ list: PRESET_FALLBACK, custom: false, ready: false }));
export const getBootPreset = () => usePreset.getState().list;
export const isBootPresetCustom = () => usePreset.getState().custom;

let presetLoading: Promise<void> | null = null;
export function loadPreset(): Promise<void> {
  if (presetLoading) return presetLoading;
  presetLoading = (async () => {
    const ctl = new AbortController();
    const timer = window.setTimeout(() => ctl.abort(), 8000);
    try {
      const res = await fetch('/api/preset', { cache: 'no-store', credentials: 'same-origin', signal: ctl.signal, headers: { accept: 'application/json' } });
      if (res.ok && (res.headers.get('content-type') ?? '').includes('application/json')) {
        const body = (await res.json()) as { list?: unknown };
        if (Array.isArray(body?.list)) {
          // 서버 값도 한 번 더 같은 규칙으로 정리한다(이름 길이·주소 형식·자리 수)
          const p = parsePreset(JSON.stringify(body.list));
          usePreset.setState({ list: p.list, custom: p.custom, ready: true });
          return;
        }
      }
    } catch {
      // 네트워크 실패: 자리표시 이름 유지(사용자가 등록 전에 이름을 고칠 수 있음)
    } finally {
      window.clearTimeout(timer);
    }
    usePreset.setState({ ready: true });
  })();
  return presetLoading;
}

/**
 * DEMO 기록은 이 브라우저에만 있으므로, 저장 공간이 모자랄 때 브라우저가 지우지 않도록 '보존'을 요청한다(7차, D61).
 * 사용자가 적은 기록이 있을 때만 한다. 거절되거나 지원하지 않아도 앱은 그대로 동작한다.
 */
async function askPersistentStorage() {
  const { experience, tasks, events, notes } = useData.getState();
  if (experience !== 'basic' || tasks.length + events.length + notes.length === 0) return;
  try {
    if (await navigator.storage?.persisted?.()) return;
    await navigator.storage?.persist?.();
  } catch {
    /* 지원하지 않는 브라우저 */
  }
}

/**
 * 웹 글꼴은 글자 묶음별로 나뉘어 필요할 때 내려받는다. 연결이 끊긴 뒤 처음 나오는 안내 글자는 그때 받을 수 없어
 * 일부 글자만 다른 글꼴로 보였다(7차) → 연결되어 있을 때 미리 받아 둔다.
 */
export const OFFLINE_NOTICE_TEXT =
  '연결 안 됨 서버에 연결되지 않아요 연결하지 못하고 있어요. 지금 보이는 것은 방금 전 0123456789분 시간 일 불러온 기록이에요. 아직 기록을 불러오지 못했어요. ' +
  '이 상태에서는 저장되지 않아요. 쓰던 내용은 이 기기에 임시로 남겨 두니, 연결된 뒤 이어서 저장해 주세요. 연결되면 자동으로 최신 기록을 다시 불러와요. ' +
  '인터넷 연결이 불안정해 저장하지 못했어요. 삭제하지 못했어요. 잠시 뒤 다시 시도해 주세요. 인터넷 연결을 확인한 뒤 저장 중… ' +
  '저장하지 않고 닫았어요 이어 쓰기 지우기 쓰다 만 내용이 있어요 쓰다 만 수정이 있어요 저장하지 못한 내용이 남아 있어요';

function preloadOfflineGlyphs() {
  // 화면이 그려진 뒤 한가할 때. 실패해도 기본 글꼴로 보일 뿐이다
  window.setTimeout(() => void document.fonts?.load('16px "Noto Sans KR Variable"', OFFLINE_NOTICE_TEXT).catch(() => undefined), 1500);
}

export function ensureData() {
  if (dataStarted) return;
  dataStarted = true;
  const mode = bootPrefs();
  if (mode === 'demo') {
    // 기다리지 않고 바로 연다(자리표시 이름). DASOM_PRESET_DEMO=true 로 실제 이름이 오면 그때 조용히 바꾼다.
    const make = () => createDemoRepo({ experience: readExperience(), preset: getBootPreset() });
    setRepoFactory(make);
    const first = initData(make());
    void Promise.all([first, loadPreset()]).then(() => {
      if (isBootPresetCustom()) void rebindDemoRepo();
    });
    void first.then(askPersistentStorage);
    return;
  }
  if (!isSupabaseConfigured()) {
    useData.setState({ status: 'error', error: NOT_CONFIGURED, mode: 'live' });
    return;
  }
  void loadPreset(); // 첫 사용 안내(사업체 한 번에 등록)에서 쓴다
  // 처음 불러오기에 실패했다가 나중에 연결되어도(자동 재확인) 같은 순서로 화면 설정을 맞춘다
  let adopted = false;
  const adopt = () => {
    const st = useData.getState();
    if (adopted || st.status !== 'ready') return;
    adopted = true;
    adoptServerPrefs(st.profile.preferences);
    bindServerSave((p) => void saveProfile({ preferences: { ...useData.getState().profile.preferences, ...p } }));
    preloadOfflineGlyphs();
  };
  useData.subscribe(adopt);
  void initData(createSupabaseRepo(getSupabase())).then(adopt);
  // 다른 기기에서 바뀐 내용 반영: 화면으로 돌아올 때 + 1분마다(보이는 동안만)
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void refreshData();
  });
  window.addEventListener('online', () => void refreshData());
  window.setInterval(() => {
    if (document.visibilityState === 'visible') void refreshData();
  }, 60_000);
}

export function setDemoCookie(on: boolean) {
  document.cookie = on
    ? `${MODE_COOKIE}=demo; path=/; max-age=${MODE_COOKIE_MAX_AGE}; samesite=lax`
    : `${MODE_COOKIE}=; path=/; max-age=0; samesite=lax`;
}
