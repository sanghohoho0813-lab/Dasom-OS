import { expect, test } from '@playwright/test';
import { enterDemo, isMobileProject, toastEl } from './helpers';

/** 두 창(같은 브라우저)에서 같은 업무를 고치는 상황 */
async function twoTabs(page: import('@playwright/test').Page) {
  await enterDemo(page, '/tasks');
  const other = await page.context().newPage();
  await other.goto('/tasks');
  await expect(other.locator('main#main')).toBeVisible();
  return other;
}

async function openTask(p: import('@playwright/test').Page, title: string) {
  await p.getByTestId('task-row').filter({ hasText: title }).first().getByTestId('task-open').click();
  await expect(p.getByTestId('task-editor')).toBeVisible();
}

test('다른 창에서 바꾼 칸은 덮어쓰지 않음 (바꾼 칸만 저장)', async ({ page }) => {
  const other = await twoTabs(page);
  await openTask(page, 'OEM 미팅 일정 조율'); // A창: 편집기를 먼저 열어 둠
  await openTask(other, 'OEM 미팅 일정 조율');
  await other.getByTestId('task-title').fill('OEM 미팅 일정 조율 (B창 수정)');
  await other.getByTestId('task-save').click();
  await expect(other.getByTestId('task-editor')).toBeHidden();
  // A창: 제목은 건드리지 않고 메모만 수정
  const more = page.getByTestId('task-more');
  if (await more.isVisible()) await more.click();
  await page.locator('#task-memo').fill('A창에서 쓴 메모');
  await page.getByTestId('task-save').click();
  await expect(page.getByTestId('task-editor')).toBeHidden();
  const saved = await page.evaluate(() =>
    JSON.parse(localStorage.getItem('dasom:demo:v2:sample')!).tasks.find((t: { title: string }) => t.title.startsWith('OEM 미팅')),
  );
  expect(saved.title).toBe('OEM 미팅 일정 조율 (B창 수정)');
  expect(saved.memo).toBe('A창에서 쓴 메모');
});

test('같은 칸을 다른 창에서 먼저 바꿨으면 알리고 멈춤 → 다시 저장하면 반영', async ({ page }) => {
  const other = await twoTabs(page);
  await openTask(page, '사업자등록 서류 보완');
  await openTask(other, '사업자등록 서류 보완');
  await other.getByTestId('task-title').fill('사업자등록 서류 보완 (B)');
  await other.getByTestId('task-save').click();
  await expect(other.getByTestId('task-editor')).toBeHidden();
  await page.getByTestId('task-title').fill('사업자등록 서류 보완 (A)');
  await page.getByTestId('task-save').click();
  await expect(toastEl(page)).toContainText("'제목'이(가) 먼저 바뀌었어요");
  await expect(page.getByTestId('task-editor')).toBeVisible();
  await page.getByTestId('task-save').click();
  await expect(page.getByTestId('task-editor')).toBeHidden();
  await expect(page.getByTestId('task-row').filter({ hasText: '사업자등록 서류 보완 (A)' })).toBeVisible();
});

test('반복 업무 체크 연타 → 다음 회차는 1건만', async ({ page }) => {
  await enterDemo(page, '/tasks');
  const row = page.getByTestId('task-row').filter({ hasText: '주간 업무 점검' }).first();
  const check = row.getByTestId('task-check');
  await check.evaluate((el: HTMLElement) => {
    el.click();
    el.click();
    el.click();
  });
  await expect(toastEl(page)).toContainText('다음 반복');
  await page.waitForTimeout(300);
  const n = await page.evaluate(
    () =>
      JSON.parse(localStorage.getItem('dasom:demo:v2:sample')!).tasks.filter(
        (t: { title: string; status: string; deleted_at: string | null }) => t.title === '주간 업무 점검' && t.status !== 'done' && !t.deleted_at,
      ).length,
  );
  expect(n).toBe(1);
});

test('새 사업체: 위험한 AX 주소면 등록하지 않고 알림', async ({ page }) => {
  await enterDemo(page, '/businesses');
  const before = await page.getByTestId('biz-row').count();
  await page.getByTestId('biz-add').click();
  await page.getByTestId('biz-name').fill('주소 확인 테스트');
  await page.getByTestId('biz-ax').fill('https://admin:pw@ax.example.com');
  await page.getByTestId('biz-save').click();
  await expect(toastEl(page)).toContainText('링크 주소를 확인해 주세요');
  await expect(page.getByTestId('business-editor')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('biz-row')).toHaveCount(before);
});

test('사업체 삭제 후 뒤로가기 → 삭제된 상세 화면으로 돌아가지 않음, 남은 업무는 휴지통 표시로 찾을 수 있음', async ({ page }) => {
  await enterDemo(page, '/businesses');
  await page.getByTestId('biz-row').filter({ hasText: '운영 사업체 B' }).locator('a').first().click();
  await expect(page.getByTestId('business-detail')).toBeVisible();
  await page.getByTestId('biz-edit').click();
  await page.getByTestId('biz-delete').click();
  await expect(page).toHaveURL(/\/businesses$/);
  await page.goBack();
  await expect(page.getByText('사업체를 찾을 수 없어요')).toHaveCount(0);
  await page.goto('/tasks');
  await page.getByTestId('owner-filter-more').click();
  await expect(page.getByTestId('owner-sheet').getByTestId('owner-option').filter({ hasText: '운영 사업체 B' })).toContainText('휴지통');
});

test('모바일 PC 미리보기 도구막대: 360px에서도 가로 넘침 없음', async ({ page }, info) => {
  test.skip(!isMobileProject(info), '모바일 전용');
  await enterDemo(page, '/settings');
  await page.getByTestId('screen-settings').getByTestId('device-dual').click();
  await expect(page.getByTestId('preview-toolbar')).toBeVisible();
  const r = await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth]);
  expect(r[0]).toBeLessThanOrEqual(r[1] + 1);
  for (const v of ['auto', 'pc', 'mobile', 'dual']) await expect(page.getByTestId(`preview-opt-${v}`)).toBeInViewport({ ratio: 1 });
  await page.getByTestId('preview-exit').click();
});
