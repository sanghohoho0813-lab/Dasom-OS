import { expect, type Page, type TestInfo } from '@playwright/test';

export const isMobileProject = (info: TestInfo) => info.project.name.startsWith('mobile');

/**
 * DEMO 모드로 진입 (새 컨텍스트 = 새 가상 데이터).
 * 기존 기능 테스트는 '예시 데이터' 체험을 기준으로 한다. 체험 값은 비어 있을 때만 넣으므로
 * 테스트 안에서 체험을 바꾸고 새로고침해도 바꾼 값이 유지된다.
 */
export async function enterDemo(page: Page, path = '/', opts: { experience?: 'basic' | 'sample' | null } = {}) {
  const experience = opts.experience === undefined ? 'sample' : opts.experience;
  await page.context().addCookies([{ name: 'dasom_mode', value: 'demo', url: `http://localhost:${process.env.E2E_PORT ?? 3100}` }]);
  if (experience) {
    await page.addInitScript((e) => {
      if (!localStorage.getItem('dasom:demo:experience')) localStorage.setItem('dasom:demo:experience', e);
    }, experience);
  }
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
