import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import { enterDemo, toastEl } from './helpers';

/**
 * 3차 고도화: 백업 파일로 복원 (DEMO 전용, D38/D39)
 * 내려받은 전체 백업을 그대로 다시 가져와 '되돌리기'까지 되는지, 잘못된 파일은 아무것도 바꾸지 않는지 확인한다.
 */

async function exportBackup(page: Page): Promise<string> {
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByTestId('export-json').click()]);
  const path = await dl.path();
  return readFile(path, 'utf8');
}

async function addTask(page: Page, title: string) {
  await page.goto('/');
  await page.getByTestId('quick-add-input').fill(title);
  await page.getByTestId('quick-add-input').press('Enter');
  await expect(toastEl(page)).toContainText('업무를 등록했어요');
}

const pick = (page: Page, text: string, name = 'dasom-os-backup.json') =>
  page.getByTestId('import-file').setInputFiles({ name, mimeType: 'application/json', buffer: Buffer.from(text, 'utf8') });

test('백업 → 업무 추가 → 백업 파일로 복원: 미리보기 확인 후 바꾸면 추가한 업무가 사라지고, 새로고침해도 유지', async ({ page }) => {
  await enterDemo(page, '/settings', { experience: 'basic' });
  await expect(page.getByTestId('last-backup')).toContainText('아직');
  const file = await exportBackup(page);
  await expect(page.getByTestId('last-backup')).toContainText('마지막 백업');

  const mine = `복원 전 업무 ${Date.now()}`;
  await addTask(page, mine);

  await page.goto('/settings');
  await expect(page.getByTestId('last-backup')).toContainText('마지막 백업'); // 새로고침 뒤에도 남음
  await pick(page, file);
  await expect(page.getByTestId('import-preview')).toBeVisible();
  await expect(page.getByTestId('import-summary')).toHaveText('사업체 5곳 · 업무 0건 · 일정 0건 · 메모 0건');
  await expect(page.getByTestId('import-skipped')).toHaveCount(0);
  await expect(page.getByTestId('import-preview')).toContainText('기본 체험');

  // 취소하면 아무것도 바뀌지 않음
  await page.getByTestId('import-cancel').click();
  await expect(page.getByTestId('import-preview')).toHaveCount(0);
  await page.goto('/tasks');
  await expect(page.getByTestId('task-row').filter({ hasText: mine })).toBeVisible();

  await page.goto('/settings');
  await pick(page, file);
  await page.getByTestId('import-apply').click();
  await expect(toastEl(page)).toContainText('백업 파일 내용으로 바꿨어요');
  await expect(page.getByTestId('import-preview')).toHaveCount(0);
  await page.goto('/tasks');
  await expect(page.getByTestId('task-row').filter({ hasText: mine })).toHaveCount(0);
  await page.reload();
  await expect(page.locator('main#main')).toBeVisible();
  await expect(page.getByTestId('task-row').filter({ hasText: mine })).toHaveCount(0);
});

test('복원 직후 되돌리기 → 가져오기 전 기록(추가한 업무)이 돌아옴', async ({ page }) => {
  await enterDemo(page, '/settings', { experience: 'basic' });
  const file = await exportBackup(page);
  const mine = `되돌릴 복원 ${Date.now()}`;
  await addTask(page, mine);
  await page.goto('/settings');
  await pick(page, file);
  await page.getByTestId('import-apply').click();
  await toastEl(page).getByRole('button', { name: '되돌리기' }).click();
  await expect(toastEl(page)).toContainText('가져오기 전으로 되돌렸어요');
  await page.goto('/tasks');
  await expect(page.getByTestId('task-row').filter({ hasText: mine })).toBeVisible();
});

test('잘못된 파일은 안내만 하고 아무것도 바꾸지 않음', async ({ page }) => {
  await enterDemo(page, '/settings', { experience: 'basic' });
  const mine = `그대로 남을 업무 ${Date.now()}`;
  await addTask(page, mine);
  await page.goto('/settings');

  await pick(page, '이건 JSON이 아니에요', 'note.json');
  await expect(page.getByTestId('import-error')).toContainText('DASOM OS 백업 파일이 아니');
  await expect(page.getByTestId('import-preview')).toHaveCount(0);

  await pick(page, JSON.stringify({ app: 'Other App', data: [] }), 'other.json');
  await expect(page.getByTestId('import-error')).toBeVisible();

  await pick(page, JSON.stringify({ app: 'DASOM OS', format: 99, businesses: [] }), 'future.json');
  await expect(page.getByTestId('import-error')).toContainText('더 새 버전');
  await expect(page.getByTestId('import-apply')).toHaveCount(0);

  await page.goto('/tasks');
  await expect(page.getByTestId('task-row').filter({ hasText: mine })).toBeVisible();
});

test('조작된 백업: 위험한 주소·형식이 틀린 항목은 빼고 가져오고, 화면에 javascript: 링크가 생기지 않음', async ({ page }) => {
  await enterDemo(page, '/settings', { experience: 'basic' });
  const backup = JSON.parse(await exportBackup(page));
  const biz = backup.businesses[0];
  biz.external_ax_url = 'javascript:alert(1)';
  backup.links = [
    { id: 'evil-link', business_id: biz.id, title: '나쁜 링크', url: 'javascript:alert(document.cookie)', kind: 'other', sort_order: 0 },
    { id: 'ok-link', business_id: biz.id, title: '정상 링크', url: 'https://example.com/guide', kind: 'other', sort_order: 1 },
  ];
  backup.tasks = [
    { id: 'bad id!', title: '아이디가 틀린 업무', status: 'todo' },
    { id: 'orphan-task', business_id: 'no-such-biz', title: '주인 없는 업무', status: 'todo', priority: 'urgent', owner_id: 'someone-else' },
  ];
  await pick(page, JSON.stringify(backup), 'edited.json');
  await expect(page.getByTestId('import-preview')).toBeVisible();
  await expect(page.getByTestId('import-summary')).toContainText('업무 1건');
  await expect(page.getByTestId('import-skipped')).toContainText('2개');
  await page.getByTestId('import-apply').click();
  await expect(toastEl(page)).toContainText('백업 파일 내용으로 바꿨어요');

  await page.goto(`/businesses/${biz.id}`);
  await expect(page.getByTestId('links')).toBeVisible();
  await expect(page.getByTestId('link-item').filter({ hasText: '정상 링크' })).toBeVisible();
  await expect(page.getByTestId('link-item').filter({ hasText: '나쁜 링크' })).toHaveCount(0);
  await expect(page.locator('a[href^="javascript" i]')).toHaveCount(0);
  await expect(page.getByTestId('biz-ax')).toHaveCount(0);

  // 없는 사업체를 가리키던 업무는 '개인'으로
  await page.goto('/tasks');
  await expect(page.getByTestId('task-row').filter({ hasText: '주인 없는 업무' })).toContainText('개인');
  await expect(page.getByTestId('task-row').filter({ hasText: '아이디가 틀린 업무' })).toHaveCount(0);
});
