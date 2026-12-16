'use client';
/**
 * 클라이언트 데이터 스토어
 * - 화면은 낙관적으로 즉시 반영하고, 저장소(DEMO/LIVE) 결과로 확정한다.
 * - 같은 항목에 대한 쓰기는 순서대로 처리(행 단위 큐)해 버전 충돌을 막는다.
 * - 다른 기기에서 먼저 수정된 경우(ConflictError) 최신 데이터로 다시 불러온다.
 * - 같은 브라우저의 다른 탭/미리보기 프레임에는 BroadcastChannel로 변경을 알린다.
 */
import { create } from 'zustand';
import { AuthRequiredError, ConflictError, type Repository } from './repo/types';
import { toast } from './toast';
import { newId } from './factory';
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
}));

let repo: Repository | null = null;
const CLIENT_ID = newId();
let channel: BroadcastChannel | null = null;
let refreshing: Promise<void> | null = null;

export function getRepo(): Repository {
  if (!repo) throw new Error('저장소가 초기화되지 않았습니다.');
  return repo;
}

function handleAuth(e: unknown): boolean {
  if (e instanceof AuthRequiredError) {
    toast('로그인이 만료되었어요. 다시 로그인해 주세요.', { tone: 'error' });
    window.setTimeout(() => window.location.assign('/login'), 800);
    return true;
  }
  return false;
}

export async function initData(r: Repository): Promise<void> {
  repo = r;
  useData.setState({ status: 'loading', error: null, mode: r.mode, experience: r.experience ?? null });
  try {
    const snap = await r.load();
    useData.setState({ ...snap, status: 'ready', lastSyncedAt: new Date().toISOString() });
  } catch (e) {
    if (handleAuth(e)) return;
    useData.setState({ status: 'error', error: e instanceof Error ? e.message : '데이터를 불러오지 못했어요.' });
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

/** 외부 변경(다른 기기·탭) 반영. 진행 중인 쓰기가 있으면 끝난 뒤 실행 */
export function refreshData(): Promise<void> {
  if (!repo) return Promise.resolve();
  if (refreshing) return refreshing;
  refreshing = (async () => {
    try {
      await Promise.all([...queues.values()].map((p) => p.catch(() => undefined)));
      const snap = await repo!.load();
      // 불러오는 사이 시작된 쓰기(아직 서버 확정 전)는 화면의 낙관적 값을 유지한다
      const pending = new Set(queues.keys());
      if (pending.size) {
        const cur = useData.getState();
        for (const t of SYNC_TABLES) {
          const local = (cur[t] as RowByTable[typeof t][]).filter((r) => pending.has(r.id));
          (snap as unknown as Record<TableName, unknown[]>)[t] = [
            ...(snap[t] as RowByTable[typeof t][]).filter((r) => !pending.has(r.id)),
            ...local,
          ];
        }
      }
      useData.setState({ ...snap, status: 'ready', error: null, lastSyncedAt: new Date().toISOString() });
    } catch (e) {
      if (!handleAuth(e)) {
        // 조용한 동기화 실패는 화면을 막지 않는다
        console.warn('[dasom] refresh failed', e);
      }
    } finally {
      refreshing = null;
    }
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
 * 편집기 저장 중인 항목(table:id). 여기서 버전 충돌이 나면 일반 안내를 띄우지 않고 기록만 해 두고,
 * 편집기가 최신 내용을 다시 읽은 뒤 '어느 칸이 먼저 바뀌었는지'를 직접 알린다(useEditBase).
 * 서버(LIVE)는 다른 기기의 변경이 화면에 늦게 오므로, 이 경로가 없으면 안내가 두 번 나오고 저장을 세 번 눌러야 했다(5차).
 */
const editorSaves = new Map<string, number>();
const editorConflicts = new Set<string>();
const editKey = (table: TableName, id: Id) => `${table}:${id}`;

export function beginEditorSave(table: TableName, id: Id): () => void {
  const k = editKey(table, id);
  editorSaves.set(k, (editorSaves.get(k) ?? 0) + 1);
  editorConflicts.delete(k);
  return () => {
    const n = (editorSaves.get(k) ?? 1) - 1;
    if (n <= 0) editorSaves.delete(k);
    else editorSaves.set(k, n);
  };
}

/** 편집기 저장 중에 충돌이 있었는지(읽으면 지운다) */
export function takeEditorConflict(table: TableName, id: Id): boolean {
  return editorConflicts.delete(editKey(table, id));
}

function failToast(e: unknown) {
  if (handleAuth(e)) return;
  if (e instanceof ConflictError) {
    toast('다른 기기에서 먼저 바뀐 내용이 있어 최신 상태로 불러왔어요.', { tone: 'error' });
    void refreshData();
    return;
  }
  toast(e instanceof Error && e.message ? e.message : '저장하지 못했어요. 다시 시도해 주세요.', { tone: 'error' });
}

export async function createRow<T extends TableName>(table: T, row: RowByTable[T]): Promise<RowByTable[T] | null> {
  setRows(table, (rows) => [...rows, row]);
  try {
    const saved = await enqueue(row.id, () => getRepo().insert(table, row));
    setRows(table, (rows) => rows.map((r) => (r.id === row.id ? ({ ...r, ...saved } as RowByTable[T]) : r)));
    notifyChanged();
    return saved;
  } catch (e) {
    setRows(table, (rows) => rows.filter((r) => r.id !== row.id));
    failToast(e);
    return null;
  }
}

export async function patchRow<T extends TableName>(
  table: T,
  id: Id,
  patch: Partial<RowByTable[T]>,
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
      if (!latest) return;
      const saved = await getRepo().update(table, id, patch, latest.version);
      setRows(table, (rows) =>
        rows.map((r) => (r.id === id ? ({ ...r, version: saved.version, updated_at: saved.updated_at } as RowByTable[T]) : r)),
      );
    });
    notifyChanged();
    return true;
  } catch (e) {
    if (!(e instanceof ConflictError)) {
      setRows(table, (rows) => rows.map((r) => (r.id === id ? ({ ...r, ...prevValues } as RowByTable[T]) : r)));
    } else if (editorSaves.has(editKey(table, id))) {
      editorConflicts.add(editKey(table, id)); // 편집기가 최신 내용을 읽고 직접 알린다
      return false;
    }
    failToast(e);
    return false;
  }
}

export async function purgeRow(table: TableName, id: Id): Promise<boolean> {
  const before = getRow(table, id);
  setRows(table, (rows) => rows.filter((r) => r.id !== id));
  try {
    await enqueue(id, () => getRepo().remove(table, id));
    if (table === 'businesses') {
      // 하위 항목 정리 결과를 서버 기준으로 다시 불러온다
      await refreshData();
    }
    notifyChanged();
    return true;
  } catch (e) {
    if (before) setRows(table, (rows) => [...rows, before as never]);
    failToast(e);
    return false;
  }
}

export async function saveProfile(next: Partial<Profile>): Promise<void> {
  const cur = useData.getState().profile;
  const merged = { ...cur, ...next };
  useData.setState({ profile: merged });
  try {
    const saved = await enqueue('profile', () => getRepo().saveProfile(merged));
    useData.setState({ profile: { ...merged, version: saved.version, updated_at: saved.updated_at } });
    notifyChanged();
  } catch (e) {
    failToast(e);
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
