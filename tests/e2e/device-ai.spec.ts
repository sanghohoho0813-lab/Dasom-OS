import { expect, test } from '@playwright/test';
import { enterDemo, isMobileProject } from './helpers';

test('PC에서 모바일 보기 → 프레임 안 이동 → 미리보기 종료 시 그 화면으로 복귀', async ({ page }, info) => {
  test.skip(isMobileProject(info), 'PC 전용');
  await enterDemo(page);
  await page.getByTestId('device-menu').click();
  await page.getByTestId('device-menu-mobile').click();
  await expect(page.getByTestId('preview-stage')).toBeVisible();
  await expect(page.getByTestId('preview-toolbar')).toBeVisible();
  const frame = page.frameLocator('[data-testid=preview-frame-mobile]');
  await expect(frame.getByTestId('bottom-nav')).toBeVisible(); // 프레임 안은 실제 모바일 레이아웃
  await expect(frame.getByTestId('preview-stage')).toHaveCount(0); // 재귀 미리보기 없음
  await frame.getByTestId('bottom-tasks').click();
  await expect(frame.getByTestId('tasks-page')).toBeVisible();
  await page.getByTestId('preview-exit').click();
  await expect(page.getByTestId('preview-stage')).toHaveCount(0);
  await expect(page).toHaveURL(/\/tasks$/);
  await expect(page.getByTestId('sidebar')).toBeVisible();
});

test('PC+모바일 동시 보기: 두 화면 경로 동기화, 새로고침 후 유지', async ({ page }, info) => {
  test.skip(isMobileProject(info), 'PC 전용');
  await enterDemo(page);
  await page.getByTestId('device-menu').click();
  await page.getByTestId('device-menu-dual').click();
  const pc = page.frameLocator('[data-testid=preview-frame-pc]');
  const mobile = page.frameLocator('[data-testid=preview-frame-mobile]');
  await expect(pc.getByTestId('sidebar')).toBeVisible();
  await expect(mobile.getByTestId('bottom-nav')).toBeVisible();
  await pc.getByTestId('sidebar-link-calendar').click();
  await expect(mobile.getByTestId('calendar-page')).toBeVisible();
  await page.reload();
  await expect(page.getByTestId('preview-stage')).toHaveAttribute('data-view', 'dual');
  await page.getByTestId('preview-opt-auto').click();
  await expect(page.getByTestId('preview-stage')).toHaveCount(0);
  await expect(page).toHaveURL(/\/calendar$/);
});

test('모바일에서 PC 보기 → 도구막대·미리보기 종료가 화면 안에 항상 보임 → 복귀', async ({ page }, info) => {
  test.skip(!isMobileProject(info), '모바일 전용');
  await enterDemo(page, '/settings');
  await page.getByTestId('screen-settings').getByTestId('device-pc').click();
  await expect(page.getByTestId('preview-stage')).toBeVisible();
  const exit = page.getByTestId('preview-exit');
  await expect(exit).toBeInViewport();
  const box = await exit.boundingBox();
  expect(box!.height).toBeGreaterThanOrEqual(44);
  const pc = page.frameLocator('[data-testid=preview-frame-pc]');
  await expect(pc.getByTestId('sidebar')).toBeVisible();
  // 프레임 안 설정에서 '실제 기기에 맞게' 선택해도 복귀
  await pc.getByTestId('settings-button').click();
  await pc.getByTestId('settings-sheet').getByTestId('device-auto').click();
  await expect(page.getByTestId('preview-stage')).toHaveCount(0);
  await expect(page.getByTestId('settings-page')).toBeVisible();
  await expect(page.getByTestId('bottom-nav')).toBeVisible();
});

test('AI 오늘 브리핑: 운영 모드 표시, 결과 = 실제 데이터, 항목 눌러 업무 열기', async ({ page }) => {
  await enterDemo(page);
  const overdueSection = page.getByTestId('overdue-section');
  const overdueN = (await overdueSection.count()) ? Number((await overdueSection.locator('h2').textContent())!.match(/(\d+)건/)![1]) : 0;
  await page.getByTestId('ai-briefing-open').click();
  const panel = page.getByTestId('ai-panel');
  await expect(panel).toBeVisible();
  await expect(panel.getByTestId('ai-mode')).toHaveText(/규칙 기반 분석 · 외부 AI 미연결/);
  if (overdueN) await expect(panel.getByTestId('ai-headline')).toContainText(`지난 마감 ${overdueN}건`);
  const first = panel.getByTestId('ai-item').first();
  const title = (await first.locator('span.block').first().textContent())!.trim();
  await first.click();
  await expect(page.getByTestId('task-editor')).toBeVisible();
  await expect(page.getByTestId('task-title')).toHaveValue(title);
});

test('AI 우선순위·누락 점검: 근거 표시, 데이터 바뀌면 결과도 바뀜', async ({ page }) => {
  await enterDemo(page, '/tasks');
  await page.getByTestId('ai-priority-open').click();
  const panel = page.getByTestId('ai-panel');
  await expect(panel.getByTestId('ai-item').first()).toContainText('근거:');
  const firstTitle = (await panel.getByTestId('ai-item').first().locator('span.block').first().textContent())!.trim();
  await page.getByTestId('overlay-close').click();
  // 1순위 업무 완료 → 다시 분석하면 1순위가 바뀜
  await page.getByTestId('task-row').filter({ hasText: firstTitle }).first().getByTestId('task-check').click();
  await page.getByTestId('ai-priority-open').click();
  await expect(page.getByTestId('ai-panel').getByTestId('ai-item').first()).not.toContainText(firstTitle);
  await page.getByTestId('overlay-close').click();
  await page.goto('/');
  // 홈의 'AI 브리핑' 한 곳에서 세 기능(탭)으로 들어간다
  await page.getByTestId('ai-briefing-open').click();
  await page.getByTestId('ai-tab-followup').click();
  await expect(page.getByTestId('ai-panel').getByTestId('ai-result')).toHaveAttribute('data-action', 'ai.followup_check');
  await expect(page.getByTestId('ai-panel').getByTestId('ai-item').first()).toBeVisible();
});

test('데이터가 없으면 AI가 부족하다고 안내 (결과를 지어내지 않음)', async ({ page }) => {
  await enterDemo(page);
  // 모든 열린 업무·일정 삭제 대신: 예시 DEMO 저장소의 업무·일정을 비움
  await page.evaluate(() => {
    const raw = JSON.parse(localStorage.getItem('dasom:demo:v2:sample')!);
    raw.tasks = [];
    raw.events = [];
    localStorage.setItem('dasom:demo:v2:sample', JSON.stringify(raw));
  });
  await page.reload();
  // 데이터가 없으면 홈에 AI 카드를 띄우지 않되, 'AI 브리핑' 진입 경로는 남긴다
  await expect(page.getByTestId('ai-card')).toHaveCount(0);
  await page.getByTestId('ai-briefing-open').click();
  await expect(page.getByTestId('ai-insufficient')).toBeVisible();
  await expect(page.getByTestId('ai-item')).toHaveCount(0);
  for (const tab of ['ai-tab-priority', 'ai-tab-followup']) {
    await page.getByTestId(tab).click();
    await expect(page.getByTestId('ai-panel').getByTestId('ai-item')).toHaveCount(0);
  }
});
