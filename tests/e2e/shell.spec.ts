import { expect, test } from '@playwright/test';
import { enterDemo, isMobileProject, noHorizontalOverflow } from './helpers';
import { NAV_ITEMS } from '../../src/lib/nav';

test('로그인 없이 접속하면 로그인 화면으로, DEMO 둘러보기로 진입', async ({ page }) => {
  await page.goto('/tasks');
  await expect(page).toHaveURL(/\/login/);
  await expect(page.getByTestId('login-page')).toBeVisible();
  // 서버 미설정(테스트 환경) → 설정 필요 안내. 공개 회원가입 링크·버튼은 어디에도 없음
  await expect(page.getByTestId('login-not-configured')).toBeVisible();
  await expect(page.getByRole('link', { name: /회원가입|가입하기/ })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /회원가입|가입하기/ })).toHaveCount(0);
  await page.getByTestId('demo-enter').click();
  await expect(page.getByTestId('home')).toBeVisible();
  await expect(page.locator('[data-testid=mode-badge]:visible').first()).toContainText('DEMO');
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
