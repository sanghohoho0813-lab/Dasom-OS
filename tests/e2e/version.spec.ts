import { readFile } from 'node:fs/promises';
import { test, expect } from '@playwright/test';
import { enterDemo, isMobileProject } from './helpers';

/**
 * 4차 — 저장 위치 안내(DEMO/LIVE), 빌드 식별자, 서비스 워커가 옛 화면을 붙잡지 않는지
 */

test('저장 위치 표시를 누르면 이 브라우저에만 저장된다는 안내가 열리고, 백업으로 이동할 수 있다', async ({ page }) => {
  await enterDemo(page, '/');
  const badge = page.locator('[data-testid=mode-badge]:visible').first();
  const box = await badge.boundingBox();
  expect(box).not.toBeNull();
  await badge.click();
  const info = page.getByTestId('mode-info');
  await expect(info).toBeVisible();
  await expect(info).toContainText('이 브라우저에만');
  await expect(info).toContainText('PC에 보이지 않아요');
  await expect(info).toContainText('자동으로 옮겨지지 않아요');
  await page.getByTestId('mode-info-backup').click();
  await expect(info).toHaveCount(0);
  await expect(page).toHaveURL(/\/settings#s-data$/);
  await expect(page.getByTestId('data-mode')).toBeVisible();
});

test('설정의 앱 정보에 빌드 식별자가 보인다', async ({ page }) => {
  await enterDemo(page, '/settings');
  const id = page.getByTestId('build-id');
  await id.scrollIntoViewIfNeeded();
  await expect(id).toBeVisible();
  // 배포: 커밋 7자리 · 로컬 빌드: 7자리-local
  await expect(id).toHaveText(/^빌드 ([0-9a-f]{7}(-local)?|local) · \d{4}\.\d{2}\.\d{2} \d{2}:\d{2}$/);
});

test('복원 미리보기 안내는 합치지 않고 통째로 바꾼다고 알려 준다', async ({ page }) => {
  await enterDemo(page, '/settings', { experience: 'basic' });
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByTestId('export-json').click()]);
  const text = await readFile(await dl.path(), 'utf8');
  await page.getByTestId('import-file').setInputFiles({ name: 'b.json', mimeType: 'application/json', buffer: Buffer.from(text, 'utf8') });
  await expect(page.getByTestId('import-preview')).toBeVisible();
  await expect(page.getByTestId('import-replace-note')).toContainText('합치지 않고 통째로 바꿔요');
  await page.getByTestId('import-cancel').click();
});

test('서비스 워커는 해시된 정적 파일만 저장하고 화면(HTML)은 저장하지 않는다', async ({ page }, info) => {
  test.skip(isMobileProject(info), 'PC 한 곳에서만 확인(같은 서버·같은 워커)');
  await enterDemo(page, '/');
  const ready = await page.evaluate(async () => {
    if (!('serviceWorker' in navigator)) return false;
    const t = new Promise<boolean>((r) => setTimeout(() => r(false), 8000));
    return Promise.race([navigator.serviceWorker.ready.then(() => true), t]);
  });
  expect(ready, '서비스 워커가 등록되어야 함(운영 빌드)').toBe(true);
  // 워커가 페이지를 장악한 뒤 화면을 몇 번 오간다
  await page.reload();
  await page.goto('/tasks');
  await page.goto('/settings');
  await expect(page.locator('main#main')).toBeVisible();
  const cached = await page.evaluate(async () => {
    const out: string[] = [];
    for (const k of await caches.keys()) {
      const c = await caches.open(k);
      for (const r of await c.keys()) out.push(new URL(r.url).pathname);
    }
    return out;
  });
  expect(cached.length, '정적 파일은 캐시되어야 함').toBeGreaterThan(0);
  const notStatic = cached.filter((p) => !p.startsWith('/_next/static/') && !p.startsWith('/icons/'));
  expect(notStatic, `화면·데이터 응답이 캐시됨: ${notStatic.join(', ')}`).toEqual([]);
  // 화면 HTML 요청은 매번 서버로 간다(옛 배포 화면이 남지 않음)
  const res = await page.goto('/');
  expect(res?.fromServiceWorker()).toBe(false);
});
