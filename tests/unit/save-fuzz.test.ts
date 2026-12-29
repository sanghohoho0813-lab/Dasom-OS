/**
 * 무작위 저장 순서(7차, D70): 두 기기가 같은 사업체를 뒤섞어 고칠 때, 다른 기기가 적은 것을 '보지도 못한 채' 덮어쓰지 않는다.
 * 저장 코드(store·useEditBase·actions)는 몇 가지 경우만 손으로 써 봐서는 빈틈이 남았다. 순서 1,200가지를 늘 같은 씨앗으로 돌린다.
 */
import { expect, it, vi } from 'vitest';

vi.stubGlobal('window', { setTimeout: () => 0, location: { assign: () => undefined } });
vi.stubGlobal('BroadcastChannel', undefined);

import { createEditSession } from '@/components/editors/useEditBase';
import { updateBusiness } from '@/lib/actions';
import { makeBusiness } from '@/lib/factory';
import { ConflictError, NetworkError, type Repository } from '@/lib/repo/types';
import { initData, patchRow, refreshData, useData } from '@/lib/store';
import type { Business, BusinessInfo, DataSnapshot } from '@/lib/types';

/** 씨앗이 같으면 늘 같은 순서 */
function random(seed: number) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const PLAIN = ['name', 'color', 'sort_order', 'icon'] as const;
const INFO = ['ceo', 'address', 'tax_accountant'] as const;
type Cells = Record<string, unknown>;
const cells = (b: Business): Cells => ({
  ...Object.fromEntries(PLAIN.map((k) => [k, b[k]])),
  ...Object.fromEntries(INFO.map((k) => [`info.${k}`, b.info[k] ?? null])),
});
const put = (b: Business, cell: string, v: unknown): Partial<Business> =>
  cell.startsWith('info.') ? { info: { ...b.info, [cell.slice(5) as keyof BusinessInfo]: v } } : { [cell]: v };

async function play(seed: number, netFail: number, loadFail: number): Promise<string[]> {
  const rand = random(seed);
  const pick = <X>(list: readonly X[]) => list[Math.floor(rand() * list.length)];
  /** 네트워크처럼 들쭉날쭉한 시간(실제로 기다리지 않는다) */
  const delay = async (max: number) => {
    for (let n = Math.floor(rand() * max); n > 0; n--) await Promise.resolve();
  };
  let row = makeBusiness({ name: '처음', kind: 'existing', info: { ceo: '처음', address: '처음', tax_accountant: '처음' } });
  const log: string[] = [];
  const lost: string[] = [];
  /** 이 화면에 한 번이라도 보인 다른 기기의 값 */
  const seen = new Set<unknown>();
  /** 내가 넣은 값마다, 넣을 때 이미 보고 있던 다른 기기의 값 */
  const knew = new Map<unknown, Set<unknown>>();
  const theirs = (v: unknown) => String(v).startsWith('저쪽');

  let ready = false; // 첫 화면은 제대로 읽는다
  const server = {
    mode: 'live',
    async load() {
      await delay(20);
      if (ready && rand() < loadFail) throw new NetworkError();
      const businesses = [row];
      await delay(20);
      return { profile: { user_id: null, display_name: '', preferences: {}, version: 1, updated_at: null }, businesses, milestones: [], contacts: [], links: [], tasks: [], events: [], notes: [] } as DataSnapshot;
    },
    async update(_t: string, _id: string, patch: Partial<Business>, expected: number) {
      await delay(20);
      if (rand() < netFail) throw new NetworkError();
      if (row.version !== expected) throw new ConflictError();
      const was = cells(row);
      row = { ...row, ...patch, version: row.version + 1 };
      const is = cells(row);
      for (const k of Object.keys(was)) if (was[k] !== is[k] && theirs(was[k]) && !knew.get(is[k])?.has(was[k])) lost.push(`${k}: ${was[k]} → ${is[k]}`);
      const saved = row;
      await delay(20);
      if (rand() < netFail) throw new NetworkError(); // 저장은 됐는데 답을 잃음
      return saved;
    },
  } as unknown as Repository;

  await initData(server);
  expect(useData.getState().businesses.map((b) => b.id)).toEqual([row.id]);
  ready = true;
  const stop = useData.subscribe((s) => Object.values(cells(s.businesses[0])).filter(theirs).forEach((v) => seen.add(v)));
  const jobs: Promise<unknown>[] = [];
  for (let n = 1; n <= 8; n++) {
    const turn = rand();
    const mine = useData.getState().businesses[0];
    if (turn < 0.35) {
      const cell = pick(Object.keys(cells(row)));
      row = { ...row, ...put(row, cell, `저쪽 ${n}`), version: row.version + 1 };
      log.push(`저쪽 ${cell}`);
    } else if (turn < 0.92) {
      const tap = turn < 0.65;
      const cell = tap ? pick(['sort_order', 'icon']) : pick(['name', 'color', ...INFO.map((k) => `info.${k}`)]);
      const value = `이쪽 ${n}`;
      knew.set(value, new Set(seen));
      log.push(`${tap ? '누름' : '시트'} ${cell}`);
      if (tap) jobs.push(patchRow('businesses', mine.id, put(mine, cell, value)));
      else jobs.push(createEditSession('businesses', mine).submit({ name: mine.name, color: mine.color, info: mine.info, ...put(mine, cell, value) }, (p, e) => updateBusiness(mine.id, p, e)));
    } else {
      log.push('다시 읽기');
      jobs.push(refreshData({ fresh: rand() < 0.5 }));
    }
    if (rand() < 0.6) await delay(80);
  }
  await Promise.all(jobs);
  await new Promise((done) => setTimeout(done, 0)); // 뒤에서 도는 다시 읽기까지 끝낸다(다음 순서로 새지 않게)
  stop();
  return lost.map((l) => `씨앗 ${seed}: ${l} [${log.join(' · ')}]`);
}

it.each([
  ['끊김 없음', 0, 0],
  ['다시 읽기가 가끔 실패', 0, 0.4],
  ['저장이 가끔 끊기거나 답을 잃음', 0.15, 0],
  ['둘 다', 0.15, 0.3],
])('다른 기기가 적은 것을 모르고 덮어쓰지 않는다: %s', async (_name, netFail, loadFail) => {
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  const lost: string[] = [];
  for (let seed = 1; seed <= 300; seed++) lost.push(...(await play(seed * 7919, netFail, loadFail)));
  expect(lost).toEqual([]);
});
