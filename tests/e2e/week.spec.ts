import { expect, test, type Page } from '@playwright/test';
import { enterDemo, isMobileProject, toastEl } from './helpers';

/** 한 주를 실제로 써 보며 찾은 것(7차 마무리, D67). 2027-01-04는 월요일 */
const KEY = 'dasom:demo:v2:sample';
type Row = Record<string, unknown> & { id: string; title: string };
const stored = (p: Page, table: string) => p.evaluate(([k, t]) => JSON.parse(localStorage.getItem(k)!)[t], [KEY, table]) as Promise<Row[]>;
const row = (p: Page, title: string) => p.getByTestId('task-row').filter({ hasText: title });
const DEFAULTS: Record<string, object> = {
  tasks: { status: 'todo', priority: 'normal', memo: null, due_on: null, due_time: null, waiting_on: null, waiting_since: null, requested_on: null, expected_reply_on: null, next_check_on: null, recurrence: null, completed_at: null, spawned_task_id: null, source_note_id: null },
  events: { all_day: false, start_time: null, end_time: null, location: null, memo: null, recurrence: null, reminder_minutes: null },
};

/** 예시 데이터의 업무·일정을 이것으로 바꾸고 now에 화면을 연다 */
async function seed(page: Page, now: string, path: string, data: { tasks?: object[]; events?: object[] }) {
  await page.clock.install({ time: new Date(now) });
  await enterDemo(page, '/tasks');
  await page.evaluate(
    ([key, d, defaults, at]) => {
      const s = JSON.parse(localStorage.getItem(key as string)!);
      for (const t of ['tasks', 'events']) {
        const rows = (d as Record<string, object[] | undefined>)[t] ?? [];
        s[t] = rows.map((r, i) => ({
          ...s[t][0], ...(defaults as Record<string, object>)[t], id: `00000000-0000-4000-8000-0000000000${t === 'tasks' ? '1' : '2'}${i}`,
          version: 1, deleted_at: null, business_id: null, scope: 'personal', created_at: at, updated_at: at, ...r,
        }));
      }
      localStorage.setItem(key as string, JSON.stringify(s));
    },
    [KEY, data, DEFAULTS, new Date(now).toISOString()] as const,
  );
  await page.goto(path);
  await expect(page.locator('main#main')).toBeVisible();
}
const MON = '2027-01-04T09:00:00+09:00';

test('반복 업무를 끝내면 다음 회차가 맨 앞을 차지하지 않고, 지금 할 업무가 올라옴', async ({ page }) => {
  const monthly = { freq: 'monthly', interval: 1, day: 4 };
  await seed(page, MON, '/', {
    tasks: [
      { title: '임대료 이체', due_on: '2027-01-04', recurrence: monthly, priority: 'high' },
      { title: '일일 점검', due_on: '2027-01-04', recurrence: { freq: 'daily', interval: 1 } },
      { title: '주간 보고', due_on: '2027-01-04', recurrence: { freq: 'weekly', interval: 1 } },
      { title: '명함 주문' }, { title: '우유 사기' }, { title: '계약서 스캔' },
    ],
  });
  const list = page.getByTestId('priority-section');
  const titles = () => list.getByTestId('task-row').evaluateAll((r) => r.map((x) => x.textContent ?? ''));
  for (const t of ['임대료 이체', '일일 점검', '주간 보고']) await list.getByTestId('task-row').filter({ hasText: t }).getByTestId('task-check').click();
  await expect.poll(async () => (await titles()).map((t) => /명함 주문|우유 사기|계약서 스캔/.test(t))).toEqual([true, true, true]);
  // 다음 회차는 등록되어 있다
  expect((await stored(page, 'tasks')).filter((t) => t.status === 'todo' && t.recurrence)).toHaveLength(3);
});

test('빠른 추가에 적다가 다른 화면에 다녀와도 글과 고른 구분이 그대로, 등록하면 비움', async ({ page }) => {
  await enterDemo(page, '/');
  const input = page.getByTestId('quick-add-input');
  const nav = async (path: string) => {
    await page.locator(`nav a[href="${path}"]:visible`).first().click();
    await expect(page.getByTestId('home')).toHaveCount(path === '/' ? 1 : 0);
  };
  await input.fill('정수기 필터 교체 신청');
  await page.getByTestId('quick-add-owner').click();
  await page.getByTestId('quick-owner-sheet').getByTestId('owner-option').filter({ hasText: '공통' }).click();
  await expect(page.getByTestId('quick-add-owner')).toContainText('공통');
  await nav('/calendar');
  await nav('/');
  await expect(input).toHaveValue('정수기 필터 교체 신청');
  await expect(page.getByTestId('quick-add-owner')).toContainText('공통');
  await input.press('Enter');
  await expect(toastEl(page)).toContainText('업무를 등록했어요');
  await nav('/calendar');
  await nav('/');
  await expect(input).toHaveValue('');
  expect((await stored(page, 'tasks')).filter((t) => t.title === '정수기 필터 교체 신청')).toMatchObject([{ scope: 'common' }]);
});

test('하루 종일을 끄고 시각을 비우면 저장 전에 알리고, 전에 그렇게 저장된 일정은 하루 종일로 열림', async ({ page }) => {
  await seed(page, MON, '/calendar', { events: [{ title: '옛 일정', date: '2027-01-04', reminder_minutes: 30 }] });
  await page.getByTestId('day-add-event').click();
  await page.getByTestId('event-title').fill('거래처 방문');
  await page.getByTestId('event-allday').click();
  await expect(page.getByTestId('event-time-error')).toContainText('시작 시각');
  await expect(page.getByTestId('event-save')).toBeDisabled();
  await page.getByTestId('event-start').fill('14:00');
  await expect(page.getByTestId('event-time-error')).toHaveCount(0);
  await page.getByTestId('event-save').click();
  await expect(page.getByTestId('event-editor')).toBeHidden();
  await page.getByTestId('event-row').filter({ hasText: '옛 일정' }).click();
  await expect(page.getByTestId('event-allday')).toHaveAttribute('aria-checked', 'true');
});

test('나중에 완료를 풀어도 회신 대기였던 업무는 회신 대기로, 기다린 날수 그대로', async ({ page }) => {
  const since = '2026-12-07T01:00:00.000Z';
  await seed(page, MON, '/tasks?status=waiting', { tasks: [{ title: '용기 샘플 요청', status: 'waiting', waiting_on: '공장', waiting_since: since }] });
  await row(page, '용기 샘플 요청').getByTestId('task-check').click();
  await expect(toastEl(page)).toContainText('완료했어요');
  await page.reload();
  await page.getByTestId('status-chip-done').click();
  await row(page, '용기 샘플 요청').getByTestId('task-check').click();
  await expect(toastEl(page)).toContainText('회신 대기로 되돌렸어요');
  expect((await stored(page, 'tasks'))[0]).toMatchObject({ status: 'waiting', waiting_since: since, completed_at: null });
  await page.getByTestId('status-chip-waiting').click();
  await expect(row(page, '용기 샘플 요청')).toContainText('28일째');
  // 며칠째인지는 한 번만
  expect(((await row(page, '용기 샘플 요청').textContent()) ?? '').match(/28일째/g)).toHaveLength(1);
});

test('설립 단계의 완료 표시를 잘못 풀어도 되돌리면 완료한 날짜까지 그대로', async ({ page }) => {
  await enterDemo(page, '/businesses');
  await page.getByTestId('biz-row').filter({ hasText: 'AX 신설법인' }).locator('a').first().click();
  const done = page.getByTestId('milestone').filter({ hasText: '완료 표시' }).first();
  const before = await done.textContent();
  await done.getByTestId('milestone-status').click();
  await expect(toastEl(page)).toContainText('완료 표시를 풀었어요');
  await toastEl(page).getByRole('button', { name: '되돌리기' }).click();
  await expect(page.getByTestId('milestone').filter({ hasText: '완료 표시' }).first()).toHaveText(before!);
});

test('홈의 이번 주 일정: 누르면 일정이 있는 날이 열리고, 오늘·내일로 적고, 간편 보기에서도 오늘 일정은 보임', async ({ page }) => {
  const thursday = { title: '세무 상담', date: '2027-01-07', start_time: '15:00' };
  await seed(page, MON, '/', { events: [thursday] });
  await page.getByTestId('stat-week').click();
  await expect(page.getByTestId('day-title')).toContainText('1월 7일');
  await expect(page.getByTestId('day-panel')).toContainText('세무 상담');
  await page.evaluate(([k]) => {
    const s = JSON.parse(localStorage.getItem(k)!);
    s.events.push({ ...s.events[0], id: '00000000-0000-4000-8000-000000000029', title: '오전 미팅', date: '2027-01-04', start_time: '10:00' }, { ...s.events[0], id: '00000000-0000-4000-8000-000000000028', title: '현장 방문', date: '2027-01-05', start_time: '11:00' });
    localStorage.setItem(k, JSON.stringify(s));
  }, [KEY]);
  await page.goto('/');
  const week = page.getByTestId('week-section');
  await expect(week.getByTestId('event-row').first()).toContainText('오늘');
  await expect(week.getByTestId('event-row').nth(1)).toContainText('내일');
  await page.goto('/settings');
  await page.locator('main').getByTestId('density-simple').click();
  await page.goto('/');
  await expect(week).toHaveCount(0);
  await expect(page.getByTestId('today-events').getByTestId('event-row')).toHaveCount(1);
  await expect(page.getByTestId('today-events')).toContainText('오전 미팅');
});

test('등록 안내가 새로 연 시트의 입력칸을 가리지 않음', async ({ page }, info) => {
  await enterDemo(page, '/');
  for (const t of ['첫째 업무', '둘째 업무']) {
    await page.getByTestId('quick-add-input').fill(t);
    await page.getByTestId('quick-add-input').press('Enter');
  }
  await expect(page.getByTestId('toast').first()).toBeVisible();
  if (isMobileProject(info)) await page.getByTestId('fab').click();
  else await page.getByTestId('quick-add').getByRole('button', { name: '자세히' }).click();
  await expect(page.getByTestId('task-editor')).toBeVisible();
  // 안내는 되돌리기·구분 바꾸기를 누를 수 있게 남기되, 시트의 입력칸·버튼을 하나도 덮지 않는다
  const toast = page.getByTestId('toast').last();
  await expect(toast).toBeVisible({ timeout: 1000 });
  await page.waitForTimeout(300); // 열리는 움직임이 끝날 때까지
  const t = (await toast.boundingBox())!;
  const covered = await page.getByTestId('task-editor').locator('button, input, textarea').evaluateAll(
    (els, b) => els.filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.top < b.y + b.height && r.bottom > b.y && r.left < b.x + b.width && r.right > b.x; }).map((e) => e.getAttribute('data-testid') ?? e.textContent),
    t,
  );
  expect(covered).toEqual([]);
});

test('검색한 업무가 완료에만 있으면 없다고 하지 않고 완료로 안내, 고른 상태 칩은 화면 안에', async ({ page }) => {
  await seed(page, MON, '/tasks', { tasks: [{ title: '우유 사기', status: 'done', completed_at: '2027-01-03T01:00:00.000Z' }] });
  await page.getByTestId('task-search').fill('우유');
  await expect(page.getByTestId('empty-state')).toContainText('완료한 업무에 1건');
  await page.getByTestId('search-elsewhere').click();
  await expect(row(page, '우유 사기')).toBeVisible();
  const box = (await page.getByTestId('status-chips').boundingBox())!;
  const chip = (await page.getByTestId('status-chip-done').boundingBox())!;
  expect(chip.x).toBeGreaterThanOrEqual(box.x - 1);
  expect(chip.x + chip.width).toBeLessThanOrEqual(box.x + box.width + 1);
});

test('연락처의 전화번호가 글자로 보임', async ({ page }) => {
  await enterDemo(page, '/businesses');
  await page.getByTestId('biz-row').filter({ hasText: '운영 사업체 A' }).locator('a').first().click();
  await page.getByTestId('contacts').getByRole('button', { name: /추가/ }).click();
  const box = page.getByTestId('contacts');
  await box.getByLabel('이름').fill('담당자 가');
  await box.getByLabel('전화', { exact: true }).fill('010-0000-0000');
  await box.locator('button[type=submit]').click();
  await expect(page.getByTestId('contacts').getByText('010-0000-0000')).toBeVisible();
});

test('주말에 만든 평일 일정은 그 주말이 아니라 다음 평일부터', async ({ page }) => {
  await seed(page, '2027-01-30T09:00:00+09:00', '/calendar', {
    events: [{ title: '오픈 점검', date: '2027-01-30', all_day: true, recurrence: { freq: 'weekly', interval: 1, weekdays: [1, 2, 3, 4, 5] } }],
  });
  await expect(page.getByTestId('day-panel')).not.toContainText('오픈 점검');
  await page.goto('/calendar?date=2027-02-01');
  await expect(page.getByTestId('day-panel')).toContainText('오픈 점검');
});

test('오늘까지 할 일만 보다가 검색하면, 다른 날의 진행할 업무로 안내', async ({ page }) => {
  await seed(page, MON, '/tasks?filter=today', {
    tasks: [{ title: '우유 사기', due_on: '2027-01-04' }, { title: '계약서 스캔' }, { title: '계약서 초안', status: 'done', completed_at: '2027-01-03T01:00:00.000Z' }, { title: '필름 인화' }],
  });
  await expect(page.getByTestId('task-row')).toHaveCount(1);
  await page.getByTestId('task-search').fill('계약서');
  await expect(page.locator('main')).toContainText('여기에는 없고, 진행할 업무에 1건 있어요');
  await page.getByTestId('search-elsewhere').click();
  await expect(page).not.toHaveURL(/filter=/);
  await expect(row(page, '계약서 스캔')).toBeVisible();
});

test('간편 보기: 오늘 일정은 4건이 넘어도 모두 보임', async ({ page }) => {
  await seed(page, '2027-01-04T14:00:00+09:00', '/settings', {
    events: ['09:30', '10:00', '11:00', '13:00', '15:30', '18:00'].map((t, i) => ({ title: `약속 ${i + 1}`, date: '2027-01-04', start_time: t })),
  });
  await page.locator('main').getByTestId('density-simple').click();
  await page.goto('/');
  await expect(page.getByTestId('today-events')).toContainText('약속 6');
  await expect(page.getByTestId('today-events').getByTestId('event-row')).toHaveCount(6);
});

test('키보드가 열린 시트에서 안내가 닫기 버튼을 덮지 않음', async ({ page }, info) => {
  test.skip(!isMobileProject(info), '모바일 전용');
  await seed(page, MON, '/tasks', { tasks: [{ title: '우유 사기' }, { title: '계약서 스캔' }] });
  // 휴대폰 키보드 흉내: 보이는 높이만 줄인다
  await page.evaluate(() => {
    const vv = window.visualViewport!;
    Object.defineProperty(vv, 'height', { configurable: true, get: () => window.innerHeight - 320 });
    vv.dispatchEvent(new Event('resize'));
  });
  await row(page, '우유 사기').getByTestId('task-check').click();
  await expect(toastEl(page)).toBeVisible();
  await row(page, '계약서 스캔').getByTestId('task-open').click();
  await expect(page.getByTestId('task-editor')).toHaveAttribute('data-keyboard', 'open');
  await expect(toastEl(page)).toBeVisible();
  const t = (await toastEl(page).boundingBox())!;
  const x = (await page.getByTestId('overlay-close').boundingBox())!;
  expect(t.x + t.width <= x.x || t.y + t.height <= x.y).toBe(true);
  await page.getByTestId('overlay-close').click();
  await expect(page.getByTestId('task-editor')).toHaveCount(0);
});

test('주말에 평일 반복을 고르면 첫 일정이 언제인지 미리 알림', async ({ page }) => {
  await seed(page, MON, '/calendar?date=2027-01-30', {});
  await page.getByTestId('day-add-event').click();
  await page.getByTestId('event-title').fill('아침 회의');
  await page.getByRole('button', { name: /반복·알림/ }).click();
  await page.getByTestId('event-editor').getByRole('radio', { name: '평일' }).click();
  await expect(page.getByTestId('event-editor')).toContainText('첫 일정은 2월 1일 (월)');
  await page.getByTestId('event-editor').getByRole('radio', { name: '매주' }).click();
  await expect(page.getByTestId('event-editor')).not.toContainText('첫 일정은');
});
