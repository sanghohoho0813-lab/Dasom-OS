/** 저장 실패·재시도 때 같은 항목이 두 번 생기지 않게(7차, D59) + 다시 읽기의 화면 비용 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.stubGlobal('window', { setTimeout: () => 0, location: { assign: () => undefined } });
vi.stubGlobal('BroadcastChannel', undefined);

import { addBusiness, addTask, completeTask, convertNoteToTask, moveBusiness, registerPresetBusinesses, reopenTask, setDisplayName, toggleTaskDone, updateTask } from '@/lib/actions';
import { putDraft, readDrafts } from '@/lib/drafts';
import { createRetryId, deriveId, makeBusiness, makeNote, makeTask, newId } from '@/lib/factory';
import { createSentLog, strip } from '@/lib/repo/compare';
import { ConflictError, NetworkError, type Repository } from '@/lib/repo/types';
import { announceUnsaved, sendQuickAdd, unsavedQuickAdds } from '@/lib/quickAdds';
import { createRow, initData, isUnsent, refreshData, reuseRows, useData } from '@/lib/store';
import { readingTime, useToasts } from '@/lib/toast';
import { PRESET_FALLBACK } from '@/lib/preset';
import type { DataSnapshot, Id, Note, RowByTable, TableName, Task } from '@/lib/types';

type AnyRow = { id: Id; version: number };

const TABLES: TableName[] = ['businesses', 'milestones', 'contacts', 'links', 'tasks', 'events', 'notes'];

/** 서버에는 저장되고 응답만 사라지는 상황을 만드는 가짜 저장소. 버전이 다르면 거절한다(LIVE와 같은 규칙) */
class FlakyServer implements Repository {
  mode = 'live' as const;
  rows = Object.fromEntries(TABLES.map((t) => [t, new Map<Id, AnyRow>()])) as Record<TableName, Map<Id, AnyRow>>;
  /** 저장은 됐는데 응답이 사라짐 */
  loseInsert = 0;
  loseUpdate = 0;
  /** 서버에 닿지 못함 */
  failInsert = 0;
  failUpdate = 0;
  down = false;
  insertGate: Promise<void> | null = null;
  loadGate: Promise<void> | null = null;
  updates = 0;
  /** 이 화면이 보낸 것(다른 기기의 것은 rows에 직접 넣는다) */
  sent = createSentLog();

  async load(): Promise<DataSnapshot> {
    if (this.down) throw new NetworkError();
    const copy = Object.fromEntries(TABLES.map((t) => [t, [...this.rows[t].values()].map((r) => ({ ...r }))]));
    await this.loadGate;
    return { profile: { ...this.profile }, ...copy } as unknown as DataSnapshot;
  }
  async insert<T extends TableName>(t: T, row: RowByTable[T]): Promise<RowByTable[T]> {
    const body = strip(row);
    const mine = this.sent.has(row.id);
    this.sent.add(row.id, body);
    await this.insertGate;
    if (this.down || this.failInsert-- > 0) throw new NetworkError();
    // 같은 번호가 이미 있으면 새로 만들지 않는다. 판단은 실제 저장소와 같은 코드(repo/compare.ts)로 한다
    const have = this.rows[t].get(row.id) as unknown as RowByTable[T] | undefined;
    if (have) {
      const diff = this.sent.settle(body, have, mine);
      return Object.keys(diff).length ? this.update(t, row.id, diff as Partial<RowByTable[T]>, have.version) : have;
    }
    this.rows[t].set(row.id, { ...(row as unknown as AnyRow), version: 1 });
    if (this.loseInsert-- > 0) throw new NetworkError();
    return this.rows[t].get(row.id) as unknown as RowByTable[T];
  }
  async update<T extends TableName>(t: T, id: Id, patch: Partial<RowByTable[T]>, expected: number): Promise<RowByTable[T]> {
    this.updates += 1;
    if (this.down || this.failUpdate-- > 0) throw new NetworkError();
    const cur = this.rows[t].get(id);
    if (!cur || cur.version !== expected) throw new ConflictError();
    const next = { ...cur, ...(patch as object), version: cur.version + 1 };
    this.rows[t].set(id, next);
    if (this.loseUpdate-- > 0) throw new NetworkError();
    return next as unknown as RowByTable[T];
  }
  async remove(t: TableName, id: Id) {
    if (this.down) throw new NetworkError();
    this.rows[t].delete(id);
  }
  profile: DataSnapshot['profile'] = { user_id: null, display_name: '', preferences: {}, version: 1, updated_at: null };
  async saveProfile(_p: DataSnapshot['profile'], changed: Partial<DataSnapshot['profile']>) {
    if (this.down) throw new NetworkError();
    this.profile = { ...this.profile, ...changed, version: this.profile.version + 1 };
    return this.profile;
  }
}

let server: FlakyServer;
const seed = async (t: TableName, row: { id: Id }) => {
  server.rows[t].set(row.id, { ...(row as AnyRow) });
  await refreshData({ fresh: true });
};
const onServer = <T extends TableName>(t: T) => [...server.rows[t].values()] as unknown as RowByTable[T][];
const monthly = (over: Partial<Task> = {}) => makeTask({ title: '월세 확인', due_on: '2026-03-05', recurrence: { freq: 'monthly' }, ...over } as Partial<Task> & { title: string });
const messages = () => useToasts.getState().items.map((t) => t.message);
const press = (label: string) => useToasts.getState().items.find((t) => t.action?.label === label)!.action!.onClick();

beforeEach(async () => {
  server = new FlakyServer();
  useToasts.setState({ items: [] });
  await initData(server);
});

describe('다시 눌러도 한 건', () => {
  it('저장됐는데 응답을 못 받아 다시 누르면 서버에도 화면에도 한 건', async () => {
    const id = newId();
    server.loseInsert = 1;
    expect(await addTask({ id, title: '거래처 연락' })).toBeNull();
    await refreshData({ fresh: true }); // 연결이 돌아와 서버의 것을 이미 읽어 옴
    expect(await addTask({ id, title: '거래처 연락' })).toMatchObject({ id });
    expect(server.rows.tasks.size).toBe(1);
    expect(useData.getState().tasks.filter((t) => t.title === '거래처 연락')).toHaveLength(1);
  });

  it('한 줄 입력칸: 같은 내용이면 같은 번호, 바꾸거나 저장이 끝나면 새 번호(앞 항목을 덮어쓰지 않게)', () => {
    const r = createRetryId();
    const a = r.idFor('A');
    const b = r.idFor('B'); // 앞의 저장이 끝나기 전에 다음 것을 적음
    expect(b).not.toBe(a);
    expect(r.idFor('A')).toBe(a);
    r.saved('B');
    expect(r.idFor('B')).not.toBe(b);
    expect(r.idFor('A')).toBe(a);
  });

  it('들어간 뒤에 고친 항목은, 예전 글로 다시 저장해도 덮어쓰지 않는다: 글이 다르면 새 항목', async () => {
    const id = newId();
    server.loseInsert = 1;
    expect(await addTask({ id, title: '처음 쓴 제목' })).toBeNull();
    // 다른 기기에서 그 업무를 보고 고쳤다
    server.rows.tasks.set(id, { ...server.rows.tasks.get(id)!, title: '다른 기기에서 고친 제목', version: 2 } as unknown as AnyRow);
    await refreshData({ fresh: true });
    const saved = await addTask({ id, title: '처음 쓴 제목' });
    expect(saved!.id).not.toBe(id);
    expect(onServer('tasks').map((t) => t.title).sort()).toEqual(['다른 기기에서 고친 제목', '처음 쓴 제목'].sort());
    // 글이 같고 날짜만 바꿔 둔 것이면 이미 저장된 것으로 본다
    server.rows.tasks.set(id, { ...server.rows.tasks.get(id)!, title: '처음 쓴 제목', due_on: '2026-04-01', version: 3 } as unknown as AnyRow);
    await refreshData({ fresh: true });
    expect(await addTask({ id, title: '처음 쓴 제목' })).toMatchObject({ id, due_on: '2026-04-01' });
    expect(server.rows.tasks.size).toBe(2);
  });

  it('그사이 완료해 둔 업무와 같은 제목을 다시 적으면, 등록했다고만 하지 않고 새 업무를 만든다', async () => {
    const id = newId();
    server.loseInsert = 1;
    await addTask({ id, title: '우유 사기' });
    server.rows.tasks.set(id, { ...server.rows.tasks.get(id)!, status: 'done', version: 2 } as unknown as AnyRow);
    await refreshData({ fresh: true });
    const saved = await addTask({ id, title: '우유 사기' });
    expect(saved).toMatchObject({ status: 'todo' });
    expect(onServer('tasks').map((t) => t.status).sort()).toEqual(['done', 'todo']);
  });

  it('다른 창·기기가 같은 번호로 먼저 저장한 것은 덮어쓰지도, 저장했다고만 하지도 않는다: 새 항목으로 둘 다 남긴다', async () => {
    const id = newId();
    // 두 창이 같은 보관본(같은 번호)을 되살렸고, 다른 창이 먼저 저장했다. 이 화면은 아직 모른다
    server.rows.tasks.set(id, { ...(makeTask({ id, title: '계약서 검토', memo: '다른 창에서 붙인 메모' }) as unknown as AnyRow) });
    const saved = await addTask({ id, title: '계약서 검토' });
    expect(saved!.id).not.toBe(id);
    expect(onServer('tasks').map((t) => t.memo)).toEqual(['다른 창에서 붙인 메모', null]);
    // 그 새 항목의 응답이 사라져 다시 눌러도 한 벌 더 생기지 않는다
    const id2 = newId();
    server.rows.tasks.set(id2, { ...(makeTask({ id: id2, title: '다른 창의 글' }) as unknown as AnyRow) });
    server.loseInsert = 1;
    expect(await addTask({ id: id2, title: '이 창의 글' })).toBeNull();
    expect(await addTask({ id: id2, title: '이 창의 글' })).not.toBeNull();
    expect(onServer('tasks').filter((t) => t.title === '이 창의 글')).toHaveLength(1);
  });

  it('이미 들어가 있던 항목의 다시 저장이 또 끊겨도 화면에서 사라지지 않는다', async () => {
    const id = newId();
    server.loseInsert = 1;
    await addTask({ id, title: '남아 있어야 함' });
    await refreshData({ fresh: true });
    server.failInsert = 1;
    expect(await addTask({ id, title: '남아 있어야 함' })).toBeNull();
    expect(useData.getState().tasks.map((t) => t.id)).toEqual([id]);
  });
});

describe('반복 업무 완료가 끊겼을 때', () => {
  it('서버에는 완료로 들어갔고 응답만 사라졌으면 다음 회차를 지우지 않는다(반복이 끊기지 않게)', async () => {
    const t = monthly();
    await seed('tasks', t);
    server.loseUpdate = 1;
    expect(await completeTask(t.id)).toBe(false);
    const rows = onServer('tasks');
    expect(rows).toHaveLength(2);
    const next = rows.find((x) => x.id !== t.id)!;
    expect(rows.find((x) => x.id === t.id)).toMatchObject({ status: 'done', spawned_task_id: next.id });
    expect(next).toMatchObject({ status: 'todo', recurrence: { freq: 'monthly' } });
    expect(useData.getState().tasks.find((x) => x.id === t.id)!.status).toBe('done');
  });

  it('완료가 들어가지 않은 것이 확실하면 미리 만든 다음 회차를 정리한다', async () => {
    const t = monthly();
    await seed('tasks', t);
    server.failUpdate = 1;
    expect(await completeTask(t.id)).toBe(false);
    expect(onServer('tasks').map((x) => x.id)).toEqual([t.id]);
    expect(useData.getState().tasks).toHaveLength(1);
  });

  it('정리하려는 사이 다른 기기에서 고친 다음 회차는 지우지 않는다', async () => {
    const t = monthly();
    await seed('tasks', t);
    server.update = async () => {
      const next = onServer('tasks').find((x) => x.id !== t.id)!;
      server.rows.tasks.set(next.id, { ...next, memo: '다른 기기에서 적은 메모', version: 2 } as unknown as AnyRow);
      throw new NetworkError();
    };
    expect(await completeTask(t.id)).toBe(false);
    expect(onServer('tasks').map((x) => x.memo)).toContain('다른 기기에서 적은 메모');
  });

  it('바로 확인할 수 없으면 다시 연결됐을 때 정리하고, 그 전에 다시 완료하면 같은 회차를 잇는다', async () => {
    const t = monthly();
    await seed('tasks', t);
    const fail = async () => {
      // 다음 회차까지는 저장되고, 완료를 보낼 때부터 연결이 끊김
      const update = server.update.bind(server);
      server.update = async () => {
        server.down = true;
        throw new NetworkError();
      };
      expect(await completeTask(t.id)).toBe(false);
      server.update = update;
      expect(onServer('tasks')).toHaveLength(2);
      server.down = false;
    };
    await fail();
    await refreshData({ fresh: true });
    await vi.waitFor(() => expect(onServer('tasks')).toHaveLength(1));

    await fail();
    expect(await completeTask(t.id)).toBe(true);
    await refreshData({ fresh: true });
    expect(onServer('tasks')).toHaveLength(2); // 완료한 것 + 다음 회차 하나(뒤늦은 정리가 지우지 않음)
    expect(onServer('tasks').find((x) => x.id === t.id)!.status).toBe('done');
  });

  it('완료 → 되돌리기 → 다시 완료: 다음 회차는 늘 하나이고, 내가 고쳐 둔 회차는 그대로 잇는다', async () => {
    const t = monthly();
    await seed('tasks', t);
    const alive = () => onServer('tasks').filter((x) => !x.deleted_at && x.id !== t.id);
    await completeTask(t.id);
    await reopenTask(t.id);
    expect(alive()).toHaveLength(0);
    const insert = vi.spyOn(server, 'insert');
    expect(await completeTask(t.id)).toBe(true);
    expect(insert).toHaveBeenCalledTimes(1); // 지운 번호로 한 번 헛걸음하지 않는다
    const [next] = alive();
    expect(alive()).toHaveLength(1);
    server.rows.tasks.set(next.id, { ...(next as unknown as AnyRow), title: '월세 확인(계좌 변경)', version: 2 } as unknown as AnyRow);
    await refreshData({ fresh: true });
    await reopenTask(t.id); // 손댄 회차는 지우지 않는다
    expect(await completeTask(t.id)).toBe(true);
    expect(alive().map((x) => x.title)).toEqual(['월세 확인(계좌 변경)']);
    expect(onServer('tasks').find((x) => x.id === t.id)!.spawned_task_id).toBe(next.id);
  });
});

describe('다시 읽기와 쓰기가 겹칠 때', () => {
  it('느린 다시 읽기가 그사이 완료한 업무를 옛 상태로 되돌려 보이지 않는다', async () => {
    const t = makeTask({ title: '겹치는 업무' });
    await seed('tasks', t);
    let open = () => {};
    server.loadGate = new Promise((r) => (open = r));
    const reading = refreshData(); // 완료 전 내용을 읽는 중
    await vi.waitFor(() => expect(server.loadGate).not.toBeNull());
    await new Promise((r) => setTimeout(r, 0));
    expect(await completeTask(t.id)).toBe(true);
    open();
    server.loadGate = null;
    await reading;
    expect(useData.getState().tasks[0]).toMatchObject({ status: 'done', version: 2 });
    expect(await reopenTask(t.id)).toBe(true); // 버전이 맞으므로 '다른 기기'로 잘못 알리지 않는다
    expect(messages().filter((m) => m.includes('다른 기기'))).toEqual([]);
  });
});

describe('첫 화면을 불러오는 동안', () => {
  it('그사이 추가한 업무가, 늦게 도착한 옛 목록에 지워지지 않는다', async () => {
    let open!: () => void;
    server.loadGate = new Promise((r) => (open = r));
    const loading = initData(server);
    const id = newId();
    expect(await addTask({ id, title: '불러오는 중에 적음' })).not.toBeNull();
    open();
    await loading;
    expect(useData.getState().tasks.map((t) => t.title)).toEqual(['불러오는 중에 적음']);
  });
});

describe('등록이 끝나기 전에 고칠 때', () => {
  it('등록이 끝난 뒤에도 방금 고친 제목이 옛 제목으로 되돌아가 보이지 않는다', async () => {
    let open!: () => void;
    server.insertGate = new Promise((r) => (open = r));
    const id = newId();
    const adding = addTask({ id, title: '처음 제목' });
    const seen: string[] = [];
    const stop = useData.subscribe((s) => void seen.push(s.tasks.find((t) => t.id === id)?.title ?? '(없음)'));
    const editing = updateTask(id, { title: '고친 제목' });
    open();
    await Promise.all([adding, editing]);
    stop();
    expect(new Set(seen)).toEqual(new Set(['고친 제목']));
    expect(server.rows.tasks.get(id)).toMatchObject({ title: '고친 제목', version: 2 });
  });

  it('등록이 실패하면 그 위의 수정·완료도 성공이라 하지 않고, 안내는 등록 쪽에서 한 번만', async () => {
    let open!: () => void;
    server.insertGate = new Promise((r) => (open = r));
    server.failInsert = 1;
    const id = newId();
    const adding = addTask({ id, title: '닿지 못한 업무' });
    const editing = updateTask(id, { memo: '덧붙인 메모' });
    open();
    expect(await adding).toBeNull();
    expect(await editing).toBe(false);
    expect(isUnsent(id)).toBe(true); // '삭제됨·휴지통'이 아니라 등록하지 못한 것으로 안내한다
    expect(messages()).toHaveLength(1);
    expect(useData.getState().tasks).toHaveLength(0);
    // 다시 등록하면 더는 그렇게 보지 않는다
    expect(await addTask({ id, title: '닿지 못한 업무' })).not.toBeNull();
    expect(isUnsent(id)).toBe(false);
  });
});

describe('앱이 정한 번호는 누가 먼저 만들었든 같은 일', () => {
  it('다른 기기가 먼저 완료하며 고친 다음 회차를, 옛 화면에서 완료하며 덮어쓰지 않는다', async () => {
    const t = monthly({ memo: '옛 메모' });
    await seed('tasks', t);
    // PC: 메모를 고치고 완료 → 다음 회차가 새 메모로 생김. 이 화면은 아직 모른다
    server.rows.tasks.set(t.id, { ...(t as unknown as AnyRow), memo: 'PC의 새 메모', version: 2 } as AnyRow);
    await refreshData({ fresh: true });
    const before = server.rows.tasks.size;
    expect(await completeTask(t.id)).toBe(true);
    const made = onServer('tasks').find((x) => x.id !== t.id)!;
    expect(server.rows.tasks.size).toBe(before + 1);
    expect(made.memo).toBe('PC의 새 메모');
    // 같은 번호를 다른 기기가 고쳐 둔 뒤 다시 만들려 해도 그대로 둔다
    server.rows.tasks.set(made.id, { ...(made as unknown as AnyRow), memo: '그 뒤에 또 고침', version: 2 } as AnyRow);
    const again = await createRow('tasks', { ...made, memo: '옛 화면의 메모' }, { derived: true });
    expect(again!.id).toBe(made.id);
    expect(server.rows.tasks.get(made.id)).toMatchObject({ memo: '그 뒤에 또 고침', version: 2 });
    expect(useData.getState().tasks.find((x) => x.id === made.id)!.memo).toBe('그 뒤에 또 고침');
  });
});

describe('다른 기기가 다음 회차를 이미 지웠을 때(완료 → 되돌리기)', () => {
  it('새 번호로 만든 다음 회차에 이어, 아무것도 가리키지 않는 회차가 남지 않는다', async () => {
    const t = monthly();
    await seed('tasks', t);
    // 다른 기기: 완료(다음 회차 생김) → 되돌리기(그 회차 삭제). 이 화면은 아직 모른다
    const gone = deriveId(`${t.id}:next:2026-04-05#0`);
    const elsewhere = (version: number) => {
      server.rows.tasks.set(gone, { ...makeTask({ title: t.title }), id: gone, deleted_at: '2026-03-02T00:00:00.000Z', version: 2 } as unknown as AnyRow);
      server.rows.tasks.set(t.id, { ...(t as unknown as AnyRow), version });
    };
    vi.useFakeTimers({ now: Date.parse('2026-03-05T03:00:00Z'), toFake: ['Date'] });
    elsewhere(3);
    expect(await completeTask(t.id)).toBe(false); // 버전이 달라 거절되고 최신을 읽는다
    const live = () => onServer('tasks').filter((x) => !x.deleted_at && x.id !== t.id);
    expect(live()).toHaveLength(0); // 먼저 만들어 둔 회차를 정리했다
    expect(await completeTask(t.id)).toBe(true);
    expect(live()).toHaveLength(1);
    expect(onServer('tasks').find((x) => x.id === t.id)!.spawned_task_id).toBe(live()[0].id);

    // 버전까지 같으면(거절되지 않으면) 완료가 지워진 회차가 아니라 새 회차를 가리킨다
    server = new FlakyServer();
    await initData(server);
    await seed('tasks', t);
    elsewhere(t.version);
    expect(await completeTask(t.id)).toBe(true);
    expect(live()).toHaveLength(1);
    expect(onServer('tasks').find((x) => x.id === t.id)!.spawned_task_id).toBe(live()[0].id);
    vi.useRealTimers();
  });
});

describe('이미 있는 다음 회차에 이을 때', () => {
  it('다음 회차의 마감일을 지웠어도 완료가 끝까지 처리된다', async () => {
    const t = monthly();
    await seed('tasks', t);
    await completeTask(t.id);
    const next = onServer('tasks').find((x) => x.id !== t.id)!;
    await updateTask(next.id, { due_on: null, recurrence: null });
    await reopenTask(t.id);
    useToasts.setState({ items: [] });
    expect(await completeTask(t.id)).toBe(true);
    expect(useToasts.getState().items.map((i) => i.message)).toEqual(['완료했어요']);
    expect(onServer('tasks').find((x) => x.id === t.id)).toMatchObject({ status: 'done', spawned_task_id: next.id });
  });

  it('업무가 다른 기기에서 영구 삭제됐으면, 그 기기가 만든 다음 회차를 지우지 않는다', async () => {
    const t = monthly();
    await seed('tasks', t);
    const elsewhere = new FlakyServer();
    elsewhere.rows.tasks.set(t.id, { ...(t as unknown as AnyRow), version: 1 });
    await completeTask(t.id);
    const next = onServer('tasks').find((x) => x.id !== t.id)!;
    server = elsewhere;
    await initData(server); // 옛 화면: 아직 완료 전으로 보인다
    server.rows.tasks.set(next.id, { ...(next as unknown as AnyRow), version: 1 });
    server.rows.tasks.delete(t.id);
    expect(await completeTask(t.id)).toBe(false);
    expect(onServer('tasks').map((x) => x.id)).toEqual([next.id]);
  });
});

describe('빠른 추가 모아서 다시 저장', () => {
  const put = (id: string, title: string, ago: number) =>
    putDraft('live', 'task-quick', undefined, { uid: id, at: new Date(Date.now() - ago).toISOString(), patch: { title, scope: 'personal', business_id: null } });
  beforeEach(() => {
    const store: Record<string, string> = {};
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store[k] ?? null,
      setItem: (k: string, v: string) => void (store[k] = v),
      removeItem: (k: string) => void delete store[k],
    });
  });

  it('여러 건을 한 번에 알리고, 누르면 먼저 적은 것부터 같은 번호로 저장한다', async () => {
    const ids = [newId(), newId(), newId()];
    ids.forEach((id, i) => put(id, `일 ${i + 1}`, 3000 - i * 1000));
    announceUnsaved('live');
    expect(messages()).toEqual(['업무 3건을 저장하지 못했어요']);
    press('다시 저장');
    await vi.waitFor(() => expect(messages()).toContain('업무 3건을 등록했어요'));
    expect(onServer('tasks').map((t) => [t.id, t.title])).toEqual(ids.map((id, i) => [id, `일 ${i + 1}`]));
    expect(unsavedQuickAdds('live')).toEqual([]);
  });

  it('도중에 또 끊기면 저장한 것은 빼고 남은 것만 다시 알린다(끊김 안내를 건수만큼 띄우지 않는다)', async () => {
    ['가', '나', '다', '라'].forEach((t, i) => put(newId(), t, 4000 - i * 1000));
    announceUnsaved('live');
    const insert = server.insert.bind(server);
    let n = 0;
    server.insert = (async (t: TableName, row: never) => {
      if (++n > 2) throw new NetworkError();
      return insert(t, row);
    }) as typeof server.insert;
    press('다시 저장');
    await vi.waitFor(() => expect(messages()).toContain('업무 2건을 저장하지 못했어요'));
    expect(n).toBe(3); // 한 건이 끊기면 나머지는 보내 보지 않는다
    expect(onServer('tasks').map((t) => t.title)).toEqual(['가', '나']);
  });

  it('실은 저장되어 있던 것은(그 뒤에 제목을 고쳤어도) 다시 알리지 않는다: 옛 제목으로 한 건 더 생기지 않게', async () => {
    const id = newId();
    await seed('tasks', makeTask({ id, title: '저장된 뒤 고친 제목' }));
    put(id, '처음 적은 제목', 1000);
    announceUnsaved('live');
    expect(messages()).toEqual([]);
    expect(readDrafts('live', 'task-quick')).toEqual([]);
  });

  it('저장이 끝나면 곧바로 보관본을 지우고, 보내는 중인 것은 남은 것으로 세지 않는다', async () => {
    const id = newId();
    put(id, '보내는 중', 1000);
    let open!: () => void;
    server.insertGate = new Promise((r) => (open = r));
    const sending = sendQuickAdd('live', readDrafts('live', 'task-quick')[0]);
    expect(unsavedQuickAdds('live')).toEqual([]);
    expect(readDrafts('live', 'task-quick')).toHaveLength(1); // 끝날 때까지는 남겨 둔다
    open();
    await sending;
    expect(readDrafts('live', 'task-quick')).toEqual([]);
  });

  it('다시 저장하는 사이 목록에서 열어 고치던 것은, 실패해도 고친 것까지 새 업무의 보관본에 모은다', async () => {
    const id = newId();
    put(id, '고치던 일', 1000);
    putDraft('live', 'tasks', id, { uid: 'edit', at: new Date().toISOString(), patch: { memo: '더 적은 메모' } });
    server.failInsert = 1;
    expect(await sendQuickAdd('live', readDrafts('live', 'task-quick')[0])).toBeNull();
    expect(readDrafts('live', 'tasks')).toMatchObject([{ uid: id, patch: { title: '고치던 일', memo: '더 적은 메모' } }]);
    expect(readDrafts('live', 'task-quick')).toEqual([]);
  });
});

describe('메모를 업무로 전환', () => {
  it('빠르게 두 번 눌러도 업무는 하나', async () => {
    const n = makeNote({ body: '회의 준비' });
    await seed('notes', n);
    await Promise.all([convertNoteToTask(n.id), convertNoteToTask(n.id)]);
    expect(server.rows.tasks.size).toBe(1);
  });

  it('업무가 서버에 만들어지기 전에 또 눌러도, 아직 없는 업무를 메모에 잇지 않는다(서버가 거절함)', async () => {
    const n = makeNote({ body: '회의 준비' });
    await seed('notes', n);
    let open = () => {};
    server.insertGate = new Promise((r) => (open = r));
    const first = convertNoteToTask(n.id);
    const second = await convertNoteToTask(n.id);
    expect(second).toBeNull();
    expect(server.updates).toBe(0);
    open();
    expect(await first).not.toBeNull();
    expect(server.updates).toBe(1);
  });

  it("업무는 생겼는데 '전환됨' 표시만 실패했으면, 다시 누를 때 같은 업무로 잇는다", async () => {
    const n = makeNote({ body: '회의 준비' });
    await seed('notes', n);
    server.failUpdate = 1;
    await convertNoteToTask(n.id);
    const again = await convertNoteToTask(n.id);
    expect(server.rows.tasks.size).toBe(1);
    expect(again).not.toBeNull();
    expect((server.rows.notes.get(n.id) as unknown as Note).converted_task_id).toBe(again!.id);
  });
});

describe('앱이 스스로 만드는 것은 늘 같은 번호', () => {
  it('같은 일이면 같고, 다른 일이면 다르며, 서버가 받는 형식이다', () => {
    expect(deriveId('a:next:2026-04-05#0')).toBe(deriveId('a:next:2026-04-05#0'));
    const many = new Set(Array.from({ length: 5000 }, (_, i) => deriveId(`${i % 50}:step:${i}`)));
    expect(many.size).toBe(5000);
    for (const id of many) expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-a[0-9a-f]{3}-[0-9a-f]{12}$/);
  });

  it('신설법인 등록이 끊겨 다시 저장해도 단계 4개·링크 1개', async () => {
    const id = newId();
    server.loseInsert = 1;
    expect(await addBusiness({ id, name: '새 법인', kind: 'new_corp' })).toBeNull();
    expect(await addBusiness({ id, name: '새 법인', kind: 'new_corp' })).not.toBeNull();
    expect([server.rows.businesses.size, server.rows.milestones.size, server.rows.links.size]).toEqual([1, 4, 1]);
  });

  it('등록 도중 앱이 닫혀 이어 쓰기로 다시 저장해도 단계가 늘지 않고, 지운 단계는 되살리지 않는다', async () => {
    const id = newId();
    await addBusiness({ id, name: '새 법인', kind: 'new_corp' });
    const step = onServer('milestones')[0];
    server.rows.milestones.set(step.id, { ...step, deleted_at: '2026-01-01T00:00:00.000Z', version: 2 } as unknown as AnyRow);
    await refreshData({ fresh: true });
    await addBusiness({ id, name: '새 법인', kind: 'new_corp' });
    expect(server.rows.milestones.size).toBe(4);
    expect(onServer('milestones').filter((m) => m.deleted_at)).toHaveLength(1);
  });

  it('단계 일부를 저장하지 못하면 알리고, 다시 시도는 빠진 것만 채운다', async () => {
    const insert = server.insert.bind(server);
    let n = 0;
    server.insert = async (t, row) => {
      if (t === 'milestones' && ++n === 2) throw new NetworkError();
      const saved = await insert(t, row);
      if (t === 'links') throw new NetworkError(); // 들어갔지만 응답을 못 받음
      return saved;
    };
    await addBusiness({ name: '새 법인', kind: 'new_corp' });
    expect(messages().some((m) => m.includes('사업체는 등록했지만 2건'))).toBe(true);
    server.insert = insert;
    press('다시 시도');
    await vi.waitFor(() => expect(messages()).toContain('빠졌던 항목을 저장했어요'));
    expect([server.rows.milestones.size, server.rows.links.size]).toEqual([4, 1]);
  });

  it('첫 사용 등록: 일부가 끊겨도 다시 시도로 다섯 곳·단계·링크가 한 벌만', async () => {
    const choices = PRESET_FALLBACK.map((p) => ({ slot: p.slot, name: p.name, selected: true }));
    const corps = PRESET_FALLBACK.filter((p) => p.kind === 'new_corp').length;
    const insert = server.insert.bind(server);
    let n = 0;
    server.insert = async (t, row) => {
      const saved = await insert(t, row);
      if (t === 'businesses' && ++n >= 4) throw new NetworkError(); // 뒤의 두 곳은 응답을 못 받음
      return saved;
    };
    const first = await registerPresetBusinesses(PRESET_FALLBACK, choices);
    expect(first).toMatchObject({ created: 3, failed: 2 });
    server.insert = insert;
    press('다시 시도');
    await vi.waitFor(() => expect(server.rows.links.size).toBe(corps));
    expect([server.rows.businesses.size, server.rows.milestones.size]).toEqual([PRESET_FALLBACK.length, corps * 4]);
  });

  it('첫 사용 등록을 다시 시도하는 사이 다른 기기에서 같은 이름을 등록했으면 건너뛴다', async () => {
    const choices = PRESET_FALLBACK.map((p) => ({ slot: p.slot, name: p.name, selected: p.slot === PRESET_FALLBACK[0].slot }));
    server.failInsert = 1;
    expect(await registerPresetBusinesses(PRESET_FALLBACK, choices)).toMatchObject({ created: 0, failed: 1 });
    await seed('businesses', makeBusiness({ name: PRESET_FALLBACK[0].name }));
    press('다시 시도');
    await vi.waitFor(() => expect(messages()).toContain('빠졌던 항목을 저장했어요'));
    expect(server.rows.businesses.size).toBe(1);
  });
});

describe('이름·순서 저장', () => {
  it('저장하지 못했으면 저장했다고 말하지 않고, 화면의 이름도 되돌린다', async () => {
    await setDisplayName('다솜');
    expect(messages()).toContain('이름을 저장했어요');
    useToasts.setState({ items: [] });
    server.down = true;
    await setDisplayName('끊긴 이름');
    expect(messages()).not.toContain('이름을 저장했어요');
    expect(messages()).toHaveLength(1);
    expect(useData.getState().profile.display_name).toBe('다솜');
  });

  it('이름을 바꿔도 다른 기기에서 바꾼 화면 설정을 옛 값으로 되돌리지 않는다', async () => {
    server.profile = { ...server.profile, preferences: { theme: 'deep-teal' } as never, version: 5 }; // 이 화면은 아직 모름
    await setDisplayName('다솜');
    expect(server.profile).toMatchObject({ display_name: '다솜', preferences: { theme: 'deep-teal' } });
  });

  it('끊긴 채 사업체 순서를 바꾸면 안내는 한 번만', async () => {
    for (let i = 0; i < 4; i++) await seed('businesses', makeBusiness({ name: `사업체 ${i}`, sort_order: 0 }));
    server.down = true;
    await moveBusiness(useData.getState().businesses[0].id, 1);
    expect(messages()).toHaveLength(1);
  });
});

describe('연결 상태', () => {
  it('끊기면 표시하고, 기록은 그대로 두며, 다시 이어지면 표시를 지운다', async () => {
    await seed('tasks', makeTask({ title: '남아 있어야 함' }));
    const load = server.load.bind(server);
    server.load = async () => {
      throw new NetworkError();
    };
    await refreshData({ fresh: true });
    expect(useData.getState()).toMatchObject({ offline: true, status: 'ready' });
    expect(useData.getState().tasks).toHaveLength(1);
    server.load = load;
    await refreshData({ fresh: true });
    expect(useData.getState().offline).toBe(false);
  });
});

describe('reuseRows: 바뀐 행만 새 객체', () => {
  const rows = [
    { id: 'a', n: 1, info: { x: 1 } },
    { id: 'b', n: 2, info: null },
  ];
  const copy = () => JSON.parse(JSON.stringify(rows)) as typeof rows;
  it('모두 같으면 목록까지 그대로(화면을 다시 그리지 않음)', () => {
    expect(reuseRows(rows, copy())).toBe(rows);
  });
  it('바뀐 행만 바뀐다', () => {
    const next = copy();
    next[1].n = 3;
    const out = reuseRows(rows, next);
    expect(out).not.toBe(rows);
    expect(out[0]).toBe(rows[0]);
    expect(out[1]).toEqual({ id: 'b', n: 3, info: null });
  });
  it('추가·삭제·순서 바뀜을 놓치지 않는다', () => {
    expect(reuseRows(rows, copy().slice(0, 1))).toEqual([rows[0]]);
    expect(reuseRows(rows, copy().reverse()).map((r) => r.id)).toEqual(['b', 'a']);
    expect(reuseRows(rows, [...copy(), { id: 'c', n: 9, info: null }])).toHaveLength(3);
  });
});

describe('되돌리기와 반복 기준(D66)', () => {
  const undo = async () => {
    const t = useToasts.getState().items.find((x) => x.action?.label === '되돌리기');
    t!.action!.onClick();
    await vi.waitFor(() => expect(onServer('tasks').some((x) => x.status === 'done')).toBe(false));
  };
  it('완료를 되돌리면 회신 대기와 기다리기 시작한 때가 그대로, 진행 중도 진행 중으로', async () => {
    const since = '2026-12-01T01:00:00.000Z';
    const waiting = makeTask({ title: '회신', status: 'waiting', waiting_since: since });
    await seed('tasks', waiting);
    expect(await completeTask(waiting.id)).toBe(true);
    await undo();
    expect(onServer('tasks')[0]).toMatchObject({ status: 'waiting', waiting_since: since, completed_at: null });
  });
  it('나중에 완료를 풀면 회신 대기였던 업무만 회신 대기로, 할 일로 고르면 기다린 때를 지운다', async () => {
    const since = '2026-12-01T01:00:00.000Z';
    const waiting = makeTask({ title: '회신', status: 'waiting', waiting_since: since });
    const plain = makeTask({ title: '그냥', status: 'doing' });
    await seed('tasks', waiting);
    await seed('tasks', plain);
    const get = (id: string) => useData.getState().tasks.find((x) => x.id === id)!;
    for (const id of [waiting.id, plain.id]) {
      await completeTask(id);
      await toggleTaskDone(get(id));
    }
    expect(get(waiting.id)).toMatchObject({ status: 'waiting', waiting_since: since, completed_at: null });
    expect(get(plain.id)).toMatchObject({ status: 'todo', waiting_since: null });
    await completeTask(waiting.id);
    await updateTask(waiting.id, { status: 'todo' });
    expect(get(waiting.id)).toMatchObject({ status: 'todo', waiting_since: null });
  });
  it('마감일을 옮기면 다음 회차도 옮긴 날로. 다른 칸만 고치면 기준 일자를 바꾸지 않는다', async () => {
    const t = makeTask({ title: '임대료', due_on: '2099-02-28', recurrence: { freq: 'monthly', interval: 1, day: 31 } });
    await seed('tasks', t);
    expect(await updateTask(t.id, { memo: '메모', due_on: '2099-02-28' })).toBe(true);
    expect(onServer('tasks')[0].recurrence).toMatchObject({ day: 31 });
    expect(await updateTask(t.id, { due_on: '2099-03-10' })).toBe(true);
    expect(await completeTask(t.id)).toBe(true);
    expect(onServer('tasks').find((x) => x.id !== t.id)).toMatchObject({ due_on: '2099-04-10', recurrence: { freq: 'monthly', interval: 1, day: 10 } });
  });
});

describe('안내를 읽을 시간', () => {
  it('오류·누를 것이 있는 안내는 5초 이상, 길면 더 오래, 최대 9초', () => {
    expect(readingTime('저장했어요', 'default', false)).toBe(2600);
    expect(readingTime('저장하지 못했어요.', 'error', false)).toBe(5000);
    expect(readingTime('지웠어요', 'default', true)).toBe(5000);
    expect(readingTime('가'.repeat(80), 'error', false)).toBe(7500);
    expect(readingTime('가'.repeat(300), 'error', false)).toBe(9000);
  });
});
