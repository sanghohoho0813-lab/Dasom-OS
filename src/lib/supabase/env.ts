/** 공개 가능한 Supabase 설정만 다룬다 (ANON_KEY 칸에는 공개용 Publishable key를 넣는다. 예전 anon key도 된다. 둘 다 RLS 전제의 공개 키) */
export const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? '';
export const SUPABASE_ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? '';

export const isSupabaseConfigured = (): boolean => /^https?:\/\//.test(SUPABASE_URL) && SUPABASE_ANON_KEY.length > 20;

export const isDemoEnabled = (): boolean => (process.env.NEXT_PUBLIC_ENABLE_DEMO ?? 'true') !== 'false';

/**
 * 서버(Supabase)가 아직 연결되지 않았고 DEMO가 허용되어 있으면
 * 로그인 화면을 거치지 않고 DEMO(이 브라우저에만 저장)로 바로 연다.
 * proxy와 클라이언트 시작 코드가 같은 규칙을 쓴다.
 */
export const shouldAutoDemo = (): boolean => !isSupabaseConfigured() && isDemoEnabled();

export const MODE_COOKIE = 'dasom_mode';
export const MODE_COOKIE_MAX_AGE = 60 * 60 * 24 * 30;
