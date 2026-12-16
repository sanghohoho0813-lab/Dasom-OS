import { defineConfig } from '@playwright/test';

/**
 * LIVE(서버 연결) E2E — 로컬 Supabase(도커)에 연결한 운영 빌드로 실제 로그인·저장·동기화를 확인한다.
 * 실제 운영 서버에는 절대 돌리지 않는다(global-setup이 로컬 주소가 아니면 멈춤).
 * 실행 방법: docs/SETUP.md §7-2
 */
export default defineConfig({
  testDir: 'tests/live',
  timeout: 90_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 1,
  reporter: [['list']],
  globalSetup: './tests/live/global-setup.ts',
  use: {
    baseURL: process.env.LIVE_URL ?? 'http://localhost:3300',
    timezoneId: 'Asia/Seoul',
    locale: 'ko-KR',
    actionTimeout: 15_000,
    trace: 'off',
    screenshot: 'off',
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  },
  projects: [{ name: 'live-mobile-390' }],
});
