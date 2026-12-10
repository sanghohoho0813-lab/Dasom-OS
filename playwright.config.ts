import { defineConfig } from '@playwright/test';

/**
 * E2E — DEMO 모드(가상 데이터)로 실제 브라우저에서 검증
 * 실행 전: npm run build (서버는 자동 시작, 이미 떠 있으면 재사용)
 */
const PORT = Number(process.env.E2E_PORT ?? 3100);
const mobile = (w: number, h: number) => ({ viewport: { width: w, height: h }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 });

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 45_000,
  expect: { timeout: 7_000 },
  fullyParallel: true,
  workers: 3,
  reporter: [['list']],
  use: {
    baseURL: `http://localhost:${PORT}`,
    timezoneId: 'Asia/Seoul',
    locale: 'ko-KR',
    trace: 'off',
    screenshot: 'off',
  },
  webServer: {
    command: `npx next start -p ${PORT}`,
    port: PORT,
    reuseExistingServer: true,
    timeout: 60_000,
    env: { NEXT_PUBLIC_ENABLE_DEMO: 'true' },
  },
  projects: [
    { name: 'mobile-360', use: mobile(360, 780) },
    { name: 'mobile-390', use: mobile(390, 844) },
    { name: 'mobile-430', use: mobile(430, 932) },
    { name: 'desktop-1440', use: { viewport: { width: 1440, height: 900 } } },
  ],
});
