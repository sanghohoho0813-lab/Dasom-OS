'use client';
/**
 * 업무 명령 — 화면은 이 함수들만 호출한다.
 * 상태 전이 규칙(완료 시각, 회신 대기 시각, 반복 다음 회차)이 여기 한 곳에 있다.
 */
import { anchorRecurrence, formatShortDate, moveRecurrence, todayKst } from './dates';
import {
  LIMITS,
  NEW_CORP_STEPS,
  STARTBIZ_URL,
  cleanText,
  nextRecurringDue,
  noteToTaskTitle,
  safeUrl,
  sortBusinesses,
} from './domain';
import { deriveId, makeBusiness, makeContact, makeEvent, makeLink, makeMilestone, makeNote, makeTask } from './factory';
import { CONFLICT_TEXT, confirmRow, createRow, onNextSync, patchRow, purgeRow, refreshData, saveProfile, useData, type EditorSave } from './store';
import { toast } from './toast';
import { planPresetRegistration, type PresetChoice } from './onboard';
import { nameKey, type PresetBusiness } from './preset';
import type {
  BizLink,
  Business,
  CalEvent,
  Contact,
  Id,
  Milestone,
  MilestoneStatus,
  Note,
  RowByTable,
  TableName,
  Task,
  TaskStatus,
} from './types';

const nowIso = () => new Date().toISOString();
const state = () => useData.getState();

/* ───────────── 업무 ───────────── */

/**
 * 새로 만들 때 화면이 정한 번호(id). 저장에 실패해 같은 화면에서 다시 누르면 같은 번호로 보내므로,
 * 앞의 저장이 서버에 이미 도착해 있어도 같은 항목이 두 번 생기지 않는다(7차, D59).
 */
type WithId = { id?: Id };

export type TaskInput = WithId & Partial<Omit<Task, 'id' | 'version' | 'created_at' | 'updated_at' | 'deleted_at'>> & {
  title: string;
};

/**
 * 지금 데이터에 없는 사업체를 가리키면 연결을 풀고 '개인'으로 둔다.
 * (DEMO 체험 전환 직후 열려 있던 편집기 등 — 다른 체험의 사업체 id가 섞이지 않게)
 */
function dropUnknownBusiness<T extends { business_id?: Id | null; scope?: Task['scope'] }>(out: T): T {
  if (out.business_id && !state().businesses.some((b) => b.id === out.business_id)) {
    out.business_id = null;
    out.scope = 'personal';
  }
  return out;
}

function sanitizeTask<T extends Partial<Task>>(p: T): T {
  const out = dropUnknownBusiness({ ...p });
  if (out.title !== undefined) out.title = cleanText(out.title, LIMITS.title);
  if (out.memo !== undefined) out.memo = cleanText(out.memo, LIMITS.memo) || null;
  if (out.waiting_on !== undefined) out.waiting_on = cleanText(out.waiting_on, 60) || null;
  if (out.business_id) out.scope = null;
  return out;
}

/** silent: 부르는 쪽이 저장됨·끊김 안내를 직접 띄울 때(빠른 추가의 `구분 바꾸기`·`다시 저장`) */
export async function addTask(input: TaskInput, opts: { silent?: boolean } = {}): Promise<Task | null> {
  const clean = sanitizeTask(input);
  if (!clean.title) {
    toast('업무 제목을 입력해 주세요.', { tone: 'error' });
    return null;
  }
  const row = makeTask(clean);
  const saved = await createRow('tasks', row, { quiet: opts.silent });
  if (saved && !opts.silent) toast('업무를 등록했어요');
  return saved;
}

/** 상태 변경에 따른 파생 필드 계산 */
function statusPatch(t: Task, status: TaskStatus): Partial<Task> {
  const patch: Partial<Task> = { status };
  if (status === 'done') patch.completed_at = t.completed_at ?? nowIso();
  else patch.completed_at = null;
  // 완료해도 기다리기 시작한 때는 남긴다. 나중에 완료를 풀면 회신 대기로 되돌아가게(D67)
  if (status === 'waiting' && t.status !== 'waiting') patch.waiting_since = t.waiting_since ?? nowIso();
  if ((status === 'todo' || status === 'doing') && t.waiting_since) patch.waiting_since = null;
  return patch;
}

export async function updateTask(id: Id, patch: Partial<Task>, editor?: EditorSave): Promise<boolean> {
  const t = state().tasks.find((x) => x.id === id);
  if (!t) return false;
  const clean = sanitizeTask(patch);
  if (clean.title !== undefined && !clean.title) {
    toast('업무 제목을 입력해 주세요.', { tone: 'error' });
    return false;
  }
  if (clean.due_on && clean.due_on !== t.due_on) {
    const rule = clean.recurrence === undefined ? t.recurrence : clean.recurrence;
    if (rule?.day) clean.recurrence = moveRecurrence(rule, clean.due_on);
  }
  if (clean.status && clean.status !== t.status) {
    if (clean.status === 'done') return completeTask(id, clean, editor);
    if (t.status === 'done') return reopenTask(id, clean.status, clean, editor);
    Object.assign(clean, statusPatch(t, clean.status));
  }
  return patchRow('tasks', id, clean, editor);
}

/** 같은 업무를 동시에 두 번 완료 처리하지 않도록(연타·느린 네트워크) 진행 중인 id */
const completing = new Set<Id>();

/** 앱이 스스로 만드는 업무의 번호. 같은 일(seed)이면 언제 다시 해도 같다. 지운 적이 있으면 다음 번호를 쓴다 */
function taskIdFor(seed: string): Id {
  for (let n = 0; ; n++) {
    const id = deriveId(`${seed}#${n}`);
    if (!state().tasks.find((t) => t.id === id)?.deleted_at) return id;
  }
}

/** 되돌리는 중인 업무. 정리가 끝나기 전에 다시 완료하면 곧 지워질 다음 회차에 이어진다 */
const reopening = new Map<Id, Promise<boolean>>();
/** 완료를 저장하는 사이에 되돌리기를 누른 업무. 그 완료는 다시 시도하지 않는다 */
const undone = new Set<Id>();

export async function completeTask(id: Id, extra: Partial<Task> = {}, editor?: EditorSave): Promise<boolean> {
  if (completing.has(id)) return false;
  completing.add(id);
  try {
    await reopening.get(id);
    if (undone.has(id)) return false; // 기다리는 사이에 다시 풀었다
    return await completeTaskOnce(id, extra, editor);
  } finally {
    completing.delete(id);
    undone.delete(id);
  }
}

async function completeTaskOnce(id: Id, extra: Partial<Task>, editor?: EditorSave, retry = true): Promise<boolean> {
  const t = state().tasks.find((x) => x.id === id);
  if (!t || t.status === 'done') return false;
  const merged = { ...t, ...extra };
  let spawned: Task | null = null;
  if (merged.recurrence) {
    const nextDue = nextRecurringDue(merged, todayKst());
    if (nextDue) {
      spawned = makeTask({
        id: taskIdFor(`${id}:next:${nextDue}`),
        title: merged.title,
        memo: merged.memo,
        business_id: merged.business_id,
        scope: merged.scope,
        priority: merged.priority,
        due_on: nextDue,
        due_time: merged.due_time,
        recurrence: anchorRecurrence(merged.recurrence, merged.due_on),
      });
    }
  }
  // 다음 회차를 먼저 저장해야 완료 업무가 참조(FK)할 수 있다
  // 이미 있으면(다른 기기가 먼저 완료했거나, 앞서 만들어 두고 고친 것) 덮어쓰지 않고 그대로 잇는다
  // 번호는 저장된 결과의 것을 쓴다(다른 기기에서 그 번호를 이미 지웠으면 새 번호로 만들어진다)
  if (spawned) {
    const next = await createRow('tasks', spawned, { derived: true });
    if (!next) {
      await tidyNext(id, spawned.id, true);
      return false;
    }
    spawned = next;
  }
  // 완료는 반복·마감일·제목을 보고 다음 회차를 만든다. 다른 기기가 먼저 고쳤으면 그 위에 얹지 않고 최신 내용으로 처음부터 다시 한다(아래)
  const own = editor ?? { conflict: false };
  const ok = await patchRow(
    'tasks',
    id,
    {
      ...extra,
      ...statusPatch(t, 'done'),
      spawned_task_id: spawned?.id ?? null,
    },
    own,
  );
  if (!ok) {
    if (spawned) await tidyNext(id, spawned.id, true);
    if (!editor && own.conflict) {
      if (!spawned) await refreshData({ fresh: true });
      const now = state().tasks.find((x) => x.id === id);
      if (now?.status === 'done') toast('다른 기기에서 이미 완료한 업무예요.', { tone: 'info' });
      else if (retry && now && !now.deleted_at && now.status === t.status && !undone.has(id)) return completeTaskOnce(id, extra, undefined, false);
      else if (!undone.has(id)) toast(CONFLICT_TEXT, { tone: 'error' });
    }
    return false;
  }
  // 이미 있던 다음 회차를 이은 것이면 그사이 마감일을 지웠을 수 있다
  toast(spawned?.due_on ? `완료했어요 · 다음 반복 ${formatShortDate(spawned.due_on, todayKst())} 등록` : '완료했어요', {
    action: { label: '되돌리기', onClick: () => void reopenTask(id, t.status) },
  });
  return true;
}

/**
 * 완료하지 못했을 때, 먼저 만들어 둔 다음 회차를 정리한다.
 * 응답을 못 받은 것과 저장되지 않은 것은 다르다. 서버에는 완료로 들어갔는데 다음 회차를 지우면 반복이 끊기므로,
 * 서버 내용을 다시 읽어 '완료되지 않은 것'이 확실할 때만 지운다. 지금 읽을 수 없으면 다시 연결됐을 때 한다.
 */
async function tidyNext(taskId: Id, nextId: Id, completingNow = false) {
  const later = () => onNextSync(() => void run(false));
  const run = async (own: boolean) => {
    // 그사이 다시 완료하는 중이면 그 완료가 이 회차를 쓸 수 있다. 끝난 뒤에 본다
    if (!(await confirmRow(taskId)) || (!own && completing.has(taskId))) return later();
    const t = state().tasks.find((x) => x.id === taskId);
    const next = state().tasks.find((x) => x.id === nextId);
    // 업무가 영구 삭제되어 확인할 수 없으면 다른 기기가 만든 회차일 수 있으므로 지우지 않는다
    if (!t || !next || next.version > 1 || (t.status === 'done' && t.spawned_task_id === nextId)) return;
    if (!(await purgeRow('tasks', nextId, { silent: true }))) later(); // 치우다가 또 끊김
  };
  await run(completingNow);
}

export async function reopenTask(id: Id, status: TaskStatus = 'todo', extra: Partial<Task> = {}, editor?: EditorSave): Promise<boolean> {
  if (completing.has(id)) undone.add(id);
  const run = reopenTaskOnce(id, status, extra, editor);
  reopening.set(id, run);
  try {
    return await run;
  } finally {
    if (reopening.get(id) === run) reopening.delete(id);
  }
}

async function reopenTaskOnce(id: Id, status: TaskStatus, extra: Partial<Task>, editor?: EditorSave): Promise<boolean> {
  const t = state().tasks.find((x) => x.id === id);
  if (!t) return false;
  const ok = await patchRow('tasks', id, { ...statusPatch(t, status), ...extra, spawned_task_id: null }, editor);
  if (!ok) {
    // 답만 잃고 서버에는 풀린 것일 수 있다. 그러면 이어 둔 다음 회차를 치운다(그대로 완료면 두고)
    // 기다린다: 정리하는 사이에 다시 완료하면 그 완료가 이은 회차를 지울 수 있다(recur-fuzz)
    if (t.spawned_task_id) await tidyNext(id, t.spawned_task_id);
    return false;
  }
  // 완료로 자동 생성된 다음 회차가 아직 손대지 않은 상태면 함께 정리
  if (t.spawned_task_id) {
    const sp = state().tasks.find((x) => x.id === t.spawned_task_id);
    if (sp && !sp.deleted_at && sp.status === 'todo' && sp.version <= 1) {
      // 다른 기기가 그사이 고친 회차면 지우지 않고 둔다(버전이 다르면 저장하지 않음)
      const own = { conflict: false };
      const cleared = await patchRow('tasks', sp.id, { deleted_at: nowIso() }, own);
      if (own.conflict) void refreshData({ fresh: true });
      else if (!cleared) await tidyNext(id, sp.id);
    }
  }
  return true;
}

export async function toggleTaskDone(t: Task): Promise<boolean> {
  if (t.status !== 'done') return completeTask(t.id);
  const back: TaskStatus = t.waiting_since ? 'waiting' : 'todo';
  const ok = await reopenTask(t.id, back);
  if (ok) toast(back === 'waiting' ? '회신 대기로 되돌렸어요' : '할 일로 되돌렸어요');
  return ok;
}

/* ───────────── 공통: 휴지통 ───────────── */

/** 목적격 조사 (받침 있으면 '을', 없으면 '를') */
export function objectParticle(word: string): '을' | '를' {
  const code = word.charCodeAt(word.length - 1) - 0xac00;
  if (code < 0 || code > 11171) return '을';
  return code % 28 === 0 ? '를' : '을';
}

const TRASH_LABEL: Partial<Record<TableName, string>> = {
  tasks: '업무',
  events: '일정',
  notes: '메모',
  businesses: '사업체',
  milestones: '진행 단계',
  contacts: '연락처',
  links: '링크',
};

export async function softDelete(table: TableName, id: Id, opts: { silent?: boolean } = {}): Promise<boolean> {
  const ok = await patchRow(table, id, { deleted_at: nowIso() } as Partial<RowByTable[typeof table]>);
  if (ok && !opts.silent) {
    const label = TRASH_LABEL[table] ?? '항목';
    const series = table === 'events' && !!state().events.find((e) => e.id === id)?.recurrence;
    toast(series ? '반복 일정의 모든 회차를 삭제했어요' : `${label}${objectParticle(label)} 삭제했어요`, {
      action: { label: '되돌리기', onClick: () => void restore(table, id) },
    });
  }
  return ok;
}

export async function restore(table: TableName, id: Id): Promise<boolean> {
  const ok = await patchRow(table, id, { deleted_at: null } as Partial<RowByTable[typeof table]>);
  if (ok) {
    // 연락처·링크·단계는 사업체 화면에만 보인다. 그 사업체가 휴지통에 있으면 복구해도 보이지 않는다
    const row = (state()[table] as { id: Id; business_id?: Id | null }[]).find((r) => r.id === id);
    const hidden = (table === 'contacts' || table === 'links' || table === 'milestones') && !!state().businesses.find((b) => b.id === row?.business_id)?.deleted_at;
    toast(hidden ? '복구했어요 · 사업체도 복구해야 보여요' : '복구했어요');
  }
  return ok;
}

export async function purge(table: TableName, id: Id): Promise<boolean> {
  const ok = await purgeRow(table, id);
  if (ok) toast('영구 삭제했어요');
  return ok;
}

/* ───────────── 일정 ───────────── */

export type EventInput = WithId & Partial<Omit<CalEvent, 'id' | 'version' | 'created_at' | 'updated_at' | 'deleted_at'>> & {
  title: string;
  date: string;
};

function sanitizeEvent<T extends Partial<CalEvent>>(p: T): T {
  const out = dropUnknownBusiness({ ...p });
  if (out.title !== undefined) out.title = cleanText(out.title, LIMITS.title);
  if (out.memo !== undefined) out.memo = cleanText(out.memo, LIMITS.memo) || null;
  if (out.location !== undefined) out.location = cleanText(out.location, 200) || null;
  if (out.all_day) {
    out.start_time = null;
    out.end_time = null;
  }
  if (out.start_time && out.end_time && out.end_time < out.start_time) out.end_time = null;
  if (out.business_id) out.scope = null;
  return out;
}

export async function addEvent(input: EventInput): Promise<CalEvent | null> {
  const clean = sanitizeEvent(input);
  if (!clean.title) {
    toast('일정 제목을 입력해 주세요.', { tone: 'error' });
    return null;
  }
  const saved = await createRow('events', makeEvent(clean));
  if (saved) toast('일정을 등록했어요');
  return saved;
}

export async function updateEvent(id: Id, patch: Partial<CalEvent>, editor?: EditorSave): Promise<boolean> {
  const clean = sanitizeEvent(patch);
  if (clean.title !== undefined && !clean.title) {
    toast('일정 제목을 입력해 주세요.', { tone: 'error' });
    return false;
  }
  return patchRow('events', id, clean, editor);
}

/* ───────────── 메모 ───────────── */

export async function addNote(input: Partial<Note> & { body: string }): Promise<Note | null> {
  const body = cleanText(input.body, LIMITS.note);
  if (!body) {
    toast('메모 내용을 입력해 주세요.', { tone: 'error' });
    return null;
  }
  const saved = await createRow('notes', makeNote(dropUnknownBusiness({ ...input, body })));
  if (saved) toast('메모를 저장했어요');
  return saved;
}

export async function updateNote(id: Id, patch: Partial<Note>, editor?: EditorSave): Promise<boolean> {
  const clean = { ...patch };
  if (clean.body !== undefined) {
    clean.body = cleanText(clean.body, LIMITS.note);
    if (!clean.body) {
      toast('메모 내용을 입력해 주세요.', { tone: 'error' });
      return false;
    }
  }
  if (clean.business_id) clean.scope = null;
  return patchRow('notes', id, clean, editor);
}

/** 전환 중인 메모(연타 방지) */
const converting = new Set<Id>();

export async function convertNoteToTask(noteId: Id): Promise<Task | null> {
  if (converting.has(noteId)) return null;
  converting.add(noteId);
  try {
    return await convertNoteOnce(noteId);
  } finally {
    converting.delete(noteId);
  }
}

async function convertNoteOnce(noteId: Id): Promise<Task | null> {
  const n = state().notes.find((x) => x.id === noteId);
  if (!n) return null;
  // 업무는 만들어졌는데 메모의 '전환됨' 표시만 저장하지 못한 경우도 같은 업무로 본다(다시 눌러도 두 번 생기지 않게)
  const existing = state().tasks.find((t) => !t.deleted_at && (t.id === n.converted_task_id || t.source_note_id === n.id));
  if (existing) {
    if (n.converted_task_id !== existing.id) await patchRow('notes', noteId, { converted_task_id: existing.id });
    toast('이미 업무로 전환된 메모예요.', { tone: 'info' });
    return existing;
  }
  const { title, memo } = noteToTaskTitle(n.body);
  if (!title) return null;
  const task = makeTask({ id: taskIdFor(`${n.id}:task`), title, memo, business_id: n.business_id, scope: n.scope, source_note_id: n.id });
  const saved = await createRow('tasks', task, { derived: true });
  if (!saved) return null;
  const link = { converted_task_id: saved.id };
  const editor: EditorSave = { conflict: false };
  if (!(await patchRow('notes', noteId, link, editor)) && editor.conflict && (await refreshData({ fresh: true }))) {
    // 다른 기기가 메모를 먼저 바꿨다. 그쪽에서 이미 전환했으면 할 일이 없고, 아니면 '전환됨' 표시만 다시 붙인다
    if (state().notes.find((x) => x.id === noteId)?.converted_task_id !== saved.id) await patchRow('notes', noteId, link);
  }
  toast('메모를 업무로 전환했어요');
  return saved;
}

/* ───────────── 사업체 ───────────── */

export type BusinessInput = WithId & Partial<Omit<Business, 'id' | 'version' | 'created_at' | 'updated_at' | 'deleted_at'>> & {
  name: string;
};

export async function addBusiness(input: BusinessInput): Promise<Business | null> {
  const name = cleanText(input.name, LIMITS.name);
  if (!name) {
    toast('사업체 이름을 입력해 주세요.', { tone: 'error' });
    return null;
  }
  const axUrl = safeUrl(input.external_ax_url);
  if (input.external_ax_url && String(input.external_ax_url).trim() && !axUrl) {
    toast('링크 주소를 확인해 주세요. (http/https 주소만 가능, 아이디·비밀번호 포함 불가)', { tone: 'error' });
    return null;
  }
  const maxOrder = Math.max(-1, ...state().businesses.map((b) => b.sort_order));
  const biz = makeBusiness({
    ...input,
    name,
    short_name: cleanText(input.short_name ?? '', 20) || null,
    external_ax_url: axUrl,
    sort_order: maxOrder + 1,
  });
  const saved = await createRow('businesses', biz);
  if (!saved) return null;
  // 신설법인: 핵심 4단계 + 온라인 법인설립시스템 링크 (상세 업무는 사용자가 직접 등록)
  const failed = saved.kind === 'new_corp' ? await saveChildren(newCorpRows(saved.id)) : [];
  if (failed.length) childFailToast('사업체는 등록했지만 ', failed);
  else toast('사업체를 등록했어요');
  return saved;
}

type ChildRow = { table: 'milestones'; row: Milestone } | { table: 'links'; row: BizLink };

/** 번호를 사업체 번호에서 정하므로, 끊겨서 다시 등록해도 단계·링크가 두 벌 생기지 않는다 */
function newCorpRows(bizId: Id): ChildRow[] {
  return [
    ...NEW_CORP_STEPS.map(
      (title, i): ChildRow => ({ table: 'milestones', row: makeMilestone({ id: deriveId(`${bizId}:step:${i}`), business_id: bizId, title, sort_order: i }) }),
    ),
    { table: 'links', row: makeLink({ id: deriveId(`${bizId}:startbiz`), business_id: bizId, title: '온라인 법인설립시스템', url: STARTBIZ_URL, kind: 'official' }) },
  ];
}

/** 저장하지 못한 것만 돌려준다 */
async function saveChildren(rows: readonly ChildRow[]): Promise<ChildRow[]> {
  const failed: ChildRow[] = [];
  for (const c of rows) {
    if ((state()[c.table] as { id: Id }[]).some((r) => r.id === c.row.id)) continue; // 이미 들어가 있음(지운 것도 되살리지 않는다)
    const saved = c.table === 'milestones' ? await createRow('milestones', c.row, { derived: true }) : await createRow('links', c.row, { derived: true });
    if (!saved) failed.push(c);
  }
  return failed;
}

function childFailToast(before: string, failed: readonly ChildRow[]) {
  toast(`${before}${failed.length}건을 저장하지 못했어요.`, {
    tone: 'error',
    duration: 12000,
    action: {
      label: '다시 시도',
      onClick: () =>
        void (async () => {
          await refreshData({ fresh: true });
          const left = await saveChildren(failed);
          if (left.length) childFailToast('', left);
          else toast('빠졌던 항목을 저장했어요');
        })(),
    },
  });
}

/**
 * 실제 운영 첫 사용: 선택한 사업체를 한 번에 등록(연타·중복 방지).
 * 업무·일정·메모 같은 예시 데이터는 만들지 않는다.
 */
let registering = false;
/** 저장하지 못한 것. '다시 시도'는 같은 번호로 다시 보내므로, 앞의 저장이 실은 들어갔어도 두 벌이 생기지 않는다 */
interface PresetRetry {
  businesses: readonly Business[];
  children: readonly ChildRow[];
}

export async function registerPresetBusinesses(
  preset: readonly PresetBusiness[],
  choices: readonly PresetChoice[],
  retry?: PresetRetry,
): Promise<{ created: number; skipped: string[]; failed: number } | null> {
  if (registering) return null;
  registering = true;
  try {
    // 다른 기기에서 이미 등록했을 수 있으므로, 중복 판단 전에 서버의 최신 목록을 다시 읽는다
    await refreshData({ fresh: true });
    const known = state().businesses;
    const plan = retry ? null : planPresetRegistration(preset, choices, known);
    const businesses = plan
      ? plan.businesses
      : retry!.businesses.filter((b) => !known.some((x) => x.id !== b.id && !x.deleted_at && nameKey(x.name) === nameKey(b.name)));
    const children: readonly ChildRow[] = plan
      ? [...plan.milestones.map((row) => ({ table: 'milestones' as const, row })), ...plan.links.map((row) => ({ table: 'links' as const, row }))]
      : retry!.children;
    const failedBiz: Business[] = [];
    let created = 0;
    for (const b of businesses) {
      if (await createRow('businesses', b)) created++;
      else failedBiz.push(b);
    }
    // 사업체가 들어간 것만 단계·링크를 저장한다(없는 사업체에 붙일 수 없음). 나머지는 다시 시도할 때 함께
    const waiting = children.filter((c) => failedBiz.some((b) => b.id === c.row.business_id));
    const failedRows = await saveChildren(children.filter((c) => !waiting.includes(c) && state().businesses.some((b) => b.id === c.row.business_id)));
    const failed = failedBiz.length + failedRows.length;
    if (failed) {
      toast(`${created ? `사업체 ${created}곳을 등록했지만 ` : ''}${failed}건을 저장하지 못했어요.`, {
        tone: 'error',
        duration: 12000,
        action: {
          label: '다시 시도',
          onClick: () => void registerPresetBusinesses(preset, choices, { businesses: failedBiz, children: [...failedRows, ...waiting] }),
        },
      });
    } else if (created) toast(`사업체 ${created}곳을 등록했어요`);
    else if (retry) toast('빠졌던 항목을 저장했어요');
    else if (plan?.skipped.length) toast('이미 등록된 사업체예요.', { tone: 'info' });
    return { created, skipped: plan?.skipped ?? [], failed };
  } finally {
    registering = false;
  }
}

export async function updateBusiness(id: Id, patch: Partial<Business>, editor?: EditorSave): Promise<boolean> {
  const clean = { ...patch };
  if (clean.name !== undefined) {
    clean.name = cleanText(clean.name, LIMITS.name);
    if (!clean.name) {
      toast('사업체 이름을 입력해 주세요.', { tone: 'error' });
      return false;
    }
  }
  if (clean.short_name !== undefined) clean.short_name = cleanText(clean.short_name ?? '', 20) || null;
  if (clean.external_ax_url !== undefined) {
    const raw = clean.external_ax_url;
    clean.external_ax_url = safeUrl(raw);
    if (raw && !clean.external_ax_url) {
      toast('링크 주소를 확인해 주세요. (http/https 주소만 가능, 아이디·비밀번호 포함 불가)', { tone: 'error' });
      return false;
    }
  }
  const before = state().businesses.find((b) => b.id === id)?.status;
  const ok = await patchRow('businesses', id, clean, editor);
  // 보관하면 홈·메뉴·목록에서 사라지므로 어디 있는지 알린다. 되돌리면 전 상태(운영 중·설립 준비)로
  if (ok && clean.status === 'inactive' && before && before !== 'inactive') {
    toast("보관했어요 · 사업체 화면의 '보관됨'에 있어요", {
      action: { label: '되돌리기', onClick: () => void patchRow('businesses', id, { status: before }) },
    });
  }
  return ok;
}

export async function moveBusiness(id: Id, dir: -1 | 1): Promise<void> {
  // 화면에 보이는 목록에서 자리를 바꾼다. 보관한 사업체를 끼워 세면 눌러도 움직이지 않는다
  const list = sortBusinesses(state().businesses.filter((b) => !b.deleted_at && b.status !== 'inactive'));
  const i = list.findIndex((b) => b.id === id);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= list.length) return;
  const a = list[i];
  const b = list[j];
  // 순서 값이 같을 수 있어 인덱스로 재부여
  const next: [Id, number][] = [[a.id, j], [b.id, i]];
  for (const [k, biz] of list.entries()) if (k !== i && k !== j && biz.sort_order !== k) next.push([biz.id, k]);
  // 하나라도 저장하지 못하면 멈춘다(끊긴 채 같은 안내가 여러 번 뜨지 않게). 다시 누르면 순서를 새로 매긴다
  for (const [bizId, sort_order] of next) if (!(await patchRow('businesses', bizId, { sort_order }))) return;
}

/* ───────────── 진행 단계 / 연락처 / 링크 ───────────── */

export async function addMilestone(business_id: Id, title: string, newRowId?: Id): Promise<Milestone | null> {
  const t = cleanText(title, 60);
  if (!t) return null;
  const order = Math.max(-1, ...state().milestones.filter((m) => m.business_id === business_id).map((m) => m.sort_order)) + 1;
  return createRow('milestones', makeMilestone({ id: newRowId, business_id, title: t, sort_order: order }));
}

export async function updateMilestone(id: Id, patch: Partial<Milestone>): Promise<boolean> {
  const clean = { ...patch };
  if (clean.title !== undefined) {
    clean.title = cleanText(clean.title, 60);
    if (!clean.title) return false;
  }
  if (clean.note !== undefined) clean.note = cleanText(clean.note ?? '', 2000) || null;
  if (clean.status && clean.done_on === undefined) clean.done_on = clean.status === 'done' ? todayKst() : null;
  return patchRow('milestones', id, clean);
}

const NEXT_MILESTONE: Record<MilestoneStatus, MilestoneStatus> = { todo: 'doing', doing: 'done', done: 'todo' };
/** 눌러서 다음 상태로. 완료를 풀면 완료한 날짜가 지워지므로 되돌리기를 둔다 */
export async function stepMilestone(m: Milestone): Promise<void> {
  const status = NEXT_MILESTONE[m.status];
  if (!(await updateMilestone(m.id, { status })) || m.status !== 'done') return;
  toast(`'${m.title}' 완료 표시를 풀었어요`, {
    action: { label: '되돌리기', onClick: () => void updateMilestone(m.id, { status: 'done', done_on: m.done_on }) },
  });
}

export type ContactFields = Pick<Contact, 'name' | 'role' | 'phone' | 'email' | 'memo'>;
const CONTACT_LIMITS: Record<keyof ContactFields, number> = { name: 60, role: 60, phone: 40, email: 200, memo: 2000 };

/** 넘겨받은 칸만 다듬는다. 이름을 비웠으면 알리고 null */
function cleanContact<T extends Partial<ContactFields>>(input: T): T | null {
  const out: Partial<ContactFields> = {};
  for (const k of Object.keys(CONTACT_LIMITS) as (keyof ContactFields)[]) {
    if (k in input) out[k] = (cleanText(input[k] ?? '', CONTACT_LIMITS[k]) || null) as string;
  }
  if ('name' in input && !out.name) {
    toast('이름을 입력해 주세요.', { tone: 'error' });
    return null;
  }
  return out as T;
}

/** id: 화면이 정한 번호(다시 눌러도 한 번만 생기게) */
export async function addContact(business_id: Id, input: ContactFields, id?: Id): Promise<boolean> {
  const clean = cleanContact(input);
  return !!clean && !!(await createRow('contacts', makeContact({ id, business_id, ...clean })));
}

/** 바꾼 칸만 저장한다(그사이 다른 기기에서 바뀐 전화번호를 옛 값으로 되돌리지 않게) */
export async function updateContact(id: Id, patch: Partial<ContactFields>, editor?: EditorSave): Promise<boolean> {
  const clean = cleanContact(patch);
  return !!clean && patchRow('contacts', id, clean, editor);
}

export async function saveLink(business_id: Id, input: { title: string; url: string; kind?: BizLink['kind'] }, id?: Id, newRowId?: Id) {
  const url = safeUrl(input.url);
  const title = cleanText(input.title, 60);
  if (!url) {
    toast('링크 주소를 확인해 주세요. (http/https 주소만 가능, 아이디·비밀번호 포함 불가)', { tone: 'error' });
    return false;
  }
  if (!title) {
    toast('링크 이름을 입력해 주세요.', { tone: 'error' });
    return false;
  }
  if (id) return patchRow('links', id, { title, url, kind: input.kind ?? 'other' });
  const order = Math.max(-1, ...state().links.filter((m) => m.business_id === business_id).map((m) => m.sort_order)) + 1;
  return !!(await createRow('links', makeLink({ id: newRowId, business_id, title, url, kind: input.kind ?? 'other', sort_order: order })));
}

/* ───────────── 프로필 ───────────── */

export async function setDisplayName(name: string): Promise<boolean> {
  const ok = await saveProfile({ display_name: cleanText(name, 30) });
  if (ok) toast('이름을 저장했어요');
  return ok;
}
