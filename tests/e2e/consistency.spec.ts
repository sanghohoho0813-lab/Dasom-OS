import { expect, test, type Page } from '@playwright/test';
import { enterDemo, openNewTask, toastEl } from './helpers';

/** 화면에 적힌 것과 실제로 일어나는 일이 같은지(7차 마무리, D66): 반복 회차, 일정 시각, 되돌리기, 숫자와 목록 */
const NOW = new Date('2026-12-29T10:00:00+09:00');
const KEY = 'dasom:demo:v2:sample';
type Row = Record<string, unknown> & { id: string; title: string };
const stored = (p: Page, table: 'tasks' | 'events') => p.evaluate(([k, t]) => JSON.parse(localStorage.getItem(k)!)[t], [KEY, table]) as Promise<Row[]>;
const row = (p: Page, title: string) => p.getByTestId('task-row').filter({ hasText: title });

/** 예시 데이터의 업무·일정을 이것으로 바꾸고 화면을 연다 */
async function seed(page: Page, path: string, data: { tasks?: object[]; events?: object[] }) {
  await page.clock.install({ time: NOW });
  await enterDemo(page, '/tasks');
  await page.evaluate(
    ([key, d]) => {
      const s = JSON.parse(localStorage.getItem(key as string)!);
      const { tasks, events } = d as { tasks?: object[]; events?: object[] };
      const make = (base: object, rows?: object[]) => (rows ? rows.map((r, i) => ({ ...base, id: `00000000-0000-4000-8000-00000000000${i}`, version: 1, deleted_at: null, business_id: null, scope: 'personal', ...r })) : null);
      s.tasks = make(s.tasks[0], tasks) ?? s.tasks;
      s.events = make(s.events[0], events) ?? s.events;
      localStorage.setItem(key as string, JSON.stringify(s));
    },
    [KEY, data] as const,
  );
  await page.goto(path);
  await expect(page.locator('main#main')).toBeVisible();
}
const task = (t: object) => ({
  status: 'todo', priority: 'normal', memo: null, due_on: null, due_time: null, waiting_on: null, waiting_since: null, requested_on: null, expected_reply_on: null,
  next_check_on: null, recurrence: null, completed_at: null, spawned_task_id: null, source_note_id: null, created_at: NOW.toISOString(), updated_at: NOW.toISOString(), ...t,
});
const event = (e: object) => ({ all_day: false, start_time: null, end_time: null, location: null, memo: null, recurrence: null, reminder_minutes: null, ...e });

test('매월 반복 업무의 마감일을 옮기면 다음 회차도 화면에 적힌 날로', async ({ page }) => {
  await seed(page, '/tasks', { tasks: [task({ title: '임대료 이체', due_on: '2027-01-25', recurrence: { freq: 'monthly', interval: 1, day: 25 } })] });
  await row(page, '임대료 이체').getByTestId('task-open').click();
  const sheet = page.getByTestId('task-editor');
  await expect(sheet).toContainText('매월 25일');
  await sheet.getByTestId('task-due').locator('input[type=date]').fill('2027-01-10');
  await expect(sheet).toContainText('매월 10일');
  await page.getByTestId('task-save').click();
  await expect(sheet).toBeHidden();
  await row(page, '임대료 이체').getByTestId('task-check').click();
  await expect(toastEl(page)).toContainText('다음 반복 2.10');
  expect((await stored(page, 'tasks')).filter((t) => t.status !== 'done').map((t) => t.due_on)).toEqual(['2027-02-10']);
});

test('완료를 되돌리면 회신 대기·진행 중 상태와 기다린 날수가 그대로', async ({ page }) => {
  const since = '2026-12-24T01:00:00.000Z';
  await seed(page, '/tasks', { tasks: [task({ title: '견적 회신', status: 'waiting', waiting_on: '거래처', waiting_since: since }), task({ title: '도면 검토', status: 'doing' })] });
  for (const title of ['견적 회신', '도면 검토']) {
    if (title === '견적 회신') await page.getByTestId('status-chip-waiting').click();
    else await page.getByTestId('status-chip-open').click();
    await row(page, title).getByTestId('task-check').click();
    await page.getByTestId('toast').filter({ hasText: '완료했어요' }).first().getByRole('button', { name: '되돌리기' }).click();
    await expect.poll(async () => (await stored(page, 'tasks')).find((t) => t.title === title)?.status).toBe(title === '견적 회신' ? 'waiting' : 'doing');
  }
  expect((await stored(page, 'tasks')).find((t) => t.title === '견적 회신')?.waiting_since).toBe(since);
});

test('일정: 종료가 시작보다 빠르면 저장하지 않고 이유를 알림', async ({ page }) => {
  await seed(page, '/calendar?date=2026-12-29', { events: [event({ title: '정기 미팅', date: '2026-12-29', start_time: '10:00', end_time: '11:00' })] });
  await page.getByRole('button', { name: /정기 미팅/ }).first().click();
  const save = page.getByTestId('event-save');
  await page.getByTestId('event-start').fill('14:00');
  await expect(page.getByTestId('event-time-error')).toContainText('종료가 시작보다 빨라요');
  await expect(save).toBeDisabled();
  await page.getByTestId('event-start').fill('');
  await expect(page.getByTestId('event-time-error')).toContainText('시작 시각도');
  await page.getByTestId('event-start').fill('14:00');
  await page.getByTestId('event-end').fill('15:00');
  await expect(page.getByTestId('event-time-error')).toBeHidden();
  await save.click();
  await expect(page.getByTestId('event-editor')).toBeHidden();
  expect((await stored(page, 'events'))[0]).toMatchObject({ start_time: '14:00', end_time: '15:00' });
});

test('숫자를 누르면 그 숫자만큼 나온다: 오늘 할 일에서 상태 바꾸기, 개인·공통', async ({ page }) => {
  await seed(page, '/', {
    tasks: [
      task({ title: '오늘 마감 업무', due_on: '2026-12-29' }),
      task({ title: '공통 서류 정리', scope: 'common' }),
      task({ title: '답을 기다리는 업무', status: 'waiting', waiting_since: NOW.toISOString() }),
    ],
  });
  await page.goto('/tasks?filter=today');
  await expect(page.getByTestId('task-row')).toHaveCount(1);
  await page.getByTestId('status-chip-waiting').click();
  await expect(row(page, '답을 기다리는 업무')).toBeVisible();
  await page.goto('/businesses');
  const line = page.getByTestId('personal-row');
  await expect(line).toContainText('열린 업무 3건');
  await line.click();
  await expect(page).toHaveURL(/biz=self/);
  await expect(row(page, '공통 서류 정리')).toBeVisible();
});

test('회신을 기다리다 마감이 지난 업무는 홈과 AI 점검에서도 확인 필요로', async ({ page }) => {
  await seed(page, '/', { tasks: [task({ title: '계약서 회신', status: 'waiting', waiting_since: '2026-12-28T01:00:00.000Z', due_on: '2026-12-20', expected_reply_on: '2027-01-10' })] });
  await expect(page.getByTestId('home-summary')).toContainText('확인 필요 1');
  await expect(row(page, '계약서 회신').first()).toContainText('9일 지남');
});

test('PC에서 날짜를 이어 적어도 연도가 네 자리로', async ({ page }, info) => {
  await enterDemo(page, '/tasks');
  await openNewTask(page, info);
  await page.getByTestId('task-title').fill('날짜 직접 적기');
  const date = page.getByTestId('task-due').locator('input[type=date]');
  await expect(date).toHaveAttribute('max', '9999-12-31');
  // 덮인 입력칸 전체가 달력 버튼이다
  const area = await date.evaluate((e) => {
    const s = getComputedStyle(e, '::-webkit-calendar-picker-indicator');
    return [parseFloat(s.width) / e.clientWidth, s.position];
  });
  expect(area).toEqual([expect.closeTo(1, 1), 'absolute']);
  // 이 시험 브라우저의 날짜 칸 순서는 월·일·연도
  await date.focus();
  await page.keyboard.type('01052027');
  await expect(date).toHaveValue('2027-01-05');
  await page.keyboard.press('Escape');

  // 이미 날짜가 들어 있는 칸(일정)에서 고쳐 적어도 오늘로 되돌아가지 않는다. 연도를 덜 적고 나가면 원래 날짜로
  await page.goto('/calendar?date=2026-12-29');
  await page.locator('[data-testid=fab-event]:visible, button:has-text("일정 추가"):visible').first().click();
  const when = page.getByTestId('event-date').locator('input[type=date]');
  await when.fill('2026-12-29');
  await when.focus();
  await page.keyboard.type('01052027');
  await expect(when).toHaveValue('2027-01-05');
  await page.getByTestId('event-title').focus();
  await when.focus();
  await page.keyboard.type('010527');
  await page.getByTestId('event-title').focus();
  await expect(when).toHaveValue('2027-01-05');
});

test('일정 시각을 옮기면 옮긴 시각에 다시 알림', async ({ page }) => {
  await seed(page, '/calendar?date=2026-12-29', { events: [event({ title: '방문 상담', date: '2026-12-29', start_time: '10:20', reminder_minutes: 30 })] });
  const alarm = (at: string) => page.getByTestId('toast').filter({ hasText: `일정 알림 · 오늘 ${at} 방문 상담` });
  await page.clock.fastForward(31_000); // 30초마다 확인한다
  await expect(alarm('10:20')).toBeVisible();
  await page.getByRole('button', { name: /방문 상담/ }).last().click();
  await page.getByTestId('event-start').fill('15:00');
  await page.getByTestId('event-save').click();
  await expect(page.getByTestId('event-editor')).toBeHidden();
  await page.clock.fastForward('04:35:00');
  await expect(alarm('15:00')).toBeVisible();
});

test('CSV의 시각은 한국 시간, 업무를 지운 메모에는 전환 표시 없음, 초기화 뒤 이름 칸도 저장된 이름으로', async ({ page }) => {
  await seed(page, '/settings', { tasks: [task({ title: '아침에 끝낸 업무', status: 'done', completed_at: '2026-12-28T22:30:00.000Z', created_at: '2026-12-28T15:10:00.000Z' })] });
  const file = page.waitForEvent('download');
  await page.getByTestId('export-csv').click();
  const chunks: Buffer[] = [];
  for await (const c of await (await file).createReadStream()) chunks.push(c as Buffer);
  const line = Buffer.concat(chunks).toString('utf8').split('\r\n')[1];
  expect(line).toContain('"2026-12-29 07:30"');
  expect(line).toContain('"2026-12-29 00:10"');

  const name = page.getByTestId('display-name');
  const before = await name.inputValue();
  await name.fill('바꾼 이름');
  await name.press('Enter');
  await expect(page.getByTestId('toast').filter({ hasText: '이름을 저장했어요' })).toBeVisible();
  await expect(name).toHaveValue('바꾼 이름');
  await page.getByTestId('demo-reset').click();
  await page.getByTestId('demo-reset').click(); // 두 번 눌러 확인
  await expect(name).toHaveValue(before);

  await page.goto('/notes');
  await page.getByTestId('note-quick').locator('textarea').fill('업무로 바꿀 메모');
  await page.getByTestId('note-quick-save').click();
  const note = page.getByTestId('note-row').filter({ hasText: '업무로 바꿀 메모' });
  await note.click();
  await page.getByRole('button', { name: '이 메모를 업무로 전환' }).click();
  await page.keyboard.press('Escape');
  await expect(note).toContainText('업무로 전환됨');
  await page.goto('/tasks');
  await row(page, '업무로 바꿀 메모').getByTestId('task-open').click();
  await page.getByTestId('task-delete').click();
  await page.goto('/notes');
  await expect(note).toBeVisible();
  await expect(note).not.toContainText('업무로 전환됨');
});

test('시트를 열고 바로 이어 쓰면 있던 글 뒤에 붙음(새 업무·기존 업무·긴 메모)', async ({ page }) => {
  await seed(page, '/', { tasks: [task({ title: '견적 확인' })] });
  await page.getByTestId('quick-add-input').first().fill('도면 요청');
  await page.getByTestId('quick-add').first().getByRole('button', { name: /자세히/ }).click();
  const title = page.getByTestId('task-title');
  await expect(title).toBeFocused();
  await page.keyboard.type(' 보내기');
  await expect(title).toHaveValue('도면 요청 보내기');
  await page.keyboard.press('Escape');

  await page.goto('/tasks');
  await row(page, '견적 확인').getByTestId('task-open').click();
  await expect(title).toBeFocused();
  await page.keyboard.type(' 전화');
  await expect(title).toHaveValue('견적 확인 전화');
  await page.keyboard.press('Escape');

  await page.goto('/notes');
  await page.getByTestId('note-row').first().click();
  const body = page.getByTestId('note-body');
  const before = await body.inputValue();
  await expect(body).toBeFocused();
  await page.keyboard.type(' 끝');
  await expect(body).toHaveValue(`${before} 끝`);
});

test('반복 업무의 마감일을 지우면 화면에 적힌 날도 오늘 기준, 저장·다음 회차와 같음', async ({ page }) => {
  await seed(page, '/tasks', { tasks: [task({ title: '월세 이체', due_on: '2027-01-31', recurrence: { freq: 'monthly', interval: 1, day: 31 } })] });
  await row(page, '월세 이체').getByTestId('task-open').click();
  const sheet = page.getByTestId('task-editor');
  await expect(sheet).toContainText('매월 31일');
  await sheet.getByTestId('task-due').getByRole('button', { name: '지우기' }).click();
  await expect(sheet).toContainText('매월 29일');
  await page.getByTestId('task-save').click();
  await expect(sheet).toBeHidden();
  expect((await stored(page, 'tasks'))[0]).toMatchObject({ due_on: '2026-12-29', recurrence: { day: 29 } });
});
