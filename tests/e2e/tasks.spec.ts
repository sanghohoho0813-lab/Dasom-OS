import { expect, test } from '@playwright/test';
import { enterDemo, openNewTask, toastEl } from './helpers';

test('홈 빠른 추가: 제목만 입력 + Enter → 등록, 새로고침 후에도 유지', async ({ page }) => {
  await enterDemo(page);
  const title = `빠른 추가 ${Date.now()}`;
  await page.getByTestId('quick-add-input').fill(title);
  await page.getByTestId('quick-add-input').press('Enter');
  await expect(toastEl(page)).toContainText('업무를 등록했어요');
  await page.goto('/tasks');
  await expect(page.getByTestId('task-row').filter({ hasText: title })).toBeVisible();
  await page.reload();
  await expect(page.getByTestId('task-row').filter({ hasText: title })).toBeVisible();
  await expect(page.getByTestId('task-row').filter({ hasText: title })).toContainText('개인');
});

test('업무 시트: 제목만으로 저장 (5초 등록), 구분·마감 선택', async ({ page }, info) => {
  await enterDemo(page, '/tasks');
  await openNewTask(page, info);
  // 제목 입력칸에 자동 포커스
  await expect(page.getByTestId('task-title')).toBeFocused();
  await page.keyboard.type('시트에서 등록');
  await page.getByTestId('task-due').getByRole('button', { name: '오늘' }).click();
  await page.getByTestId('task-save').click();
  await expect(page.getByTestId('task-editor')).toBeHidden();
  const row = page.getByTestId('group-today').getByTestId('task-row').filter({ hasText: '시트에서 등록' });
  await expect(row).toBeVisible();
});

test('빈 제목은 저장되지 않음', async ({ page }, info) => {
  await enterDemo(page, '/tasks');
  await openNewTask(page, info);
  await page.getByTestId('task-save').click();
  await expect(page.getByTestId('task-editor')).toBeVisible();
  await expect(page.getByTestId('task-title')).toBeFocused();
});

test('상태 변경: 회신 대기 + 회신 정보 → 회신 대기 목록, 홈 확인 알림', async ({ page }) => {
  await enterDemo(page, '/tasks');
  const row = page.getByTestId('task-row').filter({ hasText: '월간 비용 정리' });
  await row.getByTestId('task-open').click();
  await expect(page.getByTestId('task-editor')).toBeVisible();
  await page.getByTestId('task-status').getByRole('button', { name: /회신 대기/ }).click();
  await expect(page.getByTestId('waiting-fields')).toBeVisible();
  await page.getByLabel('회신 대상').fill('거래처 담당자');
  const today = await page.evaluate(() => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul' }).format(new Date()));
  await page.getByTestId('next-check').fill(today);
  await page.getByTestId('task-save').click();
  await expect(page.getByTestId('task-editor')).toBeHidden();
  await page.getByTestId('status-chip-waiting').click();
  await expect(page).toHaveURL(/status=waiting/);
  const w = page.getByTestId('task-row').filter({ hasText: '월간 비용 정리' });
  await expect(w).toContainText('거래처 담당자 회신 대기');
  await expect(w).toContainText('오늘 확인 예정');
  await page.goto('/');
  await expect(page.getByTestId('waiting-section')).toContainText('월간 비용 정리');
});

test('완료 → 되돌리기, 완료 기록에 남음', async ({ page }) => {
  await enterDemo(page, '/tasks');
  const row = page.getByTestId('task-row').filter({ hasText: 'OEM 미팅 일정 조율' });
  await row.getByTestId('task-check').click();
  await expect(toastEl(page)).toContainText('완료했어요');
  await expect(page.getByTestId('task-row').filter({ hasText: 'OEM 미팅 일정 조율' })).toHaveCount(0);
  await page.getByTestId('status-chip-done').click();
  await expect(page.getByTestId('done-history')).toContainText('OEM 미팅 일정 조율');
  await page.getByTestId('status-chip-open').click();
  await page.getByTestId('toast-action').first().click();
  await expect(page.getByTestId('task-row').filter({ hasText: 'OEM 미팅 일정 조율' })).toBeVisible();
});

test('반복 업무 완료 → 다음 회차 자동 등록', async ({ page }) => {
  await enterDemo(page, '/tasks');
  const row = page.getByTestId('task-row').filter({ hasText: '월간 비용 정리' });
  await expect(row).toHaveCount(1);
  await row.getByTestId('task-check').click();
  await expect(toastEl(page)).toContainText('다음 반복');
  await expect(page.getByTestId('task-row').filter({ hasText: '월간 비용 정리' })).toHaveCount(1); // 새 회차
  await page.reload();
  await expect(page.getByTestId('task-row').filter({ hasText: '월간 비용 정리' })).toHaveCount(1);
});

test('삭제 → 되돌리기 / 삭제 → 휴지통 복구', async ({ page }) => {
  await enterDemo(page, '/tasks');
  const open = async () => {
    await page.getByTestId('task-row').filter({ hasText: '현장 진행 상황 업데이트' }).getByTestId('task-open').click();
    await page.getByTestId('task-delete').click();
  };
  await open();
  await expect(toastEl(page)).toContainText('업무를 삭제했어요');
  await page.getByTestId('toast-action').first().click();
  await expect(page.getByTestId('task-row').filter({ hasText: '현장 진행 상황 업데이트' })).toBeVisible();
  await open();
  await expect(page.getByTestId('task-row').filter({ hasText: '현장 진행 상황 업데이트' })).toHaveCount(0);
  await page.goto('/settings/trash');
  const item = page.getByTestId('trash-item').filter({ hasText: '현장 진행 상황 업데이트' });
  await item.getByTestId('trash-restore').click();
  await expect(item).toHaveCount(0);
  await page.goto('/tasks');
  await expect(page.getByTestId('task-row').filter({ hasText: '현장 진행 상황 업데이트' })).toBeVisible();
});

test('검색·구분 필터', async ({ page }) => {
  await enterDemo(page, '/tasks');
  await page.getByTestId('task-search').fill('세무사');
  await expect(page.getByTestId('task-row').first()).toContainText('세무사');
  await expect(page).toHaveURL(/q=/);
  await page.getByTestId('task-search').fill('없는검색어123');
  await expect(page.getByText("'없는검색어123' 검색 결과가 없어요")).toBeVisible();
  await page.getByTestId('task-search').fill('');
  // 구분 필터: 공통만은 시트의 상세 선택에서(4차: 업무·일정·메모 공통 필터)
  await page.getByTestId('owner-filter-more').click();
  await page.getByTestId('owner-sheet').getByTestId('owner-option').filter({ hasText: '공통만' }).click();
  await expect(page).toHaveURL(/biz=common/);
  const rows = page.getByTestId('task-row');
  await expect(rows.filter({ hasText: '월간 비용 정리' })).toBeVisible(); // 공통 업무
  await expect(rows.filter({ hasText: '법인명 후보 정리' })).toHaveCount(0); // 사업체 업무는 제외
  await expect(rows.filter({ hasText: '세무사 회신 확인' })).toHaveCount(0);
});

test('홈 요약 숫자 = 목록 실제 개수', async ({ page }) => {
  await enterDemo(page);
  const todayN = Number((await page.getByTestId('stat-today-value').textContent())!.replace(/\D/g, ''));
  const waitN = Number((await page.getByTestId('stat-waiting-value').textContent())!.replace(/\D/g, ''));
  await page.getByTestId('stat-today').click();
  await expect(page).toHaveURL(/filter=today/);
  await expect(page.getByTestId('task-row')).toHaveCount(todayN);
  await page.goto('/tasks?status=waiting');
  await expect(page.getByTestId('task-row')).toHaveCount(waitN);
});

test('저장 버튼 연타해도 업무는 한 번만 등록 (중복 저장 방지)', async ({ page }, info) => {
  await enterDemo(page, '/tasks');
  await openNewTask(page, info);
  await page.getByTestId('task-title').fill('연타 확인 업무');
  await page.getByTestId('task-save').dblclick();
  await expect(page.getByTestId('task-editor')).toBeHidden();
  await expect(page.getByTestId('task-row').filter({ hasText: '연타 확인 업무' })).toHaveCount(1);
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('dasom:demo:v2:sample')!).tasks.filter((t: { title: string }) => t.title === '연타 확인 업무').length);
  expect(stored).toBe(1);
});
