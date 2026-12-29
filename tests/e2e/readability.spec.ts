import { expect, test } from '@playwright/test';
import { enterDemo, isMobileProject, noHorizontalOverflow, openNewTask } from './helpers';

const LONG = '거래처에 보낼 견적서를 다시 확인하고 단가와 납기, 결제 조건까지 정리해서 이번 주 안에 보내기';

test('주간 보기: 가로 넘침 없고 기간 제목이 잘리지 않음', async ({ page }) => {
  await enterDemo(page, '/calendar?view=week&date=2026-12-30');
  const title = page.getByTestId('calendar-title');
  await expect(title).toHaveText('12.28 ~ 1.3');
  expect(await title.evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(0);
  await noHorizontalOverflow(page);
});

test('긴 업무 제목: 시트에서 줄이 늘어나 모두 보이고, Enter로 저장(한글 조합 중에는 저장하지 않음)', async ({ page }, info) => {
  await enterDemo(page, '/tasks');
  await openNewTask(page, info);
  const title = page.getByTestId('task-title');
  const oneLine = (await title.boundingBox())!.height;
  await title.fill(LONG);
  const size = await title.evaluate((e: HTMLTextAreaElement) => ({ hidden: e.scrollHeight - e.clientHeight, h: e.offsetHeight }));
  expect(size.hidden).toBeLessThanOrEqual(1);
  if (isMobileProject(info)) expect(size.h).toBeGreaterThan(oneLine * 1.3);
  // 글자를 조합하는 중의 Enter
  await title.dispatchEvent('keydown', { key: 'Enter', isComposing: true });
  await expect(page.getByTestId('task-editor')).toBeVisible();
  await title.press('Enter');
  await expect(page.getByTestId('task-editor')).toBeHidden();
  await expect(page.getByTestId('task-row').filter({ hasText: LONG })).toHaveCount(1);
});

test('제목에 여러 줄을 붙여 넣으면 한 줄로, 일정 제목도 같은 방식', async ({ page }) => {
  await enterDemo(page, '/calendar');
  await page.locator('[data-testid=fab-event]:visible, button:has-text("일정 추가"):visible').first().click();
  const title = page.getByTestId('event-title');
  await title.fill('첫 줄\n 둘째 줄');
  await expect(title).toHaveValue('첫 줄 둘째 줄');
  // Enter를 줄바꿈으로만 알려 주는 휴대폰 키보드
  await title.evaluate((e: HTMLTextAreaElement) => {
    e.focus();
    e.setSelectionRange(e.value.length, e.value.length);
    document.execCommand('insertLineBreak');
  });
  await expect(page.getByTestId('event-editor')).toBeHidden();
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('dasom:demo:v2:sample')!).events.map((x: { title: string }) => x.title));
  expect(saved).toContain('첫 줄 둘째 줄');
});

test('메모 미리보기: 적은 줄대로 보임', async ({ page }) => {
  await enterDemo(page, '/notes');
  await page.getByTestId('note-quick').locator('textarea').fill('줄바꿈 확인 메모\n- 첫째 항목\n- 둘째 항목');
  await page.getByTestId('note-quick-save').click();
  const preview = page.getByTestId('note-list').getByText('- 첫째 항목');
  await expect(preview).toBeVisible();
  expect((await preview.innerText()).split('\n').map((l) => l.trim())).toEqual(['- 첫째 항목', '- 둘째 항목']);
});

test('큰 글씨에서도 홈 숫자 이름·주간 제목·업무 상태가 잘리지 않음', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('dasom:prefs:demo', JSON.stringify({ font: 'lg' })));
  await enterDemo(page, '/');
  await expect(page.locator('html')).toHaveAttribute('data-font', 'lg');
  const cut = (sel: string) => page.locator(sel).evaluateAll((els) => els.filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent));
  expect(await cut('[data-testid=home-summary] a > span')).toEqual([]);
  await noHorizontalOverflow(page);
  await page.getByTestId('task-open').first().click();
  await expect(page.getByTestId('task-status')).toBeVisible();
  expect(await cut('[data-testid=task-status]')).toEqual([]);
  await page.goto('/calendar?view=week&date=2026-11-30');
  await expect(page.getByTestId('calendar-title')).toHaveText('11.30 ~ 12.6');
  expect(await cut('[data-testid=calendar-title]')).toEqual([]);
  await noHorizontalOverflow(page);
});

test('빠른 추가: 쓰는 글이 넓게 보이고, 쓰는 동안 버튼 자리가 움직이지 않음', async ({ page }, info) => {
  await enterDemo(page, '/');
  const input = page.getByTestId('quick-add-input');
  expect(await input.evaluate((e: HTMLInputElement) => e.placeholder)).toBe('할 일 추가');
  await input.focus();
  const at = async () => (await page.getByTestId('quick-add-submit').boundingBox())!;
  const first = await at();
  if (isMobileProject(info)) expect((await input.boundingBox())!.width).toBeGreaterThan(page.viewportSize()!.width * 0.7);
  await input.fill('세무사에게 부가세 자료 전달');
  expect(await input.evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(0);
  await input.fill('');
  expect(await at()).toEqual(first);
  await input.fill('세무사에게 부가세 자료 전달');
  await page.getByTestId('quick-add-submit').click();
  await expect(page.getByTestId('toast').filter({ hasText: '업무를 등록했어요' })).toBeVisible();
  await noHorizontalOverflow(page);
});

test('좁은 화면의 확인 항목 이름칸도 넓게 보임', async ({ page }, info) => {
  test.skip(!isMobileProject(info), '모바일 전용');
  await enterDemo(page, '/businesses');
  await page.getByTestId('biz-row').filter({ hasText: '운영 사업체 A' }).locator('a').first().click();
  await page.getByRole('button', { name: '항목 추가' }).click();
  expect((await page.locator('#ms-title').boundingBox())!.width).toBeGreaterThan(page.viewportSize()!.width * 0.7);
  await noHorizontalOverflow(page);
});

test('일정: 주간 보기 버튼이 + 버튼에 가려지지 않음(어느 높이에서도)', async ({ page }, info) => {
  test.skip(!isMobileProject(info), '모바일 전용');
  await enterDemo(page, '/calendar');
  const week = (await page.getByRole('button', { name: '주간 보기' }).boundingBox())!;
  const fab = (await page.getByTestId('fab-event').boundingBox())!;
  expect(week.x + week.width).toBeLessThan(fab.x);
  await page.getByRole('button', { name: '주간 보기' }).click();
  await expect(page.getByRole('button', { name: '월간 보기' })).toBeVisible();
});
