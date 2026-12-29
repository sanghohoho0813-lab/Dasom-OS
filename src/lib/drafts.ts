'use client';
/**
 * 쓰던 내용 임시 보관 (7차, D60)
 *
 * 편집 시트를 실수로 닫거나, 새로 고침·앱 종료·로그인 만료로 화면이 사라져도 입력을 잃지 않게 한다.
 * - 이 브라우저에만 보관하고, 저장하면 바로 지운다. 3일이 지나면 버린다. 로그아웃하면 실제 운영(LIVE) 것을 모두 지운다.
 * - DEMO 체험 2가지와 LIVE를 다른 자리(space)에 두어 서로 섞이지 않는다.
 * - 한 자리에 최근 3개까지 두어, 예전에 쓰다 만 것을 새로 쓰는 글이 덮어쓰지 않는다.
 * - 새 항목은 입력 전체를, 수정은 '바꾼 칸'만 보관한다(그사이 다른 기기에서 바뀐 다른 칸을 옛 값으로 되돌리지 않게).
 * - 되살리는 것은 항상 사용자가 누를 때만 한다. 새로 연 화면에 예전 글을 자동으로 채우지 않는다.
 */
import { changedFields } from './domain';
import type { AppMode, Id } from './types';
import type { DemoExperience } from './repo/demoSeed';

/** 편집 시트가 있는 종류. 이어 쓰기로 다시 열 수 있다 */
export type SheetKind = 'tasks' | 'events' | 'notes' | 'businesses';
/** note-quick: 메모 화면의 입력칸 / task-quick: 한 줄 빠른 추가(저장이 끝나기를 기다리는 것들) */
export type DraftKind = SheetKind | 'note-quick' | 'task-quick';

export interface Draft {
  /**
   * 보관본의 번호. 한 자리에 여러 개가 있어도 서로 덮어쓰지 않게 구분한다.
   * 새 항목이면 '저장할 항목의 번호'이기도 하다. 이어 쓰기로 다시 저장해도 같은 번호로 보내 두 번 생기지 않는다(D59).
   */
  uid: Id;
  at: string;
  /** 새 항목: 입력 전체 / 수정: 바꾼 칸만 */
  patch: Record<string, unknown>;
  /** 수정일 때: 바꾸기 전 값. 그사이 다른 기기가 같은 칸을 바꿨는지 알아내는 데 쓴다 */
  from?: Record<string, unknown>;
  /** 사용자가 시트를 닫아서 남은 것(이미 안내함). 없으면 쓰는 도중 화면이 사라진 것 */
  closed?: boolean;
}

const PREFIX = 'dasom:draft:';
export const DRAFT_MAX_AGE_MS = 3 * 24 * 3600_000;

/** 데이터가 저장되는 자리. DEMO 체험별·LIVE가 서로 섞이지 않게 나눈다 */
export const spaceOf = (mode: AppMode, experience: DemoExperience | null | undefined): string =>
  mode === 'live' ? 'live' : `demo-${experience ?? 'basic'}`;

const keyOf = (space: string, kind: DraftKind, id?: Id) => `${PREFIX}${space}:${kind}:${id ?? 'new'}`;

/** 같은 자리에 남겨 두는 수. 넘으면 오래된 것부터 버린다. 빠른 추가는 여러 개를 연달아 적으므로 넉넉히 둔다 */
const KEEP = 3;
const KEEP_QUICK = 100;

/** 읽을 수 있고 기한이 남은 것만, 최근 것부터 */
function parse(raw: string | null, now: number): Draft[] {
  if (!raw) return [];
  try {
    const list = JSON.parse(raw) as Draft[];
    if (!Array.isArray(list)) return [];
    return list
      .filter((d) => {
        const at = Date.parse(d?.at);
        // 기기 시계가 뒤로 돌아간 경우(미래 시각)도 너무 멀면 버린다
        return !!d?.uid && typeof d.patch === 'object' && d.patch !== null && Math.abs(now - at) <= DRAFT_MAX_AGE_MS;
      })
      .sort((a, b) => b.at.localeCompare(a.at));
  } catch {
    return [];
  }
}

function store(key: string, list: Draft[]): boolean {
  try {
    if (list.length) localStorage.setItem(key, JSON.stringify(list.slice(0, key.includes(':task-quick:') ? KEEP_QUICK : KEEP)));
    else localStorage.removeItem(key);
    return true;
  } catch {
    return false; // 보관 실패(저장 공간 부족·사생활 보호 모드)는 입력 자체를 막지 않는다
  }
}

export function readDrafts(space: string, kind: DraftKind, id?: Id, now = Date.now()): Draft[] {
  return parse(safeGet(keyOf(space, kind, id)), now);
}

/** 같은 번호가 있으면 바꾸고, 없으면 더한다. 다른 번호의 것은 건드리지 않는다. 이 기기에 남기지 못했으면 false */
export function putDraft(space: string, kind: DraftKind, id: Id | undefined, draft: Draft, now = Date.now()): boolean {
  return store(keyOf(space, kind, id), [draft, ...readDrafts(space, kind, id, now).filter((d) => d.uid !== draft.uid)]);
}

export function dropDraft(space: string, kind: DraftKind, id: Id | undefined, uid: Id, now = Date.now()): void {
  const list = readDrafts(space, kind, id, now);
  if (list.some((d) => d.uid === uid)) store(keyOf(space, kind, id), list.filter((d) => d.uid !== uid));
}

/**
 * 보관본이 실은 이미 저장된 것인지(저장됐는데 응답을 못 받고 화면이 사라진 경우).
 * 새 항목은 '적어 둔 것이 모두 들어 있으면' 저장된 것이다. 비워 둔 칸은 저장할 때 앱이 채울 수 있다(반복 업무의 마감일 등).
 */
export function isAlreadySaved(rows: readonly { id: Id }[], draft: Draft, editing?: Id): boolean {
  const row = rows.find((r) => r.id === (editing ?? draft.uid));
  if (!row) return false;
  const left = Object.values(changedFields(row as Record<string, unknown> & { id: Id }, draft.patch));
  return editing ? left.length === 0 : left.every((v) => v === null || v === undefined || v === '');
}

/**
 * 목록에 먼저 보인 새 항목을 열어 고치는 사이 등록이 실패했으면, 그 수정을 새 항목의 보관본에 합친다.
 * 항목이 없으니 따로 두면 되살릴 곳이 없다.
 */
export function foldEdits(space: string, kind: SheetKind, draft: Draft): Draft {
  const edits = readDrafts(space, kind, draft.uid);
  for (const e of edits) dropDraft(space, kind, draft.uid, e.uid);
  return { ...draft, patch: edits.reduceRight((p, e) => ({ ...p, ...e.patch }), draft.patch) };
}

function allKeys(): string[] {
  try {
    return Object.keys(localStorage).filter((k) => k.startsWith(PREFIX));
  } catch {
    return [];
  }
}

/** 한 자리의 임시 보관을 모두 지운다(로그아웃, 체험 초기화·복원) */
export function clearDrafts(space: string): void {
  for (const k of allKeys()) {
    if (k.startsWith(`${PREFIX}${space}:`)) {
      try {
        localStorage.removeItem(k);
      } catch {
        /* noop */
      }
    }
  }
}

/** 오래되었거나 읽을 수 없는 것을 정리한다 */
export function pruneDrafts(now = Date.now()): void {
  for (const k of allKeys()) store(k, parse(safeGet(k), now));
}

export interface DraftHit {
  kind: SheetKind;
  id?: Id;
  draft: Draft;
}
/** 쓰는 도중 화면이 사라져 남은 것 중 가장 최근 것(앱을 다시 열었을 때 한 번 안내) */
export function interruptedDraft(space: string, now = Date.now()): DraftHit | null {
  let best: DraftHit | null = null;
  for (const k of allKeys()) {
    if (!k.startsWith(`${PREFIX}${space}:`)) continue;
    const [kind, key] = k.slice(PREFIX.length + space.length + 1).split(':') as [DraftKind, string];
    // 메모 화면의 입력칸은 스스로 되살리고, 빠른 추가는 따로 모아 알린다(quickAdds.ts)
    if (kind === 'note-quick' || kind === 'task-quick') continue;
    const id = key === 'new' ? undefined : key;
    for (const draft of readDrafts(space, kind, id, now)) {
      if (!draft.closed && (!best || draft.at > best.draft.at)) best = { kind, id, draft };
    }
  }
  return best;
}

/** 로그인 화면용: 로그인이 풀리기 전에 쓰던 내용이 남아 있는지 */
export function hasLiveDraft(now = Date.now()): boolean {
  return allKeys().some((k) => k.startsWith(`${PREFIX}live:`) && parse(safeGet(k), now).length > 0);
}

const OWNER_KEY = 'dasom:draft-owner';
/** 실제 운영(LIVE): 다른 계정으로 로그인했으면 앞 계정이 쓰던 내용을 지운다 */
export function claimLiveDrafts(userId: Id | null): void {
  if (!userId) return;
  try {
    const before = localStorage.getItem(OWNER_KEY);
    if (before && before !== userId) clearDrafts('live');
    if (before !== userId) localStorage.setItem(OWNER_KEY, userId);
  } catch {
    /* noop */
  }
}

function safeGet(k: string): string | null {
  try {
    return localStorage.getItem(k);
  } catch {
    return null;
  }
}

/** 보관한 값 중 지금 화면이 아는 칸이고 형태가 맞는 것만 골라 쓴다(앱이 바뀐 뒤 옛 보관본을 읽어도 안전하게) */
export function pickKnown<F extends object>(form: F, patch: Record<string, unknown>): Partial<F> {
  const out: Partial<F> = {};
  for (const k of Object.keys(form) as (keyof F & string)[]) {
    if (!(k in patch)) continue;
    const cur = form[k];
    const v = patch[k];
    const known = cur === null || v === null || (typeof cur === typeof v && Array.isArray(cur) === Array.isArray(v));
    if (known) out[k] = v as F[typeof k];
  }
  return out;
}
