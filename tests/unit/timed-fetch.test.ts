/** 시간 제한이 있는 fetch(7차, D59): 응답이 없거나 본문이 중간에 멈춰도 정해진 시간 안에 끝난다 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createClient, isAuthRetryableFetchError } from '@supabase/supabase-js';
import { createTimedFetch } from '@/lib/supabase/timedFetch';

const LIMITS = { read: 2000, write: 1000 };
/** 취소되기 전까지 응답하지 않는 서버 */
const silent = (_i: unknown, init?: RequestInit) =>
  new Promise<Response>((_, reject) => init!.signal!.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError'))));

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('createTimedFetch', () => {
  it('응답이 없으면 저장은 짧게, 읽기는 길게 기다린 뒤 끝낸다', async () => {
    const f = createTimedFetch(silent as typeof fetch, LIMITS);
    const seen: string[] = [];
    const write = f('http://x', { method: 'POST' }).catch((e: Error) => seen.push(`write:${e.name}`));
    const read = f('http://x').catch((e: Error) => seen.push(`read:${e.name}`));
    await vi.advanceTimersByTimeAsync(1000);
    await write;
    expect(seen).toEqual(['write:AbortError']);
    await vi.advanceTimersByTimeAsync(1000);
    await read;
    expect(seen).toEqual(['write:AbortError', 'read:AbortError']);
  });

  it('본문이 중간에 멈춰도 시간 제한이 걸린다', async () => {
    const stuckBody = (_i: unknown, init?: RequestInit) =>
      Promise.resolve(
        new Response(
          new ReadableStream({
            start(c) {
              c.enqueue(new Uint8Array([91]));
              init!.signal!.addEventListener('abort', () => c.error(new DOMException('aborted', 'AbortError')));
            },
          }),
        ),
      );
    const f = createTimedFetch(stuckBody as typeof fetch, LIMITS);
    const out = f('http://x').then(
      () => 'ok',
      (e: Error) => e.name,
    );
    await vi.advanceTimersByTimeAsync(2000);
    expect(await out).toBe('AbortError');
  });

  it('정상 응답은 상태·머리글·본문을 그대로 돌려준다(본문 없는 204 포함)', async () => {
    const ok = createTimedFetch((async () => new Response('{"a":1}', { status: 201, headers: { 'content-range': '0-0/1' } })) as typeof fetch, LIMITS);
    const res = await ok('http://x', { method: 'POST' });
    expect(res.status).toBe(201);
    expect(res.headers.get('content-range')).toBe('0-0/1');
    expect(await res.json()).toEqual({ a: 1 });
    const none = createTimedFetch((async () => new Response(null, { status: 204 })) as typeof fetch, LIMITS);
    expect((await none('http://x', { method: 'DELETE' })).status).toBe(204);
  });

  it('쉬는 중인 서버(540)는 연결 안 됨으로 다룬다: 로그인이 풀렸다고 판단하지 않는다', async () => {
    const paused = createTimedFetch((async () => new Response('Project paused', { status: 540 })) as typeof fetch, LIMITS);
    const auth = createClient('http://127.0.0.1:1', 'k'.repeat(30), { auth: { persistSession: false, autoRefreshToken: false }, global: { fetch: paused } }).auth;
    const got = auth.getUser('a.b.c');
    await vi.advanceTimersByTimeAsync(60_000);
    expect(isAuthRetryableFetchError((await got).error)).toBe(true);
  });

  it('부른 쪽이 취소하면 바로 끝나고, 끝난 뒤에는 타이머가 남지 않는다', async () => {
    const f = createTimedFetch(silent as typeof fetch, LIMITS);
    const ctl = new AbortController();
    const out = f('http://x', { signal: ctl.signal }).catch((e: Error) => e.name);
    ctl.abort();
    expect(await out).toBe('AbortError');
    expect(vi.getTimerCount()).toBe(0);
  });
});
