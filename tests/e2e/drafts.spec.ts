/**
 * 쓰던 내용 보호(7차, D60): 잘못 닫거나 새로 고쳐도 입력을 잃지 않는다.
 * 되살리는 것은 항상 사용자가 누를 때만. 저장하면 보관본은 남지 않는다.
 */
import { expect, test, type Page } from '@playwright/test';
import { enterDemo, isMobileProject, openNewTask } from './helpers';

const draftKeys = (p: Page) => p.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('dasom:draft:')));
const resumeToast = (p: Page) => p.getByTestId('toast').filter({ hasText: '저장하지 않고 닫았어요' });
/** 시트 바깥(어두운 곳)을 눌러 닫는다 */
const tapOutside = (p: Page) => p.mouse.click(5, 5);
const tomorrow = (p: Page) => p.getByTestId('task-editor').getByRole('button', { name: /^내일/ });
/** 한 번에 하나씩 확인: 시트가 완전히 닫힌 뒤 진행 */
const closed = (p: Page, id: string) => expect(p.getByTestId(id)).toHaveCount(0);

test('새 업무: 바깥을 눌러 닫아도 이어 쓰기로 되살려 저장, 보관본은 남지 않음', async ({ page }, info) => {
  await enterDemo(page, '/', { experience: 'basic' });
  await openNewTask(page, info);
  await page.getByTestId('task-title').fill('부가세 자료 정리');
  await tomorrow(page).click();
  await tapOutside(page);
  await closed(page, 'task-editor');
  await expect(resumeToast(page)).toBeVisible();
  await resumeToast(page).getByTestId('toast-action').click();
  await expect(page.getByTestId('task-title')).toHaveValue('부가세 자료 정리');
  await expect(tomorrow(page)).toHaveAttribute('aria-pressed', 'true');
  await page.getByTestId('task-save').click();
  await closed(page, 'task-editor');
  await expect(page.getByTestId('toast').filter({ hasText: '업무를 등록했어요' })).toBeVisible();
  await expect(resumeToast(page)).toHaveCount(0);
  expect(await draftKeys(page)).toEqual([]);
  await page.goto('/tasks');
  await expect(page.getByTestId('task-row').filter({ hasText: '부가세 자료 정리' })).toHaveCount(1);
});

test('아무것도 쓰지 않고 닫으면 묻지 않음', async ({ page }, info) => {
  await enterDemo(page, '/', { experience: 'basic' });
  await openNewTask(page, info);
  await tomorrow(page).click(); // 날짜만 눌러 본 것은 지킬 내용이 아니다
  await tapOutside(page);
  await closed(page, 'task-editor');
  await expect(page.getByTestId('toast')).toHaveCount(0);
  expect(await draftKeys(page)).toEqual([]);
});

test('업무 수정: 뒤로가기로 닫혀도 다음에 열 때 알려 주고, 누르기 전에는 채우지 않음', async ({ page }) => {
  await enterDemo(page, '/tasks');
  const row = page.getByTestId('task-row').first();
  const title = (await row.getByTestId('task-open').innerText()).split('\n')[0];
  await row.getByTestId('task-open').click();
  const memo = page.locator('#task-memo');
  const before = await memo.inputValue();
  await memo.fill('긴 메모를 쓰다가 뒤로가기를 눌렀다');
  await page.goBack();
  await closed(page, 'task-editor');
  await expect(resumeToast(page)).toBeVisible();

  await page.getByTestId('task-row').filter({ hasText: title }).first().getByTestId('task-open').click();
  await expect(page.getByTestId('draft-notice')).toContainText('쓰다 만 수정이 있어요');
  await expect(memo).toHaveValue(before); // 스스로 채우지 않는다
  await page.getByTestId('draft-resume').click();
  await expect(memo).toHaveValue('긴 메모를 쓰다가 뒤로가기를 눌렀다');
  await expect(page.getByTestId('draft-notice')).toHaveCount(0);
  await page.getByTestId('task-save').click();
  await closed(page, 'task-editor');
  expect(await draftKeys(page)).toEqual([]);
  await page.getByTestId('task-row').filter({ hasText: title }).first().getByTestId('task-open').click();
  await expect(memo).toHaveValue('긴 메모를 쓰다가 뒤로가기를 눌렀다');
  await expect(page.getByTestId('draft-notice')).toHaveCount(0);
});

test('새로 고침으로 화면이 사라져도 안내하고 되살림, 지우기를 누르면 완전히 지움', async ({ page }, info) => {
  await enterDemo(page, '/', { experience: 'basic' });
  await openNewTask(page, info);
  await page.getByTestId('task-title').fill('새로 고침 전 입력');
  await page.reload();
  const t = page.getByTestId('toast').filter({ hasText: '저장하지 못한 내용이 남아 있어요' });
  await expect(t).toBeVisible();
  await t.getByTestId('toast-action').click();
  await expect(page.getByTestId('task-title')).toHaveValue('새로 고침 전 입력');
  await tapOutside(page);
  await closed(page, 'task-editor');

  // 스스로 닫은 것은 앱을 다시 열어도 또 알리지 않는다(시트를 열 때만)
  await page.reload();
  await expect(page.getByTestId('home')).toBeVisible();
  await expect(page.getByTestId('toast')).toHaveCount(0);
  await openNewTask(page, info);
  await expect(page.getByTestId('draft-notice')).toContainText('새로 고침 전 입력');
  await expect(page.getByTestId('task-title')).toHaveValue('');
  await page.getByTestId('draft-discard').click();
  await expect(page.getByTestId('draft-notice')).toHaveCount(0);
  expect(await draftKeys(page)).toEqual([]);
});

test('예전 내용을 두고 새 업무를 저장해도 예전 내용은 사라지지 않음', async ({ page }, info) => {
  await enterDemo(page, '/', { experience: 'basic' });
  await openNewTask(page, info);
  await page.getByTestId('task-title').fill('먼저 쓰던 것');
  await tapOutside(page);
  await closed(page, 'task-editor');
  await openNewTask(page, info);
  await expect(resumeToast(page)).toHaveCount(0); // 시트 안에서 알려 주므로 떠 있던 안내는 걷는다
  await page.getByTestId('task-title').fill('급한 다른 업무');
  await expect(page.getByTestId('draft-notice')).toHaveCount(0); // 쓰는 동안은 방해하지 않는다
  await page.getByTestId('task-save').click();
  await closed(page, 'task-editor');
  await openNewTask(page, info);
  await expect(page.getByTestId('draft-notice')).toContainText('먼저 쓰던 것');
});

test('쓰다 만 것이 여러 개여도 서로 덮어쓰지 않고, 지우면 그다음 것을 알려 줌', async ({ page }, info) => {
  await enterDemo(page, '/', { experience: 'basic' });
  for (const title of ['첫 번째 쓰던 것', '두 번째 쓰던 것']) {
    await openNewTask(page, info);
    await page.getByTestId('task-title').fill(title);
    await tapOutside(page);
    await closed(page, 'task-editor');
  }
  await openNewTask(page, info);
  const notice = page.getByTestId('draft-notice');
  await expect(notice).toContainText('두 번째 쓰던 것');
  await page.getByTestId('draft-discard').click();
  await expect(notice).toContainText('첫 번째 쓰던 것');
  await page.getByTestId('draft-resume').click();
  await expect(page.getByTestId('task-title')).toHaveValue('첫 번째 쓰던 것');
  await page.getByTestId('task-save').click();
  await closed(page, 'task-editor');
  expect(await draftKeys(page)).toEqual([]);
});

test('이어 쓰는 사이 다른 창에서 같은 칸을 바꿨으면 알리고, 한 번 더 눌러야 내 글로 바꿈', async ({ page }) => {
  await enterDemo(page, '/tasks');
  const open = (p: Page, title: string) => p.getByTestId('task-row').filter({ hasText: title }).first().getByTestId('task-open').click();
  const title = (await page.getByTestId('task-row').first().getByTestId('task-open').innerText()).split('\n')[0];
  const memoIs = async (p: Page, text: string) => {
    await open(p, title);
    await expect(p.locator('#task-memo')).toHaveValue(text);
    await tapOutside(p);
    await closed(p, 'task-editor');
  };
  await open(page, title);
  await page.locator('#task-memo').fill('이 창에서 쓰다 만 메모');
  await tapOutside(page);
  await closed(page, 'task-editor');

  const other = await page.context().newPage();
  await other.goto('/tasks');
  await open(other, title);
  await other.locator('#task-memo').fill('다른 창에서 먼저 저장한 메모');
  await other.getByTestId('task-save').click();
  await closed(other, 'task-editor');

  await page.bringToFront();
  await open(page, title);
  await expect(page.getByTestId('draft-notice')).toContainText('그사이 이 항목이 바뀌었으니');
  await page.getByTestId('draft-resume').click();
  await page.getByTestId('task-save').click();
  await expect(page.getByTestId('toast').filter({ hasText: "'메모'이(가) 먼저 바뀌었어요" })).toBeVisible();
  await expect(page.getByTestId('task-editor')).toBeVisible();
  await other.bringToFront();
  await memoIs(other, '다른 창에서 먼저 저장한 메모'); // 아직 덮어쓰지 않았다
  await page.bringToFront();
  await page.getByTestId('task-save').click();
  await closed(page, 'task-editor');
  await memoIs(page, '이 창에서 쓰다 만 메모');
});

test('빠른 추가: 저장을 기다리지 않고 이어서 적을 수 있음', async ({ page }) => {
  await enterDemo(page, '/', { experience: 'basic' });
  const input = page.getByTestId('quick-add-input');
  await input.click();
  for (const t of ['하나', '둘', '셋']) await page.keyboard.type(`이어 적기 ${t}\n`);
  await expect(input).toHaveValue('');
  await expect(input).toBeFocused();
  expect(await draftKeys(page)).toEqual([]);
  await page.goto('/tasks');
  await expect(page.getByTestId('task-row').filter({ hasText: '이어 적기' })).toHaveCount(3);
});

test('일정·메모·사업체 시트도 같은 방식으로 지킴', async ({ page }) => {
  await enterDemo(page, '/notes', { experience: 'basic' });
  await page.getByTestId('note-quick-input').fill('먼저 적은 메모');
  await page.getByTestId('note-quick-save').click();
  await expect(page.getByTestId('note-row')).toHaveCount(1);
  const cases = [
    { path: '/calendar', open: 'day-add-event', editor: 'event-editor', input: 'event-title', text: '세무 상담 일정' },
    { path: '/notes', open: 'note-row', editor: 'note-editor', input: 'note-body', text: '회의에서 들은 내용' },
    { path: '/businesses', open: 'biz-add', editor: 'business-editor', input: 'biz-name', text: '새 사업체 이름' },
  ];
  for (const c of cases) {
    await page.goto(c.path);
    await page.getByTestId(c.open).first().click();
    await page.getByTestId(c.input).fill(c.text);
    await tapOutside(page);
    await closed(page, c.editor);
    await resumeToast(page).getByTestId('toast-action').click();
    await expect(page.getByTestId(c.input)).toHaveValue(c.text);
    await tapOutside(page);
    await closed(page, c.editor);
  }
  expect((await draftKeys(page)).length).toBe(3);
});

test('고치는 동안 다른 창에서 삭제되면 되살리는 방법을 알리고, 되살린 뒤 이어 쓸 수 있음', async ({ page }) => {
  await enterDemo(page, '/tasks');
  const row = page.getByTestId('task-row').first();
  const title = (await row.getByTestId('task-open').innerText()).split('\n')[0];
  await row.getByTestId('task-open').click();
  await page.locator('#task-memo').fill('삭제되기 전에 쓰던 메모');

  const other = await page.context().newPage();
  await other.goto('/tasks');
  await other.getByTestId('task-row').filter({ hasText: title }).first().getByTestId('task-open').click();
  await other.getByTestId('task-delete').click();
  await closed(other, 'task-editor');

  await page.bringToFront();
  await expect(page.getByTestId('toast').filter({ hasText: '휴지통에서 되살리면' })).toBeVisible();
  await other.goto('/settings/trash');
  await other.getByTestId('trash-item').filter({ hasText: title }).getByTestId('trash-restore').click();
  await expect(other.getByTestId('trash-item').filter({ hasText: title })).toHaveCount(0);

  await page.goto('/tasks');
  await page.getByTestId('task-row').filter({ hasText: title }).first().getByTestId('task-open').click();
  await page.getByTestId('draft-resume').click();
  await expect(page.locator('#task-memo')).toHaveValue('삭제되기 전에 쓰던 메모');
});

test('기본 체험에서 쓰던 내용은 예시 데이터 체험에 나오지 않음', async ({ page }, info) => {
  await enterDemo(page, '/', { experience: 'basic' });
  await openNewTask(page, info);
  await page.getByTestId('task-title').fill('기본 체험에서 쓰던 것');
  await tapOutside(page);
  await closed(page, 'task-editor');
  await page.evaluate(() => localStorage.setItem('dasom:demo:experience', 'sample'));
  await page.reload();
  await expect(page.getByTestId('home')).toBeVisible();
  await openNewTask(page, info);
  await expect(page.getByTestId('draft-notice')).toHaveCount(0);
});

test('메모를 업무로 전환: 시트에서 바꾼 구분·내용이 업무에 그대로', async ({ page }) => {
  await enterDemo(page, '/notes', { experience: 'basic' });
  await page.getByTestId('note-quick-input').fill('전환할 메모');
  await page.getByTestId('note-quick-save').click();
  await page.getByTestId('note-row').first().click();
  await page.getByTestId('note-body').fill('전환할 메모 고침');
  await page.getByTestId('note-owner').locator('button').filter({ hasText: '공통' }).first().click();
  await page.getByTestId('note-convert').click();
  await expect(page.getByTestId('task-editor')).toBeVisible();
  await expect(page.getByTestId('task-title')).toHaveValue('전환할 메모 고침');
  const saved = await page.evaluate(() => {
    const d = JSON.parse(localStorage.getItem('dasom:demo:v2:basic')!);
    return { task: d.tasks.at(-1).scope, note: d.notes.at(-1).scope, tasks: d.tasks.length };
  });
  expect(saved).toEqual({ task: 'common', note: 'common', tasks: 1 });
  await expect(resumeToast(page)).toHaveCount(0);
});

test('빠른 메모: 화면을 옮기고 새로 고쳐도 남고, 저장하면 지워짐', async ({ page }, info) => {
  await enterDemo(page, '/notes', { experience: 'basic' });
  await page.getByTestId('note-quick-input').fill('쓰다 만 메모');
  await page.getByTestId(isMobileProject(info) ? 'bottom-home' : 'sidebar-link-home').click();
  await expect(page.getByTestId('home')).toBeVisible();
  await page.goto('/notes');
  await expect(page.getByTestId('note-quick-input')).toHaveValue('쓰다 만 메모');
  await page.getByTestId('note-quick-save').click();
  await expect(page.getByTestId('note-quick-input')).toHaveValue('');
  await page.reload();
  await expect(page.getByTestId('note-row')).toHaveCount(1);
  await expect(page.getByTestId('note-quick-input')).toHaveValue('');
});

test('메모가 많으면 60건씩 보여 주고 더 보기로 이어서, 검색은 전체에서', async ({ page }) => {
  await enterDemo(page, '/notes', { experience: 'basic' });
  await page.evaluate(() => {
    const k = 'dasom:demo:v2:basic';
    const d = JSON.parse(localStorage.getItem(k)!);
    const at = (i: number) => new Date(Date.UTC(2026, 0, 1, 0, 200 - i)).toISOString();
    d.notes = Array.from({ length: 130 }, (_, i) => ({
      id: `n${i}`, owner_id: null, body: `메모 ${String(i).padStart(3, '0')}`, pinned: false, business_id: null, scope: 'personal',
      converted_task_id: null, visibility: 'private', deleted_at: null, version: 1, created_at: at(i), updated_at: at(i),
    }));
    localStorage.setItem(k, JSON.stringify(d));
  });
  await page.reload();
  await expect(page.getByTestId('note-row')).toHaveCount(60);
  await expect(page.getByTestId('note-more')).toContainText('70건');
  await page.getByTestId('note-more').click();
  await expect(page.getByTestId('note-row')).toHaveCount(120);
  await page.getByTestId('note-more').click();
  await expect(page.getByTestId('note-row')).toHaveCount(130);
  await expect(page.getByTestId('note-more')).toHaveCount(0);
  await page.locator('#note-search').fill('메모 129');
  await expect(page.getByTestId('note-row')).toHaveCount(1);
});

test('저장된 기록이 깨져 읽지 못하면: 알리고 새로 시작하되 원본은 따로 남김', async ({ page }) => {
  await enterDemo(page, '/', { experience: 'basic' });
  await page.getByTestId('quick-add-input').fill('소중한 업무');
  await page.getByTestId('quick-add-input').press('Enter');
  await expect(page.getByTestId('task-row').filter({ hasText: '소중한 업무' })).toBeVisible();
  const broken = await page.evaluate(() => {
    const k = 'dasom:demo:v2:basic';
    const v = localStorage.getItem(k)!.slice(0, -5);
    localStorage.setItem(k, v);
    return v;
  });
  await page.reload();
  await expect(page.getByTestId('toast').filter({ hasText: '원본은 지우지 않고' })).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('dasom:demo:v2:basic:unreadable'))).toBe(broken);
  await page.reload();
  await expect(page.getByTestId('home')).toBeVisible();
  await expect(page.getByTestId('toast')).toHaveCount(0); // 한 번만 알린다

  // 또 깨져도 처음 원본은 그대로 두고 옆에 남긴다
  await page.evaluate(() => localStorage.setItem('dasom:demo:v2:basic', '{두 번째로 깨진 기록'));
  await page.reload();
  await expect(page.getByTestId('home')).toBeVisible();
  const kept = await page.evaluate(() => ['', '-2'].map((s) => localStorage.getItem(`dasom:demo:v2:basic:unreadable${s}`)));
  expect(kept).toEqual([broken, '{두 번째로 깨진 기록']);
});

test('편집 시트를 열면 지금 고른 구분이 가려지지 않고 보임', async ({ page }, info) => {
  await enterDemo(page, '/');
  const chosen = async (picker: string) => {
    const row = page.getByTestId(picker);
    const [r, c] = [(await row.boundingBox())!, (await row.locator('[aria-checked=true]').boundingBox())!];
    expect(c.x, '왼쪽이 잘림').toBeGreaterThanOrEqual(r.x - 1);
    expect(c.x + c.width, '오른쪽이 잘림').toBeLessThanOrEqual(r.x + r.width + 1);
    return row.locator('[aria-checked=true]').innerText();
  };
  await openNewTask(page, info);
  expect(await chosen('owner-picker')).toBe('개인');
  await tapOutside(page);
  await closed(page, 'task-editor');
  // 맨 끝 사업체의 메모
  await page.goto('/notes');
  await page.getByTestId('note-row').filter({ hasText: 'OEM 후보 비교' }).click();
  expect(await chosen('note-owner')).toBe('화장품');
});

test('안내가 떠 있는 동안에도 추가(+) 버튼을 바로 누를 수 있음', async ({ page }, info) => {
  test.skip(!isMobileProject(info), '+ 버튼은 모바일·태블릿에만 있음');
  await enterDemo(page, '/', { experience: 'basic' });
  await openNewTask(page, info);
  await page.getByTestId('task-title').fill('실수로 닫은 업무');
  await tapOutside(page);
  await closed(page, 'task-editor');
  const t = resumeToast(page);
  await expect(t).toBeVisible();
  await t.evaluate((el) => Promise.all(el.getAnimations({ subtree: true }).map((a) => a.finished)));
  const [a, b] = [(await t.boundingBox())!, (await page.getByTestId('fab').boundingBox())!];
  expect(a.y + a.height, '안내가 + 버튼을 덮음').toBeLessThanOrEqual(b.y);
  await page.getByTestId('fab').click({ timeout: 1500 });
  await expect(page.getByTestId('task-editor')).toBeVisible();
});

test('안내에 손가락·마우스를 올려 둔 동안에는 사라지지 않음', async ({ page }, info) => {
  test.skip(isMobileProject(info), '마우스 확인은 PC에서');
  await enterDemo(page, '/', { experience: 'basic' });
  await page.getByTestId('quick-add-input').fill('짧은 안내');
  await page.getByTestId('quick-add-input').press('Enter');
  const t = page.getByTestId('toast').first();
  await t.hover();
  await page.waitForTimeout(6000);
  await expect(t).toBeVisible();
  await page.mouse.move(5, 5);
  await expect(t).toHaveCount(0);

  // 멈춰 있는 마우스 아래로 안내가 나타난 것은 '올려 둔 것'이 아니다 → 그대로 사라진다
  await page.getByTestId('quick-add-input').fill('자리 확인');
  await page.getByTestId('quick-add-input').press('Enter');
  const box = (await page.getByTestId('toast').first().boundingBox())!;
  await expect(page.getByTestId('toast')).toHaveCount(0, { timeout: 9000 });
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.getByTestId('quick-add-input').fill('멈춘 마우스');
  await page.getByTestId('quick-add-input').press('Enter');
  await expect(page.getByTestId('toast')).toHaveCount(1);
  await expect(page.getByTestId('toast')).toHaveCount(0, { timeout: 9000 });
});

test('빠른 메모: 두 창에 같은 글이 떠 있을 때 한 창에서 저장하면, 다른 창의 다음 메모가 덮어쓰지 않음', async ({ page }) => {
  await enterDemo(page, '/notes', { experience: 'basic' });
  const input = (p: Page) => p.getByTestId('note-quick-input');
  await input(page).fill('첫 메모');
  const other = await page.context().newPage();
  await other.goto('/notes');
  await expect(input(other)).toHaveValue('첫 메모'); // 쓰던 글이 되살아난다
  await other.getByTestId('note-quick-save').click();
  await expect(input(other)).toHaveValue('');
  await page.bringToFront();
  await expect(input(page)).toHaveValue(''); // 이미 저장된 글이므로 비운다
  await input(page).fill('둘째 메모');
  await page.getByTestId('note-quick-save').click();
  await expect(input(page)).toHaveValue('');
  for (const t of ['첫 메모', '둘째 메모']) await expect(page.getByTestId('note-row').filter({ hasText: t })).toHaveCount(1);
  expect(await draftKeys(page)).toEqual([]);
});

test('연락처: 다른 창에서 바꾼 전화번호를 되돌리지 않고, 고치다가 다른 연락처를 눌러도 이어 쓸 수 있음', async ({ page }) => {
  await enterDemo(page, '/businesses', { experience: 'basic' });
  await page.getByTestId('biz-row').first().locator('a').first().click();
  const box = (p: Page) => p.getByTestId('contacts');
  const field = (p: Page, label: string) => box(p).getByLabel(label, { exact: true });
  const save = (p: Page) => box(p).getByRole('button', { name: '저장', exact: true }).click();
  for (const name of ['시험 담당 갑', '시험 담당 을']) {
    await box(page).getByRole('button', { name: '추가' }).click();
    await field(page, '이름').fill(name);
    await save(page);
    await expect(field(page, '이름')).toHaveCount(0);
  }
  const pick = (p: Page, name: string) => box(p).getByRole('button').filter({ hasText: name }).first().click();

  // 이 창은 메모만, 다른 창은 전화번호만 고친다
  await pick(page, '시험 담당 갑');
  await field(page, '메모').fill('이 창에서 적은 메모');
  const other = await page.context().newPage();
  await other.goto(page.url());
  await pick(other, '시험 담당 갑');
  await field(other, '전화').fill('010-0000-1111');
  await save(other);
  await expect(field(other, '이름')).toHaveCount(0);
  await page.bringToFront();
  await save(page);
  await expect(field(page, '이름')).toHaveCount(0);
  await pick(page, '시험 담당 갑');
  await expect(field(page, '전화')).toHaveValue('010-0000-1111');
  await expect(field(page, '메모')).toHaveValue('이 창에서 적은 메모');

  // 고치던 중 다른 연락처를 누름 → 이어 쓰기로 되살린다
  await field(page, '메모').fill('이 창에서 적은 메모에 길게 덧붙임');
  await pick(page, '시험 담당 을');
  await expect(field(page, '이름')).toHaveValue('시험 담당 을');
  await resumeToast(page).getByTestId('toast-action').click();
  await expect(field(page, '이름')).toHaveValue('시험 담당 갑');
  await expect(field(page, '메모')).toHaveValue('이 창에서 적은 메모에 길게 덧붙임');
  await save(page);
  await expect(field(page, '이름')).toHaveCount(0);

  // 쓰다가 다른 화면에 다녀와도 그대로, 닫은 뒤 다른 화면에서 이어 쓰기를 눌러도 되살아난다
  await pick(page, '시험 담당 갑');
  await field(page, '역할').fill('쓰다 만 역할');
  const back = page.url();
  await page.locator('a[href="/tasks"]:visible').first().click();
  await expect(page).toHaveURL(/\/tasks/);
  await page.goBack();
  await expect(page).toHaveURL(back);
  await expect(field(page, '역할')).toHaveValue('쓰다 만 역할');
  await box(page).getByRole('button', { name: '닫기' }).click();
  await page.locator('a[href="/tasks"]:visible').first().click();
  await expect(page).toHaveURL(/\/tasks/);
  await resumeToast(page).getByTestId('toast-action').click();
  await expect(field(page, '역할')).toHaveValue('쓰다 만 역할');
  await expect(field(page, '역할')).toBeInViewport();
  // 닫고 다른 화면에 갔다가 돌아온 뒤에 눌러도 되살아난다
  await box(page).getByRole('button', { name: '닫기' }).click();
  await page.locator('a[href="/tasks"]:visible').first().click();
  await expect(page).toHaveURL(/\/tasks/);
  await page.goBack();
  await expect(box(page)).toBeVisible();
  await expect(field(page, '역할')).toHaveCount(0);
  await resumeToast(page).getByTestId('toast-action').click();
  await expect(field(page, '역할')).toHaveValue('쓰다 만 역할');
  await save(page);
  await expect(field(page, '이름')).toHaveCount(0);

  // 바꾼 것이 없으면 다른 연락처로 옮겨도 묻지 않는다
  await pick(page, '시험 담당 갑');
  await pick(page, '시험 담당 을');
  await expect(resumeToast(page)).toHaveCount(0);
});

test('빠른 추가: 이 기기의 저장 공간이 가득 차 저장도 보관도 못 하면, 적은 글이 입력칸에 남음', async ({ page }) => {
  await enterDemo(page, '/', { experience: 'basic' });
  await page.evaluate(() => {
    const set = Storage.prototype.setItem;
    Storage.prototype.setItem = function (k: string, v: string) {
      if (k.startsWith('dasom:d')) throw new DOMException('full', 'QuotaExceededError');
      set.call(this, k, v);
    };
  });
  const input = page.getByTestId('quick-add-input');
  await input.fill('사라지면 안 되는 할 일');
  await input.press('Enter');
  await expect(page.getByTestId('toast').filter({ hasText: '적은 글은 입력칸에 있어요' })).toBeVisible();
  await expect(input).toHaveValue('사라지면 안 되는 할 일');
});
