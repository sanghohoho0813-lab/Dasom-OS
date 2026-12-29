import { expect, test, type Page } from '@playwright/test';
import { enterDemo, noHorizontalOverflow, toastEl } from './helpers';

/** 사업체 화면과 '찾기'를 실제로 써 보며 찾은 것(7차 마무리, D69) */
const openBiz = async (page: Page, name: string) => {
  await page.goto('/businesses');
  await page.getByTestId('biz-row').filter({ hasText: name }).locator('a').first().click();
  await expect(page.getByTestId('business-detail')).toBeVisible();
};

test('긴 단계 이름을 추가해도 화면이 옆으로 밀리지 않음', async ({ page }) => {
  await enterDemo(page, '/businesses');
  await openBiz(page, 'AX 신설법인');
  await page.getByTestId('milestones').getByRole('button', { name: /항목 추가/ }).click();
  await page.locator('#ms-title').fill('4대보험 사업장 성립 신고하기');
  await page.locator('#ms-title').press('Enter');
  await expect(page.getByTestId('milestone').filter({ hasText: '4대보험' })).toBeVisible();
  await noHorizontalOverflow(page);
  await page.reload();
  await expect(page.getByTestId('newcorp-summary')).toBeVisible();
  await noHorizontalOverflow(page);
});

test('긴 메모는 목록에서 두 줄까지만', async ({ page }) => {
  await enterDemo(page, '/notes');
  await page.locator('#note-quick').fill(['긴 회의록', ...Array.from({ length: 60 }, (_, i) => `${i + 1}번째 줄`)].join('\n'));
  await page.getByTestId('note-quick-save').click();
  const card = page.getByTestId('note-row').filter({ hasText: '긴 회의록' });
  await expect(card).toBeVisible();
  expect((await card.boundingBox())!.height).toBeLessThan(200);
});

test('보관: 어디 있는지 알리고, 되돌리면 설립 준비 상태까지 그대로', async ({ page }) => {
  await enterDemo(page, '/businesses');
  await openBiz(page, 'AX 신설법인');
  await page.getByTestId('biz-edit').click();
  await page.getByTestId('biz-status').getByRole('radio', { name: '보관' }).click();
  await page.getByTestId('biz-save').click();
  await expect(toastEl(page)).toContainText("사업체 화면의 '보관됨'에 있어요");
  await toastEl(page).getByRole('button', { name: '되돌리기' }).click();
  await page.goto('/businesses');
  await page.getByTestId('biz-filter').getByRole('button', { name: '설립 준비' }).click();
  await expect(page.getByTestId('biz-row').filter({ hasText: 'AX 신설법인' })).toBeVisible();
});

test('순서 변경: 사이에 보관한 사업체가 있어도 한 번에 한 칸씩 움직임', async ({ page }) => {
  await enterDemo(page, '/businesses');
  await openBiz(page, '운영 사업체 B');
  await page.getByTestId('biz-edit').click();
  await page.getByTestId('biz-status').getByRole('radio', { name: '보관' }).click();
  await page.getByTestId('biz-save').click();
  await expect(toastEl(page)).toContainText('보관했어요');
  await page.goto('/businesses');
  await page.getByTestId('biz-reorder').click();
  await page.getByRole('button', { name: '운영 사업체 A 아래로' }).click();
  await expect(page.getByTestId('biz-row').nth(0)).toContainText('운영 사업체 C');
  await expect(page.getByTestId('biz-row').nth(1)).toContainText('운영 사업체 A');
  // 일부만 보는 동안에는 순서 단추를 감춘다
  await page.getByTestId('biz-filter').getByRole('button', { name: '운영 중' }).click();
  await expect(page.getByRole('button', { name: /아래로$/ })).toHaveCount(0);
});

test('전화 버튼은 첫 번째 번호로만 겁니다: 내선·두 번째 번호를 이어 붙이지 않음', async ({ page }) => {
  await enterDemo(page, '/businesses');
  await openBiz(page, '운영 사업체 A');
  const box = page.getByTestId('contacts');
  const add = async (name: string, phone: string) => {
    await box.getByRole('button', { name: /연락처 추가/ }).click();
    await box.getByLabel('이름').fill(name);
    await box.getByLabel('전화', { exact: true }).fill(phone);
    await box.locator('button[type=submit]').click();
    await expect(box.getByText(phone)).toBeVisible();
  };
  await add('가', '02-000-0000 (내선 12)');
  await add('나', '02-0000-1111 / 010-0000-2222');
  await add('다', '+82 10-0000-3333');
  await add('라', '문의는 메일로');
  await expect(page.getByRole('link', { name: '가에게 전화' })).toHaveAttribute('href', 'tel:020000000');
  await expect(page.getByRole('link', { name: '나에게 전화' })).toHaveAttribute('href', 'tel:0200001111');
  await expect(page.getByRole('link', { name: '다에게 전화' })).toHaveAttribute('href', 'tel:+821000003333');
  await expect(page.getByRole('link', { name: '라에게 전화' })).toHaveCount(0);
});

test('기본 정보의 수정을 누르면 기본 정보 칸이 바로 보임', async ({ page }) => {
  await enterDemo(page, '/businesses');
  await openBiz(page, '운영 사업체 A');
  await page.getByTestId('basic-info').getByRole('button', { name: '수정' }).click();
  await expect(page.locator('#biz-info-reg_no')).toBeInViewport({ ratio: 1 });
  await expect(page.locator('#biz-info-reg_no')).toBeFocused();
  await page.getByTestId('overlay-close').click();
  // 사업체 이름 옆 연필은 전처럼 이름부터
  await page.getByTestId('biz-edit').click();
  await expect(page.getByTestId('biz-name')).toBeFocused();
});

test('검색: 고른 구분에만 없으면 없다고 하지 않고 전체에서 보여 줌(업무·메모)', async ({ page }) => {
  await enterDemo(page, '/notes?biz=personal');
  await page.locator('#note-search').fill('OEM');
  await expect(page.locator('main')).toContainText('다른 구분에 1건 있어요');
  await page.getByTestId('search-elsewhere').click();
  await expect(page.getByTestId('note-row')).toHaveCount(1);
  await page.goto('/tasks?biz=common');
  await page.getByTestId('task-search').fill('OEM 미팅');
  await expect(page.locator('main')).toContainText('다른 구분에 1건 있어요');
  await page.getByTestId('search-elsewhere').click();
  await expect(page.getByTestId('task-row')).toHaveCount(1);
  await expect(page).not.toHaveURL(/biz=/);
  // 어디에도 없으면 그대로 없다고 한다
  await page.getByTestId('task-search').fill('없는 업무 이름');
  await expect(page.locator('main')).toContainText('검색 결과가 없어요');
});

test('휴지통 사업체의 연락처를 복구하면 왜 안 보이는지 알리고, 업무 구분에는 그 사업체가 그대로 보임', async ({ page }) => {
  await enterDemo(page, '/businesses');
  await openBiz(page, '운영 사업체 A');
  const box = page.getByTestId('contacts');
  await box.getByRole('button', { name: /연락처 추가/ }).click();
  await box.getByLabel('이름').fill('담당자 가');
  await box.locator('button[type=submit]').click();
  await box.getByRole('button', { name: /담당자 가/ }).click();
  await box.getByRole('button', { name: '연락처 삭제' }).click();
  await expect(toastEl(page)).toContainText('연락처를 삭제했어요');
  await page.getByTestId('biz-edit').click();
  await page.getByTestId('biz-delete').click();
  await expect(page).toHaveURL(/\/businesses$/);
  await page.goto('/settings/trash');
  await page.getByTestId('trash-item').filter({ hasText: '담당자 가' }).getByTestId('trash-restore').click();
  await expect(toastEl(page)).toContainText('사업체도 복구해야 보여요');
  await page.goto('/tasks');
  await page.getByTestId('task-row').filter({ hasText: '현장 진행 상황 업데이트' }).getByTestId('task-open').click();
  await expect(page.getByTestId('owner-picker').locator('[aria-checked=true]')).toHaveText(/운영 사업체 A · 휴지통/);
});

test('링크 주소에 설명을 함께 붙여 넣으면 엉뚱한 주소로 저장하지 않고 알림', async ({ page }) => {
  await enterDemo(page, '/businesses');
  await openBiz(page, '운영 사업체 A');
  const box = page.getByTestId('links');
  await box.getByRole('button', { name: /링크 추가/ }).click();
  await box.getByLabel('링크 이름').fill('예시 사이트');
  await box.getByLabel('링크 주소').fill('www.example.com 예시');
  await box.locator('button[type=submit]').click();
  await expect(toastEl(page)).toContainText('링크 주소를 확인해 주세요');
  await box.getByLabel('링크 주소').fill('www.example.com');
  await box.locator('button[type=submit]').click();
  await expect(box.getByTestId('link-item').filter({ hasText: '예시 사이트' })).toHaveAttribute('href', 'https://www.example.com/');
});
