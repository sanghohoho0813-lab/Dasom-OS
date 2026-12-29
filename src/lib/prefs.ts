'use client';
/**
 * 화면 설정 스토어
 * - theme/font/density/motion: 사용자 설정 (LIVE는 서버 프로필과 동기화, 모드별 로컬 캐시 분리)
 * - deviceView: 기기별 설정이라 이 브라우저에만 저장 (다른 기기와 동기화하지 않음)
 * - 같은 브라우저의 탭/미리보기 프레임끼리는 storage 이벤트로 즉시 반영
 */
import { create } from 'zustand';
import { DEFAULT_THEME, isThemeId } from './themes';
import type { AppMode, DeviceView, FontScale, MotionPref, SyncedPrefs, ViewDensity } from './types';

export interface Prefs extends SyncedPrefs {
  deviceView: DeviceView;
}

export const DEFAULT_PREFS: Prefs = {
  theme: DEFAULT_THEME,
  font: 'md',
  density: 'standard',
  motion: 'system',
  deviceView: 'auto',
};

const DEVICE_KEY = 'dasom:device';
const syncKey = (mode: AppMode) => `dasom:prefs:${mode}`;

const FONTS: FontScale[] = ['sm', 'md', 'lg'];
const DENSITIES: ViewDensity[] = ['standard', 'simple'];
const MOTIONS: MotionPref[] = ['system', 'on', 'reduce'];
const DEVICES: DeviceView[] = ['auto', 'pc', 'mobile', 'dual'];

export function sanitizeSynced(p: Partial<SyncedPrefs> | null | undefined): SyncedPrefs {
  return {
    theme: isThemeId(p?.theme) ? p!.theme : DEFAULT_PREFS.theme,
    font: FONTS.includes(p?.font as FontScale) ? (p!.font as FontScale) : DEFAULT_PREFS.font,
    density: DENSITIES.includes(p?.density as ViewDensity) ? (p!.density as ViewDensity) : DEFAULT_PREFS.density,
    motion: MOTIONS.includes(p?.motion as MotionPref) ? (p!.motion as MotionPref) : DEFAULT_PREFS.motion,
  };
}

function sanitizeDevice(v: unknown): DeviceView {
  return DEVICES.includes(v as DeviceView) ? (v as DeviceView) : 'auto';
}

interface PrefsState extends Prefs {
  mode: AppMode;
  loaded: boolean;
}

export const usePrefs = create<PrefsState>(() => ({ ...DEFAULT_PREFS, mode: 'live', loaded: false }));

export function applyPrefsToDom(p: SyncedPrefs) {
  const h = document.documentElement;
  h.dataset.theme = p.theme;
  h.dataset.font = p.font;
  h.dataset.density = p.density;
  h.dataset.motion = p.motion;
}

function readLocal(mode: AppMode): { synced: SyncedPrefs; device: DeviceView } {
  let synced = sanitizeSynced(null);
  let device: DeviceView = 'auto';
  try {
    synced = sanitizeSynced(JSON.parse(localStorage.getItem(syncKey(mode)) || '{}'));
    device = sanitizeDevice(localStorage.getItem(DEVICE_KEY));
  } catch {
    /* 저장소 접근 불가 시 기본값 */
  }
  return { synced, device };
}

let serverSave: ((p: Partial<SyncedPrefs>) => Promise<boolean>) | null = null;
/** 아직 서버로 보내지 않은, 이 기기에서 바꾼 항목 */
let unsent: Partial<SyncedPrefs> = {};
let saveTimer: number | null = null;

/** LIVE: 프로필 저장 함수를 연결 (디바운스 후 서버 저장). 바꾼 항목만 넘긴다: 다른 기기가 바꾼 나머지를 되돌리지 않게 */
export function bindServerSave(fn: typeof serverSave) {
  serverSave = fn;
}

let storageBound = false;

export function loadPrefs(mode: AppMode) {
  const { synced, device } = readLocal(mode);
  usePrefs.setState({ ...synced, deviceView: device, mode, loaded: true });
  applyPrefsToDom(synced);
  if (!storageBound) {
    storageBound = true;
    window.addEventListener('storage', (e) => {
      const m = usePrefs.getState().mode;
      if (e.key === syncKey(m) || e.key === DEVICE_KEY) {
        const next = readLocal(m);
        usePrefs.setState({ ...next.synced, deviceView: next.device });
        applyPrefsToDom(next.synced);
      }
    });
  }
}

/** 서버(LIVE 프로필)의 설정을 채택 — 서버가 기준 */
export function adoptServerPrefs(p: Partial<SyncedPrefs> | null | undefined) {
  if (!p || Object.keys(p).length === 0) return;
  const synced = sanitizeSynced({ ...pickSynced(usePrefs.getState()), ...p });
  usePrefs.setState(synced);
  applyPrefsToDom(synced);
  try {
    localStorage.setItem(syncKey(usePrefs.getState().mode), JSON.stringify(synced));
  } catch {
    /* noop */
  }
}

function pickSynced(s: SyncedPrefs): SyncedPrefs {
  return { theme: s.theme, font: s.font, density: s.density, motion: s.motion };
}

export function setPref<K extends keyof SyncedPrefs>(key: K, value: SyncedPrefs[K]) {
  const st = usePrefs.getState();
  const synced = sanitizeSynced({ ...pickSynced(st), [key]: value });
  usePrefs.setState(synced);
  applyPrefsToDom(synced);
  try {
    localStorage.setItem(syncKey(st.mode), JSON.stringify(synced));
  } catch {
    /* noop */
  }
  if (serverSave) {
    unsent = { ...unsent, [key]: synced[key] };
    if (saveTimer) window.clearTimeout(saveTimer);
    saveTimer = window.setTimeout(() => {
      const p = unsent;
      unsent = {};
      // 저장하지 못한 항목은 다음에 바꿀 때 함께 다시 보낸다. 값은 그때 보냈던 것이 아니라 지금 화면의 것(더 새로 고른 값을 되돌리지 않게)
      void serverSave?.(p).then((ok) => {
        if (ok) return;
        const now = pickSynced(usePrefs.getState());
        unsent = { ...Object.fromEntries(Object.keys(p).map((k) => [k, now[k as keyof SyncedPrefs]])), ...unsent };
      });
    }, 600);
  }
}

export function setDeviceViewLocal(v: DeviceView) {
  const view = sanitizeDevice(v);
  usePrefs.setState({ deviceView: view });
  try {
    localStorage.setItem(DEVICE_KEY, view);
  } catch {
    /* noop */
  }
}
