/**
 * DEMO(이 브라우저) 기록 → LIVE(서버) 옮기기 계획 (5차, D53) — 순수 함수만. 화면·저장은 아직 연결하지 않는다(BACKLOG B10).
 *
 * 원칙
 * - 원본은 DEMO에서 내려받은 백업 파일만 받는다. LIVE에서 내보낸 파일·출처를 알 수 없는 파일은 거절한다.
 * - 옮기는 것은 업무·일정·메모만. 사업체는 새로 만들지 않고 LIVE에 이미 있는 사업체에 연결한다.
 * - 예시 데이터는 옮기지 않는다: 제목·내용이 예시와 같은 항목(예시 메모를 업무로 바꾼 것 포함)은 체험 종류와 관계없이 뺀다.
 *   ('기본 체험' 파일에도 예시 백업을 복원해 섞일 수 있음.) 사용자가 직접 적은 같은 제목이면 미리보기에서 골라 넣는다(include).
 * - 휴지통에 있는 항목은 옮기지 않는다.
 * - 파일 안에 없는 사업체를 가리키던 항목은 원래 구분을 알 수 없으므로 사용자가 고르기 전에는 옮기지 않는다.
 * - 사업체 연결: 이름이 정확히 같으면 자동. 아니면 사용자가 고를 때까지 그 사업체의 항목은 옮기지 않는다
 *   (몰래 '개인'으로 바꾸지 않음). 기본 표시명 그대로인 사업체는 같은 자리의 LIVE 사업체를 '제안'만 한다.
 * - 개인/공통 구분은 그대로 유지한다.
 * - 중복: 같은 종류·같은 제목(내용)·같은 날짜·같은 구분(업무는 완료 여부까지)이 LIVE에 이미 있으면(휴지통 포함) 건너뛴다.
 *   그래서 같은 파일로 두 번 실행해도 두 번 들어가지 않는다. 파일 안에서 같은 항목이 여러 번이면 가장 최근에 고친 것 하나만.
 *   완료한 업무와 같은 제목의 열린 업무는 서로 다른 항목으로 본다(열린 업무가 빠지지 않게).
 * - 새 id로 넣는다(LIVE 항목을 덮어쓰지 않음). 소유자·version·등록 시각(created_at)은 서버가 정한다.
 *   항목 사이 연결(반복 다음 회차, 메모→업무 변환 표시)은 끊는다(서버 외래키 순서 문제를 만들지 않음).
 * - 실행은 사용자가 미리보기를 확인하고, 직전에 LIVE 전체 백업을 내려받은 뒤에만 한다(실행부는 B10).
 */
import type { ParsedBackup } from './backup';
import { noteToTaskTitle } from './domain';
import { newId } from './factory';
import { nameKey, placeholderNames } from './preset';
import { buildDemoSeed, buildSampleSeed } from './repo/demoSeed';
import type { Business, CalEvent, Id, Note, PersonalScope, Task } from './types';

export type TransferKind = 'task' | 'event' | 'note';
export type SkipReason =
  | 'deleted'
  | 'sample'
  | 'duplicate'
  | 'duplicate-in-file'
  | 'unknown-business'
  | 'needs-business'
  | 'excluded'
  | 'business-skipped';

/** 사용자가 미리보기에서 '그래도 옮기기'로 고를 수 있는 이유(include). 서버 중복·휴지통은 고를 수 없다 */
export const OVERRIDABLE: ReadonlySet<SkipReason> = new Set(['sample', 'duplicate-in-file', 'unknown-business']);

/** 원본 사업체를 LIVE 어디에 붙일지: LIVE 사업체 id, 개인, 공통, 또는 그 사업체 항목은 옮기지 않음 */
export type BusinessChoice = Id | 'personal' | 'common' | 'skip';

export interface BusinessMatch {
  sourceId: Id;
  sourceName: string;
  /** 정해진 연결. null이면 사용자가 골라야 함 */
  target: BusinessChoice | null;
  how: 'same-name' | 'chosen' | null;
  /** 기본 표시명 그대로인 사업체에 대한 제안(같은 자리의 LIVE 사업체). 자동으로 쓰지 않는다 */
  suggestion: Id | null;
  /** 이 사업체에 붙은 옮길 후보 수 */
  itemCount: number;
}

export interface TransferItem {
  kind: TransferKind;
  sourceId: Id;
  label: string;
  row: Task | CalEvent | Note;
}

export interface TransferSkip {
  kind: TransferKind;
  sourceId: Id;
  label: string;
  reason: SkipReason;
}

export type TransferPlan =
  | {
      ok: true;
      items: TransferItem[];
      skipped: TransferSkip[];
      businesses: BusinessMatch[];
      counts: Record<TransferKind, number>;
      /** 사용자가 사업체를 골라야 옮길 수 있는 항목이 남아 있음 */
      needsChoice: boolean;
    }
  | { ok: false; error: string };

export interface LiveSnapshot {
  businesses: readonly Business[];
  tasks: readonly Task[];
  events: readonly CalEvent[];
  notes: readonly Note[];
}

export const SKIP_LABEL: Record<SkipReason, string> = {
  deleted: '휴지통에 있던 항목',
  sample: '예시 데이터',
  duplicate: '서버에 이미 같은 항목이 있음',
  'duplicate-in-file': '파일 안에 같은 항목이 한 번 더 있음',
  'unknown-business': '원래 사업체를 파일에서 찾을 수 없음',
  'needs-business': '연결할 사업체를 아직 고르지 않음',
  excluded: '옮기지 않기로 선택함',
  'business-skipped': '이 사업체의 항목은 옮기지 않기로 선택함',
};

const norm = (s: string | null | undefined) => (s ?? '').replace(/\s+/g, ' ').trim().toLocaleLowerCase('ko-KR');

/** 예시 데이터로 만들어지는 업무·일정 제목과 메모 내용(이전 v1 예시 포함). 날짜는 매번 달라서 보지 않는다 */
function sampleFingerprints(): Set<string> {
  const out = new Set<string>();
  for (const seed of [buildSampleSeed(), buildDemoSeed()]) {
    for (const t of seed.tasks) out.add(`task|${norm(t.title)}`);
    for (const e of seed.events) out.add(`event|${norm(e.title)}`);
    for (const n of seed.notes) {
      out.add(`note|${norm(n.body)}`);
      out.add(`task|${norm(noteToTaskTitle(n.body).title)}`); // 예시 메모를 업무로 바꾼 것
    }
  }
  return out;
}

type Owner = { business_id: Id | null; scope: PersonalScope | null };
const ownerKey = (o: Owner) => o.business_id ?? o.scope ?? 'personal';

const dupKey = {
  task: (t: Pick<Task, 'title' | 'due_on' | 'status'>, o: Owner) =>
    `task|${norm(t.title)}|${t.due_on ?? ''}|${ownerKey(o)}|${t.status === 'done' ? 'done' : 'open'}`,
  event: (e: Pick<CalEvent, 'title' | 'date' | 'start_time'>, o: Owner) => `event|${norm(e.title)}|${e.date}|${e.start_time ?? ''}|${ownerKey(o)}`,
  note: (n: Pick<Note, 'body'>, o: Owner) => `note|${norm(n.body)}|${ownerKey(o)}`,
};

export function planTransfer(
  backup: ParsedBackup,
  live: LiveSnapshot,
  opts: {
    choices?: Readonly<Record<Id, BusinessChoice>>;
    exclude?: ReadonlySet<Id>;
    /** 미리보기에서 '그래도 옮기기'로 고른 항목(OVERRIDABLE 이유만 풀림) */
    include?: ReadonlySet<Id>;
    now?: Date;
  } = {},
): TransferPlan {
  if (backup.sourceMode === 'live') return { ok: false, error: '실제 운영(서버)에서 내보낸 파일이에요. 이 브라우저(DEMO)에서 내려받은 백업만 옮길 수 있어요.' };
  if (backup.sourceMode !== 'demo') return { ok: false, error: '어디서 만든 백업인지 알 수 없어 옮길 수 없어요. DEMO 설정 > 데이터 > 전체 백업으로 다시 내려받아 주세요.' };

  const now = (opts.now ?? new Date()).toISOString();
  const choices = opts.choices ?? {};
  const exclude = opts.exclude ?? new Set<Id>();
  const include = opts.include ?? new Set<Id>();
  const orphaned = backup.orphaned ?? new Set<Id>();
  const samples = sampleFingerprints();

  const liveBiz = live.businesses.filter((b) => !b.deleted_at);
  const liveIds = new Set(liveBiz.map((b) => b.id));
  const byName = new Map<string, Business[]>();
  for (const b of liveBiz) byName.set(nameKey(b.name), [...(byName.get(nameKey(b.name)) ?? []), b]);

  // 사업체 연결
  const matches = new Map<Id, BusinessMatch>();
  for (const sb of backup.tables.businesses) {
    const choice = choices[sb.id];
    const same = byName.get(nameKey(sb.name)) ?? [];
    let target: BusinessChoice | null = null;
    let how: BusinessMatch['how'] = null;
    if (choice !== undefined && (choice === 'personal' || choice === 'common' || choice === 'skip' || liveIds.has(choice))) {
      target = choice;
      how = 'chosen';
    } else if (same.length === 1) {
      target = same[0].id;
      how = 'same-name';
    }
    let suggestion: Id | null = null;
    if (!target && placeholderNames(sb.sort_order).includes(sb.name)) {
      const slot = liveBiz.filter((b) => b.sort_order === sb.sort_order && b.kind === sb.kind);
      if (slot.length === 1) suggestion = slot[0].id;
    }
    matches.set(sb.id, { sourceId: sb.id, sourceName: sb.name, target, how, suggestion, itemCount: 0 });
  }

  // LIVE에 이미 있는 항목(휴지통 포함)
  const existing = new Set<string>();
  for (const t of live.tasks) existing.add(dupKey.task(t, t));
  for (const e of live.events) existing.add(dupKey.event(e, e));
  for (const n of live.notes) existing.add(dupKey.note(n, n));
  /** 이번 파일에서 이미 옮기기로 한 항목 */
  const planned = new Set<string>();

  const items: TransferItem[] = [];
  const skipped: TransferSkip[] = [];

  /** 원본 구분 → LIVE 구분. null이면 아직 정하지 못함(skip 이유를 함께 돌려줌) */
  const resolveOwner = (o: Owner): { owner: Owner } | { reason: SkipReason } => {
    if (!o.business_id) return { owner: { business_id: null, scope: o.scope ?? 'personal' } };
    const m = matches.get(o.business_id);
    if (!m) return { reason: 'needs-business' };
    m.itemCount += 1;
    if (m.target === null) return { reason: 'needs-business' };
    if (m.target === 'skip') return { reason: 'business-skipped' };
    if (m.target === 'personal' || m.target === 'common') return { owner: { business_id: null, scope: m.target } };
    return { owner: { business_id: m.target, scope: null } };
  };

  const consider = <R extends Task | CalEvent | Note>(
    kind: TransferKind,
    row: R,
    label: string,
    sampleKey: string,
    key: (o: Owner) => string,
    build: (o: Owner) => R,
  ) => {
    const skip = (reason: SkipReason) => skipped.push({ kind, sourceId: row.id, label, reason });
    const forced = include.has(row.id);
    if (row.deleted_at) return skip('deleted');
    if (samples.has(sampleKey) && !forced) return skip('sample');
    if (orphaned.has(row.id) && !forced) return skip('unknown-business');
    const r = resolveOwner(row);
    if ('reason' in r) return skip(r.reason);
    if (exclude.has(row.id)) return skip('excluded');
    const k = key(r.owner);
    if (existing.has(k)) return skip('duplicate');
    if (planned.has(k) && !forced) return skip('duplicate-in-file');
    planned.add(k);
    items.push({ kind, sourceId: row.id, label, row: build(r.owner) });
  };

  const fresh = (src: { created_at: string }) => ({ id: newId(), version: 1, created_at: src.created_at || now, updated_at: now, deleted_at: null });
  /** 파일 안 중복이면 가장 최근에 고친 것이 남도록 최근 순으로 본다 */
  const newestFirst = <R extends { updated_at: string }>(rows: readonly R[]) => [...rows].sort((a, b) => (b.updated_at > a.updated_at ? 1 : b.updated_at < a.updated_at ? -1 : 0));

  for (const t of newestFirst(backup.tables.tasks)) {
    consider('task', t, t.title, `task|${norm(t.title)}`, (o) => dupKey.task(t, o), (o) => {
      const { owner_id: _o, ...rest } = t;
      return { ...rest, ...fresh(t), ...o, spawned_task_id: null, source_note_id: null, visibility: 'private' } as Task;
    });
  }
  for (const e of newestFirst(backup.tables.events)) {
    consider('event', e, e.title, `event|${norm(e.title)}`, (o) => dupKey.event(e, o), (o) => {
      const { owner_id: _o, ...rest } = e;
      return { ...rest, ...fresh(e), ...o, visibility: 'private' } as CalEvent;
    });
  }
  for (const n of newestFirst(backup.tables.notes)) {
    const label = n.body.split('\n')[0].slice(0, 40);
    consider('note', n, label, `note|${norm(n.body)}`, (o) => dupKey.note(n, o), (o) => {
      const { owner_id: _o, ...rest } = n;
      return { ...rest, ...fresh(n), ...o, converted_task_id: null, visibility: 'private' } as Note;
    });
  }

  const counts = { task: 0, event: 0, note: 0 } as Record<TransferKind, number>;
  for (const i of items) counts[i.kind] += 1;
  const businesses = [...matches.values()].filter((m) => m.itemCount > 0);
  return { ok: true, items, skipped, businesses, counts, needsChoice: skipped.some((s) => s.reason === 'needs-business') };
}
