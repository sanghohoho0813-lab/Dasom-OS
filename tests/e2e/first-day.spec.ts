import { expect, test } from '@playwright/test';
import { isMobileProject, openNewTask, toastEl } from './helpers';

/**
 * 5차: 실장님 첫날 흐름을 한 번에(처음 접속 → 사업체 5곳 → 개인·사업체 업무 → 일정 → 완료·수정 → 회신 대기 → 이름·설립 단계).
 * 서버 연결 상태의 같은 흐름은 tests/live/live.spec.ts (로컬 Supabase).
 */
test('첫날 흐름: 처음 접속부터 기록·완료·수정·이름 변경까지 끊김 없이', async ({ page }, info) => {
  // 1. 처음 접속: 로그인·안내 화면 없이 바로 홈(서버 미연결 배포 = DEMO 기본 체험, D36)
  await page.goto('/');
  await expect(page.locator('main#main')).toBeVisible();
  await expect(page.locator('[data-testid=mode-badge]:visible').first()).toHaveAttribute('data-experience', 'basic');
  // 2. 사업체 5곳, 신설법인 2곳은 법인명 미정
  await expect(page.getByTestId('home-biz-row')).toHaveCount(5);
  await page.goto('/businesses');
  await expect(page.getByTestId('corp-name-pending')).toHaveCount(2);

  // 3. 개인 업무(홈 빠른 추가, 제목만)
  await page.goto('/');
  await page.getByTestId('quick-add-input').fill('첫날 개인 업무');
  await page.getByTestId('quick-add-input').press('Enter');
  await expect(toastEl(page)).toContainText('업무를 등록했어요');

  // 4. 사업체 업무(업무 시트에서 사업체 선택)
  await page.goto('/tasks');
  await openNewTask(page, info);
  await expect(page.getByTestId('task-title')).toBeFocused(); // 시트가 열리면 바로 입력 가능
  await page.keyboard.type('첫날 사업체 업무');
  await page.getByTestId('owner-picker').getByRole('radio', { name: /운영 사업체 A/ }).click();
  await page.getByTestId('task-save').click();
  await expect(page.getByTestId('task-editor')).toBeHidden();
  await expect(page.getByTestId('task-row').filter({ hasText: '첫날 사업체 업무' })).toContainText('운영 사업체 A');
  await expect(page.getByTestId('task-row').filter({ hasText: '첫날 개인 업무' })).toContainText('개인');

  // 5. 일정
  await page.goto('/calendar');
  await page.getByTestId('day-add-event').click();
  await page.getByTestId('event-title').fill('첫날 일정');
  await page.getByTestId('event-save').click();
  await expect(page.getByTestId('event-editor')).toBeHidden();
  await expect(page.getByTestId('day-panel').getByTestId('event-row').filter({ hasText: '첫날 일정' })).toBeVisible();

  // 6. 수정 → 회신 대기 → 완료
  await page.goto('/tasks');
  await page.getByTestId('task-row').filter({ hasText: '첫날 개인 업무' }).getByTestId('task-open').click();
  await page.getByTestId('task-title').fill('첫날 개인 업무(수정)');
  await page.getByTestId('task-save').click();
  await expect(page.getByTestId('task-editor')).toBeHidden();
  await page.getByTestId('task-row').filter({ hasText: '첫날 사업체 업무' }).getByTestId('task-open').click();
  await page.getByTestId('task-status').getByRole('button', { name: /회신 대기/ }).click();
  await page.getByLabel('회신 대상').fill('거래처');
  await page.getByTestId('task-save').click();
  await expect(page.getByTestId('task-editor')).toBeHidden();
  await page.getByTestId('task-row').filter({ hasText: '첫날 개인 업무(수정)' }).getByTestId('task-check').click();
  await expect(toastEl(page)).toContainText('완료했어요');
  await page.goto('/');
  await expect(page.getByTestId('waiting-section')).toContainText('첫날 사업체 업무');

  // 7. 사업체 이름 변경, 신설법인 단계 변경(기록용)
  await page.goto('/businesses');
  await page.getByTestId('biz-row').filter({ hasText: '운영 사업체 B' }).locator('a').first().click();
  await page.getByTestId('biz-edit').click();
  await page.getByTestId('biz-name').fill('첫날 바꾼 이름');
  await page.getByTestId('biz-save').click();
  await expect(page.getByTestId('business-editor')).toBeHidden();
  await expect(page.getByTestId('biz-title')).toHaveText('첫날 바꾼 이름');
  await page.goto('/businesses');
  await page.getByTestId('biz-row').filter({ hasText: 'AX 신설법인' }).locator('a').first().click();
  await page.getByTestId('milestone').nth(0).getByTestId('milestone-status').click();
  await expect(page.getByTestId('milestone').nth(0).getByTestId('milestone-status')).toHaveText(/진행 중/);
  await expect(page.getByTestId('newcorp-summary')).toContainText('실제 등기·사업자등록이 진행되지는 않아요');

  // 8. 새로고침해도 모두 그대로, 바꾼 이름이 기본 표시명으로 돌아가지 않음
  await page.reload();
  await expect(page.getByTestId('milestone').nth(0).getByTestId('milestone-status')).toHaveText(/진행 중/);
  await page.goto('/businesses');
  await expect(page.getByTestId('biz-row').filter({ hasText: '첫날 바꾼 이름' })).toHaveCount(1);
  await expect(page.getByTestId('biz-row').filter({ hasText: '운영 사업체 B' })).toHaveCount(0);
});

test('모바일 키보드가 열리면 편집 시트가 키보드 위로 올라와 저장 버튼이 보임', async ({ page }, info) => {
  test.skip(!isMobileProject(info), '모바일 시트 전용');
  // 키보드를 직접 열 수 없으므로 보이는 영역(visualViewport) 값을 흉내 낸다
  await page.addInitScript(() => {
    const fake = new EventTarget() as EventTarget & { height: number; width: number; offsetTop: number; offsetLeft: number; scale: number; pageTop: number; pageLeft: number };
    Object.assign(fake, { height: window.innerHeight, width: window.innerWidth, offsetTop: 0, offsetLeft: 0, scale: 1, pageTop: 0, pageLeft: 0 });
    Object.defineProperty(window, 'visualViewport', { configurable: true, get: () => fake });
    (window as unknown as { __kb: (px: number) => void }).__kb = (px) => {
      fake.height = window.innerHeight - px;
      fake.dispatchEvent(new Event('resize'));
    };
  });
  await page.goto('/tasks');
  await expect(page.locator('main#main')).toBeVisible();
  await openNewTask(page, info);
  const sheet = page.getByTestId('task-editor');
  await expect(sheet).not.toHaveAttribute('data-keyboard', 'open');
  await page.evaluate(() => (window as unknown as { __kb: (px: number) => void }).__kb(320));
  await expect(sheet).toHaveAttribute('data-keyboard', 'open');
  const vh = await page.evaluate(() => window.innerHeight);
  // 열리는 움직임이 끝난 뒤 위치로 판단
  await expect.poll(async () => {
    const b = await page.getByTestId('task-save').boundingBox();
    return b ? b.y + b.height : Infinity;
  }).toBeLessThanOrEqual(vh - 320 + 1);
  const box = await sheet.boundingBox();
  expect(box!.y).toBeGreaterThanOrEqual(0);
  // 키보드를 닫으면 원래 자리
  await page.evaluate(() => (window as unknown as { __kb: (px: number) => void }).__kb(0));
  await expect(sheet).not.toHaveAttribute('data-keyboard', 'open');
});
