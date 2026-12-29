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
import { createSentLog, strip } from './compare';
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
/** 백업을 만든 시각. 되돌리기 토스트가 '그때 그 백업'만 복구하도록 확인하는 표(token) */
export const demoBackupAtKey = (exp: DemoExperience) => `dasom:demo:v2:${exp}:backup-at`;
/** 처음 상태 그대로(사용자가 아직 아무것도 바꾸지 않음)인지. 이때 초기화하면 기존 백업을 덮어쓰지 않는다 */
export const demoPristineKey = (exp: DemoExperience) => `dasom:demo:v2:${exp}:pristine`;

/**
 * 프리셋 AX 주소를 이미 한 번 '제안'한 기록(사업체 id|주소). 체험마다 따로.
 * 사용자가 그 뒤에 주소를 지우거나 바꾸면 다시 채우지 않기 위해 쓴다(D41).
 */
export const demoPresetAxKey = (exp: DemoExperience) => `dasom:demo:v2:${exp}:preset-ax`;

/** 읽을 수 없게 된 기록의 원본. 새로 시작할 때 덮어써서 없어지지 않게 옮겨 둔다(7차, D61) */
export const demoUnreadableKey = (exp: DemoExperience) => `dasom:demo:v2:${exp}:unreadable`;

/** 이 브라우저에서 이 체험의 전체 백업 파일을 마지막으로 내려받은 시각(ISO). 데이터가 아니라 안내용 기록 */
export const demoLastBackupKey = (exp: DemoExperience) => `dasom:demo:v2:${exp}:last-backup`;
export function readDemoLastBackup(exp: DemoExperience): string | null {
  try {
    const v = localStorage.getItem(demoLastBackupKey(exp));
    return v && !Number.isNaN(Date.parse(v)) ? v : null;
  } catch {
    return null;
  }
}
export function markDemoBackup(exp: DemoExperience, at: Date = new Date()) {
  try {
    localStorage.setItem(demoLastBackupKey(exp), at.toISOString());
  } catch {
    /* 안내용 기록이라 실패해도 데이터에는 영향 없음 */
  }
}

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
 * - 사용자가 바꾼 이름·아이콘은 건드리지 않는다. 프리셋이 자리표시 이름이면 실제 이름을 자리표시로 되돌리지 않는다.
 * - 같은 이름의 사업체가 이미 있으면 바꾸지 않는다(중복 방지).
 * - AX 주소는 여기서 다루지 않는다 → fillPresetAx (이름이 이미 같아도 주소는 채울 수 있게 분리, D41)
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
    // 지금 이름이 어느 기본값(예전 가상 이름 또는 자리표시 이름)인지 — 그 기본 아이콘·색일 때만 바꾼다
    const base =
      LEGACY_NAMES.find((l) => l.slot === p.slot && nameKey(l.name) === nameKey(b.name)) ??
      PRESET_FALLBACK.find((f) => f.slot === p.slot && nameKey(f.name) === nameKey(b.name));
    b.name = p.name;
    if (placeholderShortNames(p.slot).includes(b.short_name)) b.short_name = p.short_name;
    // 아이콘·색은 각각 기본값 그대로일 때만 바꾼다(사용자가 고른 값은 유지)
    if (base && b.icon === base.icon) b.icon = p.icon;
    if (base && b.color === base.color) b.color = p.color;
    b.version = (b.version ?? 1) + 1;
    b.updated_at = now;
    changed = true;
  }
  return changed;
}

/**
 * 프리셋 AX 주소를 같은 이름의 사업체에 한 번만 채운다(이름 바꾸기와 분리).
 * - 이미 주소가 있으면(사용자가 넣은 주소 포함) 그대로 둔다.
 * - 한 번 제안한 사업체(id|주소)는 applied에 남겨, 사용자가 일부러 지운 주소를 다시 채우지 않는다.
 * - 관리자가 프리셋 주소를 새 값으로 바꾸면, 비어 있는 경우에만 새 값을 한 번 채운다.
 * @returns 데이터가 바뀌었으면 true (applied만 바뀐 경우는 false)
 */
export function fillPresetAx(snap: DataSnapshot, preset: readonly PresetBusiness[], applied: Set<string>): boolean {
  let changed = false;
  const now = new Date().toISOString();
  for (const p of preset) {
    if (!p.ax_url) continue;
    const b = snap.businesses.find((x) => !x.deleted_at && nameKey(x.name) === nameKey(p.name));
    if (!b) continue;
    const mark = `${b.id}|${p.ax_url}`;
    if (applied.has(mark)) continue;
    applied.add(mark);
    if (b.external_ax_url) continue;
    b.external_ax_url = p.ax_url;
    b.version = (b.version ?? 1) + 1;
    b.updated_at = now;
    changed = true;
  }
  return changed;
}

function readApplied(exp: DemoExperience): Set<string> {
  try {
    const v = JSON.parse(localStorage.getItem(demoPresetAxKey(exp)) ?? '[]') as unknown;
    return new Set(Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string').slice(-200) : []);
  } catch {
    return new Set();
  }
}

/**
 * 표시는 지우지 않고 오래된 것부터 200개까지만 남긴다.
 * (지금 데이터 기준으로 정리하면 초기화·복원 뒤 '되돌리기'로 돌아온 사업체의 표시가 사라져,
 *  사용자가 지운 주소가 다시 채워졌다 — 4차 Red Team)
 */
function writeApplied(exp: DemoExperience, applied: Set<string>) {
  const keep = [...applied].slice(-200);
  try {
    localStorage.setItem(demoPresetAxKey(exp), JSON.stringify(keep));
  } catch {
    /* 기록 실패 시 다음에 한 번 더 제안될 수 있을 뿐, 사용자 주소는 덮지 않는다(비어 있을 때만 채움) */
  }
}

/** 예전(v1) 가상 데이터가 기존 사업체(자리 0~2)에 붙여 두었던 기록 제목. 이 값들은 가상 예시 문구다 */
const V1_SEED_TITLES = new Set([
  '세무사 회신 확인',
  '현장 진행 상황 업데이트',
  '사업자등록 서류 보완',
  '거래처 견적 회신 대기',
  '법인 관련 서류 확인 대기',
  '세무사 미팅',
  '주간 현장 회의',
  '사업장 계약 검토',
]);
const V1_SEED_NOTE_PREFIXES = ['현장 미팅 메모:'];

/**
 * v1 체험 기록을 예시 데이터 체험으로 복사할 때, 실제 사업체 이름에 붙으면
 * 사실처럼 보일 수 있는 '손대지 않은 가상 기록'만 복사본에서 뺀다(원본 v1은 그대로).
 * - 기존 사업체(자리 0~2, 아직 예전 가상 이름)의 가상 진행 단계(법인 등기·사업자등록·세무사 선임)
 * - 같은 사업체에 붙은 예전 가상 업무·일정·메모(세무사·법무사·사업자등록 등 사실처럼 보일 수 있음)
 * - 이름에 '(가상)'이 붙은 가상 연락처
 * 사용자가 한 번이라도 고친 기록(version > 1)과 직접 만든 기록(예전 가상 제목이 아님)은 그대로 옮긴다.
 */
export function cleanLegacyCopy(snap: DataSnapshot): DataSnapshot {
  const existingSlots = LEGACY_NAMES.filter((l) => l.slot <= 2).map((l) => nameKey(l.name));
  const legacyBizIds = new Set(snap.businesses.filter((b) => existingSlots.includes(nameKey(b.name))).map((b) => b.id));
  const untouched = (r: { version?: number }) => (r.version ?? 1) <= 1;
  const onLegacy = (r: { business_id: string | null }) => !!r.business_id && legacyBizIds.has(r.business_id);
  return {
    ...snap,
    milestones: snap.milestones.filter((m) => !(legacyBizIds.has(m.business_id) && untouched(m))),
    contacts: snap.contacts.filter((c) => !(untouched(c) && c.name.includes('(가상)'))),
    tasks: snap.tasks.filter((t) => !(onLegacy(t) && untouched(t) && V1_SEED_TITLES.has(t.title))),
    events: snap.events.filter((e) => !(onLegacy(e) && untouched(e) && V1_SEED_TITLES.has(e.title))),
    notes: snap.notes.filter((n) => !(onLegacy(n) && untouched(n) && V1_SEED_NOTE_PREFIXES.some((p) => n.body.startsWith(p)))),
  };
}

/**
 * v1 → v2:sample (한 번만). v1은 읽기만 한다.
 * - 예시 데이터 기록이 이미 있으면 절대 덮어쓰지 않는다(이것이 첫 번째 보호).
 * - '옮김' 표시는 복사본 저장에 성공한 뒤에만 남긴다(저장 실패 시 다음에 다시 시도).
 */
export function migrateV1(preset: readonly PresetBusiness[]): boolean {
  try {
    if (localStorage.getItem(demoKey('sample'))) return false;
    if (localStorage.getItem(V1_MIGRATED_KEY)) return false;
    const v1 = parse(localStorage.getItem(DEMO_V1_KEY));
    if (!v1) return false;
    const copy = cleanLegacyCopy(v1);
    adoptPresetNames(copy, preset);
    localStorage.setItem(demoKey('sample'), JSON.stringify(copy));
    localStorage.setItem(V1_MIGRATED_KEY, new Date().toISOString());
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
  /** mark: seed = 막 만든 처음 상태, keep = 처음 상태 표시를 그대로 둠, 없음 = 사용자가 바꿈 */
  const write = (s: DataSnapshot, mark?: 'seed' | 'keep') => {
    try {
      localStorage.setItem(key, JSON.stringify(s));
    } catch (e) {
      throw new RepoError('브라우저 저장 공간에 저장하지 못했어요.', e);
    }
    try {
      if (mark === 'seed') localStorage.setItem(demoPristineKey(experience), '1');
      else if (mark !== 'keep') localStorage.removeItem(demoPristineKey(experience));
    } catch {
      /* 표시 실패는 데이터에 영향 없음 */
    }
  };
  let unreadable = false;
  /** 저장된 것이 있는데 읽지 못하면, 처음 상태로 덮어쓰기 전에 원본을 옮겨 둔다 */
  const keepUnreadable = () => {
    const raw = localStorage.getItem(key);
    if (!raw) return;
    unreadable = true;
    // 앞서 남겨 둔 원본이 있으면 그것은 그대로 두고 옆자리에 둔다
    const first = demoUnreadableKey(experience);
    const to = (localStorage.getItem(first) ?? raw) === raw ? first : `${first}-2`;
    try {
      localStorage.setItem(to, raw);
    } catch {
      // 두 벌을 둘 공간이 없으면 자리를 비우고 옮긴다. 그래도 안 되면 원래 자리에 되돌리고 멈춘다(덮어쓰지 않음)
      localStorage.removeItem(key);
      try {
        localStorage.setItem(to, raw);
      } catch (e) {
        localStorage.setItem(key, raw);
        throw new RepoError('저장된 기록을 읽지 못했어요. 기록을 지키기 위해 새로 시작하지 않았어요.', e);
      }
    }
  };
  const ensure = (): DataSnapshot => {
    const s = read();
    if (s) return s;
    keepUnreadable();
    if (experience === 'sample' && migrateV1(preset)) {
      const moved = read();
      if (moved) return moved;
    }
    const seed = buildSeed(experience, preset);
    write(seed, 'seed');
    return seed;
  };

  const sent = createSentLog();
  return {
    mode: 'demo',
    experience,
    takeUnreadable() {
      const v = unreadable;
      unreadable = false;
      return v;
    },
    async load() {
      const s = ensure();
      const applied = readApplied(experience);
      const before = applied.size;
      const renamed = adoptPresetNames(s, preset);
      const filled = fillPresetAx(s, preset, applied);
      if (renamed || filled) write(s, 'keep');
      if (applied.size !== before) writeApplied(experience, applied);
      return s;
    },
    async insert<T extends TableName>(table: T, row: RowByTable[T]) {
      const s = ensure();
      const list = s[table] as RowByTable[T][];
      const body = strip(row);
      const mine = sent.has(row.id);
      sent.add(row.id, body);
      const existing = list.find((r) => r.id === row.id);
      if (existing) {
        const diff = sent.settle(body, existing, mine);
        return Object.keys(diff).length ? this.update(table, row.id, diff as Partial<RowByTable[T]>, existing.version) : existing;
      }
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
      if (cur.version !== expectedVersion) throw new ConflictError(cur);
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
    /**
     * 지금 체험만 처음 상태로. 직전 기록은 백업해 두고 되돌릴 수 있다. 다른 체험·v1은 그대로.
     * 아직 처음 상태 그대로라면(바꾼 것이 없음) 기존 백업을 덮어쓰지 않는다 → 두 번 눌러도 사용자 기록 백업이 남는다.
     * @returns 되돌리기에 쓸 표(token). 백업이 없으면 null
     */
    async reset() {
      const cur = localStorage.getItem(key);
      const pristine = localStorage.getItem(demoPristineKey(experience)) === '1';
      if (cur && !pristine) {
        localStorage.setItem(demoBackupKey(experience), cur);
        localStorage.setItem(demoBackupAtKey(experience), `${experience}:${Date.now()}`);
      }
      write(buildSeed(experience, preset), 'seed');
      return parse(localStorage.getItem(demoBackupKey(experience))) ? localStorage.getItem(demoBackupAtKey(experience)) : null;
    },
    /**
     * 백업 파일 가져오기: 지금 체험의 기록을 통째로 바꾼다.
     * - 사용자가 바꾼 기록이 있으면 초기화와 같은 자리에 백업하고 되돌리기 표를 돌려준다.
     * - 처음 상태 그대로면(잃을 기록 없음) 기존 백업을 건드리지 않고 null.
     * - 저장 공간이 모자라 백업이나 저장이 실패하면 아무것도 바꾸지 않은 상태로 되돌리고 오류를 낸다.
     */
    async replaceAll(next: DataSnapshot) {
      const cur = localStorage.getItem(key);
      const pristine = localStorage.getItem(demoPristineKey(experience)) === '1';
      const backup = !!cur && !pristine && !!parse(cur);
      const prevB = localStorage.getItem(demoBackupKey(experience));
      const prevAt = localStorage.getItem(demoBackupAtKey(experience));
      const putBack = () => {
        try {
          if (prevB === null) localStorage.removeItem(demoBackupKey(experience));
          else localStorage.setItem(demoBackupKey(experience), prevB);
          if (prevAt === null) localStorage.removeItem(demoBackupAtKey(experience));
          else localStorage.setItem(demoBackupAtKey(experience), prevAt);
        } catch {
          /* 원래 값으로 되돌리는 쓰기는 크기가 같거나 작아 실패하지 않는다 */
        }
      };
      let token: string | null = null;
      if (backup) {
        token = `${experience}:${Date.now()}`;
        try {
          localStorage.setItem(demoBackupKey(experience), cur!);
          localStorage.setItem(demoBackupAtKey(experience), token);
        } catch (e) {
          putBack();
          throw new RepoError('브라우저 저장 공간이 모자라 지금 기록을 백업하지 못했어요. 그래서 가져오지 않았어요.', e);
        }
      }
      try {
        write(next);
      } catch (e) {
        if (backup) putBack();
        throw e;
      }
      return token;
    },
    /** token이 지금 백업과 같을 때만 복구한다(다른 체험·오래된 백업으로 덮어쓰지 않게) */
    async restoreReset(token?: string | null) {
      const b = localStorage.getItem(demoBackupKey(experience));
      if (!parse(b)) return false;
      if (token !== undefined && (token === null || localStorage.getItem(demoBackupAtKey(experience)) !== token)) return false;
      write(parse(b)!);
      localStorage.removeItem(demoBackupKey(experience));
      localStorage.removeItem(demoBackupAtKey(experience));
      return true;
    },
  };
}
