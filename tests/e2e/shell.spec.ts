import { expect, test } from '@playwright/test';
import { enterDemo, isMobileProject, noHorizontalOverflow } from './helpers';
import { NAV_ITEMS } from '../../src/lib/nav';

test('서버 미연결 배포: 주소로 처음 들어가면 로그인·설정 안내 없이 바로 DEMO 홈(기본 체험)', async ({ page }) => {
  // 쿠키·저장 기록이 없는 첫 방문
  await page.goto('/');
  await expect(page.getByTestId('home')).toBeVisible();
  await expect(page).not.toHaveURL(/\/login/);
  await expect(page.getByTestId('login-page')).toHaveCount(0);
  await expect(page.getByText('서버 연결이 아직 설정되지 않았어요')).toHaveCount(0);
  await expect(page.getByText('서버 연결 설정이 필요해요')).toHaveCount(0);
  const badge = page.locator('[data-testid=mode-badge]:visible').first();
  await expect(badge).toContainText('DEMO');
  await expect(badge).toHaveAttribute('data-experience', 'basic');
  // 예전 로그인 주소나 다른 화면 주소로 바로 들어와도 같은 DEMO로
  await page.goto('/login');
  await expect(page.getByTestId('home')).toBeVisible();
  expect(new URL(page.url()).pathname).toBe('/');
  await page.goto('/tasks');
  await expect(page.getByTestId('tasks-page')).toBeVisible();
  // 공개 회원가입 링크·버튼은 어디에도 없음
  await expect(page.getByRole('link', { name: /회원가입|가입하기/ })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /회원가입|가입하기/ })).toHaveCount(0);
  // 설정: 로그인할 곳이 없으니 '데모 종료' 대신 저장 위치 안내
  await page.goto('/settings');
  await expect(page.getByTestId('account-local-only')).toContainText('이 브라우저에만');
  await expect(page.getByTestId('sign-out')).toHaveCount(0);
});

test('화면 전환은 서버 응답을 기다리지 않는다: 서버가 2초 늦어도 메뉴·사업체 상세가 1초 안에 열림', async ({ page }, info) => {
  // 배포 서버가 멀면(한국↔해외) 요청마다 수백 ms가 걸린다. 탭할 때 그 화면을 서버에서 다시 받아야 한다면
  // 그만큼 멈춘 것처럼 보인다(2차에서 실제로 생긴 문제). 탭하는 동안 그 화면의 서버 응답을 2초 늦춰도
  // 미리 불러온 화면으로 1초 안에 떠야 한다.
  let watching: string | null = null;
  await page.route('**/*', async (route) => {
    const r = route.request();
    if (watching && r.headers()['rsc'] === '1' && new URL(r.url()).pathname === watching) {
      await new Promise((res) => setTimeout(res, 2000));
    }
    await route.continue().catch(() => undefined);
  });
  await enterDemo(page, '/');
  await page.waitForLoadState('networkidle');
  const mobile = isMobileProject(info);
  const nav = async (dest: string, click: () => Promise<void>, sel: string) => {
    await page.waitForLoadState('networkidle');
    watching = dest;
    await click();
    await expect(page.getByTestId(sel), `${dest} 화면이 서버 응답을 기다림`).toBeVisible({ timeout: 1000 });
    watching = null;
  };
  const menu = (id: string) => () => page.getByTestId(mobile ? `bottom-${id}` : `sidebar-link-${id}`).click();
  await nav('/tasks', menu('tasks'), 'tasks-page');
  await nav('/calendar', menu('calendar'), 'calendar-page');
  await nav('/businesses', menu('businesses'), 'businesses-page');
  const bizLink = page.getByTestId('biz-row').first().locator('a').first();
  const bizPath = new URL((await bizLink.getAttribute('href'))!, page.url()).pathname;
  await nav(bizPath, () => bizLink.click(), 'business-detail');
  await nav('/', menu('home'), 'home');
});

test('상단 시계: 한국 시간 YYYY.MM.DD (요일) HH:mm:ss, 1초마다 갱신, 항상 보임', async ({ page }) => {
  await enterDemo(page);
  const clock = page.getByTestId('header-clock').filter({ visible: true }).first();
  await expect(clock).toBeVisible();
  const date = await clock.getByTestId('header-clock-date').textContent();
  expect(date).toMatch(/^\d{4}\.\d{2}\.\d{2} \([일월화수목금토]\)$/);
  const t1 = await clock.getByTestId('header-clock-time').textContent();
  expect(t1).toMatch(/^\d{2}:\d{2}:\d{2}$/);
  await expect.poll(async () => clock.getByTestId('header-clock-time').textContent(), { timeout: 3000 }).not.toBe(t1);
  // 한국 시간과 일치 (±2초)
  const expected = await page.evaluate(() =>
    new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date()),
  );
  const shown = (await clock.getByTestId('header-clock-time').textContent())!.slice(0, 5);
  const mins = (hm: string) => Number(hm.slice(0, 2)) * 60 + Number(hm.slice(3, 5));
  const gap = Math.abs(mins(shown) - mins(expected));
  expect(Math.min(gap, 1440 - gap)).toBeLessThanOrEqual(1);
});

test('메뉴 구조 동등성: PC 사이드바 = 모바일 하단 메뉴 + 전체 메뉴', async ({ page }, info) => {
  await enterDemo(page);
  const labels = NAV_ITEMS.map((n) => n.label);
  if (isMobileProject(info)) {
    const bottom = page.getByTestId('bottom-nav');
    await expect(bottom).toBeVisible();
    for (const n of NAV_ITEMS.filter((x) => x.bottom)) await expect(bottom.getByTestId(`bottom-${n.id}`)).toBeVisible();
    await expect(bottom.getByTestId('bottom-all')).toHaveText(/전체/);
    await page.getByTestId('bottom-all').click();
    const drawer = page.locator('[role=dialog][data-testid=nav-drawer]');
    await expect(drawer).toBeVisible();
    // 왼쪽에서 열림
    const box = await drawer.boundingBox();
    expect(box!.x).toBeLessThanOrEqual(1);
    for (const n of NAV_ITEMS) await expect(drawer.getByTestId(`drawer-link-${n.id}`)).toBeVisible();
  } else {
    const side = page.getByTestId('sidebar');
    await expect(side).toBeVisible();
    for (const n of NAV_ITEMS) await expect(side.getByTestId(`sidebar-link-${n.id}`)).toHaveText(new RegExp(n.label));
    await expect(page.getByTestId('bottom-nav')).toBeHidden();
  }
  expect(labels).toEqual(['홈', '업무', '일정', '사업체', '메모', '설정']);
});

test('모바일 전체 메뉴: 메모·설정 이동, 뒤로가기로 닫기', async ({ page }, info) => {
  test.skip(!isMobileProject(info), '모바일 전용');
  await enterDemo(page);
  await page.getByTestId('bottom-all').click();
  await page.getByTestId('drawer-link-notes').click();
  await expect(page).toHaveURL(/\/notes$/);
  await expect(page.locator('[role=dialog][data-testid=nav-drawer]')).toBeHidden();
  await expect(page.getByTestId('notes-page')).toBeVisible();
  // 뒤로가기 = 메뉴 닫기 (페이지는 그대로)
  await page.getByTestId('menu-button').click();
  await expect(page.locator('[role=dialog][data-testid=nav-drawer]')).toBeVisible();
  await page.goBack();
  await expect(page.locator('[role=dialog][data-testid=nav-drawer]')).toBeHidden();
  await expect(page).toHaveURL(/\/notes$/);
  // 설정 이동
  await page.getByTestId('bottom-all').click();
  await page.getByTestId('drawer-link-settings').click();
  await expect(page.getByTestId('settings-page')).toBeVisible();
  // 바깥 영역 눌러 닫기 후 스크롤 잠김 해제
  await page.getByTestId('bottom-all').click();
  await page.mouse.click(page.viewportSize()!.width - 8, 400);
  await expect(page.locator('[role=dialog][data-testid=nav-drawer]')).toBeHidden();
  expect(await page.evaluate(() => document.body.classList.contains('scroll-locked'))).toBe(false);
});

for (const path of ['/', '/tasks', '/calendar', '/businesses', '/notes', '/settings']) {
  test(`가로 넘침 없음 ${path}`, async ({ page }) => {
    await enterDemo(page, path);
    await page.waitForTimeout(200);
    await noHorizontalOverflow(page);
  });
}

test('PC 해상도별 가로 넘침 없음 (768~1920)', async ({ page }, info) => {
  test.skip(isMobileProject(info), 'PC 전용');
  await enterDemo(page);
  for (const w of [768, 1024, 1280, 1440, 1920]) {
    await page.setViewportSize({ width: w, height: 900 });
    for (const path of ['/', '/tasks', '/calendar', '/businesses']) {
      await page.goto(path);
      await expect(page.locator('main#main [data-testid]').first()).toBeVisible();
      await noHorizontalOverflow(page);
    }
  }
});

test('모바일 글자 크기: 본문 16px 이상, 터치 영역 44px 이상', async ({ page }, info) => {
  test.skip(!isMobileProject(info), '모바일 전용');
  await enterDemo(page);
  const fs = await page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).fontSize));
  expect(fs).toBeGreaterThanOrEqual(16);
  const small = await page.evaluate(() =>
    Array.from(document.querySelectorAll<HTMLElement>('[data-testid=bottom-nav] a, [data-testid=bottom-nav] button, [data-testid=task-check], [data-testid=menu-button]'))
      .map((el) => ({ id: el.dataset.testid ?? el.textContent?.trim(), r: el.getBoundingClientRect() }))
      .filter(({ r }) => r.width > 0 && (r.width < 44 || r.height < 44))
      .map(({ id, r }) => `${id} ${Math.round(r.width)}x${Math.round(r.height)}`),
  );
  expect(small, `44px 미만 터치 영역: ${small.join(', ')}`).toEqual([]);
});

test('상단 시계: 자정(KST)을 넘기면 날짜·요일도 바뀜', async ({ page }) => {
  // 2026-12-10(목) 23:59:58 KST = 14:59:58 UTC
  await page.clock.install({ time: new Date('2026-12-10T14:59:58Z') });
  await enterDemo(page);
  const clock = page.locator('[data-testid=header-clock]:visible').first();
  await expect(clock.getByTestId('header-clock-date')).toHaveText('2026.12.10 (목)');
  await page.clock.runFor(3000);
  await expect(clock.getByTestId('header-clock-date')).toHaveText('2026.12.11 (금)');
  await expect(clock.getByTestId('header-clock-time')).toHaveText(/^00:00:0\d$/);
});

test('글꼴: Noto Sans KR 실제 로딩·적용 (입력칸 포함)', async ({ page }) => {
  await enterDemo(page);
  await page.evaluate(() => document.fonts.ready);
  const r = await page.evaluate(() => ({
    loaded: document.fonts.check('700 16px "Noto Sans KR Variable"', '다솜'),
    body: getComputedStyle(document.body).fontFamily,
    input: getComputedStyle(document.querySelector('input')!).fontFamily,
  }));
  expect(r.loaded).toBe(true);
  expect(r.body).toContain('Noto Sans KR');
  expect(r.input).toContain('Noto Sans KR');
});
