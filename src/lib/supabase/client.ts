'use client';
import { createBrowserClient } from '@supabase/ssr';
import type { SupabaseClient } from '@supabase/supabase-js';
import { SUPABASE_ANON_KEY, SUPABASE_URL, isSupabaseConfigured } from './env';
import { createTimedFetch } from './timedFetch';

let client: SupabaseClient | null = null;

export function getSupabase(): SupabaseClient {
  if (!isSupabaseConfigured()) throw new Error('Supabase 환경변수가 설정되지 않았습니다.');
  if (!client) client = createBrowserClient(SUPABASE_URL, SUPABASE_ANON_KEY, { global: { fetch: createTimedFetch() } });
  return client;
}
