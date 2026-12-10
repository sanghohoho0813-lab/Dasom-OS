import { expect, test } from '@playwright/test';
import { enterDemo, openNewTask, toastEl } from './helpers';

/**
 * 2차 고도화: DEMO 체험 분리(기본/예시), v1 이전, 초기화 되돌리기,
 * 빈 화면, AX 바로가기, 간편 보기의 위험 신호, 빠른 추가 시트.
 * 사업체 이름은 저장소 공개를 고려한 기본 표시명(운영 사업체 A/B/C 등)만 쓴다.
 */

test('기본 체험: 사업체 5곳만 있고 업무·일정·회신 대기는 0, 빈 카드를 반복하지 않음', async ({ page }) => {
  await enterDemo(page, '/', { experience: 'basic' });
  await expect(page.getByTestId('mode-badge').first()).toHaveAttribute('data-experience', 'basic');
  await expect(page.getByTestId('sample-banner')).toHaveCount(0);
  await expect(page.getByTestId('home-biz-row')).toHaveCount(5);
  await expect(page.getByTestId('home-biz-row').nth(3)).toContainText('AX 신설법인');
  await expect(page.getByTestId('home-biz-row').nth(4)).toContainText('화장품 신설법인');
  for (const id of ['stat-today-value', 'stat-waiting-value', 'stat-week-value']) {
    await expect(page.getByTestId(id)).toContainText('0');
  }
  // 빈 상태: 짧은 문구 1줄, 회신 대기 섹션은 숨김, AI 카드는 데이터가 없으므로 숨김(진입 경로는 유지)
  await expect(page.getByTestId('today-empty')).toBeVisible();
  await expect(page.getByTestId('week-empty')).toBeVisible();
  await expect(page.getByTestId('waiting-section')).toHaveCount(0);
  await expect(page.getByTestId('overdue-section')).toHaveCount(0);
  await expect(page.getByTestId('ai-card')).toHaveCount(0);
  await expect(page.getByTestId('ai-briefing-open')).toBeVisible();
  // 다른 화면의 빈 상태
  await page.goto('/tasks');
  await expect(page.getByText('할 업무가 없어요')).toBeVisible();
  await page.goto('/notes');
  await expect(page.getByTestId('note-row')).toHaveCount(0);
  // 가짜 연락처·사업자 정보가 없음
  await page.goto('/businesses');
  await page.getByTestId('biz-row').first().locator('a').first().click();
  await expect(page.getByTestId('basic-info')).toContainText('입력된 정보가 없어요');
  await expect(page.getByTestId('contacts')).toContainText('자주 연락하는 분을 등록하세요');
});

test('체험 전환: 기본/예시 기록이 따로 저장되고, 바꿔도 서로 지워지지 않음', async ({ page }) => {
  await enterDemo(page, '/', { experience: 'basic' });
  const mine = `기본 체험 업무 ${Date.now()}`;
  await page.getByTestId('quick-add-input').fill(mine);
  await page.getByTestId('quick-add-input').press('Enter');
  await expect(toastEl(page)).toContainText('업무를 등록했어요');

  await page.goto('/settings');
  await page.getByTestId('demo-exp-sample').click();
  await expect(toastEl(page)).toContainText('예시 데이터로 바꿨어요. 기본 체험 기록은 그대로 남아 있어요.');
  await expect(page.getByTestId('mode-badge').first()).toHaveAttribute('data-experience', 'sample');
  await page.goto('/tasks');
  await expect(page.getByTestId('task-row').filter({ hasText: '세무사 회신 확인' })).toBeVisible();
  await expect(page.getByTestId('task-row').filter({ hasText: mine })).toHaveCount(0);
  // 예시 쪽에서 한 변경도 따로 남는다
  await page.getByTestId('task-row').filter({ hasText: '법인명 후보 정리' }).getByTestId('task-check').click();

  await page.goto('/settings');
  await page.getByTestId('demo-exp-basic').click();
  await expect(page.getByTestId('mode-badge').first()).toHaveAttribute('data-experience', 'basic');
  await page.goto('/tasks');
  await expect(page.getByTestId('task-row').filter({ hasText: mine })).toBeVisible();
  await expect(page.getByTestId('task-row').filter({ hasText: '세무사 회신 확인' })).toHaveCount(0);
  await page.reload();
  await expect(page.getByTestId('task-row').filter({ hasText: mine })).toBeVisible();

  await page.goto('/settings');
  await page.getByTestId('demo-exp-sample').click();
  await page.goto('/tasks');
  await expect(page.getByTestId('task-row').filter({ hasText: '법인명 후보 정리' })).toHaveCount(0);
  const stored = await page.evaluate(() => ({
    basic: localStorage.getItem('dasom:demo:v2:basic'),
    sample: localStorage.getItem('dasom:demo:v2:sample'),
  }));
  expect(stored.basic).toContain(mine);
  expect(stored.sample).not.toContain(mine);
});

test('예전 체험 기록(v1): 원본은 그대로 두고 예시 데이터로 한 번만 옮김, 안내 표시', async ({ page }) => {
  await enterDemo(page, '/');
  // v1 형식 기록을 만든 뒤 v2 기록을 지워 '처음 방문' 상태로 만든다
  const v1 = await page.evaluate(() => {
    const snap = JSON.parse(localStorage.getItem('dasom:demo:v2:sample')!);
    snap.tasks[0].title = 'v1에서 옮겨 온 업무';
    const raw = JSON.stringify(snap);
    localStorage.setItem('dasom:demo:v1', raw);
    for (const k of Object.keys(localStorage)) if (k.startsWith('dasom:demo:') && k !== 'dasom:demo:v1') localStorage.removeItem(k);
    return raw;
  });
  // 체험 값을 넣지 않고 다시 진입 → v1이 있으면 예시 데이터로 시작
  await page.context().clearCookies();
  await enterDemo(page, '/', { experience: null });
  await expect(page.getByTestId('mode-badge').first()).toHaveAttribute('data-experience', 'sample');
  await expect(page.getByTestId('v1-notice')).toBeVisible();
  await page.goto('/tasks');
  await expect(page.getByTestId('task-row').filter({ hasText: 'v1에서 옮겨 온 업무' })).toBeVisible();
  // 원본 v1은 한 글자도 바뀌지 않음
  expect(await page.evaluate(() => localStorage.getItem('dasom:demo:v1'))).toBe(v1);
  // 이후 예시 데이터를 처음 상태로 돌려도 v1을 다시 가져오지 않음
  await page.goto('/settings');
  await page.getByTestId('demo-reset').click();
  await page.getByTestId('demo-reset').click();
  await expect(toastEl(page)).toContainText('처음 상태로 되돌렸어요');
  await page.goto('/tasks');
  await expect(page.getByTestId('task-row').filter({ hasText: 'v1에서 옮겨 온 업무' })).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem('dasom:demo:v1'))).toBe(v1);
});

test('체험 초기화 직후 되돌리기 → 지운 업무가 돌아옴', async ({ page }) => {
  await enterDemo(page, '/', { experience: 'basic' });
  const mine = `되돌릴 업무 ${Date.now()}`;
  await page.getByTestId('quick-add-input').fill(mine);
  await page.getByTestId('quick-add-input').press('Enter');
  await expect(toastEl(page)).toContainText('업무를 등록했어요');
  await page.goto('/settings');
  await page.getByTestId('demo-reset').click();
  await page.getByTestId('demo-reset').click();
  await toastEl(page).getByRole('button', { name: '되돌리기' }).click();
  await expect(toastEl(page)).toContainText('초기화 전으로 되돌렸어요');
  await page.goto('/tasks');
  await expect(page.getByTestId('task-row').filter({ hasText: mine })).toBeVisible();
});

test('AX 바로가기: 홈·사업체 목록에 별도 버튼(새 창), 이름은 내부 상세로 이동', async ({ page }) => {
  await enterDemo(page, '/businesses', { experience: 'basic' });
  // 주소가 없으면 AX 버튼을 만들지 않음
  await expect(page.getByTestId('biz-ax')).toHaveCount(0);
  await page.getByTestId('biz-row').first().locator('a').first().click();
  await page.getByTestId('biz-edit').click();
  await page.getByTestId('biz-ax').fill('https://ax.example.com');
  await page.getByTestId('biz-save').click();
  await expect(page.getByTestId('business-editor')).toBeHidden();
  await expect(page.getByTestId('ax-link')).toHaveAttribute('href', /^https:\/\/ax\.example\.com\/?$/);

  await page.goto('/businesses');
  const listAx = page.getByTestId('biz-ax');
  await expect(listAx).toHaveCount(1);
  await expect(listAx).toHaveAttribute('href', /^https:\/\/ax\.example\.com\/?$/);
  await expect(listAx).toHaveAttribute('target', '_blank');
  await expect(listAx).toHaveAttribute('rel', /noopener/);
  await expect(listAx).toHaveAttribute('aria-label', /새 창, 외부 사이트/);

  await page.goto('/');
  const homeAx = page.getByTestId('home-biz-ax');
  await expect(homeAx).toHaveCount(1);
  await expect(homeAx).toHaveAttribute('href', /^https:\/\/ax\.example\.com\/?$/);
  await expect(homeAx).toHaveAttribute('target', '_blank');
  // 이름(행)을 누르면 외부가 아니라 내부 상세 화면
  await page.getByTestId('home-biz-row').first().click();
  await expect(page).toHaveURL(/\/businesses\/[^/]+$/);
  await expect(page.getByTestId('business-detail')).toBeVisible();
});

test('간편 보기에서도 마감 지남·확인 필요한 회신은 숨기지 않음', async ({ page }) => {
  await enterDemo(page, '/settings');
  await page.getByTestId('density-simple').first().click();
  await page.goto('/');
  await expect(page.getByTestId('overdue-section')).toContainText('법인명 후보 정리');
  await expect(page.getByTestId('waiting-section')).toContainText('세무사 회신 확인');
  // 확인일이 지나지 않은 회신 대기는 간편 보기에서 줄여 보여 준다
  await expect(page.getByTestId('waiting-section')).not.toContainText('거래처 견적 회신 대기');
});

test('업무 시트: 사업체·날짜·중요를 펼치지 않고 바로 선택', async ({ page }, info) => {
  await enterDemo(page, '/tasks', { experience: 'basic' });
  await openNewTask(page, info);
  await expect(page.getByTestId('task-title')).toBeFocused();
  await page.keyboard.type('시트 한 번에 등록');
  await page.getByTestId('owner-picker').getByRole('radio', { name: /^AX 신설/ }).click();
  await page.getByTestId('task-due').getByRole('button', { name: '내일' }).click();
  await page.getByTestId('task-priority').getByRole('radio', { name: '중요' }).click();
  await page.getByTestId('task-save').click();
  await expect(page.getByTestId('task-editor')).toBeHidden();
  const row = page.getByTestId('task-row').filter({ hasText: '시트 한 번에 등록' });
  await expect(row).toContainText('AX 신설');
  await expect(row).toContainText('중요');
  await expect(row).toContainText('내일');
});

test('홈 AI 한 줄에도 방식 표시(규칙 기반 분석 · 외부 AI 미연결)', async ({ page }) => {
  await enterDemo(page, '/');
  await expect(page.getByTestId('ai-card')).toContainText('규칙 기반 분석 · 외부 AI 미연결');
});

test('초기화 후 체험을 바꾸면 되돌리기가 다른 체험을 덮어쓰지 않음', async ({ page }) => {
  await enterDemo(page, '/', { experience: 'sample' });
  await page.getByTestId('task-row').filter({ hasText: '법인명 후보 정리' }).first().getByTestId('task-check').click();
  await page.goto('/settings');
  await page.getByTestId('demo-reset').click();
  await page.getByTestId('demo-reset').click();
  const resetToast = page.getByTestId('toast').filter({ hasText: '처음 상태로 되돌렸어요' });
  await expect(resetToast).toBeVisible();
  await page.getByTestId('demo-exp-basic').click();
  await expect(page.getByTestId('mode-badge').first()).toHaveAttribute('data-experience', 'basic');
  await resetToast.getByRole('button', { name: '되돌리기' }).click();
  await expect(page.getByTestId('toast').filter({ hasText: '지금은 되돌릴 수 없어요' })).toBeVisible();
  // 기본 체험은 그대로(사업체 5곳, 업무 0건)
  await page.goto('/tasks');
  await expect(page.getByText('할 업무가 없어요')).toBeVisible();
});
