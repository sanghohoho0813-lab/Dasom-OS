import { expect, test, type BrowserContext, type Page, type Request } from '@playwright/test';
import { LIVE } from './env';

/**
 * 연결이 불안할 때(7차, D59·D60): 끊겨도 로그인 화면으로 튕기지 않고, 다시 눌러도 두 번 저장되지 않으며,
 * 로그인이 풀려도 쓰던 내용을 이어 쓸 수 있다. 실제 서버(로컬 Supabase)에 요청을 보내고 응답만 가로막아 확인한다.
 */
const badge = (p: Page) => p.locator('[data-testid=mode-badge]:visible').first();
const toastWith = (p: Page, text: string | RegExp) => p.getByTestId('toast').filter({ hasText: text });
const rowOf = (p: Page, text: string) => p.getByTestId('task-row').filter({ hasText: text });
const comeBack = (p: Page) => p.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));

async function login(page: Page, path = '/tasks') {
  await page.goto('/login');
  await page.getByTestId('login-email').fill(LIVE.email);
  await page.getByTestId('login-password').fill(LIVE.password);
  await page.getByTestId('login-submit').click();
  await expect(page.locator('main#main')).toBeVisible();
  await expect(badge(page)).toHaveAttribute('title', /서버에 저장/);
  await page.goto(path);
  await expect(badge(page)).toBeVisible();
}

/** 요청은 서버에 도착하지만 응답이 사라진다(앞의 n번) */
async function loseResponses(page: Page, method: 'POST' | 'PATCH', n: number) {
  const sent: Request[] = [];
  await page.route('**/rest/v1/tasks*', async (r) => {
    if (r.request().method() !== method) return r.continue();
    sent.push(r.request());
    if (sent.length > n) return r.continue();
    await r.fetch();
    return r.abort('connectionreset');
  });
  return sent;
}

const online = (c: BrowserContext, on: boolean) => c.setOffline(!on);

test('잠깐 끊겨도 로그인 화면으로 가지 않고 쓰던 업무가 그대로, 상단에 연결 안 됨 표시 후 자동 복귀', async ({ page, context }) => {
  await login(page);
  await page.getByTestId('fab').click();
  await page.getByTestId('task-title').fill('지하철에서 쓰는 업무');
  // 끊긴 뒤에는 글꼴을 새로 받을 수 없으므로 안내 글자를 미리 받아 둔다(받기 전에는 일부 글자만 다른 글꼴로 보였다)
  const fontReady = () => document.fonts.check('16px "Noto Sans KR Variable"', '연결 안 됨 인터넷 연결이 불안정해 저장하지 못했어요. 잠시 뒤 다시 시도해 주세요.');
  await expect.poll(() => page.evaluate(fontReady)).toBe(true);
  await online(context, false);
  await comeBack(page);
  await expect(page.locator('[data-testid=mode-badge][data-offline]').first()).toBeAttached({ timeout: 15_000 });
  expect(page.url()).toContain('/tasks');
  await expect(page.locator('[data-testid=mode-badge][data-offline]').first()).toContainText('연결 안 됨');
  await expect(page.getByTestId('task-title')).toHaveValue('지하철에서 쓰는 업무');

  // 끊긴 채 저장하면 이유를 알리고 내용은 그대로
  await page.getByTestId('task-save').click();
  await expect(toastWith(page, '인터넷 연결이 불안정해 저장하지 못했어요')).toBeVisible({ timeout: 15_000 });
  await expect(page.getByTestId('task-title')).toHaveValue('지하철에서 쓰는 업무');

  await online(context, true);
  await page.getByTestId('task-save').click();
  await expect(page.getByTestId('task-editor')).toBeHidden();
  await expect(badge(page)).not.toHaveAttribute('data-offline');
  await page.reload();
  await expect(rowOf(page, '지하철에서 쓰는 업무')).toHaveCount(1);
});

test('저장은 됐는데 응답이 사라져도 한 건만 남고, 고칠 때도 다른 기기 변경으로 잘못 알리지 않음', async ({ page }) => {
  await login(page);
  let sent = await loseResponses(page, 'POST', 1);
  await page.getByTestId('fab').click();
  await page.getByTestId('task-title').fill('응답이 사라진 등록');
  await page.getByTestId('task-save').click();
  await expect(page.getByTestId('task-editor')).toBeHidden();
  expect(sent.length).toBe(2); // 스스로 한 번 더 보냈다
  await page.unroute('**/rest/v1/tasks*');
  await page.reload();
  await expect(rowOf(page, '응답이 사라진 등록')).toHaveCount(1);

  sent = await loseResponses(page, 'PATCH', 1);
  await rowOf(page, '응답이 사라진 등록').getByTestId('task-open').click();
  await page.getByTestId('task-title').fill('응답이 사라진 등록 고침');
  await page.getByTestId('task-save').click();
  await expect(page.getByTestId('task-editor')).toBeHidden();
  await expect(toastWith(page, '먼저 바뀌었어요')).toHaveCount(0);
  await page.unroute('**/rest/v1/tasks*');
  await page.reload();
  await expect(rowOf(page, '응답이 사라진 등록 고침')).toHaveCount(1);
});

test('여러 번 실패한 뒤 내용을 고쳐 다시 눌러도 한 건(고친 내용으로)', async ({ page }) => {
  await login(page);
  await loseResponses(page, 'POST', 3);
  await page.getByTestId('fab').click();
  await page.getByTestId('task-title').fill('세 번 실패');
  await page.getByTestId('task-save').click();
  await expect(toastWith(page, '저장하지 못했어요')).toBeVisible({ timeout: 15_000 });
  await page.getByTestId('task-title').fill('세 번 실패 뒤 고쳐 저장');
  await page.getByTestId('task-save').click();
  await expect(page.getByTestId('task-editor')).toBeHidden();
  await page.unroute('**/rest/v1/tasks*');
  await page.reload();
  await expect(rowOf(page, '세 번 실패')).toHaveCount(1);
  await expect(rowOf(page, '세 번 실패 뒤 고쳐 저장')).toHaveCount(1);
});

test('서버가 응답하지 않아도 저장 버튼이 끝없이 잠기지 않음', async ({ page }) => {
  await login(page);
  await page.route('**/rest/v1/tasks*', (r) => (r.request().method() === 'POST' ? undefined : r.continue()));
  await page.getByTestId('fab').click();
  await page.getByTestId('task-title').fill('응답 없는 저장');
  const save = page.getByTestId('task-save');
  await save.click();
  await expect(save).toContainText('저장 중');
  await expect(save).toBeEnabled({ timeout: 26_000 });
  await expect(toastWith(page, '저장하지 못했어요')).toBeVisible();
  await expect(page.getByTestId('task-title')).toHaveValue('응답 없는 저장');
});

test('저장이 늦어지는 동안 시트를 닫으면: 성공하면 조용히 끝나고, 실패하면 이어 쓰기를 안내', async ({ page }) => {
  await login(page);
  let hold = 1500;
  let ok = true;
  await page.route('**/rest/v1/tasks*', async (r) => {
    if (r.request().method() !== 'POST') return r.continue();
    await new Promise((x) => setTimeout(x, hold));
    return ok ? r.continue() : r.abort('internetdisconnected');
  });
  const start = async (title: string) => {
    await page.getByTestId('fab').click();
    await page.getByTestId('task-title').fill(title);
    await page.getByTestId('task-save').click();
    await page.mouse.click(5, 5);
    await expect(page.getByTestId('task-editor')).toHaveCount(0);
  };
  await start('닫은 뒤 저장 성공');
  await expect(toastWith(page, '업무를 등록했어요')).toBeVisible();
  await expect(toastWith(page, '저장하지 않고 닫았어요')).toHaveCount(0);
  expect(await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('dasom:draft:')))).toEqual([]);

  hold = 0;
  ok = false;
  await start('닫은 뒤 저장 실패');
  const t = toastWith(page, '저장하지 않고 닫았어요');
  await expect(t).toBeVisible({ timeout: 15_000 });
  ok = true;
  await t.getByTestId('toast-action').click();
  await expect(page.getByTestId('task-title')).toHaveValue('닫은 뒤 저장 실패');
  await page.getByTestId('task-save').click();
  await expect(page.getByTestId('task-editor')).toBeHidden();
  await page.reload();
  await expect(rowOf(page, '닫은 뒤 저장 실패')).toHaveCount(1);
});

test('쓰는 도중 로그인이 풀리면: 다시 로그인한 뒤 보던 화면에서 이어 쓰기, 로그아웃하면 보관본도 지움', async ({ page, context }) => {
  await login(page, '/notes');
  await page.getByTestId('fab-note').click();
  await page.getByTestId('note-body').fill('로그인이 풀리기 전에 길게 적은 메모');
  await context.clearCookies();
  await page.getByTestId('note-save').click();
  await expect(page).toHaveURL(/\/login\?error=expired&next=%2Fnotes/);
  await expect(page.getByTestId('login-error')).toContainText('이어서 쓸 수 있어요');
  await page.getByTestId('login-email').fill(LIVE.email);
  await page.getByTestId('login-password').fill(LIVE.password);
  await page.getByTestId('login-submit').click();
  await expect(page).toHaveURL(/\/notes$/);
  await toastWith(page, '저장하지 못한 내용이 남아 있어요').getByTestId('toast-action').click();
  await expect(page.getByTestId('note-body')).toHaveValue('로그인이 풀리기 전에 길게 적은 메모');
  await page.getByTestId('note-save').click();
  await expect(page.getByTestId('note-editor')).toBeHidden();
  await page.reload();
  await expect(page.getByTestId('note-row').filter({ hasText: '로그인이 풀리기 전에' })).toHaveCount(1);

  // 로그아웃: 이 기기에 실제 기록의 보관본을 남기지 않는다
  await page.getByTestId('note-quick-input').fill('저장하지 않은 빠른 메모');
  await page.goto('/settings');
  await page.getByTestId('sign-out').click();
  await expect(page).toHaveURL(/\/login/);
  expect(await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('dasom:draft:live')))).toEqual([]);
});

test('저장하는 동안은 입력을 잠가, 뒤에 덧붙인 글이 조용히 사라지지 않음', async ({ page }) => {
  await login(page);
  let ok = false;
  await page.route('**/rest/v1/tasks*', async (r) => {
    if (r.request().method() !== 'POST') return r.continue();
    await new Promise((x) => setTimeout(x, 800));
    return ok ? r.continue() : r.fulfill({ status: 400, json: { code: 'XX000', message: 'x' } });
  });
  await page.getByTestId('fab').click();
  const title = page.getByTestId('task-title');
  await title.fill('잠금 확인');
  await title.press('Enter');
  await page.keyboard.type(' 뒤에 덧붙임');
  await expect(toastWith(page, '저장하지 못했어요')).toBeVisible();
  await expect(title).toHaveValue('잠금 확인');
  await expect(title).toBeFocused(); // 쓰던 자리로 돌아온다
  await page.keyboard.type(' 이어서');
  await expect(title).toHaveValue('잠금 확인 이어서');
  ok = true;
  await page.getByTestId('task-save').click();
  await expect(page.getByTestId('task-editor')).toBeHidden();
  await page.reload();
  await expect(rowOf(page, '잠금 확인 이어서')).toHaveCount(1);
});

test('빠른 메모를 저장하는 중에 다른 화면으로 가도 메모는 한 건, 입력칸에 다시 채워지지 않음', async ({ page }) => {
  await login(page, '/notes');
  await page.route('**/rest/v1/notes*', async (r) => {
    if (r.request().method() === 'POST') await new Promise((x) => setTimeout(x, 900));
    return r.continue();
  });
  const input = page.getByTestId('note-quick-input');
  await input.fill('저장 중에 화면을 옮긴 메모');
  await page.getByTestId('note-quick-save').click();
  await page.locator('a[href="/tasks"]:visible').first().click();
  await expect(toastWith(page, '메모를 저장했어요')).toBeVisible();
  await page.goto('/notes');
  await expect(page.getByTestId('note-row').filter({ hasText: '저장 중에 화면을 옮긴 메모' })).toHaveCount(1);
  await expect(input).toHaveValue('');
});

test('반복 업무를 완료할 때 응답이 사라져도 다음 회차가 남음', async ({ page }) => {
  await login(page);
  await page.getByTestId('fab').click();
  await page.getByTestId('task-title').fill('매주 반복 확인');
  await page.getByTestId('task-more').click();
  await page.getByTestId('task-recurrence').getByRole('radio', { name: '매주' }).click();
  await page.getByTestId('task-save').click();
  await expect(page.getByTestId('task-editor')).toBeHidden();
  await loseResponses(page, 'PATCH', 3);
  await rowOf(page, '매주 반복 확인').getByTestId('task-check').click();
  await expect(toastWith(page, '저장하지 못했어요')).toBeVisible({ timeout: 15_000 });
  await page.unroute('**/rest/v1/tasks*');
  await page.reload();
  // 완료한 것은 완료 목록으로, 다음 회차는 할 일에 한 건
  await expect(rowOf(page, '매주 반복 확인').and(page.locator('[data-status=todo]'))).toHaveCount(1);
});

test('빠른 추가가 저장되지 않으면 글을 돌려주고, 로그인이 풀렸으면 다시 로그인한 뒤 이어 쓰기', async ({ page, context }) => {
  await login(page, '/');
  const input = page.getByTestId('quick-add-input');
  await online(context, false);
  await input.fill('끊긴 채 적은 할 일');
  await input.press('Enter');
  await expect(input).toHaveValue(''); // 바로 비워 다음 일을 적을 수 있다
  await expect(toastWith(page, '저장하지 못했어요')).toBeVisible({ timeout: 15_000 });
  await expect(input).toHaveValue('끊긴 채 적은 할 일');
  await online(context, true);
  await input.press('Enter');
  await expect(toastWith(page, '업무를 등록했어요')).toBeVisible();

  await input.fill('로그인이 풀린 채 적은 할 일');
  await context.clearCookies();
  await input.press('Enter');
  await expect(page).toHaveURL(/\/login\?error=expired/);
  await page.getByTestId('login-email').fill(LIVE.email);
  await page.getByTestId('login-password').fill(LIVE.password);
  await page.getByTestId('login-submit').click();
  await toastWith(page, '저장하지 못한 내용이 남아 있어요').getByTestId('toast-action').click();
  await expect(page.getByTestId('task-title')).toHaveValue('로그인이 풀린 채 적은 할 일');
  await page.getByTestId('task-save').click();
  await expect(page.getByTestId('task-editor')).toBeHidden();
  await page.goto('/tasks');
  await expect(rowOf(page, '끊긴 채 적은 할 일')).toHaveCount(1);
  await expect(rowOf(page, '로그인이 풀린 채 적은 할 일')).toHaveCount(1);
});
