/**
 * 홈 인사말(D58): 희망적인 문장 중 하나, 새로 고침마다 직전과 다른 문장, 메뉴를 오가는 동안은 그대로.
 * 서버에서 그린 첫 화면과 어긋나 생기는 오류(하이드레이션)가 없어야 한다.
 */
import { expect, test, type Page } from '@playwright/test';
import { GREETINGS } from '../../src/lib/greeting';
import { enterDemo, isMobileProject } from './helpers';

async function readGreeting(page: Page): Promise<string> {
  const h1 = page.getByTestId('home-greeting');
  await expect(h1).toBeVisible();
  // 보이는 문장만(자리 잡기용 숨은 문장은 바로 사라진다)
  await expect(h1.locator('.invisible')).toHaveCount(0);
  const text = (await h1.innerText()).trim();
  const msg = GREETINGS.find((g) => text.endsWith(g));
  expect(msg, `목록에 없는 인사말: ${text}`).toBeTruthy();
  return msg!;
}

test('새로 고침할 때마다 다른 희망 문장, 메뉴를 오가는 동안은 그대로', async ({ page }, info) => {
  const errors: string[] = [];
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  page.on('pageerror', (e) => errors.push(e.message));

  await enterDemo(page, '/');
  const seen: string[] = [await readGreeting(page)];
  for (let i = 0; i < 4; i++) {
    await page.reload();
    const g = await readGreeting(page);
    expect(g, '바로 앞과 같은 문장이 다시 나옴').not.toBe(seen[seen.length - 1]);
    seen.push(g);
  }

  // 메뉴 이동 후 돌아와도 같은 문장(화면이 바뀔 때마다 문장이 바뀌지 않음)
  const before = seen[seen.length - 1];
  const menu = (id: string) => page.getByTestId(isMobileProject(info) ? `bottom-${id}` : `sidebar-link-${id}`);
  await menu('tasks').click();
  await expect(page.getByTestId('tasks-page')).toBeVisible();
  await menu('home').click();
  await expect(page.getByTestId('home')).toBeVisible();
  expect(await readGreeting(page)).toBe(before);

  expect(errors, errors.join('\n')).toEqual([]);
});
