import { expect, test, type Browser, type Page } from '@playwright/test';
import { LIVE } from './env';

/**
 * 실사용 첫날 흐름을 실제 서버(로컬 Supabase: GoTrue + PostgREST + RLS)로 확인한다.
 * 순서대로 실행한다(앞 단계에서 만든 기록을 다음 단계가 쓴다). 시험 계정·이름만 쓴다.
 */
test.describe.configure({ mode: 'serial' });

const toast = (p: Page) => p.getByTestId('toast').first();
const kstToday = (p: Page) => p.evaluate(() => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul' }).format(new Date()));

async function login(page: Page, email = LIVE.email) {
  await page.goto('/login');
  await page.getByTestId('login-email').fill(email);
  await page.getByTestId('login-password').fill(LIVE.password);
  await page.getByTestId('login-submit').click();
}

async function loginOwner(page: Page) {
  await login(page);
  await expect(page.locator('main#main')).toBeVisible();
  await expect(page.locator('[data-testid=mode-badge]:visible').first()).toHaveAttribute('title', /서버에 저장/);
}

/** 다른 기기(PC 1440)에서 같은 계정으로 연다 */
async function desktop(browser: Browser) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, timezoneId: 'Asia/Seoul', locale: 'ko-KR' });
  const page = await ctx.newPage();
  await loginOwner(page);
  return { ctx, page };
}

/** 화면으로 돌아온 것처럼 알려 다른 기기에서 바뀐 내용을 다시 읽게 한다(앱의 실제 동기화 경로) */
const comeBack = (p: Page) => p.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));

test('허용되지 않은 계정은 로그인해도 들어갈 수 없음', async ({ page }) => {
  await login(page, LIVE.outsider);
  await expect(page).toHaveURL(/\/login\?.*error=forbidden/);
  await expect(page.getByTestId('login-error')).toContainText('사용 권한이 없어요');
  await page.goto('/tasks');
  await expect(page).toHaveURL(/\/login/);
});

test('처음 로그인: 예시 데이터 없이 사업체 5곳을 한 번에 등록, 신설법인은 법인명 미정, AX는 새 창', async ({ page }) => {
  await loginOwner(page);
  await expect(page.getByTestId('onboarding')).toBeVisible();
  // 첫 화면은 0만 있는 요약 대신 등록 안내가 먼저
  await expect(page.getByTestId('home-summary')).toHaveCount(0);
  const names = page.getByTestId('onb-biz');
  await expect(names).toHaveCount(5);
  for (const [i, n] of LIVE.names.entries()) await expect(names.nth(i)).toHaveValue(n);
  // 이름을 적고 따로 저장하지 않아도, 등록 버튼 한 번으로 함께 저장
  await page.locator('#onb-name').fill('시험');
  await page.getByTestId('onb-register').click();
  await expect(page.getByTestId('onboarding')).toHaveCount(0);
  await expect(page.getByTestId('home-biz-row')).toHaveCount(5);
  await expect(page.getByTestId('home-greeting')).toContainText('시험님');
  for (const [i, n] of LIVE.names.entries()) await expect(page.getByTestId('home-biz-row').nth(i)).toContainText(n);
  // 예시 업무·일정·메모를 넣지 않음
  for (const id of ['stat-today-value', 'stat-waiting-value', 'stat-week-value']) await expect(page.getByTestId(id)).toContainText('0');
  const ax = page.getByTestId('home-biz-ax');
  await expect(ax).toHaveCount(1);
  await expect(ax).toHaveAttribute('href', LIVE.ax);
  await expect(ax).toHaveAttribute('target', '_blank');
  await page.goto('/businesses');
  await expect(page.getByTestId('corp-name-pending')).toHaveCount(2);
  // 새로고침해도 다시 등록 화면이 나오거나 중복 생성되지 않음
  await page.reload();
  await expect(page.getByTestId('biz-row')).toHaveCount(5);
  await page.goto('/notes');
  await expect(page.getByTestId('note-row')).toHaveCount(0);
  await page.goto('/calendar');
  await expect(page.getByTestId('event-row')).toHaveCount(0);
});

test('업무: 개인 빠른 추가, 사업체 업무, 수정, 회신 대기, 완료·되돌리기 — 새로고침 후에도 서버에 남음', async ({ page }) => {
  await loginOwner(page);
  await page.getByTestId('quick-add-input').fill('개인 업무 첫 기록');
  await page.getByTestId('quick-add-input').press('Enter');
  await expect(toast(page)).toContainText('업무를 등록했어요');

  await page.getByTestId('quick-add-owner').click();
  await page.getByTestId('quick-owner-sheet').getByTestId('owner-option').filter({ hasText: LIVE.names[0] }).click();
  await page.getByTestId('quick-add-input').fill('현장 사업체 견적 확인');
  await page.getByTestId('quick-add-input').press('Enter');
  await expect(toast(page)).toContainText(`업무를 등록했어요 · ${LIVE.names[0]}`);

  await page.goto('/tasks');
  const personal = page.getByTestId('task-row').filter({ hasText: '개인 업무 첫 기록' });
  const biz = page.getByTestId('task-row').filter({ hasText: '현장 사업체 견적 확인' });
  await expect(personal).toContainText('개인');
  await expect(biz).toContainText(LIVE.names[0]);

  // 수정
  await personal.getByTestId('task-open').click();
  await page.getByTestId('task-title').fill('개인 업무 첫 기록(수정)');
  await page.getByTestId('task-save').click();
  await expect(page.getByTestId('task-editor')).toBeHidden();

  // 회신 대기
  await biz.getByTestId('task-open').click();
  await page.getByTestId('task-status').getByRole('button', { name: /회신 대기/ }).click();
  await page.getByLabel('회신 대상').fill('거래처 담당자');
  await page.getByTestId('next-check').fill(await kstToday(page));
  await page.getByTestId('task-save').click();
  await expect(page.getByTestId('task-editor')).toBeHidden();

  // 완료 → 되돌리기 → 다시 완료
  const done = page.getByTestId('task-row').filter({ hasText: '개인 업무 첫 기록(수정)' });
  await done.getByTestId('task-check').click();
  await expect(toast(page)).toContainText('완료했어요');
  await page.getByTestId('toast-action').first().click();
  await expect(done).toBeVisible();
  await done.getByTestId('task-check').click();
  await expect(toast(page)).toContainText('완료했어요');
  await expect(done).toHaveCount(0);

  // 서버에서 다시 읽어도 그대로
  await page.reload();
  await page.getByTestId('status-chip-waiting').click();
  await expect(page.getByTestId('task-row').filter({ hasText: '현장 사업체 견적 확인' })).toContainText('거래처 담당자 회신 대기');
  await page.getByTestId('status-chip-done').click();
  await expect(page.getByTestId('done-history')).toContainText('개인 업무 첫 기록(수정)');
  await page.goto('/');
  await expect(page.getByTestId('waiting-section')).toContainText('현장 사업체 견적 확인');
});

test('반복 업무 완료 → 다음 회차가 서버에 등록되고 완료도 남음(본인 업무끼리 연결)', async ({ page }) => {
  // 5차에서 찾은 서버 정책 오류(D57)의 회귀 검사: 완료한 업무가 다음 회차를 가리키는 연결이 거절되면 안 됨
  await loginOwner(page);
  await page.goto('/tasks');
  await page.getByTestId('fab').click();
  await page.getByTestId('task-title').fill('매주 반복 점검');
  await page.getByTestId('task-more').click();
  await page.getByTestId('task-recurrence').getByRole('radio', { name: '매주' }).click();
  await page.getByTestId('task-save').click();
  await expect(page.getByTestId('task-editor')).toBeHidden();
  const row = page.getByTestId('task-row').filter({ hasText: '매주 반복 점검' });
  await expect(row).toHaveCount(1);
  await row.getByTestId('task-check').click();
  await expect(page.getByTestId('toast').filter({ hasText: '다음 반복' })).toBeVisible();
  await expect(page.getByTestId('toast').filter({ hasText: /저장하지 못했|권한|row-level|policy/ })).toHaveCount(0);
  await page.reload();
  await expect(page.getByTestId('task-row').filter({ hasText: '매주 반복 점검' })).toHaveCount(1); // 다음 회차(열림)
  await page.getByTestId('status-chip-done').click();
  await expect(page.getByTestId('done-history')).toContainText('매주 반복 점검');
});

test('일정 등록 → 새로고침 후에도 표시', async ({ page }) => {
  await loginOwner(page);
  await page.goto('/calendar');
  await page.getByTestId(`day-${await kstToday(page)}`).click();
  await page.getByTestId('day-add-event').click();
  await page.getByTestId('event-title').fill('첫 일정 확인');
  await page.getByTestId('event-save').click();
  await expect(page.getByTestId('event-editor')).toBeHidden();
  await page.reload();
  await expect(page.getByTestId('day-panel').getByTestId('event-row').filter({ hasText: '첫 일정 확인' })).toBeVisible();
});

test('사업체 이름 변경·설립 단계 변경은 서버에 남고, 서버 프리셋이 이름을 되돌리지 않음', async ({ page }) => {
  await loginOwner(page);
  await page.goto('/businesses');
  await page.getByTestId('biz-row').filter({ hasText: LIVE.names[1] }).locator('a').first().click();
  await page.getByTestId('biz-edit').click();
  await page.getByTestId('biz-name').fill('시험 공간 사업체(바꾼 이름)');
  await page.getByTestId('biz-save').click();
  // 시트가 닫히며 뒤로 가기(history.back)를 쓰므로 닫힌 뒤에 이동한다
  await expect(page.getByTestId('business-editor')).toBeHidden();
  await expect(page.getByTestId('biz-title')).toHaveText('시험 공간 사업체(바꾼 이름)');

  await page.goto('/businesses');
  await page.getByTestId('biz-row').filter({ hasText: LIVE.names[3] }).locator('a').first().click();
  const ms = page.getByTestId('milestone');
  await expect(ms).toHaveCount(4);
  await ms.nth(0).getByTestId('milestone-status').click();
  await expect(ms.nth(0).getByTestId('milestone-status')).toHaveText(/진행 중/);
  await expect(page.getByTestId('newcorp-summary')).toContainText('실제 등기·사업자등록이 진행되지는 않아요');

  await page.reload();
  await expect(page.getByTestId('milestone').nth(0).getByTestId('milestone-status')).toHaveText(/진행 중/);
  await page.goto('/businesses');
  await expect(page.getByTestId('biz-row').filter({ hasText: '시험 공간 사업체(바꾼 이름)' })).toHaveCount(1);
  await expect(page.getByTestId('biz-row')).toHaveCount(5);
});

test('PC와 모바일 동기화: 다른 기기에서 바꾼 내용이 화면으로 돌아오면 반영', async ({ page, browser }) => {
  await loginOwner(page);
  await page.goto('/tasks');
  const pc = await desktop(browser);
  try {
    await pc.page.goto('/tasks');
    await expect(pc.page.getByTestId('task-row').filter({ hasText: '현장 사업체 견적 확인' })).toBeVisible();
    // PC에서 추가 → 모바일로 돌아오면 보임
    await pc.page.goto('/');
    await pc.page.getByTestId('quick-add-input').fill('PC에서 추가한 업무');
    await pc.page.getByTestId('quick-add-input').press('Enter');
    await expect(toast(pc.page)).toContainText('업무를 등록했어요');
    await comeBack(page);
    await expect(page.getByTestId('task-row').filter({ hasText: 'PC에서 추가한 업무' })).toBeVisible();
    // 모바일에서 수정 → PC로 돌아오면 보임(새로고침 없이)
    await pc.page.goto('/tasks');
    await expect(pc.page.getByTestId('task-row').filter({ hasText: 'PC에서 추가한 업무' })).toBeVisible();
    await page.getByTestId('task-row').filter({ hasText: 'PC에서 추가한 업무' }).getByTestId('task-open').click();
    await page.getByTestId('task-title').fill('PC에서 추가한 업무(모바일 수정)');
    await page.getByTestId('task-save').click();
    await expect(page.getByTestId('task-editor')).toBeHidden();
    await comeBack(pc.page);
    await expect(pc.page.getByTestId('task-row').filter({ hasText: 'PC에서 추가한 업무(모바일 수정)' })).toBeVisible();
  } finally {
    await pc.ctx.close();
  }
});

test('두 기기가 같은 업무의 같은 칸을 고치면 나중 저장은 알리고 멈춤(덮어쓰지 않음)', async ({ page, browser }) => {
  await loginOwner(page);
  await page.goto('/tasks');
  const pc = await desktop(browser);
  try {
    await pc.page.goto('/tasks');
    const title = 'PC에서 추가한 업무(모바일 수정)';
    await page.getByTestId('task-row').filter({ hasText: title }).getByTestId('task-open').click();
    await pc.page.getByTestId('task-row').filter({ hasText: title }).getByTestId('task-open').click();
    await pc.page.getByTestId('task-title').fill('충돌 시험(PC 먼저)');
    await pc.page.getByTestId('task-save').click();
    await expect(pc.page.getByTestId('task-editor')).toBeHidden();
    await page.getByTestId('task-title').fill('충돌 시험(모바일 나중)');
    await page.getByTestId('task-save').click();
    await expect(toast(page)).toContainText("'제목'이(가) 먼저 바뀌었어요");
    await expect(page.getByTestId('task-editor')).toBeVisible();
    // 확인 후 다시 저장하면 반영
    await page.getByTestId('task-save').click();
    await expect(page.getByTestId('task-editor')).toBeHidden();
    await comeBack(pc.page);
    await expect(pc.page.getByTestId('task-row').filter({ hasText: '충돌 시험(모바일 나중)' })).toBeVisible();
  } finally {
    await pc.ctx.close();
  }
});

test('두 기기가 같은 업무의 다른 칸을 고치면 둘 다 남음(저장 한 번)', async ({ page, browser }) => {
  await loginOwner(page);
  await page.goto('/tasks');
  const pc = await desktop(browser);
  try {
    await pc.page.goto('/tasks');
    const title = '충돌 시험(모바일 나중)';
    await page.getByTestId('task-row').filter({ hasText: title }).getByTestId('task-open').click();
    await pc.page.getByTestId('task-row').filter({ hasText: title }).getByTestId('task-open').click();
    const more = pc.page.getByTestId('task-more');
    if (await more.isVisible()) await more.click();
    await pc.page.locator('#task-memo').fill('PC에서 쓴 메모');
    await pc.page.getByTestId('task-save').click();
    await expect(pc.page.getByTestId('task-editor')).toBeHidden();
    await page.getByTestId('task-title').fill('다른 칸 시험(모바일 제목)');
    await page.getByTestId('task-save').click();
    await expect(page.getByTestId('task-editor')).toBeHidden();
    await page.reload();
    await page.getByTestId('task-row').filter({ hasText: '다른 칸 시험(모바일 제목)' }).getByTestId('task-open').click();
    const m = page.getByTestId('task-more');
    if (await m.isVisible()) await m.click();
    await expect(page.locator('#task-memo')).toHaveValue('PC에서 쓴 메모');
  } finally {
    await pc.ctx.close();
  }
});

test('RLS: 허용되지 않은 계정은 서버 API로도 남의 기록을 읽지 못함', async ({ request }) => {
  expect(LIVE.anonKey, 'LIVE_ANON_KEY가 필요합니다(supabase status 의 anon key)').not.toBe('');
  const tokenFor = async (email: string) => {
    const r = await request.post(`${LIVE.apiUrl}/auth/v1/token?grant_type=password`, {
      headers: { apikey: LIVE.anonKey },
      data: { email, password: LIVE.password },
    });
    expect(r.ok()).toBe(true);
    return (await r.json()).access_token as string;
  };
  const count = async (token: string, table: string) => {
    const r = await request.get(`${LIVE.apiUrl}/rest/v1/${table}?select=id`, { headers: { apikey: LIVE.anonKey, Authorization: `Bearer ${token}` } });
    expect(r.ok()).toBe(true);
    return ((await r.json()) as unknown[]).length;
  };
  const owner = await tokenFor(LIVE.email);
  const outsider = await tokenFor(LIVE.outsider);
  expect(await count(owner, 'businesses')).toBe(5);
  expect(await count(owner, 'tasks')).toBeGreaterThan(0);
  for (const t of ['businesses', 'tasks', 'events', 'notes', 'milestones']) expect(await count(outsider, t)).toBe(0);
  // 로그인하지 않은 요청(anon)은 거부(권한 없음)되거나 0건
  const anon = await request.get(`${LIVE.apiUrl}/rest/v1/tasks?select=id`, { headers: { apikey: LIVE.anonKey } });
  if (anon.ok()) expect(((await anon.json()) as unknown[]).length).toBe(0);
  else expect([401, 403]).toContain(anon.status());
  // 허용되지 않은 계정은 쓰기도 거부
  const w = await request.post(`${LIVE.apiUrl}/rest/v1/tasks`, {
    headers: { apikey: LIVE.anonKey, Authorization: `Bearer ${outsider}`, 'Content-Type': 'application/json' },
    data: { title: '침입 시도', scope: 'personal' },
  });
  expect(w.ok()).toBe(false);
});

test('화면 설정: 한 기기에서 하나를 바꿔도 다른 기기가 바꾼 것은 그대로', async ({ page, browser }) => {
  const saved = (p: Page) => p.waitForResponse((r) => r.url().includes('/rest/v1/profiles') && r.request().method() !== 'GET' && r.ok());
  await loginOwner(page);
  await page.goto('/settings');
  const pc = await desktop(browser);
  await pc.page.goto('/settings');
  const other = async (p: Page, name: string) => ((await p.locator('main').getByTestId(`theme-${name}`).getAttribute('aria-checked')) === 'true' ? 'pure-white' : name);
  const theme = await other(page, 'forest-sage');
  let done = saved(page);
  await page.locator('main').getByTestId(`theme-${theme}`).click();
  await done;
  await comeBack(pc.page);
  await pc.page.waitForTimeout(800); // 다시 읽기가 끝날 때까지
  const simple = pc.page.locator('main').getByTestId('density-simple');
  const next = (await simple.getAttribute('aria-checked')) === 'true' ? pc.page.locator('main').getByTestId('density-standard') : simple;
  done = saved(pc.page);
  await next.click();
  await done;
  await page.reload();
  await expect(page.locator('main').getByTestId(`theme-${theme}`)).toHaveAttribute('aria-checked', 'true');
  await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
  await pc.ctx.close();
});

test('화면 설정: 끊겨서 저장하지 못한 항목은 다음에 바꿀 때 함께 저장', async ({ page }) => {
  const patches = (r: { url(): string; method(): string }) => r.url().includes('/rest/v1/profiles') && r.method() !== 'GET';
  await loginOwner(page);
  await page.goto('/settings');
  const main = page.locator('main');
  // 서버에 다른 테마가 저장되어 있는 상태에서 시작한다
  const first = (await main.getByTestId('theme-onyx-gold').getAttribute('aria-checked')) === 'true' ? 'navy-gold' : 'onyx-gold';
  const stored = page.waitForResponse((r) => patches(r.request()) && r.ok());
  await main.getByTestId(`theme-${first}`).click();
  await stored;
  const theme = 'deep-teal';
  await page.route('**/rest/v1/profiles**', (r) => (patches(r.request()) ? r.abort() : r.continue()));
  await main.getByTestId(`theme-${theme}`).click();
  await expect(page.getByTestId('toast').first()).toContainText('저장하지 못했어요', { timeout: 15_000 });
  await page.unroute('**/rest/v1/profiles**');
  const simple = main.getByTestId('density-simple');
  const next = (await simple.getAttribute('aria-checked')) === 'true' ? main.getByTestId('density-standard') : simple;
  const done = page.waitForResponse((r) => patches(r.request()) && r.ok());
  await next.click();
  await done;
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
  await expect(main.getByTestId(`theme-${theme}`)).toHaveAttribute('aria-checked', 'true');
});

test('이름을 저장하는 사이 더 적은 글자는 그대로 남음', async ({ page }) => {
  await loginOwner(page);
  await page.goto('/settings');
  const name = page.getByTestId('display-name');
  const original = await name.inputValue();
  await page.route('**/rest/v1/profiles**', async (r) => {
    if (r.request().method() !== 'GET') await new Promise((ok) => setTimeout(ok, 1200));
    await r.continue();
  });
  await name.fill('시험가');
  await name.press('Enter');
  await page.keyboard.type('나');
  await expect(page.getByTestId('toast').filter({ hasText: '이름을 저장했어요' })).toBeVisible();
  await expect(name).toHaveValue('시험가나');
  await page.unroute('**/rest/v1/profiles**');
  await name.fill(original || '다솜');
  await name.press('Enter');
  await expect(name).toHaveValue(original || '다솜');
});

test('두 기기가 사업체 기본 정보의 다른 칸을 채우면 모두 남음(D69)', async ({ page, browser }) => {
  await loginOwner(page);
  await page.goto('/businesses');
  await page.getByTestId('biz-row').first().locator('a').first().click();
  await expect(page.getByTestId('business-detail')).toBeVisible();
  const pc = await desktop(browser);
  await pc.page.goto(page.url());
  const open = (p: Page) => p.getByTestId('basic-info').getByRole('button', { name: '수정' }).click();
  await open(page);
  await open(pc.page);
  await pc.page.locator('#biz-info-tax_accountant').fill('시험 세무사');
  await pc.page.getByTestId('biz-save').click();
  await expect(pc.page.getByTestId('basic-info')).toContainText('시험 세무사');
  await page.locator('#biz-info-address').fill('시험 주소 12');
  await page.getByTestId('biz-save').click();
  await expect(page.getByTestId('business-form')).toHaveCount(0);
  await expect(page.getByTestId('basic-info')).toContainText('시험 주소 12');
  await expect(page.getByTestId('basic-info')).toContainText('시험 세무사');
  await pc.page.reload();
  await expect(pc.page.getByTestId('basic-info')).toContainText('시험 주소 12');
  await expect(pc.page.getByTestId('basic-info')).toContainText('시험 세무사');
  await pc.ctx.close();
});

test('다른 기기가 먼저 고친 업무도 완료·삭제 한 번이면 됨(고친 내용도 남음), 휴대폰 로그아웃은 PC를 풀지 않음(D69)', async ({ page, browser }) => {
  await loginOwner(page);
  await page.goto('/tasks');
  for (const t of ['두 기기 완료 시험', '두 기기 삭제 시험']) {
    await page.getByTestId('fab').click();
    await page.getByTestId('task-title').fill(t);
    await page.getByTestId('task-save').click();
    await expect(page.getByTestId('task-row').filter({ hasText: t })).toBeVisible();
  }
  const row = (p: Page, t: string) => p.getByTestId('task-row').filter({ hasText: t });
  const pc = await desktop(browser);
  await pc.page.goto('/tasks');
  for (const t of ['두 기기 완료 시험', '두 기기 삭제 시험']) {
    await row(pc.page, t).getByTestId('task-open').click();
    await pc.page.getByTestId('task-editor').getByRole('radio', { name: '중요', exact: true }).click();
    await pc.page.getByTestId('task-save').click();
    await expect(row(pc.page, t)).toContainText('중요');
  }
  // 휴대폰은 아직 모른다
  await expect(row(page, '두 기기 완료 시험')).not.toContainText('중요');
  await row(page, '두 기기 완료 시험').getByTestId('task-check').click();
  await expect(toast(page)).toContainText('완료했어요');
  await row(page, '두 기기 삭제 시험').getByTestId('task-open').click();
  await page.getByTestId('task-delete').click();
  await expect(page.getByTestId('toast').filter({ hasText: '업무를 삭제했어요' })).toBeVisible();
  await pc.page.goto('/tasks?status=done');
  await row(pc.page, '두 기기 완료 시험').getByTestId('task-open').click();
  await expect(pc.page.getByTestId('task-editor').getByRole('radio', { name: '중요', exact: true })).toHaveAttribute('aria-checked', 'true');
  await pc.page.goto('/settings/trash');
  await expect(pc.page.getByTestId('trash-item').filter({ hasText: '두 기기 삭제 시험' })).toBeVisible();
  // 휴대폰에서 로그아웃
  await page.goto('/settings');
  await page.getByTestId('sign-out').click();
  await expect(page).toHaveURL(/\/login/);
  await pc.page.goto('/tasks');
  await expect(pc.page.locator('main#main')).toBeVisible();
  await expect(pc.page).toHaveURL(/\/tasks/);
  await pc.ctx.close();
});

test('저장이 느린 사이에 이어서 저장해도 다른 기기가 적은 것이 남고, 방금 반복으로 바뀐 업무를 완료해도 반복이 이어짐(D70)', async ({ page, browser }) => {
  await loginOwner(page);
  await page.goto('/tasks');
  await page.getByTestId('fab').click();
  await page.getByTestId('task-title').fill('두 기기 반복 시험');
  await page.getByTestId('task-save').click();
  const row = (p: Page) => p.getByTestId('task-row').filter({ hasText: '두 기기 반복 시험' });
  await expect(row(page)).toBeVisible();
  const pc = await desktop(browser);
  await pc.page.goto('/tasks');
  await row(pc.page).getByTestId('task-open').click();
  const more = pc.page.getByTestId('task-more');
  if (await more.isVisible()) await more.click();
  await pc.page.getByTestId('task-recurrence').getByRole('radio', { name: '매월' }).click();
  await pc.page.getByTestId('task-save').click();
  await expect(pc.page.getByTestId('task-editor')).toHaveCount(0);
  await row(page).getByTestId('task-check').click();
  await expect(page.getByTestId('toast').filter({ hasText: '다음 반복' })).toBeVisible();
  await expect(row(page)).toHaveCount(1); // 다음 회차

  // 순서 변경이 저장되는 사이에 기본 정보를 저장
  await page.goto('/businesses');
  const first = page.getByTestId('biz-row').first();
  const name = (await first.getByRole('link').first().innerText()).split('\n')[0];
  await pc.page.goto('/businesses');
  await pc.page.getByTestId('biz-row').first().locator('a').first().click();
  await pc.page.getByTestId('basic-info').getByRole('button', { name: '수정' }).click();
  await pc.page.locator('#biz-info-memo').fill('PC에서 적은 메모');
  await pc.page.getByTestId('biz-save').click();
  await expect(pc.page.getByTestId('basic-info')).toContainText('PC에서 적은 메모');
  await page.route(/\/rest\/v1\/businesses/, async (r) => {
    await new Promise((z) => setTimeout(z, 700));
    await r.continue();
  });
  await page.getByTestId('biz-reorder').click();
  await page.getByRole('button', { name: `${name} 아래로` }).click();
  await page.getByTestId('biz-reorder').click();
  await page.getByTestId('biz-row').filter({ hasText: name }).locator('a').first().click();
  await page.getByTestId('basic-info').getByRole('button', { name: '수정' }).click();
  await page.locator('#biz-info-ceo').fill('시험 대표');
  await page.getByTestId('biz-save').click();
  await expect(page.getByTestId('business-form')).toHaveCount(0, { timeout: 20_000 });
  await pc.page.reload();
  await expect(pc.page.getByTestId('basic-info')).toContainText('시험 대표');
  await expect(pc.page.getByTestId('basic-info')).toContainText('PC에서 적은 메모');
  await pc.ctx.close();
});
