import { expect, test } from '@playwright/test';
import { enterDemo, isMobileProject, toastEl } from './helpers';

const kstToday = (page: import('@playwright/test').Page) =>
  page.evaluate(() => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul' }).format(new Date()));

test('일정: 월간 달력(월요일 시작), 날짜 선택 → 일정 등록, 업무 마감일도 함께 표시', async ({ page }) => {
  await enterDemo(page, '/calendar');
  const grid = page.getByTestId('month-grid');
  await expect(grid).toBeVisible();
  await expect(grid.getByRole('columnheader').first()).toHaveText('월');
  const today = await kstToday(page);
  // 오늘 마감 업무가 일정 화면에 중복 입력 없이 보인다
  await expect(page.getByTestId('day-panel')).toContainText('법인 설립 신청 진행');
  // 다른 날짜 선택 후 일정 추가
  const [y, m, d] = today.split('-').map(Number);
  const target = new Date(Date.UTC(y, m - 1, d + 2)).toISOString().slice(0, 10);
  if (target.slice(0, 7) !== today.slice(0, 7)) await page.getByTestId('calendar-next').click();
  await page.getByTestId(`day-${target}`).click();
  await expect(page).toHaveURL(new RegExp(`date=${target}`));
  await page.getByTestId('day-add-event').click();
  await expect(page.getByTestId('event-editor')).toBeVisible();
  await page.getByTestId('event-title').fill('E2E 일정');
  await page.getByTestId('event-allday').click();
  await page.getByTestId('event-start').fill('09:30');
  await page.getByTestId('event-save').click();
  await expect(page.getByTestId('event-editor')).toBeHidden();
  await expect(page.getByTestId('day-panel').getByTestId('event-row').filter({ hasText: 'E2E 일정' })).toContainText('09:30');
  await page.reload();
  await expect(page.getByTestId('day-panel').getByTestId('event-row').filter({ hasText: 'E2E 일정' })).toBeVisible();
});

test('일정: 반복 일정은 매주 표시, 수정·삭제', async ({ page }) => {
  await enterDemo(page, '/calendar');
  const today = await kstToday(page);
  await page.getByTestId(`day-${today}`).click();
  const row = page.getByTestId('day-panel').getByTestId('event-row').filter({ hasText: 'AX 개발 회의' });
  await row.click();
  await page.getByTestId('event-title').fill('AX 개발 회의(수정)');
  await page.getByTestId('event-save').click();
  await expect(page.getByTestId('day-panel')).toContainText('AX 개발 회의(수정)');
  await page.getByTestId('day-panel').getByTestId('event-row').filter({ hasText: 'AX 개발 회의(수정)' }).click();
  await page.getByTestId('event-delete').click();
  await expect(toastEl(page)).toContainText('일정을 삭제했어요');
  await expect(page.getByTestId('day-panel')).not.toContainText('AX 개발 회의(수정)');
});

test('사업체: 신설법인 추가 → 4단계 + 법인설립시스템 링크, 단계 상태 변경(기록용 안내)', async ({ page }) => {
  await enterDemo(page, '/businesses');
  await page.getByTestId('biz-add').click();
  await page.getByTestId('biz-name').fill('테스트 신설법인(가칭)');
  await page.getByTestId('biz-kind').getByRole('radio', { name: '신설법인' }).click();
  await expect(page.getByTestId('biz-status').getByRole('radio', { name: '설립 준비' })).toHaveAttribute('aria-checked', 'true');
  await page.getByTestId('biz-save').click();
  await expect(page.getByTestId('business-detail')).toBeVisible();
  await expect(page.getByTestId('biz-title')).toHaveText('테스트 신설법인(가칭)');
  const ms = page.getByTestId('milestone');
  await expect(ms).toHaveCount(4);
  await expect(ms.nth(0)).toContainText('설립 준비');
  await expect(ms.nth(3)).toContainText('운영 준비');
  // 기록용 안내는 신설법인 요약 카드에 한 번 표시 (단계 목록과 중복 표시하지 않음)
  const summary = page.getByTestId('newcorp-summary');
  await expect(summary).toContainText('실제 등기·사업자등록이 진행되지는 않아요');
  await expect(page.getByTestId('newcorp-current')).toContainText('설립 준비');
  await expect(page.getByTestId('startbiz-link')).toHaveAttribute('href', /^https:\/\/www\.startbiz\.go\.kr\/?$/);
  await expect(page.getByTestId('startbiz-link')).toHaveAttribute('target', '_blank');
  const link = page.getByTestId('link-item').filter({ hasText: '온라인 법인설립시스템' });
  await expect(link).toHaveAttribute('href', /^https:\/\/www\.startbiz\.go\.kr\/?$/);
  await expect(link).toHaveAttribute('target', '_blank');
  await ms.nth(0).getByTestId('milestone-status').click();
  await expect(ms.nth(0).getByTestId('milestone-status')).toHaveText(/진행 중/);
  await ms.nth(0).getByTestId('milestone-status').click();
  await expect(ms.nth(0).getByTestId('milestone-status')).toHaveText(/완료/);
  // 진행 표시는 사용자가 바꾼 단계 상태만으로 계산
  await expect(page.getByTestId('newcorp-current')).toContainText('법인 등기');
  await expect(page.getByTestId('newcorp-progress')).toContainText('1/4');
  // 등록번호 등은 자동 생성하지 않음
  await expect(page.getByTestId('basic-info')).toContainText('입력된 정보가 없어요');
});

test('사업체: 기존 AX 시스템 링크(사용자 설정), 위험한 주소 거부, 이름·순서 변경', async ({ page }) => {
  await enterDemo(page, '/businesses');
  await page.getByTestId('biz-row').first().locator('a').first().click();
  await page.getByTestId('biz-edit').click();
  await page.getByTestId('biz-ax').fill('javascript:alert(1)');
  await page.getByTestId('biz-save').click();
  await expect(toastEl(page)).toContainText('링크 주소를 확인해 주세요');
  await page.getByTestId('biz-ax').fill('ax.example.com/login');
  await page.getByTestId('biz-name').fill('운영 사업체 A (이름 변경)');
  await page.getByTestId('biz-save').click();
  await expect(page.getByTestId('business-editor')).toBeHidden();
  await expect(page.getByTestId('biz-title')).toHaveText('운영 사업체 A (이름 변경)');
  const ax = page.getByTestId('ax-link');
  await expect(ax).toHaveAttribute('href', 'https://ax.example.com/login');
  await expect(ax).toHaveAttribute('rel', /noopener/);
  // 순서 변경
  await page.goto('/businesses');
  const first = await page.getByTestId('biz-row').first().textContent();
  await page.getByTestId('biz-reorder').click();
  await page.getByRole('button', { name: /아래로/ }).first().click();
  await page.getByTestId('biz-reorder').click();
  await expect(page.getByTestId('biz-row').nth(1)).toContainText(first!.slice(0, 4));
  await page.reload();
  await expect(page.getByTestId('biz-row').nth(1)).toContainText(first!.slice(0, 4));
});

test('사업체 보관(비활성) → 기본 목록에서 숨김, 보관됨 목록에 표시', async ({ page }) => {
  await enterDemo(page, '/businesses');
  await page.getByTestId('biz-row').filter({ hasText: '화장품 신설법인' }).locator('a').first().click();
  await page.getByTestId('biz-edit').click();
  await page.getByTestId('biz-status').getByRole('radio', { name: '보관' }).click();
  await page.getByTestId('biz-save').click();
  await expect(toastEl(page)).toContainText('보관했어요');
  await page.goto('/businesses');
  await expect(page.getByTestId('biz-row').filter({ hasText: '화장품 신설법인' })).toHaveCount(0);
  await page.getByTestId('biz-filter').getByRole('button', { name: /보관됨/ }).click();
  await expect(page.getByTestId('biz-row').filter({ hasText: '화장품 신설법인' })).toBeVisible();
});

test('메모: 빠른 작성 → 업무로 전환', async ({ page }) => {
  await enterDemo(page, '/notes');
  await page.getByTestId('note-quick-input').fill('견적서 다시 요청하기\n단가 재확인');
  await page.getByTestId('note-quick-save').click();
  await expect(toastEl(page)).toContainText('메모를 저장했어요');
  const note = page.getByTestId('note-row').filter({ hasText: '견적서 다시 요청하기' });
  await note.click();
  await page.getByTestId('note-convert').click();
  await expect(page.getByTestId('task-editor')).toBeVisible();
  await expect(page.getByTestId('task-title')).toHaveValue('견적서 다시 요청하기');
  await page.getByTestId('overlay-close').click();
  await page.goto('/tasks');
  await expect(page.getByTestId('task-row').filter({ hasText: '견적서 다시 요청하기' })).toBeVisible();
});

test('작성 중 메모는 화면 이동 후에도 남아 있음', async ({ page }, info) => {
  await enterDemo(page, '/notes');
  await page.getByTestId('note-quick-input').fill('임시 메모 내용');
  if (isMobileProject(info)) await page.getByTestId('bottom-home').click();
  else await page.getByTestId('sidebar-link-home').click();
  await expect(page.getByTestId('home')).toBeVisible();
  await page.goto('/notes');
  await expect(page.getByTestId('note-quick-input')).toHaveValue('임시 메모 내용');
});
