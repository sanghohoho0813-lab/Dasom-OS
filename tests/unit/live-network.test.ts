/**
 * LIVE 저장소의 끊김 처리(7차, D59).
 * 실제 supabase-js 클라이언트에 가짜 통신(fetch)만 끼워, 요청이 실제로 어떻게 나가고 어떤 결과가 되는지 본다.
 * 가짜 서버는 '저장은 됐는데 응답만 사라진' 상황을 만든다(지하철·엘리베이터에서 흔한 경우).
 */
import { createClient } from '@supabase/supabase-js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { makeTask } from '@/lib/factory';
import { sameValue } from '@/lib/repo/compare';
import { createSupabaseRepo } from '@/lib/repo/supabase';
import { AuthRequiredError, ConflictError, NetworkError, RepoError } from '@/lib/repo/types';
import type { Task } from '@/lib/types';

type Row = Record<string, unknown>;
type Mode = 'ok' | 'lost-response' | 'unreachable' | 'gateway' | 'denied';

class FakePostgrest {
  rows = new Map<string, Row>();
  /** 다음 쓰기 요청들의 상태. 비면 ok */
  plan: Mode[] = [];
  /** 이후 모든 요청의 상태 */
  always: Mode | null = null;
  log: string[] = [];
  bodies: Row[] = [];

  /** 서버는 시각을 +00:00 형식으로 돌려준다 */
  private out(r: Row): Row {
    return Object.fromEntries(Object.entries(r).map(([k, v]) => [k, typeof v === 'string' && /T.*Z$/.test(v) ? v.replace('Z', '+00:00') : v]));
  }

  fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = new URL(String(input));
    const method = init?.method ?? 'GET';
    this.log.push(method);
    const mode = this.always ?? (method === 'GET' ? 'ok' : (this.plan.shift() ?? 'ok'));
    if (mode === 'unreachable') throw new TypeError('Failed to fetch');
    if (mode === 'gateway') return new Response('bad gateway', { status: 502 });
    if (mode === 'denied') return Response.json({ code: '42501', message: 'permission denied for table tasks' }, { status: 401 });
    const res = this.handle(method, url, init?.body ? (JSON.parse(String(init.body)) as Row) : null);
    if (mode === 'lost-response') throw new TypeError('Failed to fetch');
    return res;
  };

  private handle(method: string, url: URL, body: Row | null): Response {
    const eq = (k: string) => url.searchParams.get(k)?.replace(/^eq\./, '');
    if (body) this.bodies.push(body);
    if (method === 'POST') {
      const id = String(body!.id);
      if (this.rows.has(id)) return Response.json({ code: '23505', message: 'duplicate key value' }, { status: 409 });
      this.rows.set(id, { ...body, version: 1, created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z' });
      return Response.json(this.out(this.rows.get(id)!), { status: 201 });
    }
    const cur = this.rows.get(eq('id') ?? '');
    if (method === 'PATCH') {
      if (!cur || String(cur.version) !== eq('version')) return Response.json([]);
      const next = { ...cur, ...body, version: Number(cur.version) + 1 };
      this.rows.set(String(cur.id), next);
      return Response.json([this.out(next)]);
    }
    if (method === 'DELETE') {
      this.rows.delete(eq('id') ?? '');
      return new Response(null, { status: 204 });
    }
    return Response.json(cur ? [this.out(cur)] : []);
  }
}

let server: FakePostgrest;
let repo: ReturnType<typeof createSupabaseRepo>;
const task = (over: Partial<Task> = {}) => makeTask({ title: '거래처 회신', waiting_since: '2026-01-05T01:02:03.000Z', recurrence: { freq: 'monthly', day: 5 }, ...over } as Partial<Task> & { title: string });
/** 재전송 대기(0.5초·1.5초)를 건너뛰며 끝까지 기다린다 */
async function settle<T>(p: Promise<T>): Promise<T | Error> {
  const out = p.catch((e: Error) => e);
  await vi.advanceTimersByTimeAsync(60_000);
  return out;
}

beforeEach(() => {
  vi.useFakeTimers();
  server = new FakePostgrest();
  repo = createSupabaseRepo(createClient('http://localhost:9', 'test-key', { auth: { persistSession: false, autoRefreshToken: false }, global: { fetch: server.fetch as typeof fetch } }));
});
afterEach(() => vi.useRealTimers());

describe('새로 저장(insert)', () => {
  it('응답만 사라지면 같은 번호로 다시 보내고, 이미 저장된 것을 성공으로 본다 → 한 건만', async () => {
    server.plan = ['lost-response'];
    const t = task();
    const saved = (await settle(repo.insert('tasks', t))) as Task;
    expect(saved.id).toBe(t.id);
    expect(server.rows.size).toBe(1);
    expect(server.log).toEqual(['POST', 'POST', 'GET']); // 고칠 것이 없으면 수정 요청을 보내지 않는다
    expect(saved.version).toBe(1);
  });

  it('실패한 뒤 내용을 고쳐 다시 저장하면(같은 번호) 고친 칸만 맞춘다', async () => {
    const t = task();
    server.always = 'lost-response';
    expect(await settle(repo.insert('tasks', t))).toBeInstanceOf(NetworkError);
    server.always = null;
    const saved = (await settle(repo.insert('tasks', { ...t, title: '거래처 회신 확인' }))) as Task;
    expect(server.rows.size).toBe(1);
    expect(saved.title).toBe('거래처 회신 확인');
    expect(server.bodies.at(-1)).toEqual({ title: '거래처 회신 확인' });
  });

  it('이 화면이 보낸 적 없는 번호가 이미 있으면(다른 창·기기) 덮어쓰지 않고 알린다', async () => {
    const t = task();
    server.rows.set(t.id, { ...t, title: '다른 창의 글', version: 1 } as unknown as Row);
    expect(await settle(repo.insert('tasks', t))).toMatchObject({ name: 'TakenError', mine: false });
    expect(server.rows.get(t.id)!.title).toBe('다른 창의 글');
    expect(server.log).not.toContain('PATCH');
    // 내용까지 같으면 이미 저장된 것이다
    server.rows.set(t.id, { ...t, version: 1 } as unknown as Row);
    expect(await settle(repo.insert('tasks', t))).toMatchObject({ id: t.id, version: 1 });
  });

  it('들어간 뒤에 다른 기기에서 고친 항목이면 옛 입력으로 덮어쓰지 않는다', async () => {
    const t = task();
    server.always = 'lost-response';
    await settle(repo.insert('tasks', t));
    server.always = null;
    server.rows.set(t.id, { ...server.rows.get(t.id)!, title: '다른 기기', version: 2 });
    expect(await settle(repo.insert('tasks', { ...t, title: '이어 쓴 것' }))).toMatchObject({ name: 'TakenError', mine: true, existing: { title: '다른 기기' } });
    expect(server.rows.get(t.id)!.title).toBe('다른 기기');
  });

  it('계속 닿지 않으면 세 번까지만 보내고 연결 문제라고 알린다', async () => {
    server.always = 'unreachable';
    const e = (await settle(repo.insert('tasks', task()))) as Error;
    expect(e).toBeInstanceOf(NetworkError);
    expect(e.message).toContain('인터넷 연결');
    expect(server.log).toEqual(['POST', 'POST', 'POST']);
  });

  it('서버가 잠시 멈춘 경우(502)도 연결 문제로 보고 다시 보낸다', async () => {
    server.plan = ['gateway'];
    const saved = await settle(repo.insert('tasks', task()));
    expect(saved).not.toBeInstanceOf(Error);
    expect(server.rows.size).toBe(1);
  });
});

describe('고치기(update)', () => {
  it('응답만 사라지면 이미 반영된 것을 성공으로 본다(다른 기기 변경으로 잘못 알리지 않음)', async () => {
    const t = task();
    await settle(repo.insert('tasks', t));
    server.plan = ['lost-response'];
    const saved = (await settle(repo.update('tasks', t.id, { title: '고침', waiting_since: '2026-02-01T00:00:00.000Z' }, 1))) as Task;
    expect(saved).toMatchObject({ title: '고침', version: 2 });
  });

  it('완료·삭제를 다시 누르면 시각이 달라지지만, 앞의 것이 이미 들어갔으면 성공으로 본다', async () => {
    const t = task();
    await settle(repo.insert('tasks', t));
    server.always = 'lost-response';
    expect(await settle(repo.update('tasks', t.id, { status: 'done', completed_at: '2026-02-01T00:00:00.000Z' }, 1))).toBeInstanceOf(NetworkError);
    server.always = null;
    const again = (await settle(repo.update('tasks', t.id, { status: 'done', completed_at: '2026-02-01T00:00:09.000Z' }, 1))) as Task;
    expect(again).toMatchObject({ status: 'done', version: 2 });

    // 한쪽만 적혀 있으면(완료 ↔ 되돌림) 같은 것이 아니다 → 이미 됐다고 하지 않고 실제로 바꾼다
    server.always = 'lost-response';
    await settle(repo.update('tasks', t.id, { completed_at: '2026-02-02T00:00:00.000Z' }, 2));
    server.always = null;
    expect(await settle(repo.update('tasks', t.id, { completed_at: null }, 2))).toMatchObject({ completed_at: null, version: 4 });
  });

  it('정말 다른 기기가 먼저 바꿨으면 충돌로 알린다', async () => {
    const t = task();
    await settle(repo.insert('tasks', t));
    server.rows.set(t.id, { ...server.rows.get(t.id)!, title: '다른 기기', version: 2 });
    expect(await settle(repo.update('tasks', t.id, { title: '내 것' }, 1))).toBeInstanceOf(ConflictError);
    expect(server.rows.get(t.id)!.title).toBe('다른 기기');
  });

  it('답을 잃은 수정이 들어가 있을 때 이어서 다른 칸을 바꾸면, 다른 기기의 변경이 아니므로 그대로 이어 저장한다', async () => {
    const t = task();
    await settle(repo.insert('tasks', t));
    server.always = 'lost-response';
    expect(await settle(repo.update('tasks', t.id, { priority: 'high' }, 1))).toBeInstanceOf(NetworkError);
    server.always = null;
    expect(await settle(repo.update('tasks', t.id, { title: '이어서 고침' }, 1))).toMatchObject({ title: '이어서 고침', priority: 'high', version: 3 });

    // 답을 잃은 것이 삭제였으면 이어 고치지 않는다(지워진 업무를 완료했다고 하지 않게)
    const d = task();
    await settle(repo.insert('tasks', d));
    server.always = 'lost-response';
    await settle(repo.update('tasks', d.id, { deleted_at: '2026-02-01T00:00:00.000Z' }, 1));
    server.always = null;
    expect(await settle(repo.update('tasks', d.id, { status: 'done' }, 1))).toBeInstanceOf(ConflictError);
    expect(server.rows.get(d.id)).toMatchObject({ status: 'todo', version: 2 });

    // 답을 잃은 것이 들어가지 않았고 다른 기기가 바꾼 것이면 충돌로 알린다
    server.always = 'unreachable';
    await settle(repo.update('tasks', t.id, { memo: '닿지 못한 메모' }, 3));
    server.always = null;
    server.rows.set(t.id, { ...server.rows.get(t.id)!, title: '다른 기기 제목', version: 4 });
    expect(await settle(repo.update('tasks', t.id, { title: '내 제목' }, 3))).toBeInstanceOf(ConflictError);
    expect(server.rows.get(t.id)!.title).toBe('다른 기기 제목');
  });

  it('답을 잃은 적이 없으면, 다른 기기가 같은 값으로 바꾼 것을 내 저장으로 보지 않는다(그 기기의 다른 변경을 가리지 않게)', async () => {
    const t = task();
    await settle(repo.insert('tasks', t));
    // PC가 상태와 메모를 함께 바꿨고, 화면이 옛것인 휴대폰이 같은 상태로 바꾼다
    server.rows.set(t.id, { ...server.rows.get(t.id)!, status: 'waiting', memo: 'PC에서 쓴 메모', version: 2 });
    expect(await settle(repo.update('tasks', t.id, { status: 'waiting' }, 1))).toBeInstanceOf(ConflictError);
    // 예전 버전에서 답을 잃었던 기록은 그 뒤 버전에 쓰이지 않는다
    server.always = 'unreachable';
    await settle(repo.update('tasks', t.id, { status: 'todo' }, 2));
    server.always = null;
    server.rows.set(t.id, { ...server.rows.get(t.id)!, version: 5 });
    server.rows.set(t.id, { ...server.rows.get(t.id)!, status: 'todo', version: 6 });
    expect(await settle(repo.update('tasks', t.id, { status: 'todo' }, 5))).toBeInstanceOf(ConflictError);
  });

  it('내 값과 같아도 그 뒤에 더 바뀌었으면(버전 차이 2 이상) 충돌로 본다', async () => {
    const t = task();
    await settle(repo.insert('tasks', t));
    server.always = 'unreachable';
    await settle(repo.update('tasks', t.id, { title: '내 것' }, 1)); // 답을 잃은 적이 있어도
    server.always = null;
    server.rows.set(t.id, { ...server.rows.get(t.id)!, title: '내 것', memo: '다른 기기 메모', version: 3 });
    expect(await settle(repo.update('tasks', t.id, { title: '내 것' }, 1))).toBeInstanceOf(ConflictError);
  });

  it('지워진 항목은 되살리지 않고 충돌로 알린다', async () => {
    expect(await settle(repo.update('tasks', 'none', { title: 'x' }, 1))).toBeInstanceOf(ConflictError);
  });
});

describe('끊김과 로그인 만료의 구분', () => {
  it('끊김은 NetworkError, 로그인 없음은 AuthRequiredError', async () => {
    expect(await settle(repo.load())).toBeInstanceOf(AuthRequiredError); // 이 클라이언트에는 로그인이 없다
    server.always = 'unreachable';
    const e = await settle(repo.remove('tasks', 'x'));
    expect(e).toBeInstanceOf(NetworkError);
    expect(e).not.toBeInstanceOf(AuthRequiredError);
  });

  it("로그인이 풀린 채 저장하면('권한 없음' 응답) 로그인 만료로 본다", async () => {
    server.always = 'denied';
    expect(await settle(repo.insert('tasks', task()))).toBeInstanceOf(AuthRequiredError);
  });

  it('로그인이 남아 있는데 권한이 없으면 권한 문제로 알린다(로그인 화면으로 보내지 않음)', async () => {
    const client = createClient('http://localhost:9', 'k', { auth: { persistSession: false }, global: { fetch: server.fetch as typeof fetch } });
    vi.spyOn(client.auth, 'getSession').mockResolvedValue({ data: { session: { access_token: 't' } as never }, error: null });
    server.always = 'denied';
    const e = await settle(createSupabaseRepo(client).insert('tasks', task()));
    expect(e).toBeInstanceOf(RepoError);
    expect((e as Error).message).toContain('권한');
  });
});

describe('sameValue', () => {
  it('시각 표기와 JSON 키 순서가 달라도 뜻이 같으면 같다', () => {
    expect(sameValue('2026-01-05T01:02:03.000Z', '2026-01-05T01:02:03+00:00')).toBe(true);
    expect(sameValue({ a: 1, b: { c: 2 } }, { b: { c: 2 }, a: 1 })).toBe(true);
    expect(sameValue(null, undefined)).toBe(true);
  });
  it('다른 값은 다르다', () => {
    expect(sameValue('2026-01-05', '2026-01-06')).toBe(false);
    expect(sameValue('2026-01-05T01:02:03Z', '2026-01-05T01:02:04Z')).toBe(false);
    expect(sameValue({ a: 1 }, { a: 1, b: 2 })).toBe(false);
    expect(sameValue('', null)).toBe(false);
    expect(sameValue([1, 2], [2, 1])).toBe(false);
  });
});
