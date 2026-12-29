/**
 * 접근 보호 (Next.js 16 proxy, 구 middleware)
 * - 서버(Supabase) 미연결 + 데모 허용 → 로그인 화면 없이 DEMO로 바로 연다(쿠키 설정, 가상 데이터만)
 * - DEMO 쿠키 + 데모 허용 → 통과 (가상 데이터만, 서버 데이터 접근 없음)
 * - LIVE → Supabase 세션 확인 + 허용 계정(ALLOWED_EMAILS) 확인. 실패 시 /login
 * - 데이터 권한의 최종 방어선은 DB의 RLS(allowed_users + owner_id) — 이 검사는 1차 관문
 */
import { NextResponse, type NextRequest } from 'next/server';
import { createServerClient } from '@supabase/ssr';
import { isAuthRetryableFetchError } from '@supabase/supabase-js';
import { allowedEmails } from '@/lib/access';
import { createTimedFetch } from '@/lib/supabase/timedFetch';
import {
  isDemoEnabled,
  isSupabaseConfigured,
  MODE_COOKIE,
  MODE_COOKIE_MAX_AGE,
  shouldAutoDemo,
  SUPABASE_ANON_KEY,
  SUPABASE_URL,
} from '@/lib/supabase/env';

/**
 * 로그인 확인이 늦어질 때 화면을 붙잡아 두는 최대 시간.
 * 로그인 라이브러리는 실패하면 스스로 여러 번 다시 보내므로(최대 30초) 요청 하나와 전체를 모두 제한한다.
 */
const AUTH_LIMIT_MS = 8_000;
const authFetch = createTimedFetch(undefined, { read: AUTH_LIMIT_MS, write: AUTH_LIMIT_MS });
async function within<T>(work: Promise<T>, ms: number): Promise<T | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<null>((r) => (timer = setTimeout(() => r(null), ms)));
  try {
    return await Promise.race([work, late]);
  } finally {
    clearTimeout(timer);
  }
}

const DEMO_COOKIE = { path: '/', maxAge: MODE_COOKIE_MAX_AGE, sameSite: 'lax' as const };

function toLogin(request: NextRequest, error?: string) {
  const url = request.nextUrl.clone();
  url.pathname = '/login';
  url.search = '';
  if (error) url.searchParams.set('error', error);
  const path = request.nextUrl.pathname + request.nextUrl.search;
  if ((!error || error === 'offline') && path !== '/') url.searchParams.set('next', path);
  return NextResponse.redirect(url);
}

/** 서버 미연결 상태: 로그인 화면 대신 DEMO로 바로 들어가게 한다 */
function autoDemo(request: NextRequest) {
  const has = request.cookies.get(MODE_COOKIE)?.value === 'demo';
  if (request.nextUrl.pathname === '/login') {
    const url = request.nextUrl.clone();
    url.pathname = '/';
    url.search = '';
    const res = NextResponse.redirect(url);
    if (!has) res.cookies.set(MODE_COOKIE, 'demo', DEMO_COOKIE);
    return res;
  }
  if (has) return NextResponse.next();
  // 이번 요청을 처리하는 서버 코드도 DEMO로 보도록 요청 쿠키에도 넣는다
  request.cookies.set(MODE_COOKIE, 'demo');
  const res = NextResponse.next({ request });
  res.cookies.set(MODE_COOKIE, 'demo', DEMO_COOKIE);
  return res;
}

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  if (shouldAutoDemo()) return autoDemo(request);
  if (pathname === '/login') return NextResponse.next();

  if (isDemoEnabled() && request.cookies.get(MODE_COOKIE)?.value === 'demo') return NextResponse.next();

  if (!isSupabaseConfigured()) return toLogin(request);

  let response = NextResponse.next({ request });
  const supabase = createServerClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    global: { fetch: authFetch },
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
      },
    },
  });

  // getUser: 토큰을 서버에서 검증 (쿠키 위조 방지)
  const checked = await within(supabase.auth.getUser(), AUTH_LIMIT_MS + 1_000);
  // 로그인 서버에 닿지 못한 것은 '로그인이 풀림'이 아니다. 통과시키지는 않되(fail-closed) 이유를 알린다
  if (!checked || (checked.error && isAuthRetryableFetchError(checked.error))) return toLogin(request, 'offline');
  const { data, error } = checked;
  if (error || !data.user) return toLogin(request);

  const list = allowedEmails();
  if (list.length === 0) return toLogin(request, 'allowlist');
  const email = (data.user.email ?? '').toLowerCase();
  if (!list.includes(email)) {
    await supabase.auth.signOut();
    const res = toLogin(request, 'forbidden');
    response.cookies.getAll().forEach((c) => res.cookies.set(c));
    return res;
  }
  return response;
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|icons/|manifest.webmanifest|sw.js|robots.txt|.*\\.(?:png|svg|ico|webp|woff2?)$).*)'],
};
