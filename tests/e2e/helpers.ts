import { expect, type Page, type TestInfo } from '@playwright/test';

export const isMobileProject = (info: TestInfo) => info.project.name.startsWith('mobile');

/** DEMO 모드로 진입 (새 컨텍스트 = 새 가상 데이터) */
export async function enterDemo(page: Page, path = '/') {
  await page.context().addCookies([{ name: 'dasom_mode', value: 'demo', url: `http://localhost:${process.env.E2E_PORT ?? 3100}` }]);
  await page.goto(path);
  await expect(page.locator('main#main')).toBeVisible();
  await expect(page.locator('[data-testid=mode-badge]:visible').first()).toBeVisible();
}

/** 열려 있는 첫 번째 토스트 */
export const toastEl = (page: Page) => page.getByTestId('toast').first();

export async function openNewTask(page: Page, info: TestInfo) {
  if (isMobileProject(info)) await page.getByTestId('fab').click();
  else await page.getByTestId('header-add-task').click();
  await expect(page.getByTestId('task-editor')).toBeVisible();
}

export async function noHorizontalOverflow(page: Page) {
  const r = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }));
  expect(r.sw, `가로 넘침 scrollWidth=${r.sw} clientWidth=${r.cw}`).toBeLessThanOrEqual(r.cw + 1);
}
