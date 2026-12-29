/**
 * 무작위 순서(7차, D71): 반복 업무를 완료하고 푸는 사이에 다른 기기가 같은 업무를 고치고, 저장·읽기가 가끔 끊긴다.
 * 어떤 순서로 겹쳐도 '완료했는데 다음 회차가 없는'(반복이 끊긴) 상태로 남지 않는다. 늘 같은 씨앗으로 돌린다.
 */
import { expect, it, vi } from 'vitest';

vi.stubGlobal('window', { setTimeout: () => 0, location: { assign: () => undefined } });
vi.stubGlobal('BroadcastChannel', undefined);

import { completeTask, reopenTask, updateTask } from '@/lib/actions';
import { makeTask } from '@/lib/factory';
import { ConflictError, NetworkError, TakenError, type Repository } from '@/lib/repo/types';
import { initData, refreshData, useData } from '@/lib/store';
import type { DataSnapshot, Task } from '@/lib/types';

function random(seed: number) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

async function play(seed: number, netFail: number, loadFail: number): Promise<{ wrong: string[]; extra: string[] }> {
  const rand = random(seed);
  const delay = async (max: number) => {
    for (let n = Math.floor(rand() * max); n > 0; n--) await Promise.resolve();
  };
  const weekly = makeTask({ title: '주간 보고', due_on: '2026-12-01', recurrence: { freq: 'weekly', interval: 1 } });
  const db = new Map<string, Task>([[weekly.id, weekly]]);
  const other = (id: string, patch: Partial<Task>) => db.set(id, { ...db.get(id)!, ...patch, version: db.get(id)!.version + 1 });
  let shaky = false; // 처음과 끝의 읽기는 제대로 된다
  const drop = (rate: number) => {
    if (shaky && rand() < rate) throw new NetworkError();
  };

  const server = {
    mode: 'live',
    async load() {
      await delay(20);
      drop(loadFail);
      const tasks = [...db.values()];
      await delay(20);
      return { profile: { user_id: null, display_name: '', preferences: {}, version: 1, updated_at: null }, businesses: [], milestones: [], contacts: [], links: [], tasks, events: [], notes: [] } as unknown as DataSnapshot;
    },
    async insert(_t: string, row: Task) {
      await delay(20);
      drop(netFail);
      const existing = db.get(row.id);
      if (existing) throw new TakenError(existing, false);
      db.set(row.id, row);
      await delay(20);
      drop(netFail); // 저장은 됐는데 답을 잃음
      return row;
    },
    async update(_t: string, id: string, patch: Partial<Task>, expected: number) {
      await delay(20);
      drop(netFail);
      if (db.get(id)?.version !== expected) throw new ConflictError();
      other(id, patch);
      const saved = db.get(id)!;
      await delay(20);
      drop(netFail);
      return saved;
    },
    async remove(_t: string, id: string) {
      await delay(20);
      drop(netFail);
      db.delete(id);
      for (const t of [...db.values()]) if (t.spawned_task_id === id) db.set(t.id, { ...t, spawned_task_id: null });
      await delay(20);
      drop(netFail);
    },
  } as unknown as Repository;

  await initData(server);
  shaky = true;
  const mine = () => useData.getState().tasks.find((t) => t.id === weekly.id)!;
  const log: string[] = [];
  const jobs: Promise<unknown>[] = [];
  for (let n = 1; n <= 8; n++) {
    const turn = rand();
    if (turn < 0.6) {
      const undo = mine().status === 'done'; // 체크 버튼: 보이는 상태에 따라
      log.push(undo ? '풀기' : '완료');
      jobs.push(undo ? reopenTask(weekly.id) : completeTask(weekly.id));
    } else if (turn < 0.75) {
      log.push('저쪽 메모');
      other(weekly.id, { memo: `저쪽 ${n}` });
    } else if (turn < 0.82) {
      log.push('저쪽 마감일');
      other(weekly.id, { due_on: rand() < 0.5 ? '2026-12-03' : '2026-12-10' });
    } else if (turn < 0.93) {
      log.push('이쪽 중요도');
      jobs.push(updateTask(weekly.id, { priority: rand() < 0.5 ? 'high' : 'normal' }));
    } else {
      log.push('다시 읽기');
      jobs.push(refreshData({ fresh: true }));
    }
    if (rand() < 0.6) await delay(120);
  }
  await Promise.all(jobs);
  shaky = false;
  for (let n = 0; n < 3; n++) {
    await refreshData({ fresh: true });
    await new Promise((done) => setTimeout(done, 0));
  }

  const wrong: string[] = [];
  const task = db.get(weekly.id)!;
  const rounds = [...db.values()].filter((t) => t.id !== weekly.id && !t.deleted_at);
  if (task.status === 'done' && !rounds.some((t) => t.id === task.spawned_task_id)) wrong.push('완료했는데 다음 회차가 없음');
  if (task.status === 'done' && rounds.length > 1) wrong.push('다음 회차가 둘');
  if (mine().status !== task.status) wrong.push('화면과 서버가 다름');
  const extra = task.status !== 'done' && rounds.length ? ['완료하지 않았는데 다음 회차가 남음'] : [];
  const at = (w: string) => `씨앗 ${seed}: ${w} [${log.join(' · ')}]`;
  return { wrong: wrong.map(at), extra: extra.map(at) };
}

it.each([
  ['끊김 없음', 0, 0],
  ['다시 읽기가 가끔 실패', 0, 0.4],
  ['저장이 가끔 끊기거나 답을 잃음', 0.15, 0],
  ['둘 다', 0.15, 0.3],
])('반복 업무는 어떤 순서로 겹쳐도 끊기거나 겹치지 않는다: %s', async (_name, netFail, loadFail) => {
  vi.useFakeTimers({ now: new Date('2026-12-29T03:00:00Z'), toFake: ['Date'] });
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  const wrong: string[] = [];
  const extra: string[] = [];
  for (let seed = 1; seed <= 400; seed++) {
    const r = await play(seed * 7919, netFail, loadFail);
    wrong.push(...r.wrong);
    extra.push(...r.extra);
  }
  vi.useRealTimers();
  expect(wrong).toEqual([]);
  // 알려진 한계: 되돌리기·다시 완료의 답을 연달아 세 번 잃으면 다음 회차가 하나 더 보일 수 있다(반복은 끊기지 않는다)
  expect(extra.length, extra.join('\n')).toBeLessThanOrEqual(netFail && loadFail ? 1 : 0);
});
