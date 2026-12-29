import { expect, test } from '@playwright/test';
import { enterDemo, isMobileProject, noHorizontalOverflow } from './helpers';

/** 기본 크기(360~430, 1440) 밖의 화면. 태블릿, 낮은 노트북, 가로로 눕힌 폰, 아주 작은 폰 */
const PAGES = ['/', '/tasks', '/calendar', '/businesses', '/notes', '/settings'];

test('작은 폰·눕힌 폰·태블릿·낮은 노트북에서 가로 넘침 없음', async ({ page }) => {
  await enterDemo(page, '/');
  for (const size of [{ width: 320, height: 568 }, { width: 844, height: 390 }, { width: 768, height: 1024 }, { width: 1024, height: 768 }, { width: 1280, height: 640 }]) {
    await page.setViewportSize(size);
    for (const path of PAGES) {
      await page.goto(path);
      await expect(page.locator('main#main h1').first()).toBeVisible();
      await noHorizontalOverflow(page);
    }
  }
});

test('태블릿 가로(1024): 업무 칸이 사업체 칸보다 넓고, 달력 제목과 현재 위치가 꺾이거나 잘리지 않음', async ({ page }, info) => {
  test.skip(isMobileProject(info), 'PC 배치 확인');
  await page.setViewportSize({ width: 1024, height: 768 });
  await enterDemo(page, '/');
  const tasks = (await page.getByTestId('priority-section').boundingBox())!;
  const biz = (await page.getByTestId('biz-section').boundingBox())!;
  expect(tasks.y + tasks.height > biz.y && biz.x > tasks.x).toBe(true); // 나란히 있다
  expect(tasks.width).toBeGreaterThan(biz.width);
  await page.goto('/calendar');
  const title = page.getByTestId('calendar-title');
  await expect(title).toBeVisible();
  const lines = await title.evaluate((e) => Math.round(e.getBoundingClientRect().height / parseFloat(getComputedStyle(e).lineHeight)));
  expect(lines).toBe(1);
  await page.goto('/businesses');
  const crumb = page.getByTestId('breadcrumb').locator('[aria-current=page]');
  await expect(crumb).toHaveText('사업체');
  expect(await crumb.evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(0);
});

test('낮은 PC 창: 왼쪽 메뉴의 설정이 늘 보이고, 사업체 목록은 그 위에서 밀림', async ({ page }, info) => {
  test.skip(isMobileProject(info), 'PC 배치 확인');
  await page.setViewportSize({ width: 1280, height: 560 });
  await enterDemo(page, '/');
  const box = (await page.getByTestId('sidebar-link-settings').boundingBox())!;
  expect(box.y + box.height).toBeLessThanOrEqual(560);
  await expect(page.getByTestId('sidebar-link-settings')).toBeInViewport({ ratio: 1 });
  const last = page.getByTestId('sidebar').getByRole('link', { name: '화장품 신설법인' });
  await last.scrollIntoViewIfNeeded();
  const b = (await last.boundingBox())!;
  expect(b.y + b.height).toBeLessThanOrEqual(box.y);
  await page.getByTestId('sidebar-link-settings').click();
  await expect(page).toHaveURL(/\/settings/);
});

test('눕힌 폰: 상단이 한 줄(시계 포함)이고, 카메라 자리를 피해 메뉴·글·버튼이 놓임', async ({ page }, info) => {
  test.skip(!isMobileProject(info), '모바일 전용');
  await page.setViewportSize({ width: 844, height: 390 });
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { left: 59, right: 59, bottom: 21, top: 0 } });
  await enterDemo(page, '/tasks');
  const header = page.getByTestId('mobile-header');
  await expect(header.getByTestId('header-clock')).toBeInViewport({ ratio: 1 });
  expect((await header.boundingBox())!.height).toBeLessThanOrEqual(60);
  const inside = async (id: string) => {
    const b = (await page.getByTestId(id).boundingBox())!;
    expect(b.x, id).toBeGreaterThanOrEqual(59);
    expect(b.x + b.width, id).toBeLessThanOrEqual(844 - 59);
  };
  for (const id of ['menu-button', 'settings-button-mobile', 'task-search', 'fab']) await inside(id);
  await page.getByTestId('fab').click();
  await expect(page.getByTestId('task-editor')).toBeVisible();
  for (const id of ['task-title', 'overlay-close', 'task-save']) await inside(id);
});

test('태블릿 가로(1024) + 큰 글씨: 홈 요약의 이름이 잘리지 않음', async ({ page }, info) => {
  test.skip(isMobileProject(info), 'PC 배치 확인');
  await page.setViewportSize({ width: 1024, height: 768 });
  await page.addInitScript(() => localStorage.setItem('dasom:prefs:demo', JSON.stringify({ font: 'lg' })));
  await enterDemo(page, '/');
  await expect(page.locator('html')).toHaveAttribute('data-font', 'lg');
  await expect(page.getByTestId('home-summary')).toContainText('이번 주 일정');
  const cut = await page.getByTestId('home-summary').evaluate((nav) => [...nav.querySelectorAll('*')].filter((e) => e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflowX !== 'visible').map((e) => e.textContent));
  expect(cut).toEqual([]);
  await noHorizontalOverflow(page);
});
