/**
 * 첫 화면·접근 규칙과 사업체 프리셋 전달 경로 검사
 * - 서버(Supabase) 미연결 + DEMO 허용 → 로그인 화면 없이 DEMO로 바로 연다
 * - 실제 사업체 이름은 /api/preset 에서만 나가고, DEMO에서는 기본 숨김, LIVE는 로그인·허용 계정만
 * - 앱 화면 레이아웃은 정적이어야 한다(요청마다 서버에서 그리면 화면 전환마다 서버 왕복 → 느려짐)
 *
 * 환경변수는 모듈을 읽을 때 정해지므로, 경우마다 모듈을 새로 불러온다.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { NextRequest } from 'next/server';

const KEYS = [
  'NEXT_PUBLIC_SUPABASE_URL',
  'NEXT_PUBLIC_SUPABASE_ANON_KEY',
  'NEXT_PUBLIC_ENABLE_DEMO',
  'DASOM_PRESET_BUSINESSES',
  'DASOM_PRESET_DEMO',
  'ALLOWED_EMAILS',
] as const;
const saved: Record<string, string | undefined> = {};

// 테스트용 가상 이름(실제 사업체 아님)
const PRIVATE = JSON.stringify([{ name: '비공개 테스트 사업체', ax_url: 'https://ax.example.com' }]);

function setEnv(env: Partial<Record<(typeof KEYS)[number], string>>) {
  for (const k of KEYS) delete process.env[k];
  Object.assign(process.env, env);
}

beforeEach(() => {
  for (const k of KEYS) saved[k] = process.env[k];
  vi.resetModules();
});
afterEach(() => {
  for (const k of KEYS) {
    if (saved[k] === undefined) delete process.env[k];
    else process.env[k] = saved[k];
  }
});

const req = (path: string, cookie?: string) =>
  new NextRequest(`http://localhost${path}`, { headers: cookie ? { cookie } : {} });

async function loadProxy() {
  return (await import('@/proxy')).proxy;
}
async function loadPresetRoute() {
  return (await import('@/app/api/preset/route')).GET;
}

describe('첫 화면: 서버 미연결이면 로그인 화면 대신 DEMO로 바로', () => {
  it('쿠키 없이 홈·다른 화면을 열면 통과시키고 DEMO 쿠키를 심는다(로그인으로 보내지 않음)', async () => {
    setEnv({});
    const proxy = await loadProxy();
    for (const path of ['/', '/tasks', '/businesses']) {
      const res = await proxy(req(path));
      expect(res.headers.get('location')).toBeNull();
      expect(res.cookies.get('dasom_mode')?.value).toBe('demo');
    }
  });

  it('/login 으로 들어와도 홈으로 보낸다', async () => {
    setEnv({});
    const proxy = await loadProxy();
    const res = await proxy(req('/login?next=/tasks'));
    expect(new URL(res.headers.get('location') ?? '').pathname).toBe('/');
    expect(res.cookies.get('dasom_mode')?.value).toBe('demo');
  });

  it('이미 DEMO 쿠키가 있으면 쿠키를 다시 쓰지 않고 통과', async () => {
    setEnv({});
    const proxy = await loadProxy();
    const res = await proxy(req('/tasks', 'dasom_mode=demo'));
    expect(res.headers.get('location')).toBeNull();
    expect(res.cookies.get('dasom_mode')).toBeUndefined();
  });

  it('DEMO를 끈 배포에서는 자동으로 DEMO에 넣지 않는다(로그인 화면의 설정 안내 유지)', async () => {
    setEnv({ NEXT_PUBLIC_ENABLE_DEMO: 'false' });
    const proxy = await loadProxy();
    const res = await proxy(req('/tasks'));
    const loc = new URL(res.headers.get('location') ?? '');
    expect(loc.pathname).toBe('/login');
    expect(res.cookies.get('dasom_mode')).toBeUndefined();
    const login = await proxy(req('/login'));
    expect(login.headers.get('location')).toBeNull();
  });

  it('서버가 연결된 배포에서는 로그인 없이 앱 화면이 열리지 않는다(자동 DEMO 없음)', async () => {
    setEnv({ NEXT_PUBLIC_SUPABASE_URL: 'https://example.supabase.co', NEXT_PUBLIC_SUPABASE_ANON_KEY: 'x'.repeat(40) });
    const proxy = await loadProxy();
    const login = await proxy(req('/login'));
    expect(login.headers.get('location')).toBeNull();
    expect(login.cookies.get('dasom_mode')).toBeUndefined();
  });
});

describe('/api/preset: 실제 사업체 이름이 나가는 유일한 곳', () => {
  it('DEMO는 기본으로 자리표시 이름만, 캐시 금지', async () => {
    setEnv({ DASOM_PRESET_BUSINESSES: PRIVATE });
    const GET = await loadPresetRoute();
    const res = await GET(req('/api/preset', 'dasom_mode=demo'));
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toContain('no-store');
    const text = await res.text();
    expect(text).not.toContain('비공개 테스트 사업체');
    expect(text).not.toContain('ax.example.com');
    expect(JSON.parse(text).custom).toBe(false);
  });

  it('DEMO는 DASOM_PRESET_DEMO=true일 때만 실제 이름', async () => {
    setEnv({ DASOM_PRESET_BUSINESSES: PRIVATE, DASOM_PRESET_DEMO: 'true' });
    const GET = await loadPresetRoute();
    const body = await (await GET(req('/api/preset', 'dasom_mode=demo'))).json();
    expect(body.custom).toBe(true);
    expect(body.list[0].name).toBe('비공개 테스트 사업체');
  });

  it('로그인하지 않은 LIVE 요청(쿠키 없음)에는 이름을 주지 않는다', async () => {
    setEnv({ DASOM_PRESET_BUSINESSES: PRIVATE, NEXT_PUBLIC_SUPABASE_URL: 'https://example.supabase.co', NEXT_PUBLIC_SUPABASE_ANON_KEY: 'x'.repeat(40) });
    const GET = await loadPresetRoute();
    // 세션 쿠키가 없으므로 Supabase 확인 전에 '로그인 안 됨'으로 끝나야 한다
    const res = await GET(req('/api/preset'));
    expect(res.status).toBe(401);
    expect(await res.text()).not.toContain('비공개 테스트 사업체');
  });

  it('DEMO가 꺼진 배포에서 남은 DEMO 쿠키로는 이름을 받을 수 없다', async () => {
    setEnv({ DASOM_PRESET_BUSINESSES: PRIVATE, DASOM_PRESET_DEMO: 'true', NEXT_PUBLIC_ENABLE_DEMO: 'false' });
    const GET = await loadPresetRoute();
    const res = await GET(req('/api/preset', 'dasom_mode=demo'));
    expect(res.status).toBe(401);
    expect(await res.text()).not.toContain('비공개 테스트 사업체');
  });
});

describe('화면 전환 속도: 앱 화면은 정적으로 그린다 (구조 검사)', () => {
  const appDir = join(process.cwd(), 'src/app/(app)');
  const files: string[] = [];
  const walk = (d: string) => {
    for (const f of readdirSync(d)) {
      const p = join(d, f);
      if (statSync(p).isDirectory()) walk(p);
      else if (/\.(tsx?|jsx?)$/.test(f)) files.push(p);
    }
  };
  walk(appDir);

  it('(app) 아래 레이아웃·화면은 요청 정보(cookies·headers)를 읽지 않는다', () => {
    expect(files.length).toBeGreaterThan(5);
    for (const f of files) {
      const src = readFileSync(f, 'utf8');
      expect(src, f).not.toMatch(/from ['"]next\/headers['"]/);
      expect(src, f).not.toMatch(/export const dynamic\s*=\s*['"]force-dynamic['"]/);
    }
  });
});

describe('로그인 서버에 닿지 못할 때(7차, D59)', () => {
  const LIVE = { NEXT_PUBLIC_SUPABASE_URL: 'http://auth.invalid', NEXT_PUBLIC_SUPABASE_ANON_KEY: 'x'.repeat(40), ALLOWED_EMAILS: 'owner@example.test' };
  const session = {
    access_token: 'a.b.c',
    refresh_token: 'r',
    token_type: 'bearer',
    expires_in: 3600,
    expires_at: Math.floor(Date.now() / 1000) + 3600,
    user: { id: 'u1', email: 'owner@example.test' },
  };
  const cookie = `sb-auth-auth-token=base64-${Buffer.from(JSON.stringify(session)).toString('base64url')}`;
  afterEach(() => vi.unstubAllGlobals());

  it('통과시키지 않되 이유(offline)와 보던 화면을 함께 넘긴다', async () => {
    setEnv(LIVE);
    vi.stubGlobal('fetch', async () => {
      throw new TypeError('fetch failed');
    });
    const res = await (await loadProxy())(req('/tasks', cookie));
    const to = new URL(res.headers.get('location')!);
    expect(to.pathname).toBe('/login');
    expect(to.searchParams.get('error')).toBe('offline');
    expect(to.searchParams.get('next')).toBe('/tasks');
  });

  it('로그인 서버가 응답하지 않아도 화면을 10초 넘게 붙잡지 않는다(라이브러리가 여러 번 다시 보내도)', async () => {
    setEnv(LIVE);
    // 로그인 시간이 지나 새로 받아야 하는 경우: 라이브러리가 최대 30초 동안 되풀이한다
    const old = `sb-auth-auth-token=base64-${Buffer.from(JSON.stringify({ ...session, expires_at: 1 })).toString('base64url')}`;
    vi.stubGlobal('fetch', async () => {
      throw new TypeError('fetch failed');
    });
    const proxy = await loadProxy();
    vi.useFakeTimers();
    try {
      let to: URL | null = null;
      void Promise.resolve(proxy(req('/tasks', old))).then((r) => (to = new URL(r.headers.get('location')!)));
      await vi.advanceTimersByTimeAsync(10_000);
      expect(to).not.toBeNull();
      expect(to!.searchParams.get('error')).toBe('offline');
    } finally {
      vi.useRealTimers();
    }
  });

  it('로그인이 정말 풀렸으면(서버가 401) 끊김으로 알리지 않는다', async () => {
    setEnv(LIVE);
    vi.stubGlobal('fetch', async () => Response.json({ code: 401, error_code: 'bad_jwt', msg: 'invalid JWT' }, { status: 401 }));
    const res = await (await loadProxy())(req('/tasks', cookie));
    const to = new URL(res.headers.get('location')!);
    expect(to.pathname).toBe('/login');
    expect(to.searchParams.get('error')).toBeNull();
  });
});
