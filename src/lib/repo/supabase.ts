/**
 * LIVE 저장소 — Supabase Postgres + RLS.
 * 권한 판단은 서버(RLS 정책: 본인 행 + 허용 계정)에서 수행하며,
 * 클라이언트가 보낸 owner_id / version / 시각은 신뢰하지 않는다(서버 기본값·트리거가 결정).
 */
import type { PostgrestError, SupabaseClient } from '@supabase/supabase-js';
import { AuthRequiredError, ConflictError, RepoError, SERVER_FIELDS, type Repository } from './types';
import type { DataSnapshot, Id, Profile, RowByTable, TableName } from '../types';

const TABLES: TableName[] = ['businesses', 'milestones', 'contacts', 'links', 'tasks', 'events', 'notes'];
const PAGE = 1000;

function strip<T extends object>(row: T): Partial<T> {
  const out = { ...row } as Record<string, unknown>;
  for (const f of SERVER_FIELDS) delete out[f];
  return out as Partial<T>;
}

function toError(e: PostgrestError | null, fallback: string): Error {
  if (!e) return new RepoError(fallback);
  if (e.code === 'PGRST301' || e.code === 'PGRST303' || /JWT/i.test(e.message)) return new AuthRequiredError();
  if (e.code === '42501') return new RepoError('이 데이터에 접근할 권한이 없어요.', e);
  if (e.code === '23505') return new RepoError('이미 저장된 항목이에요.', e);
  return new RepoError(fallback, e);
}

async function fetchAll(client: SupabaseClient, table: TableName) {
  const rows: unknown[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await client
      .from(table)
      .select('*')
      .order('created_at', { ascending: true })
      .order('id', { ascending: true })
      .range(from, from + PAGE - 1);
    if (error) throw toError(error, '데이터를 불러오지 못했어요.');
    rows.push(...(data ?? []));
    if (!data || data.length < PAGE) break;
  }
  return rows;
}

export function createSupabaseRepo(client: SupabaseClient): Repository {
  return {
    mode: 'live',
    async load() {
      const { data: auth } = await client.auth.getUser();
      if (!auth?.user) throw new AuthRequiredError();
      const [lists, profileRes] = await Promise.all([
        Promise.all(TABLES.map((t) => fetchAll(client, t))),
        client.from('profiles').select('*').maybeSingle(),
      ]);
      if (profileRes.error) throw toError(profileRes.error, '프로필을 불러오지 못했어요.');
      let profile = profileRes.data as Profile | null;
      if (!profile) {
        const ins = await client
          .from('profiles')
          .insert({ display_name: '', preferences: {} })
          .select('*')
          .single();
        if (ins.error) throw toError(ins.error, '프로필을 만들지 못했어요.');
        profile = ins.data as Profile;
      }
      const snap = { profile } as DataSnapshot;
      TABLES.forEach((t, i) => {
        (snap as unknown as Record<string, unknown[]>)[t] = lists[i];
      });
      return snap;
    },

    async insert<T extends TableName>(table: T, row: RowByTable[T]) {
      const { data, error } = await client.from(table).insert(strip(row as object) as Record<string, unknown>).select('*').single();
      if (error?.code === '23505') {
        // 같은 id 재전송(네트워크 재시도) → 기존 행 반환
        const again = await client.from(table).select('*').eq('id', row.id).maybeSingle();
        if (again.data) return again.data as RowByTable[T];
      }
      if (error) throw toError(error, '저장하지 못했어요.');
      return data as RowByTable[T];
    },

    async update<T extends TableName>(table: T, id: Id, patch: Partial<RowByTable[T]>, expectedVersion: number) {
      const body = strip(patch as object) as Record<string, unknown>;
      delete body.id;
      const { data, error } = await client
        .from(table)
        .update(body)
        .eq('id', id)
        .eq('version', expectedVersion)
        .select('*');
      if (error) throw toError(error, '저장하지 못했어요.');
      if (!data || data.length === 0) throw new ConflictError();
      return data[0] as RowByTable[T];
    },

    async remove(table: TableName, id: Id) {
      const { error } = await client.from(table).delete().eq('id', id);
      if (error) throw toError(error, '삭제하지 못했어요.');
    },

    async saveProfile(profile: Profile) {
      const { data, error } = await client
        .from('profiles')
        .update({ display_name: profile.display_name, preferences: profile.preferences })
        .eq('user_id', profile.user_id ?? '00000000-0000-0000-0000-000000000000')
        .select('*')
        .single();
      if (error) throw toError(error, '설정을 저장하지 못했어요.');
      return data as Profile;
    },
  };
}
