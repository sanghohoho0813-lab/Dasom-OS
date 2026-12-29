/**
 * LIVE 저장소 — Supabase Postgres + RLS.
 * 권한 판단은 서버(RLS 정책: 본인 행 + 허용 계정)에서 수행하며,
 * 클라이언트가 보낸 owner_id / version / 시각은 신뢰하지 않는다(서버 기본값·트리거가 결정).
 *
 * 끊김 처리(7차, D59)
 * - 서버에 닿지 못한 것(NetworkError)과 로그인 만료(AuthRequiredError)를 구분한다. 잠깐 끊겼다고 로그인 화면으로 보내지 않는다.
 * - 저장은 한 번 더 보낸다. 앞의 요청이 서버에는 도착했을 수 있으므로 같은 id·버전으로 보내고,
 *   이미 반영되어 있으면 성공으로 본다(같은 업무가 두 번 생기거나 '다른 기기에서 바뀜'으로 잘못 알리지 않게).
 */
import { isAuthRetryableFetchError, type PostgrestError, type SupabaseClient } from '@supabase/supabase-js';
import { AuthRequiredError, ConflictError, NetworkError, RepoError, SERVER_FIELDS, type Repository } from './types';
import type { DataSnapshot, Id, Profile, RowByTable, TableName } from '../types';

const TABLES: TableName[] = ['businesses', 'milestones', 'contacts', 'links', 'tasks', 'events', 'notes'];
const PAGE = 1000;
/** 다시 보내기 전 기다리는 시간. 총 시간이 RETRY_BUDGET_MS를 넘었으면 더 보내지 않는다(저장 버튼이 오래 잠기지 않게) */
const RETRY_DELAYS_MS = [500, 1500];
const RETRY_BUDGET_MS = 12_000;

const SAVE_OFFLINE = '인터넷 연결이 불안정해 저장하지 못했어요. 잠시 뒤 다시 시도해 주세요.';

function strip<T extends object>(row: T): Partial<T> {
  const out = { ...row } as Record<string, unknown>;
  for (const f of SERVER_FIELDS) delete out[f];
  return out as Partial<T>;
}

interface Result<T> {
  data: T | null;
  error: PostgrestError | null;
  status: number;
}

/** 요청이 서버에 닿지 못했거나 서버가 잠시 응답하지 못한 경우(0 = 끊김·시간 초과) */
export const isTransient = (r: { error: unknown; status: number }): boolean =>
  !!r.error && (r.status === 0 || r.status === 408 || r.status === 429 || r.status === 502 || r.status === 503 || r.status === 504 || (r.status >= 520 && r.status <= 527));

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** 끊김일 때만 같은 요청을 다시 보낸다. 다시 보내도 안전한 요청(같은 id·버전 조건)에만 쓴다 */
async function send<T>(run: () => PromiseLike<Result<T>>): Promise<Result<T>> {
  const started = Date.now();
  let res = await run();
  for (const wait of RETRY_DELAYS_MS) {
    if (!isTransient(res) || Date.now() - started > RETRY_BUDGET_MS) break;
    await sleep(wait);
    res = await run();
  }
  return res;
}

const ISO_TIME = /^\d{4}-\d{2}-\d{2}T/;
/** 서버를 거치면 시각 표기('Z' ↔ '+00:00')와 JSON 키 순서가 달라질 수 있어 뜻으로 비교한다 */
export function sameValue(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (a == null || b == null) return a == null && b == null;
  if (typeof a === 'string' && typeof b === 'string') return ISO_TIME.test(a) && ISO_TIME.test(b) && Date.parse(a) === Date.parse(b);
  if (typeof a === 'object' && typeof b === 'object') {
    const x = a as Record<string, unknown>;
    const y = b as Record<string, unknown>;
    const keys = new Set([...Object.keys(x), ...Object.keys(y)]);
    return [...keys].every((k) => sameValue(x[k], y[k]));
  }
  return false;
}

/** 앱이 '지금 시각'을 적는 칸. 다시 누를 때마다 값이 달라지므로, 둘 다 적혀 있으면 같은 것으로 본다 */
const CLOCK_FIELDS = new Set(['completed_at', 'deleted_at', 'waiting_since']);

/** want 중에서 서버 값(have)과 다른 칸만 */
function differing(want: Record<string, unknown>, have: Record<string, unknown>) {
  return Object.fromEntries(Object.entries(want).filter(([k, v]) => !(sameValue(v, have[k]) || (CLOCK_FIELDS.has(k) && !!v && !!have[k]))));
}

async function fetchAll(client: SupabaseClient, table: TableName, fail: Fail) {
  const rows: unknown[] = [];
  for (let from = 0; ; from += PAGE) {
    const res = await client
      .from(table)
      .select('*')
      .order('created_at', { ascending: true })
      .order('id', { ascending: true })
      .range(from, from + PAGE - 1);
    if (res.error) throw await fail(res, '데이터를 불러오지 못했어요.', '인터넷 연결을 확인한 뒤 다시 시도해 주세요.');
    rows.push(...(res.data ?? []));
    if (!res.data || res.data.length < PAGE) break;
  }
  return rows;
}

type Fail = (r: { error: PostgrestError | null; status: number }, fallback: string, offline?: string) => Promise<Error>;

export function createSupabaseRepo(client: SupabaseClient): Repository {
  /** 이 기기에 저장된 로그인. 만료가 가까우면 새로 받는다. 서버에 닿지 못한 것과 로그인이 풀린 것을 구분한다 */
  async function requireSession(offline?: string) {
    const { data, error } = await client.auth.getSession();
    if (data?.session) return data.session;
    if (error && isAuthRetryableFetchError(error)) throw new NetworkError(offline, error);
    throw new AuthRequiredError();
  }

  const fail: Fail = async (r, fallback, offline = SAVE_OFFLINE) => {
    const e = r.error;
    if (isTransient(r)) return new NetworkError(offline, e);
    if (!e) return new RepoError(fallback);
    if (e.code === 'PGRST301' || e.code === 'PGRST303' || /JWT/i.test(e.message)) return new AuthRequiredError();
    if (e.code === '42501' || r.status === 401) {
      // 로그인이 풀린 채 보낸 요청도 서버는 '권한 없음'으로 답한다 → 로그인이 남아 있는지 먼저 본다
      try {
        await requireSession(offline);
      } catch (err) {
        return err as Error;
      }
      return new RepoError('이 데이터에 접근할 권한이 없어요.', e);
    }
    if (e.code === '23505') return new RepoError('이미 저장된 항목이에요.', e);
    return new RepoError(fallback, e);
  };

  const readRow = <T extends TableName>(table: T, id: Id) =>
    send<RowByTable[T]>(() => client.from(table).select('*').eq('id', id).maybeSingle() as unknown as PromiseLike<Result<RowByTable[T]>>);

  const repo: Repository = {
    mode: 'live',
    async load() {
      // 서버의 최종 확인은 접근 보호(proxy)와 RLS가 한다. 여기서는 이 기기의 로그인만 보고 왕복을 줄인다.
      await requireSession('인터넷 연결을 확인한 뒤 다시 시도해 주세요.');
      const [lists, profileRes] = await Promise.all([
        Promise.all(TABLES.map((t) => fetchAll(client, t, fail))),
        client.from('profiles').select('*').maybeSingle(),
      ]);
      if (profileRes.error) throw await fail(profileRes, '프로필을 불러오지 못했어요.', '인터넷 연결을 확인한 뒤 다시 시도해 주세요.');
      let profile = profileRes.data as Profile | null;
      if (!profile) {
        const ins = await client.from('profiles').insert({ display_name: '', preferences: {} }).select('*').single();
        if (ins.error) throw await fail(ins, '프로필을 만들지 못했어요.');
        profile = ins.data as Profile;
      }
      const snap = { profile } as DataSnapshot;
      TABLES.forEach((t, i) => {
        (snap as unknown as Record<string, unknown[]>)[t] = lists[i];
      });
      return snap;
    },

    async insert<T extends TableName>(table: T, row: RowByTable[T]) {
      const body = strip(row as object) as Record<string, unknown>;
      const res = await send<RowByTable[T]>(() => client.from(table).insert(body).select('*').single() as unknown as PromiseLike<Result<RowByTable[T]>>);
      if (res.error?.code === '23505') {
        // 앞서 보낸 같은 저장이 이미 도착해 있음 → 새로 만들지 않는다. 그 뒤에 고친 칸이 있으면 그 칸만 맞춘다
        const again = await readRow(table, row.id);
        if (isTransient(again)) throw await fail(again, '저장하지 못했어요.');
        if (again.data) {
          const diff = differing(body, again.data as unknown as Record<string, unknown>);
          if (Object.keys(diff).length === 0) return again.data;
          // 들어간 뒤에 다른 곳에서 고치거나 완료한 항목이면 옛 입력으로 덮어쓰지 않는다
          if (again.data.version !== 1) throw new ConflictError();
          return repo.update(table, row.id, diff as Partial<RowByTable[T]>, again.data.version);
        }
      }
      if (res.error) throw await fail(res, '저장하지 못했어요.');
      return res.data as RowByTable[T];
    },

    async update<T extends TableName>(table: T, id: Id, patch: Partial<RowByTable[T]>, expectedVersion: number) {
      const body = strip(patch as object) as Record<string, unknown>;
      delete body.id;
      const res = await send<RowByTable[T][]>(
        () => client.from(table).update(body).eq('id', id).eq('version', expectedVersion).select('*') as unknown as PromiseLike<Result<RowByTable[T][]>>,
      );
      if (res.error) throw await fail(res, '저장하지 못했어요.');
      if (res.data?.length) return res.data[0];
      // 바뀐 행이 없음: 다른 기기가 먼저 바꿨거나, 앞서 보낸 같은 저장이 이미 반영됐는데 응답만 못 받은 것
      const cur = await readRow(table, id);
      if (isTransient(cur)) throw await fail(cur, '저장하지 못했어요.');
      if (cur.data && cur.data.version === expectedVersion + 1 && Object.keys(differing(body, cur.data as unknown as Record<string, unknown>)).length === 0) {
        return cur.data;
      }
      throw new ConflictError();
    },

    async remove(table: TableName, id: Id) {
      const res = await send<null>(() => client.from(table).delete().eq('id', id) as unknown as PromiseLike<Result<null>>);
      if (res.error) throw await fail(res, '삭제하지 못했어요.', '인터넷 연결이 불안정해 삭제하지 못했어요. 잠시 뒤 다시 시도해 주세요.');
    },

    async saveProfile(profile: Profile, changed: Partial<Profile>) {
      const res = await send<Profile>(
        () =>
          client
            .from('profiles')
            .update(changed)
            .eq('user_id', profile.user_id ?? '00000000-0000-0000-0000-000000000000')
            .select('*')
            .single() as unknown as PromiseLike<Result<Profile>>,
      );
      if (res.error) throw await fail(res, '설정을 저장하지 못했어요.');
      return res.data as Profile;
    },
  };
  return repo;
}
