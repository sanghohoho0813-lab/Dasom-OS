/**
 * 사업체 프리셋(실제 사업체 이름·AX 주소)을 돌려준다.
 *
 * 왜 따로 있나: 앱 화면(레이아웃)이 요청마다 서버에서 그려지면 화면 전환마다 서버 왕복이 생겨 느려진다.
 * 그래서 화면은 정적으로 두고, 비공개 값인 프리셋만 앱 시작 때 이 주소에서 한 번 받는다.
 *
 * - DEMO(로그인 없이 열림): DASOM_PRESET_DEMO=true 일 때만 실제 이름, 기본은 자리표시 이름.
 * - LIVE: proxy가 1차로 막지만, 실제 이름을 내주는 곳이므로 여기서 로그인·허용 계정을 한 번 더 확인한다.
 * - 응답은 브라우저·CDN 어디에도 캐시하지 않는다.
 */
import { NextResponse, type NextRequest } from 'next/server';
import { createServerClient } from '@supabase/ssr';
import { isAllowedEmail } from '@/lib/access';
import { presetForRequest } from '@/lib/preset';
import { isDemoEnabled, isSupabaseConfigured, MODE_COOKIE, SUPABASE_ANON_KEY, SUPABASE_URL } from '@/lib/supabase/env';

export const dynamic = 'force-dynamic';

const NO_STORE = { 'Cache-Control': 'private, no-store, max-age=0' };

async function isAllowedLiveUser(request: NextRequest): Promise<boolean> {
  if (!isSupabaseConfigured()) return false;
  const supabase = createServerClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: () => undefined, // 토큰 갱신은 proxy가 맡는다
    },
  });
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) return false;
  return isAllowedEmail(data.user.email);
}

export async function GET(request: NextRequest) {
  const demoEnabled = isDemoEnabled();
  const demoCookie = request.cookies.get(MODE_COOKIE)?.value === 'demo';
  const demo = demoEnabled && demoCookie;
  if (!demo && !(await isAllowedLiveUser(request))) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401, headers: NO_STORE });
  }
  const preset = presetForRequest({
    raw: process.env.DASOM_PRESET_BUSINESSES,
    demoCookie,
    demoEnabled,
    presetDemo: process.env.DASOM_PRESET_DEMO,
  });
  return NextResponse.json({ list: preset.list, custom: preset.custom }, { headers: NO_STORE });
}
