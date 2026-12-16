'use client';
/**
 * 업무 명령 — 화면은 이 함수들만 호출한다.
 * 상태 전이 규칙(완료 시각, 회신 대기 시각, 반복 다음 회차)이 여기 한 곳에 있다.
 */
import { anchorRecurrence, formatShortDate, todayKst } from './dates';
import {
  LIMITS,
  NEW_CORP_STEPS,
  STARTBIZ_URL,
  cleanText,
  nextRecurringDue,
  noteToTaskTitle,
  safeUrl,
} from './domain';
import { makeBusiness, makeContact, makeEvent, makeLink, makeMilestone, makeNote, makeTask } from './factory';
import { createRow, patchRow, purgeRow, refreshData, saveProfile, useData, type EditorSave } from './store';
import { toast } from './toast';
import { planPresetRegistration, type PresetChoice } from './onboard';
import type { PresetBusiness } from './preset';
import type {
  BizLink,
  Business,
  CalEvent,
  Contact,
  Id,
  Milestone,
  Note,
  RowByTable,
  TableName,
  Task,
  TaskStatus,
} from './types';

const nowIso = () => new Date().toISOString();
const state = () => useData.getState();

/* ───────────── 업무 ───────────── */

export type TaskInput = Partial<Omit<Task, 'id' | 'version' | 'created_at' | 'updated_at' | 'deleted_at'>> & {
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

/** silent: 부르는 쪽이 저장 안내를 직접 띄울 때(빠른 추가의 '구분 바꾸기' 버튼 등) */
export async function addTask(input: TaskInput, opts: { silent?: boolean } = {}): Promise<Task | null> {
  const clean = sanitizeTask(input);
  if (!clean.title) {
    toast('업무 제목을 입력해 주세요.', { tone: 'error' });
    return null;
  }
  const row = makeTask(clean);
  const saved = await createRow('tasks', row);
  if (saved && !opts.silent) toast('업무를 등록했어요');
  return saved;
}

/** 상태 변경에 따른 파생 필드 계산 */
function statusPatch(t: Task, status: TaskStatus): Partial<Task> {
  const patch: Partial<Task> = { status };
  if (status === 'done') patch.completed_at = t.completed_at ?? nowIso();
  else patch.completed_at = null;
  if (status === 'waiting' && t.status !== 'waiting') patch.waiting_since = nowIso();
  if (status !== 'waiting' && t.status === 'waiting') patch.waiting_since = null;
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
  if (clean.status && clean.status !== t.status) {
    if (clean.status === 'done') return completeTask(id, clean, editor);
    if (t.status === 'done') return reopenTask(id, clean.status, clean, editor);
    Object.assign(clean, statusPatch(t, clean.status));
  }
  return patchRow('tasks', id, clean, editor);
}

/** 같은 업무를 동시에 두 번 완료 처리하지 않도록(연타·느린 네트워크) 진행 중인 id */
const completing = new Set<Id>();

export async function completeTask(id: Id, extra: Partial<Task> = {}, editor?: EditorSave): Promise<boolean> {
  if (completing.has(id)) return false;
  completing.add(id);
  try {
    return await completeTaskOnce(id, extra, editor);
  } finally {
    completing.delete(id);
  }
}

async function completeTaskOnce(id: Id, extra: Partial<Task>, editor?: EditorSave): Promise<boolean> {
  const t = state().tasks.find((x) => x.id === id);
  if (!t || t.status === 'done') return false;
  const merged = { ...t, ...extra };
  let spawned: Task | null = null;
  if (merged.recurrence) {
    const nextDue = nextRecurringDue(merged, todayKst());
    if (nextDue) {
      spawned = makeTask({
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
  if (spawned && !(await createRow('tasks', spawned))) return false;
  const ok = await patchRow(
    'tasks',
    id,
    {
      ...extra,
      ...statusPatch(t, 'done'),
      spawned_task_id: spawned?.id ?? null,
    },
    editor,
  );
  if (!ok) {
    if (spawned) await purgeRow('tasks', spawned.id);
    return false;
  }
  toast(spawned ? `완료했어요 · 다음 반복 ${formatShortDate(spawned.due_on!, todayKst())} 등록` : '완료했어요', {
    action: { label: '되돌리기', onClick: () => void reopenTask(id) },
  });
  return true;
}

export async function reopenTask(id: Id, status: TaskStatus = 'todo', extra: Partial<Task> = {}, editor?: EditorSave): Promise<boolean> {
  const t = state().tasks.find((x) => x.id === id);
  if (!t) return false;
  const ok = await patchRow('tasks', id, { ...extra, ...statusPatch(t, status), spawned_task_id: null }, editor);
  if (!ok) return false;
  // 완료로 자동 생성된 다음 회차가 아직 손대지 않은 상태면 함께 정리
  if (t.spawned_task_id) {
    const sp = state().tasks.find((x) => x.id === t.spawned_task_id);
    if (sp && !sp.deleted_at && sp.status === 'todo' && sp.version <= 1) {
      await patchRow('tasks', sp.id, { deleted_at: nowIso() });
    }
  }
  return true;
}

export function toggleTaskDone(t: Task) {
  return t.status === 'done' ? reopenTask(t.id) : completeTask(t.id);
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
    toast(`${label}${objectParticle(label)} 삭제했어요`, {
      action: { label: '되돌리기', onClick: () => void restore(table, id) },
    });
  }
  return ok;
}

export async function restore(table: TableName, id: Id): Promise<boolean> {
  const ok = await patchRow(table, id, { deleted_at: null } as Partial<RowByTable[typeof table]>);
  if (ok) toast('복구했어요');
  return ok;
}

export async function purge(table: TableName, id: Id): Promise<boolean> {
  const ok = await purgeRow(table, id);
  if (ok) toast('영구 삭제했어요');
  return ok;
}

/* ───────────── 일정 ───────────── */

export type EventInput = Partial<Omit<CalEvent, 'id' | 'version' | 'created_at' | 'updated_at' | 'deleted_at'>> & {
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

export async function convertNoteToTask(noteId: Id): Promise<Task | null> {
  const n = state().notes.find((x) => x.id === noteId);
  if (!n) return null;
  if (n.converted_task_id) {
    const existing = state().tasks.find((t) => t.id === n.converted_task_id && !t.deleted_at);
    if (existing) {
      toast('이미 업무로 전환된 메모예요.');
      return existing;
    }
  }
  const { title, memo } = noteToTaskTitle(n.body);
  if (!title) return null;
  const task = makeTask({ title, memo, business_id: n.business_id, scope: n.scope, source_note_id: n.id });
  const saved = await createRow('tasks', task);
  if (!saved) return null;
  await patchRow('notes', noteId, { converted_task_id: saved.id });
  toast('메모를 업무로 전환했어요');
  return saved;
}

/* ───────────── 사업체 ───────────── */

export type BusinessInput = Partial<Omit<Business, 'id' | 'version' | 'created_at' | 'updated_at' | 'deleted_at'>> & {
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
  if (saved.kind === 'new_corp') {
    for (const [i, title] of NEW_CORP_STEPS.entries()) {
      await createRow('milestones', makeMilestone({ business_id: saved.id, title, sort_order: i }));
    }
    await createRow('links', makeLink({ business_id: saved.id, title: '온라인 법인설립시스템', url: STARTBIZ_URL, kind: 'official' }));
  }
  toast('사업체를 등록했어요');
  return saved;
}

/**
 * 실제 운영 첫 사용: 선택한 사업체를 한 번에 등록(연타·중복 방지).
 * 업무·일정·메모 같은 예시 데이터는 만들지 않는다.
 */
let registering = false;
type ChildRow = { table: 'milestones'; row: Milestone } | { table: 'links'; row: BizLink };

export async function registerPresetBusinesses(
  preset: readonly PresetBusiness[],
  choices: readonly PresetChoice[],
  retryRows: readonly ChildRow[] = [],
): Promise<{ created: number; skipped: string[]; failed: number } | null> {
  if (registering) return null;
  registering = true;
  try {
    // 다른 기기에서 이미 등록했을 수 있으므로, 중복 판단 전에 서버의 최신 목록을 다시 읽는다
    await refreshData();
    const plan = planPresetRegistration(preset, choices, state().businesses);
    const failedRows: ChildRow[] = [];
    const saveChild = async (c: ChildRow) => {
      const ok = c.table === 'milestones' ? await createRow('milestones', c.row) : await createRow('links', c.row);
      if (!ok) failedRows.push(c);
    };
    // 지난번에 사업체는 만들어졌지만 단계·링크 저장에 실패한 것부터 다시 저장
    for (const c of retryRows) await saveChild(c);
    let created = 0;
    let failedBiz = 0;
    for (const b of plan.businesses) {
      const saved = await createRow('businesses', b);
      if (!saved) {
        failedBiz++;
        continue;
      }
      created++;
      for (const m of plan.milestones.filter((x) => x.business_id === b.id)) await saveChild({ table: 'milestones', row: m });
      for (const l of plan.links.filter((x) => x.business_id === b.id)) await saveChild({ table: 'links', row: l });
    }
    const failed = failedBiz + failedRows.length;
    if (failed) {
      // 부분 실패: 빠진 것만 다시 시도(이미 등록된 사업체는 이름으로 건너뜀)
      toast(`${created ? `사업체 ${created}곳을 등록했지만 ` : ''}${failed}건을 저장하지 못했어요.`, {
        tone: 'error',
        duration: 12000,
        action: { label: '다시 시도', onClick: () => void registerPresetBusinesses(preset, choices, failedRows) },
      });
    } else if (created) toast(`사업체 ${created}곳을 등록했어요`);
    else if (retryRows.length) toast('빠졌던 항목을 저장했어요');
    else if (plan.skipped.length) toast('이미 등록된 사업체예요.');
    return { created, skipped: plan.skipped, failed };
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
  return patchRow('businesses', id, clean, editor);
}

export async function moveBusiness(id: Id, dir: -1 | 1): Promise<void> {
  const list = [...state().businesses.filter((b) => !b.deleted_at)].sort((a, b) => a.sort_order - b.sort_order);
  const i = list.findIndex((b) => b.id === id);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= list.length) return;
  const a = list[i];
  const b = list[j];
  // 순서 값이 같을 수 있어 인덱스로 재부여
  await patchRow('businesses', a.id, { sort_order: j });
  await patchRow('businesses', b.id, { sort_order: i });
  for (const [k, biz] of list.entries()) {
    if (k !== i && k !== j && biz.sort_order !== k) await patchRow('businesses', biz.id, { sort_order: k });
  }
}

/* ───────────── 진행 단계 / 연락처 / 링크 ───────────── */

export async function addMilestone(business_id: Id, title: string): Promise<Milestone | null> {
  const t = cleanText(title, 60);
  if (!t) return null;
  const order = Math.max(-1, ...state().milestones.filter((m) => m.business_id === business_id).map((m) => m.sort_order)) + 1;
  return createRow('milestones', makeMilestone({ business_id, title: t, sort_order: order }));
}

export async function updateMilestone(id: Id, patch: Partial<Milestone>): Promise<boolean> {
  const clean = { ...patch };
  if (clean.title !== undefined) {
    clean.title = cleanText(clean.title, 60);
    if (!clean.title) return false;
  }
  if (clean.note !== undefined) clean.note = cleanText(clean.note ?? '', 2000) || null;
  if (clean.status) clean.done_on = clean.status === 'done' ? todayKst() : null;
  return patchRow('milestones', id, clean);
}

export async function saveContact(business_id: Id, input: Partial<Contact> & { name: string }, id?: Id) {
  const clean = {
    name: cleanText(input.name, 60),
    role: cleanText(input.role ?? '', 60) || null,
    phone: cleanText(input.phone ?? '', 40) || null,
    email: cleanText(input.email ?? '', 200) || null,
    memo: cleanText(input.memo ?? '', 2000) || null,
  };
  if (!clean.name) {
    toast('이름을 입력해 주세요.', { tone: 'error' });
    return false;
  }
  if (id) return patchRow('contacts', id, clean);
  return !!(await createRow('contacts', makeContact({ business_id, ...clean })));
}

export async function saveLink(business_id: Id, input: { title: string; url: string; kind?: BizLink['kind'] }, id?: Id) {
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
  return !!(await createRow('links', makeLink({ business_id, title, url, kind: input.kind ?? 'other', sort_order: order })));
}

/* ───────────── 프로필 ───────────── */

export async function setDisplayName(name: string) {
  await saveProfile({ display_name: cleanText(name, 30) });
  toast('이름을 저장했어요');
}
