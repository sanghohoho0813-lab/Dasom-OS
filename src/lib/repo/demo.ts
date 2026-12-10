/**
 * DEMO 저장소 — 브라우저 localStorage에 격리 저장(키: dasom:demo:v1).
 * 실제 운영 데이터와 완전히 분리되며, 같은 브라우저의 탭/미리보기 프레임끼리만 공유된다.
 */
import { buildDemoSeed } from './demoSeed';
import { ConflictError, RepoError, type Repository } from './types';
import type { DataSnapshot, Id, Profile, RowByTable, TableName } from '../types';

export const DEMO_KEY = 'dasom:demo:v1';

function read(): DataSnapshot | null {
  try {
    const raw = localStorage.getItem(DEMO_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as DataSnapshot;
    if (!parsed || !Array.isArray(parsed.tasks)) return null;
    return parsed;
  } catch {
    return null;
  }
}

function write(s: DataSnapshot) {
  try {
    localStorage.setItem(DEMO_KEY, JSON.stringify(s));
  } catch (e) {
    throw new RepoError('브라우저 저장 공간에 저장하지 못했어요.', e);
  }
}

function ensure(): DataSnapshot {
  const s = read();
  if (s) return s;
  const seed = buildDemoSeed();
  write(seed);
  return seed;
}

export function createDemoRepo(): Repository {
  return {
    mode: 'demo',
    async load() {
      return ensure();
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
    async reset() {
      localStorage.removeItem(DEMO_KEY);
      ensure();
    },
  };
}
