/** 공개 가능한 Supabase 설정만 다룬다 (anon key는 RLS 전제의 공개 키) */
export const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? '';
export const SUPABASE_ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? '';

export const isSupabaseConfigured = (): boolean => /^https?:\/\//.test(SUPABASE_URL) && SUPABASE_ANON_KEY.length > 20;

export const isDemoEnabled = (): boolean => (process.env.NEXT_PUBLIC_ENABLE_DEMO ?? 'true') !== 'false';

export const MODE_COOKIE = 'dasom_mode';
