/**
 * 편집 충돌(5차, D52) — 다른 기기 변경이 아직 화면에 오기 전에 편집기에서 저장했을 때.
 * 서버(가짜 저장소)는 버전이 다르면 ConflictError를 낸다(LIVE의 version 낙관적 잠금과 같은 규칙).
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.stubGlobal('window', { setTimeout: () => 0, location: { assign: () => undefined } });
vi.stubGlobal('BroadcastChannel', undefined);

import { createEditSession } from '@/components/editors/useEditBase';
import { completeTask, updateTask } from '@/lib/actions';
import { makeTask } from '@/lib/factory';
import { ConflictError, type Repository } from '@/lib/repo/types';
import { initData, refreshData, useData } from '@/lib/store';
import { useToasts } from '@/lib/toast';
import type { DataSnapshot, Id, RowByTable, TableName, Task } from '@/lib/types';

class FakeServer implements Repository {
  mode = 'live' as const;
  tasks = new Map<Id, Task>();
  updates: { patch: Partial<Task>; expected: number }[] = [];
  onUpdate: (() => void) | null = null;

  async load(): Promise<DataSnapshot> {
    return {
      profile: { user_id: null, display_name: '', preferences: {}, version: 1, updated_at: null },
      businesses: [],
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
const GENERIC = '다른 기기에서 먼저 바뀐 내용이 있어 최신 상태로 불러왔어요.';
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
    server.changeElsewhere(task.id, { title: '다른 기기 제목' });
    const ok = await completeTask(task.id);
    expect(ok).toBe(false);
    expect(messages()).toContain(GENERIC);
  });

  it('편집기 저장이 충돌하는 동안 완료 체크가 함께 실패해도 둘 다 제 안내를 받는다', async () => {
    const session = createEditSession('tasks', local());
    server.changeElsewhere(task.id, { title: '다른 기기 제목' });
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
