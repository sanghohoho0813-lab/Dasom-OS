/**
 * 접근 보호 (Next.js 16 proxy, 구 middleware)
 * - DEMO 쿠키 + 데모 허용 → 통과 (가상 데이터만, 서버 데이터 접근 없음)
 * - LIVE → Supabase 세션 확인 + 허용 계정(ALLOWED_EMAILS) 확인. 실패 시 /login
 * - 데이터 권한의 최종 방어선은 DB의 RLS(allowed_users + owner_id) — 이 검사는 1차 관문
 */
import { NextResponse, type NextRequest } from 'next/server';
import { createServerClient } from '@supabase/ssr';

const MODE_COOKIE = 'dasom_mode';

function allowedEmails(): string[] {
  return (process.env.ALLOWED_EMAILS ?? '')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
}

function toLogin(request: NextRequest, error?: string) {
  const url = request.nextUrl.clone();
  url.pathname = '/login';
  url.search = '';
  if (error) url.searchParams.set('error', error);
  const path = request.nextUrl.pathname + request.nextUrl.search;
  if (!error && path !== '/') url.searchParams.set('next', path);
  return NextResponse.redirect(url);
}

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  if (pathname === '/login') return NextResponse.next();

  const demoEnabled = (process.env.NEXT_PUBLIC_ENABLE_DEMO ?? 'true') !== 'false';
  if (demoEnabled && request.cookies.get(MODE_COOKIE)?.value === 'demo') return NextResponse.next();

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? '';
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? '';
  if (!/^https?:\/\//.test(url) || key.length < 20) return toLogin(request);

  let response = NextResponse.next({ request });
  const supabase = createServerClient(url, key, {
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
  const { data, error } = await supabase.auth.getUser();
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
