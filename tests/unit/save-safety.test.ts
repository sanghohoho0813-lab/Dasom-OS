/** 저장 실패·재시도 때 같은 항목이 두 번 생기지 않게(7차, D59) + 다시 읽기의 화면 비용 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.stubGlobal('window', { setTimeout: () => 0, location: { assign: () => undefined } });
vi.stubGlobal('BroadcastChannel', undefined);

import { addBusiness, addTask, completeTask, convertNoteToTask, moveBusiness, registerPresetBusinesses, reopenTask, setDisplayName } from '@/lib/actions';
import { createRetryId, deriveId, makeBusiness, makeNote, makeTask, newId } from '@/lib/factory';
import { ConflictError, NetworkError, type Repository } from '@/lib/repo/types';
import { initData, refreshData, reuseRows, useData } from '@/lib/store';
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

  async load(): Promise<DataSnapshot> {
    if (this.down) throw new NetworkError();
    const copy = Object.fromEntries(TABLES.map((t) => [t, [...this.rows[t].values()].map((r) => ({ ...r }))]));
    await this.loadGate;
    return { profile: { ...this.profile }, ...copy } as unknown as DataSnapshot;
  }
  async insert<T extends TableName>(t: T, row: RowByTable[T]): Promise<RowByTable[T]> {
    await this.insertGate;
    if (this.down || this.failInsert-- > 0) throw new NetworkError();
    // 같은 번호가 이미 있으면 새로 만들지 않는다(repo/supabase.ts의 23505 처리와 같음)
    if (!this.rows[t].has(row.id)) this.rows[t].set(row.id, { ...(row as unknown as AnyRow) });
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
    // 글이 같으면(완료만 해 둔 경우) 이미 저장된 것으로 본다
    server.rows.tasks.set(id, { ...server.rows.tasks.get(id)!, title: '처음 쓴 제목', status: 'done', version: 3 } as unknown as AnyRow);
    await refreshData({ fresh: true });
    expect(await addTask({ id, title: '처음 쓴 제목' })).toMatchObject({ id, status: 'done' });
    expect(server.rows.tasks.size).toBe(2);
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
    expect(await completeTask(t.id)).toBe(true);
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

describe('안내를 읽을 시간', () => {
  it('오류·누를 것이 있는 안내는 5초 이상, 길면 더 오래, 최대 9초', () => {
    expect(readingTime('저장했어요', 'default', false)).toBe(2600);
    expect(readingTime('저장하지 못했어요.', 'error', false)).toBe(5000);
    expect(readingTime('지웠어요', 'default', true)).toBe(5000);
    expect(readingTime('가'.repeat(80), 'error', false)).toBe(7500);
    expect(readingTime('가'.repeat(300), 'error', false)).toBe(9000);
  });
});
