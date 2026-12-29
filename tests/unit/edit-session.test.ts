/**
 * 편집 충돌(5차, D52) — 다른 기기 변경이 아직 화면에 오기 전에 편집기에서 저장했을 때.
 * 서버(가짜 저장소)는 버전이 다르면 ConflictError를 낸다(LIVE의 version 낙관적 잠금과 같은 규칙).
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.stubGlobal('window', { setTimeout: () => 0, location: { assign: () => undefined } });
vi.stubGlobal('BroadcastChannel', undefined);

import { createEditSession } from '@/components/editors/useEditBase';
import { completeTask, reopenTask, softDelete, updateBusiness, updateTask } from '@/lib/actions';
import { makeBusiness, makeTask } from '@/lib/factory';
import { ConflictError, type Repository } from '@/lib/repo/types';
import { CONFLICT_TEXT, createRow, initData, patchRow, purgeRow, refreshData, useData } from '@/lib/store';
import { useToasts } from '@/lib/toast';
import type { Business, DataSnapshot, Id, RowByTable, TableName, Task } from '@/lib/types';

class FakeServer implements Repository {
  mode = 'live' as const;
  tasks = new Map<Id, Task>();
  updates: { patch: Partial<Task>; expected: number }[] = [];
  onUpdate: (() => void) | null = null;

  businesses: Business[] = [];

  async load(): Promise<DataSnapshot> {
    return {
      profile: { user_id: null, display_name: '', preferences: {}, version: 1, updated_at: null },
      businesses: this.businesses.map((b) => ({ ...b })),
      milestones: [],
      contacts: [],
      links: [],
      tasks: [...this.tasks.values()].map((t) => ({ ...t })),
      events: [],
      notes: [],
    };
  }
  async insert<T extends TableName>(_t: T, row: RowByTable[T]): Promise<RowByTable[T]> {
    return row;
  }
  async update<T extends TableName>(_t: T, id: Id, patch: Partial<RowByTable[T]>, expected: number): Promise<RowByTable[T]> {
    this.updates.push({ patch: { ...(patch as Partial<Task>) }, expected });
    this.onUpdate?.();
    const cur = this.tasks.get(id)!;
    if (cur.version !== expected) throw new ConflictError();
    const next = { ...cur, ...(patch as Partial<Task>), version: cur.version + 1 };
    this.tasks.set(id, next);
    return next as unknown as RowByTable[T];
  }
  async remove(): Promise<void> {}
  async saveProfile(p: DataSnapshot['profile']) {
    return p;
  }
  /** 다른 기기에서 바꾼 것처럼: 서버 값만 바꾸고 이 화면에는 알리지 않는다 */
  changeElsewhere(id: Id, patch: Partial<Task>) {
    const cur = this.tasks.get(id)!;
    this.tasks.set(id, { ...cur, ...patch, version: cur.version + 1 });
  }
}

let server: FakeServer;
let task: Task;
const messages = () => useToasts.getState().items.map((t) => t.message);
const GENERIC = CONFLICT_TEXT;
const local = () => useData.getState().tasks.find((t) => t.id === task.id)!;
const save = (patch: Partial<Task>, editor: { conflict: boolean }) => updateTask(task.id, patch, editor);

beforeEach(async () => {
  server = new FakeServer();
  task = makeTask({ title: '세금계산서 발행', memo: null });
  server.tasks.set(task.id, { ...task });
  useToasts.setState({ items: [] });
  await initData(server);
});

describe('편집기 저장 충돌', () => {
  it('같은 칸을 다른 기기에서 먼저 바꿨으면: 그 칸 이름을 알리고 멈춘다(다시 저장하지 않음)', async () => {
    const session = createEditSession('tasks', local());
    server.changeElsewhere(task.id, { title: '다른 기기 제목' });

    const ok = await session.submit({ title: '내 제목', memo: null }, save);

    expect(ok).toBe(false);
    expect(server.updates).toHaveLength(1);
    expect(messages().some((m) => m.includes("'제목'이(가) 먼저 바뀌었어요"))).toBe(true);
    expect(messages()).not.toContain(GENERIC);
    expect(local().title).toBe('다른 기기 제목'); // 최신 내용을 읽어 화면에 반영

    // 한 번 더 저장하면 내 값으로(사용자가 확인한 뒤의 선택)
    const again = await session.submit({ title: '내 제목', memo: null }, save);
    expect(again).toBe(true);
    expect(server.updates.at(-1)!.patch).toEqual({ title: '내 제목' });
    expect(server.tasks.get(task.id)!.title).toBe('내 제목');
  });

  it('다른 칸이면: 저장 한 번으로 둘 다 남는다(내가 바꾼 칸만 다시 보냄)', async () => {
    const session = createEditSession('tasks', local());
    server.changeElsewhere(task.id, { memo: '다른 기기 메모' });

    const ok = await session.submit({ title: '내 제목', memo: null }, save);

    expect(ok).toBe(true);
    expect(server.updates).toHaveLength(2);
    expect(server.updates[1].patch).toEqual({ title: '내 제목' });
    expect(server.tasks.get(task.id)).toMatchObject({ title: '내 제목', memo: '다른 기기 메모' });
    expect(useToasts.getState().items.filter((t) => t.tone === 'error')).toHaveLength(0);
  });

  it('충돌 표시는 그 저장에만: 같은 항목의 완료 체크는 일반 안내를 받는다', async () => {
    server.changeElsewhere(task.id, { status: 'doing' });
    const ok = await completeTask(task.id);
    expect(ok).toBe(false);
    expect(messages()).toContain(GENERIC);
  });

  it('편집기 저장이 충돌하는 동안 완료 체크가 함께 실패해도 둘 다 제 안내를 받는다', async () => {
    const session = createEditSession('tasks', local());
    server.changeElsewhere(task.id, { title: '다른 기기 제목', status: 'doing' });
    const [edit, done] = await Promise.all([session.submit({ title: '내 제목', memo: null }, save), completeTask(task.id)]);
    expect(edit).toBe(false);
    expect(done).toBe(false);
    expect(messages()).toContain(GENERIC);
    expect(messages().some((m) => m.includes("'제목'이(가) 먼저 바뀌었어요"))).toBe(true);
  });

  it('충돌하면 화면 값을 되돌린다(저장 안 된 값을 보여 주지 않음)', async () => {
    const session = createEditSession('tasks', local());
    server.changeElsewhere(task.id, { title: '다른 기기 제목' });
    await session.submit({ title: '내 제목', memo: null }, save);
    expect(local().title).not.toBe('내 제목');
  });

  it('저장 도중 편집기가 닫히면 다시 저장하지 않는다', async () => {
    const session = createEditSession('tasks', local());
    server.changeElsewhere(task.id, { memo: '다른 기기 메모' });
    server.onUpdate = () => session.dispose();
    const ok = await session.submit({ title: '내 제목', memo: null }, save);
    expect(ok).toBe(false);
    expect(server.updates).toHaveLength(1);
  });

  it('저장은 됐는데 응답만 못 받았으면(7차): 다시 눌러도 다른 기기 변경으로 잘못 알리지 않는다', async () => {
    const session = createEditSession('tasks', local());
    // 첫 저장: 서버에는 반영, 화면에는 실패로 보임
    const lost = async (patch: Partial<Task>) => {
      server.changeElsewhere(task.id, patch);
      return false;
    };
    expect(await session.submit({ title: '내 제목', memo: null }, lost)).toBe(false);
    await refreshData({ fresh: true });
    // 그대로 다시 누르면 이미 저장된 것
    expect(await session.submit({ title: '내 제목', memo: null }, save)).toBe(true);
    expect(server.updates).toHaveLength(0);
    // 내용을 더 고쳐 눌러도 내 앞선 저장은 '다른 기기의 변경'이 아니다
    expect(await session.submit({ title: '내 제목 2', memo: null }, save)).toBe(true);
    expect(server.tasks.get(task.id)!.title).toBe('내 제목 2');
    expect(messages().some((m) => m.includes('먼저 바뀌었어요'))).toBe(false);
  });

  it('이어 쓰기(7차): 쓰기 시작한 뒤 같은 칸이 다른 기기에서 바뀌었으면 먼저 알리고, 다른 칸이면 함께 저장', async () => {
    server.changeElsewhere(task.id, { memo: '다른 기기 메모' });
    await refreshData({ fresh: true });
    // 시트를 새로 열었으므로 원본은 이미 최신이지만, 이어 쓰는 글은 그 전에 쓰기 시작한 것이다
    const s = createEditSession('tasks', local());
    s.startFrom({ memo: null });
    expect(await s.submit({ ...local(), memo: '쓰다 만 메모' }, save)).toBe(false);
    expect(messages().at(-1)).toContain("'메모'");
    expect(server.tasks.get(task.id)!.memo).toBe('다른 기기 메모');
    expect(await s.submit({ ...local(), memo: '쓰다 만 메모' }, save)).toBe(true);
    expect(server.tasks.get(task.id)!.memo).toBe('쓰다 만 메모');

    const other = createEditSession('tasks', local());
    other.startFrom({ title: '세금계산서 발행' });
    expect(await other.submit({ ...local(), title: '세금계산서 발행 확인' }, save)).toBe(true);
    expect(server.tasks.get(task.id)).toMatchObject({ title: '세금계산서 발행 확인', memo: '쓰다 만 메모' });
  });

  it('저장됐는지 모르는 수정을 원래 값으로 되돌리면(7차), 바뀐 것이 없어 보여도 서버까지 되돌린다', async () => {
    const session = createEditSession('tasks', local());
    const arrived = async (patch: Partial<Task>) => {
      server.changeElsewhere(task.id, patch); // 서버에는 들어갔다
      return false; // 화면은 실패로 안다
    };
    expect(await session.submit({ title: '세금계산서 발행', memo: '잘못 고친 메모' }, arrived)).toBe(false);
    // 아직 서버를 다시 읽지 못했다: 화면의 값(원래 값)과 같아도 보낸다
    expect(await session.submit({ title: '세금계산서 발행', memo: null }, save)).toBe(true);
    expect(server.tasks.get(task.id)!.memo).toBeNull();

    // 다시 읽은 뒤에 되돌려도 마찬가지
    const s2 = createEditSession('tasks', local());
    expect(await s2.submit({ title: '세금계산서 발행', memo: '또 잘못 고친 메모' }, arrived)).toBe(false);
    await refreshData({ fresh: true });
    expect(await s2.submit({ title: '세금계산서 발행', memo: null }, save)).toBe(true);
    expect(server.tasks.get(task.id)!.memo).toBeNull();
    expect(messages().filter((m) => m.includes('먼저 바뀌었어요'))).toHaveLength(0);
  });

  it('저장한 뒤 시트가 계속 열려 있으면(7차, 메모 → 업무 전환 실패) 내 저장을 다른 기기의 변경으로 보지 않고, 되돌릴 수도 있다', async () => {
    const session = createEditSession('tasks', local());
    expect(await session.submit({ title: '세금계산서 발행', memo: '더함' }, save)).toBe(true);
    expect(await session.submit({ title: '세금계산서 발행', memo: '더함 또 더함' }, save)).toBe(true);
    expect(await session.submit({ title: '세금계산서 발행', memo: null }, save)).toBe(true);
    expect(server.tasks.get(task.id)!.memo).toBeNull();
    expect(messages().filter((m) => m.includes('먼저 바뀌었어요'))).toHaveLength(0);
  });

  it('두 기기에서 똑같은 값으로 바꿨으면(7차) 충돌이 아니다', async () => {
    const session = createEditSession('tasks', local());
    server.changeElsewhere(task.id, { title: '같은 제목' });
    await refreshData({ fresh: true });
    expect(await session.submit({ title: '같은 제목', memo: null }, save)).toBe(true);
    expect(messages()).toEqual([]);
  });

  it('바꾼 칸이 없으면 서버에 보내지 않고 닫는다', async () => {
    const session = createEditSession('tasks', local());
    const ok = await session.submit({ title: '세금계산서 발행', memo: null }, save);
    expect(ok).toBe(true);
    expect(server.updates).toHaveLength(0);
  });
});

describe('한 번 누르는 동작(D69): 다른 기기가 먼저 바꾼 것을 아직 모를 때', () => {
  it('다른 칸을 바꿨으면 누른 것도, 다른 기기의 것도 남는다(완료·되돌리기·삭제)', async () => {
    server.changeElsewhere(task.id, { memo: '다른 기기 메모', priority: 'high' });
    expect(await completeTask(task.id)).toBe(true);
    expect(server.tasks.get(task.id)).toMatchObject({ status: 'done', memo: '다른 기기 메모', priority: 'high' });
    expect(local()).toMatchObject({ status: 'done', memo: '다른 기기 메모' }); // 화면도 최신
    server.changeElsewhere(task.id, { title: '새 제목' });
    expect(await reopenTask(task.id)).toBe(true);
    server.changeElsewhere(task.id, { memo: null });
    expect(await softDelete('tasks', task.id)).toBe(true);
    expect(server.tasks.get(task.id)).toMatchObject({ status: 'todo', title: '새 제목', memo: null });
    expect(server.tasks.get(task.id)!.deleted_at).toBeTruthy();
    expect(messages()).not.toContain(GENERIC);
  });

  it('같은 칸을 바꿨거나 그사이 지웠으면 덮어쓰지 않고, 저장하지 못했다고 알린다', async () => {
    server.changeElsewhere(task.id, { status: 'waiting', waiting_on: '세무사' });
    expect(await completeTask(task.id)).toBe(false);
    expect(server.tasks.get(task.id)).toMatchObject({ status: 'waiting', waiting_on: '세무사' });
    expect(messages()).toEqual([GENERIC]);
    await refreshData({ fresh: true });
    server.changeElsewhere(task.id, { deleted_at: '2026-12-01T00:00:00.000Z' });
    expect(await completeTask(task.id)).toBe(false);
    expect(server.tasks.get(task.id)!.status).toBe('waiting');
    await refreshData({ fresh: true });
    server.changeElsewhere(task.id, { deleted_at: null });
    await refreshData({ fresh: true });
    server.changeElsewhere(task.id, { deleted_at: '2026-12-01T00:00:00.000Z' });
    expect(await updateTask(task.id, { priority: 'high' })).toBe(false); // 휴지통에 있는 것을 고치고 '저장했어요'라고 하지 않는다
    expect(server.tasks.get(task.id)!.priority).not.toBe('high');
  });

  it('반복 업무: 다른 기기가 마감일을 옮겼으면 옮긴 날짜로 다음 회차를 만든다', async () => {
    const { todayKst, addDays } = await import('@/lib/dates');
    const today = todayKst();
    const weekly = { ...makeTask({ title: '주간 보고', due_on: today, recurrence: { freq: 'weekly', interval: 1 } }) };
    server.tasks.set(weekly.id, weekly);
    await refreshData({ fresh: true });
    server.changeElsewhere(weekly.id, { due_on: addDays(today, 2), title: '주간 보고(팀)' });
    expect(await completeTask(weekly.id)).toBe(true);
    const next = useData.getState().tasks.filter((t) => t.id !== weekly.id && t.title.startsWith('주간 보고'));
    expect(next.map((t) => [t.title, t.due_on])).toEqual([['주간 보고(팀)', addDays(today, 9)]]);
    expect(server.tasks.get(weekly.id)).toMatchObject({ status: 'done', spawned_task_id: next[0].id });
  });

  it('다른 기기가 방금 반복으로 바꾼 업무를 완료하면 다음 회차가 생긴다(반복이 끊기지 않게, D70)', async () => {
    server.changeElsewhere(task.id, { due_on: '2026-12-01', recurrence: { freq: 'monthly', interval: 1, day: 1 } });
    expect(await completeTask(task.id)).toBe(true);
    const next = useData.getState().tasks.find((t) => t.id !== task.id)!;
    expect(next).toMatchObject({ title: task.title, status: 'todo', recurrence: { freq: 'monthly' } });
    expect(server.tasks.get(task.id)).toMatchObject({ status: 'done', spawned_task_id: next.id });
    expect(messages()).not.toContain(GENERIC);
  });

  it('이어서 누른 것들: 앞의 것이 다른 기기의 변경 위에 저장돼도, 뒤의 것은 같은 칸이면 덮어쓰지 않는다(D70)', async () => {
    server.changeElsewhere(task.id, { title: '다른 기기 제목' });
    // 둘 다 다른 기기의 변경을 모르고 누름
    const first = patchRow('tasks', task.id, { priority: 'high' });
    const second = patchRow('tasks', task.id, { title: '내 제목' });
    const third = patchRow('tasks', task.id, { memo: '내 메모' });
    expect(await Promise.all([first, second, third])).toEqual([true, false, true]);
    expect(server.tasks.get(task.id)).toMatchObject({ title: '다른 기기 제목', priority: 'high', memo: '내 메모' });
    await refreshData({ fresh: true });
    expect(local()).toMatchObject({ title: '다른 기기 제목', priority: 'high', memo: '내 메모' });
  });

  it('저장이 끝나면 화면은 서버가 돌려준 값이고, 같은 번호로 다시 만든 항목은 앞의 기록과 견주지 않는다', async () => {
    const at = { sent: '2026-12-01T00:00:00.000Z', back: '2026-12-01T00:00:00+00:00' };
    const update = server.update.bind(server);
    server.update = async (t, id, patch, v) => ({ ...(await update(t, id, patch, v)), ...('completed_at' in patch ? { completed_at: at.back } : {}) });
    server.changeElsewhere(task.id, { title: '다른 기기 제목' });
    expect(await patchRow('tasks', task.id, { completed_at: at.sent })).toBe(true);
    expect(local().completed_at).toBe(at.back);

    await purgeRow('tasks', task.id);
    server.insert = async (_t, row) => {
      server.tasks.set(row.id, { ...(row as unknown as Task), version: 1 });
      return { ...row, version: 1 };
    };
    await createRow('tasks', { ...task, version: 1 });
    expect(await patchRow('tasks', task.id, { memo: '새 메모' })).toBe(true);
    expect(messages()).toEqual([]);
  });

  it('완료를 저장하는 사이에 바로 풀면, 다른 기기의 변경과 겹쳐도 마지막에 누른 대로 남는다(D70)', async () => {
    server.changeElsewhere(task.id, { memo: '다른 기기 메모' });
    const done = completeTask(task.id);
    for (let n = 0; n < 5 && local().status !== 'done'; n++) await Promise.resolve();
    expect(local().status).toBe('done'); // 화면에는 완료로 보이고 아직 저장 중일 때 푼다
    expect(await reopenTask(task.id)).toBe(true);
    await done;
    expect(server.tasks.get(task.id)).toMatchObject({ status: 'todo', completed_at: null, memo: '다른 기기 메모' });
    expect(local().status).toBe('todo');
    expect(messages()).toEqual([]);
    server.changeElsewhere(task.id, { memo: '또 바꾼 메모' });
    expect(await completeTask(task.id)).toBe(true); // 그 뒤의 완료는 전처럼, 겹쳐도 이어서 저장된다
    expect(server.tasks.get(task.id)).toMatchObject({ status: 'done', memo: '또 바꾼 메모' });
  });

  it('완료·풀기를 빠르게 번갈아 눌러도 마지막에 누른 대로 남는다(D70)', async () => {
    await completeTask(task.id);
    await Promise.all([reopenTask(task.id), completeTask(task.id), reopenTask(task.id)]);
    expect(server.tasks.get(task.id)!.status).toBe('todo');
    expect(local().status).toBe('todo');
  });

  it('두 기기가 똑같이 바꿨으면 저장하지 못했다고 하지 않는다(D70)', async () => {
    server.changeElsewhere(task.id, { priority: 'high', memo: '다른 기기 메모' });
    expect(await updateTask(task.id, { priority: 'high' })).toBe(true);
    expect(server.tasks.get(task.id)).toMatchObject({ priority: 'high', memo: '다른 기기 메모' });
    expect(messages()).toEqual([]);
  });

  it('반복 업무: 되돌리는 중에 다시 완료해도 다음 회차가 휴지통으로 가지 않는다(D70)', async () => {
    const weekly = { ...makeTask({ title: '주간 보고', due_on: '2026-12-01', recurrence: { freq: 'weekly', interval: 1 } }) };
    server.tasks.set(weekly.id, weekly);
    server.insert = async (_t, row) => {
      server.tasks.set(row.id, { ...(row as unknown as Task), version: 1 });
      return { ...row, version: 1 };
    };
    await refreshData({ fresh: true });
    await completeTask(weekly.id);
    const undo = reopenTask(weekly.id);
    expect(await completeTask(weekly.id)).toBe(true);
    await undo;
    const done = server.tasks.get(weekly.id)!;
    expect(done.status).toBe('done');
    expect(server.tasks.get(done.spawned_task_id!)).toMatchObject({ status: 'todo', deleted_at: null });
  });

  it('완료를 되돌릴 때, 다른 기기가 그사이 고친 다음 회차는 지우지 않는다(D70)', async () => {
    const weekly = { ...makeTask({ title: '주간 보고', due_on: '2026-12-01', recurrence: { freq: 'weekly', interval: 1 } }) };
    server.tasks.set(weekly.id, weekly);
    server.insert = async (_t, row) => {
      server.tasks.set(row.id, { ...(row as unknown as Task), version: 1 });
      return row;
    };
    await refreshData({ fresh: true });
    await completeTask(weekly.id);
    const next = [...server.tasks.values()].find((t) => t.id !== weekly.id && t.title === '주간 보고')!;
    server.changeElsewhere(next.id, { title: '주간 보고(1월부터 월요일)' });
    useToasts.setState({ items: [] });
    expect(await reopenTask(weekly.id)).toBe(true);
    expect(server.tasks.get(next.id)).toMatchObject({ title: '주간 보고(1월부터 월요일)', deleted_at: null });
    // 손대지 않은 회차는 전처럼 함께 정리한다
    await refreshData({ fresh: true });
    server.tasks.delete(next.id);
    await refreshData({ fresh: true });
    await completeTask(weekly.id);
    const again = [...server.tasks.values()].find((t) => t.id !== weekly.id && t.title === '주간 보고')!;
    expect(await reopenTask(weekly.id)).toBe(true);
    expect(server.tasks.get(again.id)!.deleted_at).toBeTruthy();
  });

  it('반복 업무: 다른 기기가 이미 완료했으면 그렇다고 알린다', async () => {
    const weekly = { ...makeTask({ title: '주간 보고', due_on: '2026-12-01', recurrence: { freq: 'weekly', interval: 1 } }) };
    server.tasks.set(weekly.id, weekly);
    await refreshData({ fresh: true });
    server.changeElsewhere(weekly.id, { status: 'done' });
    expect(await completeTask(weekly.id)).toBe(false);
    expect(messages()).toEqual(['다른 기기에서 이미 완료한 업무예요.']);
  });
});

describe('사업체 기본 정보(D69): 칸마다 따로 견준다', () => {
  let biz: Business;
  const mine = () => useData.getState().businesses.find((b) => b.id === biz.id)!;
  const store = (patch: Partial<Business>) => {
    server.businesses = server.businesses.map((b) => (b.id === biz.id ? { ...b, ...patch, version: b.version + 1 } : b));
  };
  const saveBiz = (patch: Partial<Business>, editor: { conflict: boolean }) => updateBusiness(biz.id, patch, editor);
  beforeEach(async () => {
    biz = makeBusiness({ name: '운영 사업체 A', kind: 'existing', info: { ceo: '홍길동' } });
    server.businesses = [biz];
    const base = server.update.bind(server);
    server.update = async (t, id, patch, expected) => {
      if (t !== 'businesses') return base(t, id, patch, expected);
      const cur = server.businesses.find((b) => b.id === id)!;
      if (cur.version !== expected) throw new ConflictError();
      store(patch as Partial<Business>);
      return server.businesses.find((b) => b.id === id) as never;
    };
    await initData(server);
  });

  it('PC는 세무사·등록번호, 휴대폰은 주소: 한 번에 저장되고 모두 남는다', async () => {
    const s = createEditSession('businesses', mine());
    store({ info: { ceo: '홍길동', tax_accountant: '담당 세무사 가', reg_no: '000-00-00000' } });
    expect(await s.submit({ name: biz.name, info: { ceo: '홍길동', address: '어딘가 12' } }, saveBiz)).toBe(true);
    expect(server.businesses[0].info).toEqual({ ceo: '홍길동', tax_accountant: '담당 세무사 가', reg_no: '000-00-00000', address: '어딘가 12' });
    expect(messages()).toEqual([]);
  });

  it('같은 칸이면 그 칸 이름으로 알리고, 한 번 더 저장하면 그 칸만 내 값으로', async () => {
    const s = createEditSession('businesses', mine());
    store({ info: { ceo: '홍길동', address: 'PC 주소', memo: 'PC 메모' } });
    expect(await s.submit({ info: { ceo: '홍길동', address: '휴대폰 주소' } }, saveBiz)).toBe(false);
    expect(messages().at(-1)).toContain("'주소'이(가) 먼저 바뀌었어요");
    expect(await s.submit({ info: { ceo: '홍길동', address: '휴대폰 주소' } }, saveBiz)).toBe(true);
    expect(server.businesses[0].info).toEqual({ ceo: '홍길동', address: '휴대폰 주소', memo: 'PC 메모' });
  });

  it('순서 변경이 저장되는 사이에 기본 정보를 저장해도, 다른 기기가 적은 칸을 지우지 않는다(D70)', async () => {
    const s = createEditSession('businesses', mine());
    store({ info: { ceo: 'PC에서 고친 대표자', memo: 'PC 메모' } });
    const tap = patchRow('businesses', biz.id, { sort_order: 3 });
    const edit = s.submit({ info: { ceo: '홍길동', tax_accountant: '담당 세무사 나' } }, saveBiz);
    expect(await Promise.all([tap, edit])).toEqual([true, true]);
    expect(server.businesses[0]).toMatchObject({ sort_order: 3 });
    expect(server.businesses[0].info).toEqual({ ceo: 'PC에서 고친 대표자', memo: 'PC 메모', tax_accountant: '담당 세무사 나' });
    expect(mine().info).toEqual(server.businesses[0].info);
  });

  it('칸을 비우면 지워지고, 바꾼 것이 없으면 보내지 않는다', async () => {
    const s = createEditSession('businesses', mine());
    expect(await s.submit({ name: biz.name, info: { ceo: '홍길동' } }, saveBiz)).toBe(true);
    expect(server.businesses[0].version).toBe(1);
    expect(await s.submit({ name: biz.name, info: {} }, saveBiz)).toBe(true);
    expect(server.businesses[0].version).toBe(2);
    expect(server.businesses[0].info).toEqual({});
  });
});
