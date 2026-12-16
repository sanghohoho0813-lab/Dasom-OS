/** LIVE E2E 설정. 값은 로컬 시험용 기본값이며 실제 계정·주소를 넣지 않는다. */
export const LIVE = {
  dbUrl: process.env.LIVE_DB_URL ?? 'postgresql://postgres:postgres@127.0.0.1:54322/postgres',
  apiUrl: process.env.LIVE_SUPABASE_URL ?? 'http://127.0.0.1:54321',
  anonKey: process.env.LIVE_ANON_KEY ?? '',
  email: process.env.LIVE_EMAIL ?? 'owner@example.test',
  outsider: process.env.LIVE_OUTSIDER_EMAIL ?? 'outsider@example.test',
  password: process.env.LIVE_PASSWORD ?? 'test-pass-1234',
  /** 서버의 DASOM_PRESET_BUSINESSES와 같은 시험용 이름(docs/SETUP.md §7-2) */
  names: ['시험 현장 사업체', '시험 공간 사업체', '시험 회사 사업체', 'AX 신설법인', '화장품 신설법인'],
  ax: 'https://ax.example.com/',
};
