/**
 * 실제 운영(LIVE) 첫 등록 계획 — 순수 함수(테스트 대상)
 * - 선택한 사업체만, 한 번에 등록한다(5번 반복 입력 없음).
 * - 이미 있는 이름(앞뒤 공백·대소문자 무시)과 목록 안의 중복은 건너뛴다.
 * - 사업체·신설법인 4단계·법인설립 바로가기만 만든다. 업무·일정·메모·연락처 같은 예시는 절대 만들지 않는다.
 */
import { cleanText, LIMITS } from './domain';
import { nameKey, type PresetBusiness } from './preset';
import { presetRows } from './repo/demoSeed';
import type { Business, BizLink, Milestone } from './types';

export interface PresetChoice {
  slot: number;
  name: string;
  selected: boolean;
}

export interface RegistrationPlan {
  businesses: Business[];
  milestones: Milestone[];
  links: BizLink[];
  /** 이미 있어서 건너뛴 이름 */
  skipped: string[];
}

export function planPresetRegistration(
  preset: readonly PresetBusiness[],
  choices: readonly PresetChoice[],
  existing: readonly Pick<Business, 'name' | 'deleted_at' | 'sort_order'>[],
): RegistrationPlan {
  const taken = new Set(existing.filter((b) => !b.deleted_at).map((b) => nameKey(b.name)));
  const skipped: string[] = [];
  const picked: PresetBusiness[] = [];
  for (const c of choices) {
    if (!c.selected) continue;
    const base = preset.find((p) => p.slot === c.slot);
    const name = cleanText(c.name, LIMITS.name);
    if (!base || !name) continue;
    const key = nameKey(name);
    if (taken.has(key)) {
      skipped.push(name);
      continue;
    }
    taken.add(key);
    // 이름을 바꿨다면 예전 짧은 이름은 쓰지 않는다
    picked.push({ ...base, name, short_name: name === base.name ? base.short_name : null });
  }
  const rows = presetRows(picked);
  // 기존 사업체 뒤에 순서대로 붙인다
  const start = Math.max(-1, ...existing.map((b) => b.sort_order)) + 1;
  rows.businesses.forEach((b, i) => (b.sort_order = start + i));
  return { ...rows, skipped };
}
