/**
 * LIVE E2E 준비 단계(tests/live/global-setup.ts)의 안전장치 — 이 컴퓨터의 시험 DB가 아니면 아무것도 지우지 않는다.
 * 여기서는 거절되는 경우만 본다(거절은 DB에 연결하기 전에 일어난다).
 */
import { afterEach, describe, expect, it, vi } from 'vitest';

async function setupWith(env: Record<string, string>): Promise<string> {
  vi.resetModules();
  for (const [k, v] of Object.entries(env)) vi.stubEnv(k, v);
  const globalSetup = (await import('../live/global-setup')).default;
  try {
    globalSetup();
    return 'RAN';
  } catch (e) {
    return (e as Error).message;
  }
}

afterEach(() => vi.unstubAllEnvs());

describe('LIVE E2E 안전장치', () => {
  it.each([
    ['DB 주소가 다른 컴퓨터', { LIVE_DB_URL: 'postgresql://postgres:pw@db.example.com:5432/postgres' }, /DB/],
    ['DB 주소에 접속 대상을 바꾸는 조건', { LIVE_DB_URL: 'postgresql://postgres:pw@127.0.0.1:54322/postgres?host=db.example.com' }, /추가 조건/],
    ['Supabase 주소가 다른 컴퓨터', { LIVE_SUPABASE_URL: 'https://project.supabase.example' }, /Supabase/],
    ['앱 주소가 다른 컴퓨터', { LIVE_URL: 'https://app.example.com' }, /앱/],
    ['시험 계정이 .test 주소가 아님', { LIVE_EMAIL: 'owner@example.com' }, /\.test/],
  ])('%s → 실행하지 않음', async (_name, env, msg) => {
    const out = await setupWith(env);
    expect(out).not.toBe('RAN');
    expect(out).toMatch(msg);
  });
});
