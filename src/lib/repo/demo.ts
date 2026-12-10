/**
 * DEMO 저장소 — 브라우저 localStorage에만 저장. 실제 운영(LIVE) 데이터와 완전히 분리된다.
 *
 * 체험은 두 가지이며 서로 다른 키에 따로 저장한다(전환해도 상대 기록은 그대로).
 * - dasom:demo:v2:basic   기본 체험(사업체 5곳만)
 * - dasom:demo:v2:sample  예시 데이터 체험
 *
 * 예전 버전 키(dasom:demo:v1)는 읽기만 하고 절대 지우거나 덮어쓰지 않는다.
 * 처음 한 번 v1 → v2:sample로 복사하며, 사용자가 이름을 바꾸지 않은 가상 사업체만 새 이름으로 옮긴다.
 */
import { buildSeed, type DemoExperience } from './demoSeed';
import { ConflictError, RepoError, type Repository } from './types';
import { LEGACY_NAMES, nameKey, placeholderNames, placeholderShortNames, PRESET_FALLBACK, type PresetBusiness } from '../preset';
import type { DataSnapshot, Id, Profile, RowByTable, TableName } from '../types';

export const DEMO_V1_KEY = 'dasom:demo:v1';
export const EXPERIENCE_KEY = 'dasom:demo:experience';
/** v1 복사를 시도했는지(한 번만). 초기화 뒤 v1이 다시 복사되지 않게 한다 */
export const V1_MIGRATED_KEY = 'dasom:demo:v1-migrated';
/** v1에서 옮겨 왔다는 안내를 아직 보여줘야 하는지 */
export const V1_NOTICE_KEY = 'dasom:demo:v1-notice';
export const demoKey = (exp: DemoExperience) => `dasom:demo:v2:${exp}`;
export const demoBackupKey = (exp: DemoExperience) => `dasom:demo:v2:${exp}:backup`;

export const isExperience = (v: unknown): v is DemoExperience => v === 'basic' || v === 'sample';

/** 현재 체험. 처음이면 기본 체험(단, 예전 체험 기록이 있으면 그 기록이 보이도록 예시 데이터 체험) */
export function readExperience(): DemoExperience {
  try {
    const v = localStorage.getItem(EXPERIENCE_KEY);
    if (isExperience(v)) return v;
    const exp: DemoExperience = localStorage.getItem(DEMO_V1_KEY) ? 'sample' : 'basic';
    localStorage.setItem(EXPERIENCE_KEY, exp);
    return exp;
  } catch {
    return 'basic';
  }
}

export function writeExperience(exp: DemoExperience) {
  localStorage.setItem(EXPERIENCE_KEY, exp);
}

function isSnapshot(v: unknown): v is DataSnapshot {
  const s = v as DataSnapshot | null;
  return !!s && Array.isArray(s.tasks) && Array.isArray(s.businesses) && Array.isArray(s.events) && Array.isArray(s.notes);
}

function parse(raw: string | null): DataSnapshot | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!isSnapshot(parsed)) return null;
    // 오래된 데이터에 빠진 목록 보정
    parsed.milestones ??= [];
    parsed.contacts ??= [];
    parsed.links ??= [];
    return parsed;
  } catch {
    return null;
  }
}

/**
 * 자리표시 이름(예전 가상 이름 포함)을 아직 그대로 쓰는 사업체만 프리셋 이름으로 바꾼다.
 * - 사용자가 바꾼 이름·아이콘·주소는 건드리지 않는다.
 * - 같은 이름의 사업체가 이미 있으면 바꾸지 않는다(중복 방지).
 * @returns 바뀐 것이 있으면 true
 */
export function adoptPresetNames(snap: DataSnapshot, preset: readonly PresetBusiness[]): boolean {
  let changed = false;
  const now = new Date().toISOString();
  for (const p of preset) {
    const target = nameKey(p.name);
    const alive = snap.businesses.filter((b) => !b.deleted_at);
    if (alive.some((b) => nameKey(b.name) === target)) continue;
    const holders = placeholderNames(p.slot).map(nameKey);
    const b = alive.find((x) => holders.includes(nameKey(x.name)));
    if (!b) continue;
    const legacy = LEGACY_NAMES.find((l) => l.slot === p.slot && nameKey(l.name) === nameKey(b.name));
    b.name = p.name;
    if (placeholderShortNames(p.slot).includes(b.short_name)) b.short_name = p.short_name;
    if (legacy && b.icon === legacy.icon) {
      b.icon = p.icon;
      b.color = p.color;
    }
    if (p.ax_url && !b.external_ax_url) b.external_ax_url = p.ax_url;
    b.version = (b.version ?? 1) + 1;
    b.updated_at = now;
    changed = true;
  }
  return changed;
}

/**
 * v1 체험 기록을 예시 데이터 체험으로 복사할 때, 실제 사업체 이름에 붙으면
 * 사실처럼 보일 수 있는 '손대지 않은 가상 기록'만 복사본에서 뺀다(원본 v1은 그대로).
 * - 기존 사업체(자리 0~2)의 가상 진행 단계(법인 등기·사업자등록·세무사 선임)
 * - 이름에 '(가상)'이 붙은 가상 연락처
 */
export function cleanLegacyCopy(snap: DataSnapshot): DataSnapshot {
  const existingSlots = LEGACY_NAMES.filter((l) => l.slot <= 2).map((l) => nameKey(l.name));
  const legacyBizIds = new Set(snap.businesses.filter((b) => existingSlots.includes(nameKey(b.name))).map((b) => b.id));
  const untouched = (r: { version?: number }) => (r.version ?? 1) <= 1;
  return {
    ...snap,
    milestones: snap.milestones.filter((m) => !(legacyBizIds.has(m.business_id) && untouched(m))),
    contacts: snap.contacts.filter((c) => !(untouched(c) && c.name.includes('(가상)'))),
  };
}

/** v1 → v2:sample (한 번만). v1은 읽기만 한다 */
export function migrateV1(preset: readonly PresetBusiness[]): boolean {
  try {
    if (localStorage.getItem(V1_MIGRATED_KEY)) return false;
    const v1 = parse(localStorage.getItem(DEMO_V1_KEY));
    if (!v1) return false;
    localStorage.setItem(V1_MIGRATED_KEY, new Date().toISOString());
    if (localStorage.getItem(demoKey('sample'))) return false; // 이미 v2가 있으면 덮어쓰지 않는다
    const copy = cleanLegacyCopy(v1);
    adoptPresetNames(copy, preset);
    localStorage.setItem(demoKey('sample'), JSON.stringify(copy));
    localStorage.setItem(V1_NOTICE_KEY, '1');
    return true;
  } catch {
    return false;
  }
}

export function createDemoRepo(opts: { experience?: DemoExperience; preset?: readonly PresetBusiness[] } = {}): Repository {
  const experience = opts.experience ?? 'basic';
  const preset = opts.preset ?? PRESET_FALLBACK;
  const key = demoKey(experience);

  const read = () => parse(localStorage.getItem(key));
  const write = (s: DataSnapshot) => {
    try {
      localStorage.setItem(key, JSON.stringify(s));
    } catch (e) {
      throw new RepoError('브라우저 저장 공간에 저장하지 못했어요.', e);
    }
  };
  const ensure = (): DataSnapshot => {
    const s = read();
    if (s) return s;
    if (experience === 'sample' && migrateV1(preset)) {
      const moved = read();
      if (moved) return moved;
    }
    const seed = buildSeed(experience, preset);
    write(seed);
    return seed;
  };

  return {
    mode: 'demo',
    experience,
    async load() {
      const s = ensure();
      if (adoptPresetNames(s, preset)) write(s);
      return s;
    },
    async insert<T extends TableName>(table: T, row: RowByTable[T]) {
      const s = ensure();
      const list = s[table] as RowByTable[T][];
      const existing = list.find((r) => r.id === row.id);
      if (existing) return existing; // 멱등
      const now = new Date().toISOString();
      const full = { ...row, version: 1, created_at: row.created_at ?? now, updated_at: now } as RowByTable[T];
      list.push(full);
      write(s);
      return full;
    },
    async update<T extends TableName>(table: T, id: Id, patch: Partial<RowByTable[T]>, expectedVersion: number) {
      const s = ensure();
      const list = s[table] as RowByTable[T][];
      const idx = list.findIndex((r) => r.id === id);
      if (idx < 0) throw new RepoError('항목을 찾을 수 없어요.');
      const cur = list[idx];
      if (cur.version !== expectedVersion) throw new ConflictError();
      const next = {
        ...cur,
        ...patch,
        id: cur.id,
        created_at: cur.created_at,
        version: cur.version + 1,
        updated_at: new Date().toISOString(),
      } as RowByTable[T];
      list[idx] = next;
      write(s);
      return next;
    },
    async remove(table: TableName, id: Id) {
      const s = ensure();
      const list = s[table] as { id: Id }[];
      const idx = list.findIndex((r) => r.id === id);
      if (idx >= 0) {
        list.splice(idx, 1);
        // 사업체 영구 삭제 시 하위 항목도 정리(서버의 ON DELETE CASCADE / SET NULL과 동일)
        if (table === 'businesses') {
          s.milestones = s.milestones.filter((m) => m.business_id !== id);
          s.contacts = s.contacts.filter((m) => m.business_id !== id);
          s.links = s.links.filter((m) => m.business_id !== id);
          for (const t of s.tasks) if (t.business_id === id) t.business_id = null;
          for (const t of s.events) if (t.business_id === id) t.business_id = null;
          for (const t of s.notes) if (t.business_id === id) t.business_id = null;
        }
        write(s);
      }
    },
    async saveProfile(profile: Profile) {
      const s = ensure();
      s.profile = { ...profile, version: (s.profile.version ?? 1) + 1, updated_at: new Date().toISOString() };
      write(s);
      return s.profile;
    },
    /** 지금 체험만 처음 상태로. 직전 기록은 백업해 두고 되돌릴 수 있다. 다른 체험·v1은 그대로 */
    async reset() {
      const cur = localStorage.getItem(key);
      if (cur) localStorage.setItem(demoBackupKey(experience), cur);
      write(buildSeed(experience, preset));
    },
    async restoreReset() {
      const b = localStorage.getItem(demoBackupKey(experience));
      if (!parse(b)) return false;
      localStorage.setItem(key, b!);
      localStorage.removeItem(demoBackupKey(experience));
      return true;
    },
  };
}
