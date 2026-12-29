/** 쓰던 내용 임시 보관(7차, D60) */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  claimLiveDrafts,
  clearDrafts,
  DRAFT_MAX_AGE_MS,
  dropDraft,
  foldEdits,
  hasLiveDraft,
  interruptedDraft,
  isAlreadySaved,
  pickKnown,
  pruneDrafts,
  putDraft,
  readDrafts,
  spaceOf,
  type Draft,
  type DraftKind,
} from '@/lib/drafts';

const NOW = Date.parse('2026-03-10T00:00:00Z');
const at = (msAgo = 0) => new Date(NOW - msAgo).toISOString();
const keys = () => Object.keys(localStorage);
const put = (space: string, kind: DraftKind, id: string | undefined, d: Omit<Draft, 'uid'> & { uid?: string }) => putDraft(space, kind, id, { uid: 'u1', ...d }, NOW);
const read = (space: string, kind: DraftKind, id?: string) => readDrafts(space, kind, id, NOW)[0] ?? null;

beforeEach(() => {
  // 브라우저 localStorage처럼 Object.keys로 저장된 항목이 나오게 한다
  const store: Record<string, string> = {};
  const api = {
    getItem: (k: string) => store[k] ?? null,
    setItem: (k: string, v: string) => void (store[k] = v),
    removeItem: (k: string) => void delete store[k],
  };
  vi.stubGlobal('localStorage', new Proxy(api, { ownKeys: () => Object.keys(store), getOwnPropertyDescriptor: () => ({ enumerable: true, configurable: true }) }));
});

describe('보관과 분리', () => {
  it('DEMO 체험별·LIVE가 서로 섞이지 않는다', () => {
    put(spaceOf('demo', 'basic'), 'tasks', undefined, { at: at(), patch: { title: '기본' } });
    put(spaceOf('live', null), 'tasks', undefined, { at: at(), patch: { title: '운영' } });
    expect(read(spaceOf('demo', 'sample'), 'tasks', undefined)).toBeNull();
    expect(read('demo-basic', 'tasks', undefined)?.patch.title).toBe('기본');
    expect(read('live', 'tasks')?.patch.title).toBe('운영');
    clearDrafts('live');
    expect(read('live', 'tasks')).toBeNull();
    expect(read('demo-basic', 'tasks', undefined)).not.toBeNull();
  });

  it('새 항목과 각 항목의 수정은 서로 다른 자리', () => {
    put('live', 'notes', undefined, { at: at(), patch: { body: '새' } });
    put('live', 'notes', 'n1', { at: at(), patch: { body: '수정' } });
    dropDraft('live', 'notes', undefined, 'u1', NOW);
    expect(read('live', 'notes', undefined)).toBeNull();
    expect(read('live', 'notes', 'n1')?.patch.body).toBe('수정');
  });

  it('3일이 지났거나 읽을 수 없으면 쓰지 않고, 정리할 때 지운다. 다른 앱 데이터는 건드리지 않는다', () => {
    put('live', 'tasks', 'old', { at: at(DRAFT_MAX_AGE_MS + 1), patch: { title: '옛 글' } });
    put('live', 'tasks', 'new', { at: at(1000), patch: { title: '새 글' } });
    localStorage.setItem('dasom:draft:live:tasks:bad', '{깨짐');
    localStorage.setItem('dasom:demo:v2:basic', '{깨짐');
    expect(read('live', 'tasks', 'old')).toBeNull();
    pruneDrafts(NOW);
    expect(keys().sort()).toEqual(['dasom:demo:v2:basic', 'dasom:draft:live:tasks:new']);
  });

  it('저장 공간을 쓸 수 없어도 오류를 내지 않는다(입력을 막지 않음)', () => {
    vi.stubGlobal('localStorage', undefined);
    expect(() => put('live', 'tasks', undefined, { at: at(), patch: {} })).not.toThrow();
    expect(read('live', 'tasks')).toBeNull();
    expect(() => pruneDrafts()).not.toThrow();
  });
});

describe('한 자리에 여러 개: 서로 덮어쓰지 않는다', () => {
  it('새로 쓰는 글이 예전에 쓰다 만 글을 지우지 않고, 저장한 것만 빠진다', () => {
    put('live', 'tasks', undefined, { uid: 'old', at: at(5000), patch: { title: '예전 글' }, closed: true });
    put('live', 'tasks', undefined, { uid: 'now', at: at(1000), patch: { title: '새 글' } });
    put('live', 'tasks', undefined, { uid: 'now', at: at(0), patch: { title: '새 글 고침' } });
    expect(readDrafts('live', 'tasks', undefined, NOW).map((d) => d.patch.title)).toEqual(['새 글 고침', '예전 글']);
    dropDraft('live', 'tasks', undefined, 'now', NOW);
    expect(readDrafts('live', 'tasks', undefined, NOW).map((d) => d.uid)).toEqual(['old']);
    dropDraft('live', 'tasks', undefined, '없는 번호', NOW);
    expect(readDrafts('live', 'tasks', undefined, NOW)).toHaveLength(1);
  });

  it('최근 3개까지만 둔다(오래된 것부터 버림)', () => {
    for (const [i, uid] of ['a', 'b', 'c', 'd'].entries()) put('live', 'tasks', undefined, { uid, at: at(1000 - i), patch: { title: uid } });
    expect(readDrafts('live', 'tasks', undefined, NOW).map((d) => d.uid)).toEqual(['d', 'c', 'b']);
  });

  it('이미 저장된 것인지: 같은 번호의 항목이 있고 내용도 같을 때만', () => {
    const d: Draft = { uid: 'r1', at: at(), patch: { title: '보고서 ', memo: '' } };
    expect(isAlreadySaved([{ id: 'r1', title: '보고서', memo: null } as { id: string }], d)).toBe(true); // 앞뒤 공백·빈 칸은 같은 것
    expect(isAlreadySaved([{ id: 'r1', title: '보고서 초안', memo: null } as { id: string }], d)).toBe(false);
    expect(isAlreadySaved([{ id: 'r2', title: '보고서', memo: null } as { id: string }], d)).toBe(false);
  });

  it('다른 계정으로 로그인하면 앞 계정이 쓰던 내용을 지운다(체험 것은 그대로)', () => {
    claimLiveDrafts('user-1');
    put('live', 'tasks', undefined, { at: at(), patch: { title: '1번 계정' } });
    put('demo-basic', 'tasks', undefined, { at: at(), patch: { title: '체험' } });
    claimLiveDrafts('user-1');
    expect(read('live', 'tasks')).not.toBeNull();
    claimLiveDrafts('user-2');
    expect(read('live', 'tasks')).toBeNull();
    expect(read('demo-basic', 'tasks')).not.toBeNull();
  });
});

describe('앱을 다시 열었을 때 안내할 것', () => {
  it('쓰는 도중 사라진 것 중 가장 최근 것만. 스스로 닫은 것·빠른 메모·다른 체험은 뺀다', () => {
    put('live', 'tasks', undefined, { at: at(5000), patch: { title: '먼저' } });
    put('live', 'notes', 'n1', { at: at(1000), patch: { body: '나중' } });
    put('live', 'events', undefined, { at: at(10), patch: { title: '닫음' }, closed: true });
    put('live', 'note-quick', undefined, { at: at(5), patch: { body: '빠른 메모' } });
    put('demo-basic', 'tasks', undefined, { at: at(1), patch: { title: '체험' } });
    expect(interruptedDraft('live', NOW)).toMatchObject({ kind: 'notes', id: 'n1' });
    dropDraft('live', 'notes', 'n1', 'u1', NOW);
    expect(interruptedDraft('live', NOW)).toMatchObject({ kind: 'tasks', id: undefined });
    dropDraft('live', 'tasks', undefined, 'u1', NOW);
    expect(interruptedDraft('live', NOW)).toBeNull();
  });

  it('로그인 화면은 실제 운영 기록의 보관본이 있을 때만 알린다', () => {
    put('demo-basic', 'tasks', undefined, { at: at(), patch: { title: '체험' } });
    expect(hasLiveDraft(NOW)).toBe(false);
    put('live', 'tasks', undefined, { at: at(), patch: { title: '운영' } });
    expect(hasLiveDraft(NOW)).toBe(true);
  });
});

describe('되살릴 때 아는 칸만', () => {
  it('없는 칸과 형태가 다른 값은 버리고, 비운 값(null)은 살린다', () => {
    const form = { title: '', memo: null as string | null, pinned: false, info: {} as object };
    expect(pickKnown(form, { title: '제목', memo: '글', pinned: 'yes', info: [1], owner_id: 'x' })).toEqual({ title: '제목', memo: '글' });
    expect(pickKnown({ due_on: '2026-01-01' as string | null }, { due_on: null })).toEqual({ due_on: null });
  });
});

describe('2차 검토에서 나온 경우(7차)', () => {
  it('새 항목: 적어 둔 것이 모두 저장되어 있으면, 비워 둔 칸을 앱이 채웠어도 남은 내용이 아니다', () => {
    const row = { id: 'u1', title: '월세', memo: null, due_on: '2026-03-31' };
    expect(isAlreadySaved([row], { uid: 'u1', at: at(), patch: { title: '월세', memo: '', due_on: null } })).toBe(true);
    // 적은 글이 하나라도 다르면 남은 내용이다
    expect(isAlreadySaved([row], { uid: 'u1', at: at(), patch: { title: '월세', memo: '더 적은 글' } })).toBe(false);
  });

  it('고치던 것: 이미 들어가 있으면 다시 묻지 않는다. 칸을 비운 것은 비운 대로 견준다', () => {
    const row = { id: 't1', title: '월세', memo: '고친 메모' };
    expect(isAlreadySaved([row], { uid: 'x', at: at(), patch: { memo: '고친 메모' } }, 't1')).toBe(true);
    expect(isAlreadySaved([row], { uid: 'x', at: at(), patch: { memo: '' } }, 't1')).toBe(false);
    expect(isAlreadySaved([row], { uid: 't1', at: at(), patch: { memo: '고친 메모' } }, '없는 항목')).toBe(false);
  });

  it('등록하지 못한 새 항목에, 그사이 고치던 것을 합친다(나중에 쓴 것이 이긴다)', () => {
    put('live', 'tasks', 'new1', { uid: 'e1', at: at(2000), patch: { memo: '먼저', due_on: '2026-03-11' } });
    put('live', 'tasks', 'new1', { uid: 'e2', at: at(1000), patch: { memo: '나중' } });
    vi.useFakeTimers({ now: NOW });
    const d = foldEdits('live', 'tasks', { uid: 'new1', at: at(), patch: { title: '빠른 추가', memo: null } });
    vi.useRealTimers();
    expect(d).toMatchObject({ uid: 'new1', patch: { title: '빠른 추가', memo: '나중', due_on: '2026-03-11' } });
    expect(read('live', 'tasks', 'new1')).toBeNull(); // 되살릴 곳이 없는 것을 따로 남기지 않는다
  });

  it('빠른 추가는 여러 건을 모두 남기고(시트는 3건), 시트의 이어 쓰기로는 안내하지 않는다', () => {
    for (let i = 0; i < 12; i++) {
      put('live', 'task-quick', undefined, { uid: `q${i}`, at: at(1000 - i), patch: { title: `일 ${i}` } });
      put('live', 'tasks', undefined, { uid: `s${i}`, at: at(1000 - i), patch: { title: `시트 ${i}` }, closed: true });
    }
    expect(readDrafts('live', 'task-quick', undefined, NOW)).toHaveLength(12);
    expect(readDrafts('live', 'tasks', undefined, NOW)).toHaveLength(3);
    expect(interruptedDraft('live', NOW)).toBeNull();
  });
});
