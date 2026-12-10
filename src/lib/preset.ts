/**
 * 처음 관리할 사업체 5곳 (프리셋)
 *
 * 공개 저장소에는 실제 사업체명·외부 주소를 두지 않는다.
 * - 실제 이름과 AX 주소는 서버 환경변수 DASOM_PRESET_BUSINESSES(JSON)로만 넣는다.
 * - 환경변수가 없으면 아래 자리표시 이름을 쓴다(테스트·공개 데모용).
 * - 대표자·사업자등록번호·설립일·연락처 같은 기업 정보는 프리셋에 넣지 않는다(사용자가 서류로 확인해 직접 입력).
 */
import { cleanText, LIMITS, safeUrl } from './domain';
import {
  BUSINESS_COLORS,
  BUSINESS_ICON_KEYS,
  type BusinessColor,
  type BusinessIconKey,
  type BusinessKind,
  type BusinessStatus,
} from './types';

export interface PresetBusiness {
  /** 0~4: 화면 순서이자 예전 이름을 옮길 때 쓰는 자리 번호 */
  slot: number;
  name: string;
  short_name: string | null;
  kind: BusinessKind;
  status: BusinessStatus;
  icon: BusinessIconKey;
  color: BusinessColor;
  /** 외부 AX 시스템 주소(선택). 사업체 화면에서 언제든 수정 가능 */
  ax_url: string | null;
}

export const PRESET_SIZE = 5;

/** 환경변수가 없을 때 쓰는 자리표시 이름 — 실제 정보가 아니다 */
export const PRESET_FALLBACK: readonly PresetBusiness[] = [
  { slot: 0, name: '운영 사업체 A', short_name: null, kind: 'existing', status: 'operating', icon: 'hardhat', color: 'teal', ax_url: null },
  { slot: 1, name: '운영 사업체 B', short_name: null, kind: 'existing', status: 'operating', icon: 'place', color: 'rose', ax_url: null },
  { slot: 2, name: '운영 사업체 C', short_name: null, kind: 'existing', status: 'operating', icon: 'briefcase', color: 'indigo', ax_url: null },
  { slot: 3, name: 'AX 신설법인', short_name: 'AX 신설', kind: 'new_corp', status: 'preparing', icon: 'cpu', color: 'violet', ax_url: null },
  { slot: 4, name: '화장품 신설법인', short_name: '화장품', kind: 'new_corp', status: 'preparing', icon: 'droplet', color: 'amber', ax_url: null },
];

/**
 * 예전 DEMO(v1)의 가상 이름과 짧은 이름 → 자리 번호.
 * 사용자가 이름을 바꾸지 않은 사업체만 새 이름으로 옮기기 위해 쓴다.
 */
export const LEGACY_NAMES: readonly { slot: number; name: string; short_name: string | null; icon: BusinessIconKey; color: BusinessColor }[] = [
  { slot: 0, name: '가온테크', short_name: null, icon: 'building', color: 'indigo' },
  { slot: 1, name: '다온플레이스', short_name: null, icon: 'grid', color: 'rose' },
  { slot: 2, name: '다온컴퍼니', short_name: null, icon: 'layers', color: 'violet' },
  { slot: 3, name: 'AX 신설법인', short_name: 'AX 신설', icon: 'box', color: 'violet' },
  { slot: 4, name: '뷰티 신설법인', short_name: '뷰티', icon: 'flask', color: 'amber' },
];

/** 자리 번호별로 '아직 사용자가 바꾸지 않은 이름'으로 볼 수 있는 이름들 */
export function placeholderNames(slot: number): string[] {
  const out = new Set<string>();
  const fb = PRESET_FALLBACK[slot];
  if (fb) out.add(fb.name);
  for (const l of LEGACY_NAMES) if (l.slot === slot) out.add(l.name);
  return [...out];
}

export function placeholderShortNames(slot: number): (string | null)[] {
  const out: (string | null)[] = [null];
  const fb = PRESET_FALLBACK[slot];
  if (fb?.short_name) out.push(fb.short_name);
  for (const l of LEGACY_NAMES) if (l.slot === slot && l.short_name) out.push(l.short_name);
  return out;
}

const oneOf = <T extends string>(list: readonly T[], v: unknown): T | null =>
  typeof v === 'string' && (list as readonly string[]).includes(v) ? (v as T) : null;

/**
 * 환경변수 값(JSON 배열)을 안전하게 읽는다.
 * 형식: [{"name":"사업체명","short_name":"짧은 이름","ax_url":"https://..."}, null, ...] (자리 순서)
 * 잘못된 값은 조용히 자리표시 이름으로 대체한다(앱이 멈추지 않게).
 */
export function parsePreset(raw: string | undefined | null): { list: PresetBusiness[]; custom: boolean } {
  const fallback = PRESET_FALLBACK.map((p) => ({ ...p }));
  if (!raw || !raw.trim()) return { list: fallback, custom: false };
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { list: fallback, custom: false };
  }
  if (!Array.isArray(parsed)) return { list: fallback, custom: false };
  let custom = false;
  const list = fallback.map((fb, i) => {
    const v = parsed[i] as Record<string, unknown> | null | undefined;
    if (!v || typeof v !== 'object') return fb;
    const name = cleanText(v.name, LIMITS.name);
    const short = cleanText(v.short_name, 20);
    const ax = v.ax_url === undefined ? null : safeUrl(v.ax_url);
    const next: PresetBusiness = {
      ...fb,
      name: name || fb.name,
      short_name: short || (name ? null : fb.short_name),
      icon: oneOf(BUSINESS_ICON_KEYS, v.icon) ?? fb.icon,
      color: oneOf(BUSINESS_COLORS, v.color) ?? fb.color,
      ax_url: ax,
    };
    if (next.name !== fb.name || next.ax_url || next.short_name !== fb.short_name) custom = true;
    return next;
  });
  return { list, custom };
}

/** 이름 비교용(앞뒤 공백·대소문자 무시) */
export const nameKey = (s: string) => s.trim().toLocaleLowerCase('ko-KR');

/**
 * 요청 하나에 쓸 프리셋을 고른다(서버 레이아웃에서 사용, 순수 함수).
 * - DEMO 판정은 proxy·클라이언트와 같이 '데모 허용 + 쿠키'.
 * - DEMO는 로그인 없이 열리므로 presetDemo가 정확히 'true'일 때만 실제 이름을 쓴다(기본 숨김).
 */
export function presetForRequest(opts: {
  raw: string | undefined;
  demoCookie: boolean;
  demoEnabled: boolean;
  presetDemo: string | undefined;
}): { list: PresetBusiness[]; custom: boolean } {
  const demo = opts.demoEnabled && opts.demoCookie;
  if (demo && opts.presetDemo !== 'true') return { list: PRESET_FALLBACK.map((p) => ({ ...p })), custom: false };
  return parsePreset(opts.raw);
}
