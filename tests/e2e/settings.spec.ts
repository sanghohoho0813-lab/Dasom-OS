import { expect, test } from '@playwright/test';
import { enterDemo, isMobileProject, toastEl } from './helpers';
import { THEMES } from '../../src/lib/themes';

test('8개 테마 실제 전환: 메뉴·버튼·선택 색 반영, 의미색 고정, 새로고침 후 유지', async ({ page }, info) => {
  await enterDemo(page, '/settings');
  const fixedAi = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--s-ai').trim());
  for (const t of THEMES) {
    await page.getByTestId(`theme-${t.id}`).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', t.id);
    const v = await page.evaluate(() => {
      const cs = getComputedStyle(document.documentElement);
      return { primary: cs.getPropertyValue('--t-primary').trim(), ai: cs.getPropertyValue('--s-ai').trim() };
    });
    expect(v.primary.toLowerCase()).toBe(t.tokens.primary.toLowerCase());
    expect(v.ai).toBe(fixedAi);
    if (!isMobileProject(info)) {
      const bg = await page.getByTestId('sidebar').evaluate((el) => getComputedStyle(el).backgroundColor);
      const hex = t.tokens.shell.replace('#', '');
      const rgb = `rgb(${parseInt(hex.slice(0, 2), 16)}, ${parseInt(hex.slice(2, 4), 16)}, ${parseInt(hex.slice(4, 6), 16)})`;
      expect(bg).toBe(rgb);
    }
  }
  await page.getByTestId('theme-deep-teal').click();
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'deep-teal');
});

test('간편하게 보기: 핵심만 표시, 다시 기본 보기로 (상태 유지)', async ({ page }) => {
  await enterDemo(page);
  await expect(page.getByTestId('week-section')).toBeVisible();
  const title = 'MODE 전환 중 보존';
  await page.getByTestId('quick-add-input').fill(title);
  await page.getByTestId(isMobileProjectName(page) ? 'settings-button-mobile' : 'settings-button').click();
  await page.getByTestId('settings-sheet').getByTestId('density-simple').click();
  await page.getByTestId('overlay-close').click();
  await expect(page.locator('html')).toHaveAttribute('data-density', 'simple');
  await expect(page.getByTestId('week-section')).toHaveCount(0);
  await expect(page.getByTestId('quick-add-input')).toHaveValue(title); // 입력 중인 내용 유지
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-density', 'simple');
  await page.goto('/settings');
  await page.getByTestId('screen-settings').getByTestId('density-standard').click();
  await expect(page.locator('html')).toHaveAttribute('data-density', 'standard');
});

function isMobileProjectName(page: import('@playwright/test').Page) {
  return (page.viewportSize()?.width ?? 1440) < 1024;
}

test('글자 크기 변경이 실제 크기에 반영', async ({ page }) => {
  await enterDemo(page, '/settings');
  const size = () => page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).fontSize));
  const md = await size();
  await page.getByTestId('font-lg').click();
  expect(await size()).toBeGreaterThan(md);
  await page.getByTestId('font-sm').click();
  expect(await size()).toBeLessThan(md);
});

test('설정 동등성: 상단 톱니(빠른 설정)와 설정 화면이 같은 항목', async ({ page }) => {
  await enterDemo(page, '/settings');
  const items = ['theme-picker', 'density-toggle', 'font-picker', 'device-picker', 'motion-picker'];
  for (const id of items) await expect(page.getByTestId('screen-settings').getByTestId(id)).toBeVisible();
  await page.getByTestId(isMobileProjectName(page) ? 'settings-button-mobile' : 'settings-button').click();
  for (const id of items) await expect(page.getByTestId('settings-sheet').getByTestId(id)).toBeVisible();
});

test('데이터 내보내기(JSON·CSV), DEMO 초기화', async ({ page }) => {
  await enterDemo(page, '/settings');
  const [json] = await Promise.all([page.waitForEvent('download'), page.getByTestId('export-json').click()]);
  expect(json.suggestedFilename()).toMatch(/^dasom-os-backup-demo-\d{4}-\d{2}-\d{2}\.json$/);
  const [csv] = await Promise.all([page.waitForEvent('download'), page.getByTestId('export-csv').click()]);
  expect(csv.suggestedFilename()).toMatch(/\.csv$/);
  await expect(page.getByTestId('data-mode')).toContainText('DEMO');
  await page.getByTestId('demo-reset').click();
  await expect(page.getByTestId('demo-reset')).toContainText('한 번 더');
  await page.getByTestId('demo-reset').click();
  await expect(toastEl(page)).toContainText('처음 상태로 되돌렸어요');
});
