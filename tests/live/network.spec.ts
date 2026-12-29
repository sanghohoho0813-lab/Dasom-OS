import { expect, test, type APIRequestContext, type Browser, type BrowserContext, type Page, type Request, type Route } from '@playwright/test';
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
async function loseResponses(page: Page, method: 'POST' | 'PATCH', n: number, table = 'tasks') {
  const sent: Request[] = [];
  await page.route(`**/rest/v1/${table}*`, async (r) => {
    if (r.request().method() !== method) return r.continue();
    sent.push(r.request());
    if (sent.length > n) return r.continue();
    await r.fetch();
    return r.abort('connectionreset');
  });
  return sent;
}

/** 등록 요청이 잠시 뒤 서버에 닿지 못하고 실패한다. 돌려준 함수를 부르면 다시 된다 */
async function failInserts(page: Page, after = 0) {
  let down = true;
  await page.route('**/rest/v1/tasks*', async (r) => {
    if (r.request().method() !== 'POST' || !down) return r.continue();
    await new Promise((x) => setTimeout(x, after));
    return r.abort('connectionreset');
  });
  return () => {
    down = false;
  };
}

/** 같은 계정의 다른 기기 */
async function otherDevice(browser: Browser, path: string) {
  const c = await browser.newContext({ viewport: { width: 1280, height: 860 } });
  const p = await c.newPage();
  await login(p, path);
  return p;
}

/** 화면을 거치지 않고 시험 사업체를 하나 만든다 */
async function makeBusiness(request: APIRequestContext, name: string): Promise<string> {
  expect(LIVE.anonKey, 'LIVE_ANON_KEY가 필요합니다(supabase status 의 anon key)').not.toBe('');
  const auth = await request.post(`${LIVE.apiUrl}/auth/v1/token?grant_type=password`, { headers: { apikey: LIVE.anonKey }, data: { email: LIVE.email, password: LIVE.password } });
  const { access_token } = await auth.json();
  const res = await request.post(`${LIVE.apiUrl}/rest/v1/businesses`, {
    headers: { apikey: LIVE.anonKey, Authorization: `Bearer ${access_token}`, Prefer: 'return=representation' },
    data: { name, kind: 'existing' },
  });
  return (await res.json())[0].id;
}

// 사업체가 하나도 없으면 홈 대신 첫 사용 화면이 나온다. 어느 검사부터 돌려도 같게 하나 만들어 둔다
test.beforeAll(async ({ request }) => void (await makeBusiness(request, '시험 기본 사업체')));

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

test('빠른 추가가 저장되지 않으면 남겨 두었다가 한 번에 다시 저장, 로그인이 풀렸으면 다시 로그인한 뒤 한 번에 다시 저장', async ({ page, context }) => {
  await login(page, '/');
  const input = page.getByTestId('quick-add-input');
  await expect(input).toBeVisible(); // 첫 불러오기가 끝난 뒤에 끊는다
  await online(context, false);
  await input.fill('끊긴 채 적은 할 일');
  await input.press('Enter');
  await expect(input).toHaveValue(''); // 바로 비워 다음 일을 적을 수 있다
  const failed = toastWith(page, '저장하지 못했어요 · 끊긴 채 적은');
  await expect(failed).toBeVisible({ timeout: 15_000 });
  await expect(page.getByTestId('toast')).toHaveCount(1); // 같은 뜻의 안내를 두 개 띄우지 않는다
  await online(context, true);
  await failed.getByTestId('toast-action').click();
  await expect(toastWith(page, '업무를 등록했어요')).toBeVisible();

  await input.fill('로그인이 풀린 채 적은 할 일');
  await context.clearCookies();
  await input.press('Enter');
  await expect(page).toHaveURL(/\/login\?error=expired/);
  await page.getByTestId('login-email').fill(LIVE.email);
  await page.getByTestId('login-password').fill(LIVE.password);
  await page.getByTestId('login-submit').click();
  await toastWith(page, '저장하지 못했어요 · 로그인이 풀린').getByTestId('toast-action').click();
  await expect(toastWith(page, '업무를 등록했어요')).toBeVisible();
  await page.goto('/tasks');
  await expect(rowOf(page, '끊긴 채 적은 할 일')).toHaveCount(1);
  await expect(rowOf(page, '로그인이 풀린 채 적은 할 일')).toHaveCount(1);
});

test('빠른 메모: 저장됐는데 응답이 사라졌으면 다음 메모가 앞의 메모를 덮어쓰지 않음', async ({ page }) => {
  await login(page, '/notes');
  await loseResponses(page, 'POST', 3, 'notes');
  const input = page.getByTestId('note-quick-input');
  await input.fill('응답이 사라진 첫 메모');
  await page.getByTestId('note-quick-save').click();
  await expect(toastWith(page, '저장하지 못했어요')).toBeVisible({ timeout: 15_000 });
  await comeBack(page);
  // 서버에 들어가 있었음을 알게 되면 입력칸을 비우고 알린다
  await expect(toastWith(page, '메모를 저장했어요')).toBeVisible();
  await expect(input).toHaveValue('');
  await input.fill('그다음 적은 둘째 메모');
  await page.getByTestId('note-quick-save').click();
  await expect(input).toHaveValue('');
  await page.reload();
  for (const t of ['응답이 사라진 첫 메모', '그다음 적은 둘째 메모']) await expect(page.getByTestId('note-row').filter({ hasText: t })).toHaveCount(1);
});

test('빠른 추가 다섯 건이 끊겨도 하나도 잃지 않고, 다시 열어 한 번에 다시 저장', async ({ page }) => {
  await login(page, '/');
  const restore = await failInserts(page, 700);
  const input = page.getByTestId('quick-add-input');
  for (let i = 1; i <= 5; i++) {
    await input.fill(`연달아 적은 일 ${i}`);
    await input.press('Enter');
  }
  await expect(toastWith(page, '업무 5건을 저장하지 못했어요')).toBeVisible({ timeout: 20_000 });
  await expect(input).toHaveValue('');
  await page.reload();
  const all = toastWith(page, '업무 5건을 저장하지 못했어요');
  await expect(all).toBeVisible();
  restore();
  await all.getByTestId('toast-action').click();
  await expect(toastWith(page, '업무 5건을 등록했어요')).toBeVisible();
  await page.goto('/tasks');
  for (let i = 1; i <= 5; i++) await expect(rowOf(page, `연달아 적은 일 ${i}`)).toHaveCount(1);
  await expect(page.getByTestId('toast')).toHaveCount(0);
});

test('저장하지 못한 빠른 추가를 새 업무 시트에서 이어 써도 한 건, 남은 안내 없음', async ({ page }) => {
  await login(page, '/');
  await loseResponses(page, 'POST', 3);
  const input = page.getByTestId('quick-add-input');
  await input.fill('시트에서 이어 쓴 일');
  await input.press('Enter');
  await expect(toastWith(page, '저장하지 못했어요 · 시트에서 이어')).toBeVisible({ timeout: 15_000 });
  await page.getByTestId('fab').click();
  await page.getByTestId('draft-resume').click();
  await expect(page.getByTestId('task-title')).toHaveValue('시트에서 이어 쓴 일');
  await page.getByTestId('task-more').click();
  await page.locator('#task-memo').fill('시트에서 더한 메모');
  await page.getByTestId('task-save').click();
  await expect(page.getByTestId('task-editor')).toBeHidden();
  await page.unroute('**/rest/v1/tasks*');
  await page.goto('/tasks');
  await expect(rowOf(page, '시트에서 이어 쓴 일')).toHaveCount(1);
  await expect(page.getByTestId('toast')).toHaveCount(0);
  await rowOf(page, '시트에서 이어 쓴 일').getByTestId('task-open').click();
  await expect(page.locator('#task-memo')).toHaveValue('시트에서 더한 메모');
});

test('방금 추가한 업무를 열어 고치는 사이 등록이 실패하면, 고친 것까지 새 업무로 이어짐', async ({ page, request }) => {
  await login(page, `/businesses/${await makeBusiness(request, '시험 사업체')}?tab=tasks`);
  const restore = await failInserts(page, 700);
  const input = page.getByTestId('biz-quick-add-input');
  await input.fill('등록 전에 고친 일');
  await input.press('Enter');
  await rowOf(page, '등록 전에 고친 일').first().getByTestId('task-open').click();
  await page.locator('#task-memo').fill('곧바로 덧붙인 메모');
  await expect(toastWith(page, '저장하지 못했어요')).toBeVisible({ timeout: 15_000 });
  await expect(page.getByTestId('task-editor')).toContainText('새 업무');
  await expect(page.getByTestId('task-title')).toHaveValue('등록 전에 고친 일');
  await expect(page.locator('#task-memo')).toHaveValue('곧바로 덧붙인 메모');
  await expect(toastWith(page, '휴지통')).toHaveCount(0);
  restore();
  await page.getByTestId('task-save').click();
  await expect(page.getByTestId('task-editor')).toBeHidden();
  await page.goto('/tasks');
  await expect(rowOf(page, '등록 전에 고친 일')).toHaveCount(1);
  await rowOf(page, '등록 전에 고친 일').getByTestId('task-open').click();
  await expect(page.locator('#task-memo')).toHaveValue('곧바로 덧붙인 메모');
});

test('다른 새 업무를 쓰는 중에 이어 쓰기를 눌러도 바꿔 열리고, 쓰던 것도 되살릴 수 있음', async ({ page }) => {
  await login(page);
  const restore = await failInserts(page, 400);
  await page.getByTestId('fab').click();
  await page.getByTestId('task-title').fill('먼저 쓴 일');
  await page.getByTestId('task-save').click();
  await page.mouse.click(5, 5);
  await expect(page.getByTestId('task-editor')).toHaveCount(0);
  await page.getByTestId('fab').click();
  await page.getByTestId('task-title').fill('나중에 쓴 일');
  await toastWith(page, '이어 쓰기').getByTestId('toast-action').click({ timeout: 15_000 });
  await expect(page.getByTestId('task-title')).toHaveValue('먼저 쓴 일');
  await toastWith(page, '이어 쓰기').getByTestId('toast-action').click();
  await expect(page.getByTestId('task-title')).toHaveValue('나중에 쓴 일');
  restore();
  await page.getByTestId('task-save').click();
  await expect(page.getByTestId('task-editor')).toBeHidden();
  await page.getByTestId('fab').click();
  await page.getByTestId('draft-resume').click();
  await expect(page.getByTestId('task-title')).toHaveValue('먼저 쓴 일');
});

test('옛 화면인 다른 기기에서 같은 반복 업무를 완료해도, 먼저 고친 다음 회차를 덮어쓰지 않음', async ({ page, browser }) => {
  await login(page);
  await page.getByTestId('fab').click();
  await page.getByTestId('task-title').fill('두 기기의 반복 업무');
  await page.getByTestId('task-more').click();
  await page.getByTestId('task-recurrence').getByRole('radio', { name: '매주' }).click();
  await page.locator('#task-memo').fill('옛 메모');
  await page.getByTestId('task-save').click();
  await expect(page.getByTestId('task-editor')).toBeHidden();
  const pc = await otherDevice(browser, '/tasks');
  await page.route('**/rest/v1/tasks?select*', (r) => r.abort()); // 휴대폰은 PC의 변경을 아직 받지 못했다
  await rowOf(pc, '두 기기의 반복 업무').getByTestId('task-open').click();
  await pc.locator('#task-memo').fill('PC에서 새로 쓴 메모');
  await pc.getByTestId('task-save').click();
  await expect(pc.getByTestId('task-editor')).toBeHidden();
  await rowOf(pc, '두 기기의 반복 업무').getByTestId('task-check').click();
  await expect(toastWith(pc, '완료')).toBeVisible();
  await page.unroute('**/rest/v1/tasks?select*');
  await rowOf(page, '두 기기의 반복 업무').getByTestId('task-check').click();
  await expect(toastWith(page, '다른 기기에서 먼저 바뀐')).toBeVisible();
  await page.reload();
  const next = rowOf(page, '두 기기의 반복 업무').and(page.locator('[data-status=todo]'));
  await expect(next).toHaveCount(1);
  await next.getByTestId('task-open').click();
  await expect(page.locator('#task-memo')).toHaveValue('PC에서 새로 쓴 메모');
  await pc.context().close();
});

test('첫 화면을 불러오는 동안 추가한 업무가 목록에서 사라지지 않음', async ({ page }) => {
  await login(page);
  await page.setViewportSize({ width: 1280, height: 860 });
  await page.route('**/rest/v1/links*', async (r) => {
    await new Promise((x) => setTimeout(x, 2000));
    return r.continue();
  });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.getByTestId('header-add-task').click();
  await page.getByTestId('task-title').fill('불러오는 중에 적은 일');
  await page.getByTestId('task-save').click();
  await expect(page.getByTestId('task-editor')).toBeHidden();
  await expect(rowOf(page, '불러오는 중에 적은 일')).toHaveCount(1, { timeout: 10_000 });
  await page.waitForTimeout(1500); // 늦게 도착한 옛 목록이 지우지 않는지
  await expect(rowOf(page, '불러오는 중에 적은 일')).toHaveCount(1);
});

test('다른 기기에서 완료했다가 되돌린 반복 업무를 옛 화면에서 완료해도, 다음 회차는 하나', async ({ page, browser }) => {
  await login(page);
  await page.getByTestId('fab').click();
  await page.getByTestId('task-title').fill('되돌린 반복 업무');
  await page.getByTestId('task-more').click();
  await page.getByTestId('task-recurrence').getByRole('radio', { name: '매일' }).click();
  await page.getByTestId('task-save').click();
  await expect(page.getByTestId('task-editor')).toBeHidden();
  const pc = await otherDevice(browser, '/tasks');
  await rowOf(pc, '되돌린 반복 업무').getByTestId('task-check').click();
  await toastWith(pc, '완료했어요').getByTestId('toast-action').click();
  await expect(rowOf(pc, '되돌린 반복 업무').and(pc.locator('[data-status=todo]'))).toHaveCount(1);
  await pc.waitForTimeout(500); // 되돌리기가 서버에 모두 들어갈 때까지

  await rowOf(page, '되돌린 반복 업무').getByTestId('task-check').click();
  await expect(toastWith(page, '다른 기기에서 먼저 바뀐')).toBeVisible();
  await page.waitForTimeout(500);
  await rowOf(page, '되돌린 반복 업무').getByTestId('task-check').click();
  await expect(toastWith(page, '완료했어요')).toBeVisible();
  await page.reload();
  await expect(rowOf(page, '되돌린 반복 업무').and(page.locator('[data-status=todo]'))).toHaveCount(1);
  await pc.context().close();
});

test('응답을 잃은 완료 뒤에 같은 업무를 바로 고쳐도, 다른 기기 탓으로 돌리거나 버리지 않음', async ({ page }) => {
  await login(page);
  await page.getByTestId('fab').click();
  await page.getByTestId('task-title').fill('응답을 잃은 뒤 고칠 일');
  await page.getByTestId('task-save').click();
  await expect(page.getByTestId('task-editor')).toBeHidden();
  await loseResponses(page, 'PATCH', 3);
  await page.route('**/rest/v1/links*', (r) => r.abort()); // 다시 읽기도 아직 안 된다
  const row = rowOf(page, '응답을 잃은 뒤 고칠 일');
  await row.getByTestId('task-open').click();
  await page.locator('#task-memo').fill('응답을 잃은 메모');
  await page.getByTestId('task-save').click();
  await expect(toastWith(page, '저장하지 못했어요')).toBeVisible({ timeout: 15_000 });
  await page.mouse.click(5, 5);
  await expect(page.getByTestId('task-editor')).toHaveCount(0);
  await row.getByTestId('task-check').click();
  await expect(toastWith(page, '완료했어요')).toBeVisible();
  await expect(toastWith(page, '다른 기기')).toHaveCount(0);
  await page.unroute('**/rest/v1/links*');
  await page.goto('/tasks?status=done');
  await rowOf(page, '응답을 잃은 뒤 고칠 일').getByTestId('task-open').click();
  await expect(page.locator('#task-memo')).toHaveValue('응답을 잃은 메모');
});

test('연락처: 저장하는 사이 화면을 옮겨도 잠긴 채 끝나고, 응답을 잃은 뒤 다음 사람을 적어도 앞사람이 남음', async ({ page, request }) => {
  const id = await makeBusiness(request, '연락처 시험 사업체');
  await login(page, `/businesses/${id}`);
  const box = page.getByTestId('contacts');
  const field = (label: string) => box.getByLabel(label, { exact: true });
  const save = () => box.getByRole('button', { name: '저장', exact: true }).click();
  const person = (name: string) => box.locator('li').filter({ hasText: name });

  // 저장이 느린 동안 다른 탭에 다녀옴
  await page.route('**/rest/v1/contacts*', async (r) => {
    if (r.request().method() === 'POST') await new Promise((x) => setTimeout(x, 2500));
    return r.continue();
  });
  await box.getByRole('button', { name: '연락처 추가' }).click();
  await field('이름').fill('시험 담당 하나');
  await save();
  await page.getByTestId('biz-tab-tasks').click();
  await page.getByTestId('biz-tab-overview').click();
  await expect(field('메모')).toHaveAttribute('readonly', '');
  await expect(field('이름')).toHaveCount(0); // 저장이 끝나면 닫힌다
  await expect(person('시험 담당 하나')).toHaveCount(1);
  await page.unroute('**/rest/v1/contacts*');

  // 저장은 됐는데 응답만 잃음 → 그 자리에 다음 사람을 적어 저장
  await loseResponses(page, 'POST', 3, 'contacts');
  await page.route('**/rest/v1/links*', (r) => r.abort()); // 아직 목록도 다시 읽지 못한다
  await box.getByRole('button', { name: '연락처 추가' }).click();
  await field('이름').fill('시험 담당 둘');
  await save();
  await expect(toastWith(page, '저장하지 못했어요')).toBeVisible({ timeout: 15_000 });
  await field('이름').fill('시험 담당 셋');
  await save();
  await expect(field('이름')).toHaveCount(0);
  await page.unroute('**/rest/v1/links*');
  await page.reload();
  for (const name of ['하나', '둘', '셋']) await expect(person(`시험 담당 ${name}`)).toHaveCount(1);
});

test('로그인 실패 안내: 서버가 쉬거나 키가 틀린 것을 비밀번호 탓으로 돌리지 않음', async ({ page }) => {
  const cases: [number, string, RegExp][] = [
    [540, 'Project paused', /서버에 연결하지 못했어요/],
    [401, '{"message":"Invalid API key"}', /서버 연결 키가 맞지 않아요/],
    [400, '{"code":"email_not_confirmed","message":"Email not confirmed"}', /이메일 인증이 끝나지 않은 계정/],
    [400, '{"code":"invalid_credentials","message":"Invalid login credentials"}', /이메일 또는 비밀번호가 맞지 않아요/],
  ];
  let reply = cases[0];
  await page.route('**/auth/v1/token**', (r) =>
    r.fulfill({ status: reply[0], body: reply[1], contentType: 'application/json', headers: { 'access-control-allow-origin': '*', 'access-control-expose-headers': '*', 'x-supabase-api-version': '2024-01-01' } }),
  );
  await page.goto('/login');
  await page.getByTestId('login-email').fill(LIVE.email);
  await page.getByTestId('login-password').fill('아무 값');
  for (reply of cases) {
    await page.getByTestId('login-submit').click();
    await expect(page.getByTestId('login-error')).toHaveText(reply[2]);
  }
});

test('서버가 쉬는 상태(540)가 되어도 로그인 화면으로 튕기지 않고, 다시 켜지면 그대로 이어짐', async ({ page }) => {
  await login(page);
  const paused = (r: Route) => r.fulfill({ status: 540, body: 'Project paused', headers: { 'access-control-allow-origin': '*' } });
  await page.route(`${LIVE.apiUrl}/**`, paused);
  await comeBack(page);
  await expect(badge(page)).toHaveText(/연결 안 됨/);
  await expect(page).toHaveURL(/\/tasks/);
  await page.unroute(`${LIVE.apiUrl}/**`, paused);
  await comeBack(page);
  await expect(badge(page)).not.toHaveText(/연결 안 됨/);
});
