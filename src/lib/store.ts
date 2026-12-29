'use client';
/**
 * 클라이언트 데이터 스토어
 * - 화면은 낙관적으로 즉시 반영하고, 저장소(DEMO/LIVE) 결과로 확정한다.
 * - 같은 항목에 대한 쓰기는 순서대로 처리(행 단위 큐)해 버전 충돌을 막는다.
 * - 다른 기기에서 먼저 수정된 경우(ConflictError) 최신 데이터로 다시 불러온다.
 * - 같은 브라우저의 다른 탭/미리보기 프레임에는 BroadcastChannel로 변경을 알린다.
 */
import { create } from 'zustand';
import { AuthRequiredError, ConflictError, NetworkError, TakenError, type Repository } from './repo/types';
import { toast } from './toast';
import { claimLiveDrafts, clearDrafts, spaceOf } from './drafts';
import { changedFields } from './domain';
import { deriveId, newId } from './factory';
import type { AppMode, DataSnapshot, Id, Profile, RowByTable, TableName } from './types';
import type { DemoExperience } from './repo/demoSeed';
import { useUI } from './ui';

type Status = 'idle' | 'loading' | 'ready' | 'error';

export interface DataState extends DataSnapshot {
  status: Status;
  error: string | null;
  mode: AppMode | null;
  /** DEMO일 때만: 기본 체험 / 예시 데이터 체험 */
  experience: DemoExperience | null;
  lastSyncedAt: string | null;
  /** LIVE일 때만: 마지막 요청이 서버에 닿지 못함. 화면의 기록이 최신이 아닐 수 있음을 알린다 */
  offline: boolean;
}

const emptySnapshot = (): DataSnapshot => ({
  profile: { user_id: null, display_name: '', preferences: {}, version: 1, updated_at: null },
  businesses: [],
  milestones: [],
  contacts: [],
  links: [],
  tasks: [],
  events: [],
  notes: [],
});

export const useData = create<DataState>(() => ({
  ...emptySnapshot(),
  status: 'idle',
  error: null,
  mode: null,
  experience: null,
  lastSyncedAt: null,
  offline: false,
}));

/** 쓰던 내용을 임시 보관할 자리(drafts). 저장소가 정해지기 전에는 null */
export function draftSpace(): string | null {
  const { mode, experience } = useData.getState();
  return mode ? spaceOf(mode, experience) : null;
}

let repo: Repository | null = null;
const CLIENT_ID = newId();
let channel: BroadcastChannel | null = null;
let refreshing: Promise<boolean> | null = null;

export function getRepo(): Repository {
  if (!repo) throw new Error('저장소가 초기화되지 않았습니다.');
  return repo;
}

let leaving = false;
/** 로그인이 풀렸으면 로그인 화면으로. 로그인하면 보던 화면으로 돌아오고, 쓰던 내용은 임시 보관함(drafts)에 남아 있다 */
function handleAuth(e: unknown): boolean {
  if (e instanceof AuthRequiredError) {
    if (leaving) return true;
    leaving = true;
    toast('로그인이 만료되었어요. 다시 로그인해 주세요.', { tone: 'error' });
    window.setTimeout(() => {
      const here = window.location.pathname + window.location.search;
      window.location.assign(`/login?error=expired${here === '/' ? '' : `&next=${encodeURIComponent(here)}`}`);
      leaving = false; // 뒤로가기로 이 화면이 그대로 되살아나도 다시 안내할 수 있게
    }, 800);
    return true;
  }
  return false;
}

/* ───────────── 연결 상태(LIVE) ───────────── */
const RECHECK_MS = 10_000;
let recheck: ReturnType<typeof setTimeout> | null = null;

/** 서버에 닿았는지 기록한다. 닿지 못했으면 잠시 뒤 스스로 다시 확인한다(화면이 보일 때만) */
function markReached(reached: boolean) {
  if (repo?.mode !== 'live') return;
  if (useData.getState().offline === reached) useData.setState({ offline: !reached });
  if (reached) {
    if (recheck) clearTimeout(recheck);
    recheck = null;
  } else if (!recheck) {
    recheck = setTimeout(() => {
      recheck = null;
      if (typeof document === 'undefined' || document.visibilityState === 'visible') void refreshData();
    }, RECHECK_MS);
  }
}

export async function initData(r: Repository): Promise<void> {
  repo = r;
  useData.setState({ status: 'loading', error: null, mode: r.mode, experience: r.experience ?? null });
  const reading = startReading();
  try {
    const snap = keepWritten(await r.load(), reading);
    if (r.mode === 'live') claimLiveDrafts(snap.profile.user_id);
    useData.setState({ ...snap, status: 'ready', lastSyncedAt: new Date().toISOString() });
    markReached(true);
    if (r.takeUnreadable?.()) {
      toast('저장된 기록을 읽지 못해 새로 시작했어요. 원본은 지우지 않고 이 브라우저에 따로 보관했어요.', { tone: 'error', duration: 15000 });
    }
  } catch (e) {
    if (handleAuth(e)) return;
    if (e instanceof NetworkError) markReached(false);
    useData.setState({ status: 'error', error: e instanceof Error ? e.message : '데이터를 불러오지 못했어요.' });
  } finally {
    readings.delete(reading);
  }
  if (typeof BroadcastChannel !== 'undefined' && !channel) {
    channel = new BroadcastChannel('dasom-sync');
    channel.onmessage = (ev) => {
      const msg = ev.data as { type?: string; from?: string; mode?: AppMode; experience?: DemoExperience | null };
      if (msg?.from === CLIENT_ID) return;
      if (msg?.type === 'changed' && msg.mode === repo?.mode && (msg.experience ?? null) === (repo?.experience ?? null)) void refreshData();
      if (msg?.type === 'experience' && repo?.mode === 'demo' && repoFactory) void swapRepo(repoFactory());
    };
  }
}

/** 값이 같은 행은 이전 객체를 그대로 쓴다. 1분마다 다시 읽어도 바뀐 것이 없으면 화면을 다시 그리지 않는다 */
export function reuseRows<R extends { id: Id }>(prev: R[], next: R[]): R[] {
  const old = new Map(prev.map((r) => [r.id, r] as const));
  let same = prev.length === next.length;
  const out = next.map((n, i) => {
    const o = old.get(n.id);
    const keep = o && sameRow(o, n) ? o : n;
    if (keep !== prev[i]) same = false;
    return keep;
  });
  return same ? prev : out;
}

function sameRow(a: object, b: object): boolean {
  const x = a as Record<string, unknown>;
  const y = b as Record<string, unknown>;
  const kx = Object.keys(x);
  if (kx.length !== Object.keys(y).length) return false;
  return kx.every((k) => x[k] === y[k] || (typeof x[k] === 'object' && x[k] !== null && JSON.stringify(x[k]) === JSON.stringify(y[k])));
}

/** 지금 진행 중인 읽기마다, 그 읽기 동안 쓴 항목들. 읽어 온 것은 그 쓰기보다 옛것일 수 있다 */
const readings = new Set<Set<string>>();
function startReading(): Set<string> {
  const written = new Set(queues.keys());
  readings.add(written);
  return written;
}

/** 읽는 동안 쓴 것은(끝난 것도) 화면의 값을 유지한다. 방금 완료한 업무가 옛 상태로 되돌아가거나, 첫 화면을 여는 동안 추가한 업무가 사라지지 않게 */
function keepWritten(snap: DataSnapshot, written: ReadonlySet<string>): DataSnapshot {
  const cur = useData.getState();
  const tables = snap as unknown as Record<TableName, { id: Id }[]>;
  for (const t of SYNC_TABLES) {
    const mine = cur[t] as { id: Id }[];
    const next = written.size ? [...tables[t].filter((r) => !written.has(r.id)), ...mine.filter((r) => written.has(r.id))] : tables[t];
    tables[t] = reuseRows(mine, next);
  }
  if (written.has('profile') || sameRow(cur.profile, snap.profile)) snap.profile = cur.profile;
  return snap;
}
/** 마지막으로 읽은 것 중, 읽는 동안 써서 화면의 값을 그대로 둔 항목들(서버에서 읽은 값이 아니다) */
let kept: ReadonlySet<string> = new Set();

/**
 * 이 항목을 서버에서 다시 읽어, 화면의 값이 서버에 있는 그대로인지 확인한다.
 * 못 읽었거나 그사이 이 항목을 계속 쓰고 있으면 false. 덮어쓰기·지우기를 정하기 전에 쓴다(D71).
 */
export async function confirmRow(id: Id): Promise<boolean> {
  for (let n = 0; n < 3; n++) {
    if (!(await refreshData({ fresh: true }))) return false;
    if (!kept.has(id) && !queues.has(id)) return true;
  }
  return false;
}
/** 읽는 동안의 쓰기가 끊겨 서버에 들어갔는지 모름 → 한 번 더 읽어 맞춘다 */
let unsure = false;
/** 다음에 서버 내용을 제대로 읽었을 때 한 번 실행할 일 */
let afterSync: (() => void)[] = [];
export function onNextSync(run: () => void) {
  afterSync.push(run);
}

/**
 * 외부 변경(다른 기기·탭) 반영. 진행 중인 쓰기가 있으면 끝난 뒤 실행. 제대로 읽었으면 true.
 * fresh: 이미 진행 중인 읽기는 지금보다 먼저 시작했을 수 있으므로, 끝난 뒤 한 번 더 읽는다(충돌 직후 판단용).
 */
export function refreshData(opts: { fresh?: boolean } = {}): Promise<boolean> {
  if (!repo) return Promise.resolve(false);
  if (refreshing) return opts.fresh ? refreshing.then(() => refreshData()) : refreshing;
  refreshing = (async () => {
    let ok = false;
    let reading: Set<string> | undefined;
    try {
      await Promise.all([...queues.values()].map((p) => p.catch(() => undefined)));
      reading = startReading();
      unsure = false;
      const snap = keepWritten(await repo!.load(), reading);
      kept = reading;
      useData.setState({ ...snap, status: 'ready', error: null, lastSyncedAt: new Date().toISOString() });
      markReached(true);
      ok = true;
    } catch (e) {
      if (e instanceof NetworkError) markReached(false);
      if (!handleAuth(e)) {
        // 조용한 동기화 실패는 화면을 막지 않는다
        console.warn('[dasom] refresh failed', e);
      }
    } finally {
      refreshing = null;
      if (reading) readings.delete(reading);
    }
    if (ok && unsure) void refreshData();
    else if (ok) for (const run of afterSync.splice(0)) run();
    return ok;
  })();
  return refreshing;
}

function notifyChanged() {
  channel?.postMessage({ type: 'changed', from: CLIENT_ID, mode: repo?.mode, experience: repo?.experience ?? null });
}

/** DEMO 체험 전환 때 새 저장소를 만드는 함수(boot에서 등록) */
let repoFactory: (() => Repository) | null = null;
export function setRepoFactory(f: () => Repository) {
  repoFactory = f;
}

/** 진행 중인 쓰기가 모두 끝난 뒤 저장소를 바꾼다(이전 체험에 쓸 내용이 새 체험으로 새지 않게) */
async function swapRepo(r: Repository) {
  await Promise.all([...queues.values()].map((p) => p.catch(() => undefined)));
  // 열려 있던 편집기가 다른 체험의 사업체를 가리킨 채 저장하지 않도록 모두 닫는다
  useUI.setState({ task: { open: false }, event: { open: false }, note: { open: false }, business: { open: false }, ai: { open: false } });
  await initData(r);
}

/**
 * DEMO 저장소를 새 설정(서버에서 늦게 도착한 사업체 이름 프리셋)으로 다시 연결한다.
 * 같은 체험·같은 기록이므로 화면을 비우거나 편집기를 닫지 않고 조용히 바꾼다.
 */
export async function rebindDemoRepo(): Promise<void> {
  if (repo?.mode !== 'demo' || !repoFactory) return;
  await Promise.all([...queues.values()].map((p) => p.catch(() => undefined)));
  const next = repoFactory();
  if ((next.experience ?? null) !== (repo?.experience ?? null)) return; // 그사이 체험이 바뀌었으면 그쪽 흐름에 맡김
  repo = next;
  await refreshData();
}

/** DEMO 체험 전환: 상대 체험의 기록은 건드리지 않는다 */
export async function switchDemoExperience(write: () => void): Promise<void> {
  if (repo?.mode !== 'demo' || !repoFactory) return;
  write();
  await swapRepo(repoFactory());
  channel?.postMessage({ type: 'experience', from: CLIENT_ID });
}

const SYNC_TABLES: TableName[] = ['businesses', 'milestones', 'contacts', 'links', 'tasks', 'events', 'notes'];

/* ───────────── 행 단위 쓰기 큐 ───────────── */
const queues = new Map<string, Promise<unknown>>();

function enqueue<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const prev = queues.get(key) ?? Promise.resolve();
  const next = prev.catch(() => undefined).then(fn);
  queues.set(key, next);
  for (const written of readings) written.add(key);
  next.finally(() => {
    if (queues.get(key) === next) queues.delete(key);
  }).catch(() => undefined);
  return next;
}

function getRow<T extends TableName>(table: T, id: Id): RowByTable[T] | undefined {
  return (useData.getState()[table] as RowByTable[T][]).find((r) => r.id === id);
}

function setRows<T extends TableName>(table: T, fn: (rows: RowByTable[T][]) => RowByTable[T][]) {
  useData.setState((s) => ({ [table]: fn(s[table] as RowByTable[T][]) }) as Partial<DataState>);
}

/**
 * 편집기 저장 한 번에만 쓰는 표시(5차, D52).
 * 이 표시를 넘긴 저장이 '다른 기기에서 먼저 바뀜'(버전 충돌)으로 거절되면 일반 안내·새로 읽기를 하지 않고
 * 화면 값을 되돌린 뒤 conflict=true로 알린다. 편집기가 최신 내용을 읽고 어느 칸이 바뀌었는지 직접 알린다(useEditBase).
 * 같은 항목이라도 이 표시 없이 한 저장(완료 체크·되돌리기 등)은 기존처럼 안내한다.
 */
export interface EditorSave {
  conflict: boolean;
}

/** 고치려는 항목이 그사이 화면에서 사라짐(등록 실패·다른 곳에서 영구 삭제). 저장했다고 하지 않는다(7차) */
class RowGoneError extends Error {
  constructor() {
    super('이미 삭제된 항목이라 저장할 수 없어요.');
  }
}

/** 누른 것이 저장되지 않았다는 것까지 알린다(전에는 '불러왔어요'만 있어 완료·삭제가 된 줄 알 수 있었다, D69) */
export const CONFLICT_TEXT = '다른 기기에서 먼저 바꿔서 방금 한 것은 저장하지 못했어요. 최신 내용을 불러왔으니 다시 확인해 주세요.';

/** quiet: 부르는 쪽이 끊김을 직접 알린다(빠른 추가의 `다시 저장`) */
function failToast(e: unknown, quiet = false) {
  if (handleAuth(e)) return;
  if (e instanceof NetworkError) {
    markReached(false);
    unsure = true;
    if (quiet) return;
  }
  if (e instanceof ConflictError) {
    toast(CONFLICT_TEXT, { tone: 'error' });
    void refreshData({ fresh: true });
    return;
  }
  toast(e instanceof Error && e.message ? e.message : '저장하지 못했어요. 다시 시도해 주세요.', { tone: 'error' });
}

/** 사용자가 적은 글(제목·내용·이름·메모)이 같은지 */
function sameText(a: object, b: object): boolean {
  const pick = (o: object) => Object.fromEntries(['title', 'body', 'name', 'memo'].map((k) => [k, (o as Record<string, unknown>)[k]]));
  return Object.keys(changedFields(pick(a), pick(b))).length === 0;
}

/** 서버가 받아들인 결과를 화면에 넣는다. 그 뒤에 또 고친 것이 줄 서 있으면 그 값을 옛것으로 되돌리지 않는다 */
function place<T extends TableName>(table: T, saved: RowByTable[T]) {
  const { version, created_at, updated_at } = saved;
  const later = queues.has(saved.id);
  setRows(table, (rows) => rows.map((r) => (r.id === saved.id ? ({ ...r, ...(later ? { version, created_at, updated_at } : saved) } as RowByTable[T]) : r)));
}

/** 화면에 먼저 보였지만 끝내 등록하지 못한 항목. 삭제된 것과 구분한다 */
const unsent = new Set<Id>();
export const isUnsent = (id: Id): boolean => unsent.has(id);

/**
 * 새 항목 등록.
 * derived: 앱이 정한 번호(deriveId)로 만드는 항목. 누가 먼저 만들었든 같은 일이므로, 이미 있으면 그것을 그대로 쓴다.
 * 돌려준 항목의 번호는 input과 다를 수 있다(그 번호가 이미 다른 글이거나 지워졌을 때).
 */
export async function createRow<T extends TableName>(table: T, input: RowByTable[T], opts: { derived?: boolean; quiet?: boolean } = {}): Promise<RowByTable[T] | null> {
  let row = input;
  for (let n = 1; ; n++) {
    const { id } = row;
    // 이미 화면에 있으면 = 앞의 저장이 실은 들어갔다(응답만 못 받음). 결과가 나온 뒤에 맞춘다
    const have = getRow(table, id);
    if (!have) setRows(table, (rows) => [...rows, row]);
    try {
      const saved = await enqueue(id, () => getRepo().insert(table, row));
      unsent.delete(id);
      place(table, saved);
      markReached(true);
      notifyChanged();
      return saved;
    } catch (e) {
      const taken = e instanceof TakenError;
      if (!have) {
        if (!taken) unsent.add(id); // 화면에서 빠지기 전에 적어 둔다(열려 있던 시트가 '삭제됨'으로 알리지 않게)
        setRows(table, (rows) => rows.filter((r) => r.id !== id));
      }
      if (!taken) {
        failToast(e, opts.quiet);
        return null;
      }
      // 이미 있는 번호이고, 이 화면이 보낸 그대로가 아니다 → 어떤 경우에도 덮어쓰지 않는다
      const existing = e.existing as RowByTable[T];
      const done = 'status' in existing && existing.status === 'done';
      if (!existing.deleted_at && (opts.derived || (e.mine && !done && sameText(existing, input)))) {
        // 앱이 정한 번호이거나, 내가 보낸 것이 들어간 뒤 다른 곳에서 날짜 등을 고친 것 → 이미 저장된 것이다
        setRows(table, (rows) => [...rows.filter((r) => r.id !== id), existing]);
        return existing;
      }
      // 다른 창·기기가 같은 번호로 다른 글을 저장했거나, 그 뒤에 완료·삭제했다 → 새 항목으로 남긴다
      row = { ...input, id: n < 5 ? deriveId(`${input.id}:${n}`) : newId() };
    }
  }
}

/** 이 기기가 보던 뒤로(before) 다른 기기가 patch와 같은 칸을 바꿨거나 항목을 지웠는지·되살렸는지 */
function touched(before: object, now: object, patch: object): boolean {
  const pick = (o: object) => Object.fromEntries([...Object.keys(patch), 'deleted_at'].map((k) => [k, (o as Record<string, unknown>)[k]]));
  return Object.keys(changedFields(pick(before), pick(now))).length > 0;
}

/**
 * 고침을 저장한다.
 * editor를 넘기면 버전 충돌을 부르는 쪽이 판단한다(편집 시트·완료).
 * 넘기지 않으면 한 번 누르는 동작(삭제·단계·순서·보관)이다: 다른 기기가 다른 칸만 바꿨으면 누른 것을 버리지 않고 한 번 더 저장한다(D69).
 * 반드시 최신 내용을 전부 읽은 뒤에 한다. 저장 줄 안에서 버전만 올려 다시 보내면 화면의 옛 내용이 새것처럼 되어, 뒤의 저장이 다른 기기의 것을 덮는다(D70).
 */
export async function patchRow<T extends TableName>(table: T, id: Id, patch: Partial<RowByTable[T]>, editor?: EditorSave): Promise<boolean> {
  if (editor) return savePatch(table, id, patch, editor);
  const before = getRow(table, id);
  const own = { conflict: false };
  if (await savePatch(table, id, patch, own)) return true;
  if (!before || !own.conflict) return false;
  if (!(await confirmRow(id))) {
    failToast(null); // '이미 그렇게 되어 있다'도 '다른 칸이다'도 알 수 없다
    return false;
  }
  const now = getRow(table, id);
  if (now && !Object.keys(changedFields(now, patch)).length) return true; // 이미 그렇게 되어 있다
  if (now && !touched(before, now, patch)) return savePatch(table, id, patch); // 또 겹치면 알리고 멈춘다
  toast(CONFLICT_TEXT, { tone: 'error' });
  return false;
}

async function savePatch<T extends TableName>(
  table: T,
  id: Id,
  patch: Partial<RowByTable[T]>,
  editor?: EditorSave,
): Promise<boolean> {
  const before = getRow(table, id);
  if (!before) return false;
  const prevValues: Partial<RowByTable[T]> = {};
  for (const k of Object.keys(patch) as (keyof RowByTable[T])[]) prevValues[k] = before[k];
  // 낙관적 반영 (version은 서버 확정값 유지)
  setRows(table, (rows) => rows.map((r) => (r.id === id ? ({ ...r, ...patch, version: r.version } as RowByTable[T]) : r)));
  try {
    await enqueue(id, async () => {
      const latest = getRow(table, id);
      if (!latest) throw new RowGoneError();
      return getRepo().update(table, id, patch, latest.version);
    }).then((saved) => place(table, saved));
    markReached(true);
    notifyChanged();
    return true;
  } catch (e) {
    if (!(e instanceof ConflictError) || editor) {
      setRows(table, (rows) => rows.map((r) => (r.id === id ? ({ ...r, ...prevValues } as RowByTable[T]) : r)));
    }
    if (e instanceof ConflictError && editor) {
      editor.conflict = true; // 편집기가 최신 내용을 읽고 직접 알린다
      return false;
    }
    // 등록 자체가 실패한 항목이면 그쪽에서 이미 알렸다
    if (!(e instanceof RowGoneError && unsent.has(id))) failToast(e);
    return false;
  }
}

/** silent: 앱이 스스로 정리하는 것이라 실패해도 알리지 않는다 */
export async function purgeRow(table: TableName, id: Id, opts: { silent?: boolean } = {}): Promise<boolean> {
  const before = getRow(table, id);
  setRows(table, (rows) => rows.filter((r) => r.id !== id));
  try {
    await enqueue(id, () => getRepo().remove(table, id));
    if (table === 'businesses') {
      // 하위 항목 정리 결과를 서버 기준으로 다시 불러온다
      await refreshData({ fresh: true });
    }
    notifyChanged();
    return true;
  } catch (e) {
    if (before) setRows(table, (rows) => [...rows, before as never]);
    if (!opts.silent) failToast(e);
    return false;
  }
}

/** 바꾼 칸만 보낸다: 이 기기가 들고 있던 옛 이름·화면 설정으로 다른 기기의 변경을 덮어쓰지 않게(7차). 저장했으면 true */
export async function saveProfile(next: Partial<Pick<Profile, 'display_name' | 'preferences'>>): Promise<boolean> {
  const before = useData.getState().profile;
  useData.setState({ profile: { ...before, ...next } });
  try {
    const saved = await enqueue('profile', () => getRepo().saveProfile({ ...useData.getState().profile, ...next }, next));
    useData.setState((s) => ({ profile: { ...s.profile, version: saved.version, updated_at: saved.updated_at } }));
    notifyChanged();
    return true;
  } catch (e) {
    useData.setState((s) => ({
      profile: {
        ...s.profile,
        ...(next.display_name !== undefined && s.profile.display_name === next.display_name ? { display_name: before.display_name } : {}),
        ...(next.preferences !== undefined && s.profile.preferences === next.preferences ? { preferences: before.preferences } : {}),
      },
    }));
    failToast(e);
    return false;
  }
}

/** 지금 체험만 처음 상태로(직전 기록은 백업). 성공하면 true */
/** 초기화 영수증: 어느 체험의 어떤 백업인지. 되돌리기는 이 영수증과 맞을 때만 */
export type DemoResetTicket = { experience: DemoExperience; token: string | null };

export async function resetDemo(): Promise<DemoResetTicket | null> {
  const r = getRepo();
  if (r.mode !== 'demo' || !r.reset) return null;
  await Promise.all([...queues.values()].map((p) => p.catch(() => undefined)));
  const token = (await r.reset()) ?? null;
  clearDrafts(spaceOf('demo', r.experience));
  await refreshData();
  notifyChanged();
  return { experience: r.experience ?? 'basic', token };
}

/**
 * 백업 파일 가져오기(DEMO 전용): 지금 체험의 기록을 파일 내용으로 바꾼다.
 * 화면 설정은 그대로 두고, 표시 이름만 파일 값이 있으면 쓴다. 되돌리기는 초기화와 같은 영수증으로.
 * LIVE(서버)에는 가져오지 않는다(DEMO·예시 기록이 실제 운영 데이터와 섞이지 않게, D39).
 */
export async function importDemoBackup(tables: Omit<DataSnapshot, 'profile'>, displayName: string | null): Promise<DemoResetTicket | null> {
  const r = getRepo();
  if (r.mode !== 'demo' || !r.replaceAll) return null;
  await Promise.all([...queues.values()].map((p) => p.catch(() => undefined)));
  const profile = useData.getState().profile;
  try {
    const token = (await r.replaceAll({ ...tables, profile: { ...profile, display_name: displayName || profile.display_name } })) ?? null;
    clearDrafts(spaceOf('demo', r.experience));
    // 열려 있던 편집기가 바뀌기 전 항목을 가리킨 채 저장하지 않도록 닫는다
    useUI.setState({ task: { open: false }, event: { open: false }, note: { open: false }, business: { open: false }, ai: { open: false } });
    await refreshData();
    notifyChanged();
    return { experience: r.experience ?? 'basic', token };
  } catch (e) {
    failToast(e);
    return null;
  }
}

/** 직전 초기화 되돌리기. 체험이 바뀌었거나 백업이 바뀌었으면 하지 않는다(엉뚱한 기록으로 덮어쓰기 방지) */
export async function undoDemoReset(ticket: DemoResetTicket): Promise<boolean> {
  const r = getRepo();
  if (r.mode !== 'demo' || !r.restoreReset) return false;
  if (!ticket.token || r.experience !== ticket.experience) return false;
  await Promise.all([...queues.values()].map((p) => p.catch(() => undefined)));
  const ok = await r.restoreReset(ticket.token);
  if (ok) {
    await refreshData();
    notifyChanged();
  }
  return ok;
}

export function snapshotForExport(): DataSnapshot & { mode: AppMode | null } {
  const s = useData.getState();
  return {
    mode: s.mode,
    profile: s.profile,
    businesses: s.businesses,
    milestones: s.milestones,
    contacts: s.contacts,
    links: s.links,
    tasks: s.tasks,
    events: s.events,
    notes: s.notes,
  };
}
