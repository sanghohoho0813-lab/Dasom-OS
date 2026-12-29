import { expect, test, type Page } from '@playwright/test';
import { enterDemo, isMobileProject, openNewTask, toastEl } from './helpers';

/**
 * 4차 고도화: 업무·일정·메모 공통 구분 필터(전체 / 개인·공통 / 사업체), 추가할 때 구분 기본값, 빠른 추가 구분 선택.
 * 같은 기록 하나를 여러 화면이 함께 참조하는지(복사본이 생기지 않는지)도 확인한다.
 */

async function pickInSheet(page: Page, name: string | RegExp) {
  await page.getByTestId('owner-filter-more').click();
  await page.getByTestId('owner-sheet').getByTestId('owner-option').filter({ hasText: name }).first().click();
  await expect(page.getByTestId('owner-sheet')).toHaveCount(0);
  // 느린 기기에서는 시트가 닫힌 뒤 필터가 적용된다(CPU 1/6에서 0.3초). 적용된 화면에서 이어 간다
  await expect(page).toHaveURL(/[?&]biz=/);
  await expect(page.locator('[data-testid=owner-filter-biz][aria-pressed=true]')).toHaveCount(1);
}

test('업무: 개인·공통은 사업체 없는 업무만, 사업체를 고르면 그 사업체만, 새로고침해도 유지', async ({ page }) => {
  await enterDemo(page, '/tasks');
  const rows = page.getByTestId('task-row');
  await page.getByTestId('owner-filter-self').click();
  await expect(page).toHaveURL(/biz=self/);
  await expect(rows.filter({ hasText: '주간 업무 점검' })).toBeVisible(); // 개인
  await expect(rows.filter({ hasText: '월간 비용 정리' })).toBeVisible(); // 공통
  await expect(rows.filter({ hasText: '법인명 후보 정리' })).toHaveCount(0); // 사업체 업무

  await pickInSheet(page, 'AX 신설법인');
  await expect(page.getByTestId('owner-filter-more')).toHaveAttribute('aria-haspopup', 'dialog');
  await expect(rows.filter({ hasText: '법인명 후보 정리' })).toBeVisible();
  await expect(rows.filter({ hasText: '주간 업무 점검' })).toHaveCount(0);
  await expect(rows.filter({ hasText: '현장 진행 상황 업데이트' })).toHaveCount(0);
  await page.reload();
  await expect(rows.filter({ hasText: '법인명 후보 정리' })).toBeVisible();
  await expect(rows.filter({ hasText: '주간 업무 점검' })).toHaveCount(0);

  await page.getByTestId('owner-filter-all').click();
  await expect(page).not.toHaveURL(/biz=/);
  await expect(rows.filter({ hasText: '주간 업무 점검' })).toBeVisible();
});

test('모바일은 사업체 이름을 늘어놓지 않고 시트에서, PC는 사업체 칩을 바로 누른다', async ({ page }, info) => {
  await enterDemo(page, '/tasks');
  const inline = page.getByTestId('owner-filter-biz');
  if (isMobileProject(info)) {
    await expect(inline.first()).toBeHidden();
    await expect(page.getByTestId('owner-filter-more')).toContainText('사업체');
  } else {
    await expect(inline).toHaveCount(5);
    await inline.filter({ hasText: '화장품' }).click();
    await expect(page).toHaveURL(/biz=/);
    await expect(page.getByTestId('task-row').filter({ hasText: 'OEM 미팅 일정 조율' })).toBeVisible();
    await expect(page.getByTestId('task-row').filter({ hasText: '법인명 후보 정리' })).toHaveCount(0);
  }
  // 버튼 높이(터치 영역) 44px 이상
  for (const id of ['owner-filter-all', 'owner-filter-self', 'owner-filter-more']) {
    const box = await page.getByTestId(id).boundingBox();
    expect(box!.height).toBeGreaterThanOrEqual(44);
  }
});

test('사업체 필터를 켠 채 업무를 추가하면 그 사업체가 기본 선택되고, 다른 화면에도 같은 업무 하나로 보인다', async ({ page }, info) => {
  await enterDemo(page, '/tasks');
  await pickInSheet(page, '화장품 신설법인');
  await openNewTask(page, info);
  await expect(page.getByTestId('owner-picker').getByRole('radio', { checked: true })).toContainText('화장품');
  const title = `필터 추가 ${Date.now()}`;
  await page.getByTestId('task-title').fill(title);
  await page.getByTestId('task-due').getByRole('button', { name: '오늘' }).click();
  await page.getByTestId('task-save').click();
  await expect(page.getByTestId('task-row').filter({ hasText: title })).toHaveCount(1);
  // 사업체 상세·홈·일정이 같은 업무를 한 번씩만 보여 준다(복사본 없음)
  await page.goto('/businesses');
  await page.getByTestId('biz-row').filter({ hasText: '화장품 신설법인' }).locator('a').first().click();
  await page.getByTestId('biz-tab-tasks').click();
  await expect(page).toHaveURL(/tab=tasks/);
  // 탭 위의 '다음 할 일'은 같은 업무를 가리키는 바로가기라서 업무 탭 목록 안에서 센다
  await expect(page.getByRole('tabpanel').getByTestId('task-row').filter({ hasText: title })).toHaveCount(1);
  await page.goto('/calendar');
  await expect(page.getByTestId('task-row').filter({ hasText: title })).toHaveCount(1);
  await page.goto('/tasks');
  await expect(page.getByTestId('task-row').filter({ hasText: title })).toHaveCount(1);
});

test('일정: 구분 필터로 그날 일정·마감 업무가 함께 걸러지고, 새 일정은 고른 사업체가 기본값', async ({ page }) => {
  await enterDemo(page, '/calendar');
  const panel = page.getByTestId('day-panel');
  await expect(panel).toContainText('세무사 미팅'); // 공통
  await expect(panel).toContainText('AX 개발 회의'); // AX 신설
  await pickInSheet(page, 'AX 신설법인');
  await expect(page).toHaveURL(/biz=/);
  await expect(panel).toContainText('AX 개발 회의');
  await expect(panel).not.toContainText('세무사 미팅');
  await expect(panel).not.toContainText('주간 업무 점검'); // 개인 마감 업무
  await page.getByRole('button', { name: '이 날 일정' }).click();
  await expect(page.getByTestId('event-editor')).toBeVisible();
  await expect(page.getByTestId('event-owner').getByRole('radio', { checked: true })).toContainText('AX 신설');
});

test('메모: 구분 필터는 주소에 남고, 사업체를 보고 있을 때 바로 쓴 메모는 그 사업체로 저장', async ({ page }) => {
  await enterDemo(page, '/notes');
  await pickInSheet(page, '운영 사업체 A');
  await expect(page).toHaveURL(/biz=/);
  const body = `필터 메모 ${Date.now()}`;
  await page.getByTestId('note-quick-input').fill(body);
  await expect(page.getByTestId('note-quick')).toContainText('운영 사업체 A');
  await page.getByTestId('note-quick-save').click();
  await expect(page.getByTestId('note-list')).toContainText(body);
  await page.reload();
  await expect(page.getByTestId('note-list')).toContainText(body);
  await page.getByTestId('owner-filter-self').click();
  await expect(page.getByTestId('note-list').getByText(body)).toHaveCount(0);
});

test('홈 빠른 추가: 기본은 개인, 버튼 하나로 사업체를 고르고, 등록 후 구분 바꾸기로 다른 사업체로 옮김', async ({ page }) => {
  await enterDemo(page, '/', { experience: 'basic' });
  const owner = page.getByTestId('quick-add-owner');
  await expect(owner).toContainText('개인');
  await owner.click();
  await page.getByTestId('quick-owner-sheet').getByTestId('owner-option').filter({ hasText: '운영 사업체 B' }).click();
  await expect(owner).toContainText('운영 사업체 B');
  const title = `빠른 구분 ${Date.now()}`;
  await page.getByTestId('quick-add-input').fill(title);
  await page.getByTestId('quick-add-input').press('Enter');
  await expect(toastEl(page)).toContainText('업무를 등록했어요 · 운영 사업체 B');
  await toastEl(page).getByRole('button', { name: '구분 바꾸기' }).click();
  await expect(page.getByTestId('task-editor')).toBeVisible();
  await page.getByTestId('owner-picker').getByRole('radio', { name: /운영 사업체 C/ }).click();
  await page.getByTestId('task-save').click();
  await expect(page.getByTestId('task-editor')).toBeHidden();
  await page.goto('/tasks');
  await expect(page.getByTestId('task-row').filter({ hasText: title })).toHaveCount(1);
  await expect(page.getByTestId('task-row').filter({ hasText: title })).toContainText('운영 사업체 C');
  // 고른 구분은 다음 입력에도 유지(새로고침하면 개인으로)
  await page.goto('/');
  await expect(page.getByTestId('quick-add-owner')).toContainText('개인');
});

test('사업체 상세에서 업무를 추가하면(PC 상단 버튼 포함) 그 사업체가 기본 선택', async ({ page }, info) => {
  await enterDemo(page, '/businesses', { experience: 'basic' });
  await page.getByTestId('biz-row').filter({ hasText: '운영 사업체 C' }).locator('a').first().click();
  await expect(page.getByTestId('business-detail')).toBeVisible();
  if (isMobileProject(info)) await page.getByTestId('biz-next-add').click();
  else await page.getByTestId('header-add-task').click();
  await expect(page.getByTestId('owner-picker').getByRole('radio', { checked: true })).toContainText('운영 사업체 C');
});

test('신설법인 2곳은 이름 아래 법인명 미정, 기존 3곳은 표시 없음', async ({ page }) => {
  await enterDemo(page, '/businesses', { experience: 'basic' });
  await expect(page.getByTestId('biz-row').filter({ hasText: 'AX 신설법인' }).getByTestId('corp-name-pending')).toBeVisible();
  await expect(page.getByTestId('biz-row').filter({ hasText: '화장품 신설법인' }).getByTestId('corp-name-pending')).toBeVisible();
  await expect(page.getByTestId('biz-row').filter({ hasText: '운영 사업체 A' }).getByTestId('corp-name-pending')).toHaveCount(0);
  // 이름을 정하면 사라진다
  await page.getByTestId('biz-row').filter({ hasText: 'AX 신설법인' }).locator('a').first().click();
  await expect(page.getByTestId('business-detail').getByTestId('corp-name-pending')).toBeVisible();
  await page.getByTestId('biz-edit').click();
  await page.getByTestId('biz-name').fill('시험법인 일');
  await page.getByTestId('biz-save').click();
  await expect(page.getByTestId('biz-title')).toHaveText('시험법인 일');
  await expect(page.getByTestId('business-detail').getByTestId('corp-name-pending')).toHaveCount(0);
  await page.reload();
  await expect(page.getByTestId('biz-title')).toHaveText('시험법인 일');
});

test('등록 안내의 구분 바꾸기는 쓰고 있던 업무 시트를 다른 업무로 바꾸지 않는다(앞 업무를 덮어쓰지 않음) · 안내 버튼 44px', async ({ page }) => {
  await enterDemo(page, '/', { experience: 'basic' });
  const a = `첫 업무 ${Date.now()}`;
  await page.getByTestId('quick-add-input').fill(a);
  await page.getByTestId('quick-add-input').press('Enter');
  await expect(toastEl(page)).toContainText('업무를 등록했어요');
  const action = page.getByTestId('toast-action').first();
  expect((await action.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  const b = `둘째 업무 ${Date.now()}`;
  await page.getByTestId('quick-add-input').fill(b);
  await page.getByTestId('quick-add').getByRole('button', { name: '자세히' }).click();
  await expect(page.getByTestId('task-title')).toHaveValue(b);
  await action.click(); // 시트 위에 떠 있는 안내를 누름
  // 쓰던 내용이 그대로이고, 저장하면 둘째 업무가 새로 생긴다
  await expect(page.getByTestId('task-title')).toHaveValue(b);
  await page.getByTestId('task-save').click();
  await expect(page.getByTestId('task-editor')).toHaveCount(0);
  await page.goto('/tasks');
  await expect(page.getByTestId('task-row').filter({ hasText: a })).toHaveCount(1);
  await expect(page.getByTestId('task-row').filter({ hasText: b })).toHaveCount(1);
});

test('휴지통에 있는 사업체를 보고 있을 때 새 업무·메모는 그 사업체에 묶이지 않고 개인으로', async ({ page }, info) => {
  await enterDemo(page, '/businesses');
  await page.getByTestId('biz-row').filter({ hasText: '운영 사업체 B' }).locator('a').first().click();
  await page.getByTestId('biz-edit').click();
  await page.getByTestId('biz-delete').click();
  await expect(page).toHaveURL(/\/businesses$/);

  await page.goto('/tasks');
  await pickInSheet(page, '운영 사업체 B');
  await expect(page).toHaveURL(/biz=/);
  const trashedId = new URL(page.url()).searchParams.get('biz')!;
  await openNewTask(page, info);
  const title = `휴지통 필터 업무 ${Date.now()}`;
  await page.getByTestId('task-title').fill(title);
  await page.getByTestId('task-save').click();
  await expect(page.getByTestId('task-editor')).toHaveCount(0);
  await page.goto('/tasks?biz=personal');
  await expect(page.getByTestId('task-row').filter({ hasText: title })).toHaveCount(1);

  // 메모: 휴지통 사업체를 주소로 가리킨 상태(시트에 '휴지통'으로 보임)에서 바로 쓴 메모
  await page.goto(`/notes?biz=${trashedId}`);
  await page.getByTestId('owner-filter-more').click();
  await expect(page.getByTestId('owner-sheet').getByTestId('owner-option').filter({ hasText: '운영 사업체 B' })).toContainText('휴지통');
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('owner-sheet')).toHaveCount(0);
  const memo = `휴지통 필터 메모 ${Date.now()}`;
  await page.getByTestId('note-quick').locator('textarea').fill(memo);
  await page.getByTestId('note-quick').getByRole('button', { name: '저장' }).click();
  await page.goto('/notes?biz=personal');
  await expect(page.getByTestId('note-list')).toContainText(memo);
});

test('Pure White 테마에서만 칩·검색칸에 옅은 가장자리가 보인다(흰 배경 위 흰 칸 구분)', async ({ page }) => {
  await enterDemo(page, '/tasks');
  const chip = page.getByTestId('owner-filter-self');
  const search = page.locator('#task-search');
  const edge = async () => [await chip.evaluate((el) => getComputedStyle(el).borderTopColor), await search.evaluate((el) => getComputedStyle(el).borderTopColor)];
  expect(await edge()).toEqual(['rgba(0, 0, 0, 0)', 'rgba(0, 0, 0, 0)']);
  const h = (await chip.boundingBox())!.height;
  await page.goto('/settings');
  await page.getByTestId('theme-pure-white').click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'pure-white');
  await page.goto('/tasks');
  expect(await edge()).toEqual(['rgb(217, 220, 225)', 'rgb(217, 220, 225)']);
  expect((await chip.boundingBox())!.height).toBe(h); // 가장자리 때문에 크기가 바뀌지 않음
});
