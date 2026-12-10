'use client';
/**
 * 앱 시작: 운영 모드 판별 → 화면 설정 적용 → 저장소 연결
 * - DEMO: 쿠키 dasom_mode=demo 이고 데모가 허용된 경우에만. 가상 데이터, 브라우저에만 저장.
 * - LIVE: Supabase 로그인 세션 + 허용 계정. 서버 DB 저장, 기기 간 동기화.
 */
import { adoptServerPrefs, bindServerSave, loadPrefs } from './prefs';
import { initData, refreshData, saveProfile, setRepoFactory, useData } from './store';
import { createDemoRepo, readExperience } from './repo/demo';
import { PRESET_FALLBACK, type PresetBusiness } from './preset';
import { createSupabaseRepo } from './repo/supabase';
import { getSupabase } from './supabase/client';
import { MODE_COOKIE, isDemoEnabled, isSupabaseConfigured } from './supabase/env';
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
  bootedMode = readModeCookie();
  loadPrefs(bootedMode);
  return bootedMode;
}

let dataStarted = false;

/** 서버(환경변수)에서 받은 사업체 프리셋. 없으면 자리표시 이름 */
let bootPreset: readonly PresetBusiness[] = PRESET_FALLBACK;
let bootPresetCustom = false;
export function setBootPreset(list: readonly PresetBusiness[] | null | undefined, custom = false) {
  if (list && list.length) {
    bootPreset = list;
    bootPresetCustom = custom;
  }
}
export const getBootPreset = () => bootPreset;
export const isBootPresetCustom = () => bootPresetCustom;

export function ensureData() {
  if (dataStarted) return;
  dataStarted = true;
  const mode = bootPrefs();
  if (mode === 'demo') {
    const make = () => createDemoRepo({ experience: readExperience(), preset: bootPreset });
    setRepoFactory(make);
    void initData(make());
    return;
  }
  if (!isSupabaseConfigured()) {
    useData.setState({ status: 'error', error: NOT_CONFIGURED, mode: 'live' });
    return;
  }
  void initData(createSupabaseRepo(getSupabase())).then(() => {
    const st = useData.getState();
    if (st.status !== 'ready') return;
    adoptServerPrefs(st.profile.preferences);
    bindServerSave((p) => void saveProfile({ preferences: p }));
  });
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
    ? `${MODE_COOKIE}=demo; path=/; max-age=${60 * 60 * 24 * 30}; samesite=lax`
    : `${MODE_COOKIE}=; path=/; max-age=0; samesite=lax`;
}
