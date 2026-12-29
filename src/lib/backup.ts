/**
 * 백업 파일(JSON) 형식 — 만들기와 읽기를 이 파일 하나에서 정한다.
 *
 * 읽기(복원)는 사용자가 고른 파일을 그대로 믿지 않는다.
 * - 모든 칸을 앱의 입력 규칙(글자 수, 날짜·시각 형식, http/https 주소만 등)으로 다시 검사한다.
 * - 알 수 없는 칸은 버린다(비밀번호 같은 칸이 들어 있어도 저장하지 않음).
 * - 규칙에 맞지 않는 항목(제목 없음, 잘못된 주소의 링크, 없는 사업체에 붙은 하위 항목 등)은 빼고 개수를 알려 준다.
 * - 값을 지어내지 않는다: 빠진 값은 비워 두거나 앱의 기본값만 쓴다.
 * 이 모듈은 순수 함수만 둔다(브라우저 저장소를 건드리지 않음) — 단위 테스트 대상.
 */
import { isValidISODate, normalizeRecurrence } from './dates';
import { cleanText, LIMITS, safeUrl } from './domain';
import {
  BUSINESS_COLORS,
  BUSINESS_ICON_KEYS,
  type AppMode,
  type BizLink,
  type Business,
  type BusinessInfo,
  type CalEvent,
  type Contact,
  type DataSnapshot,
  type Milestone,
  type Note,
  type Recurrence,
  type TableName,
  type Task,
} from './types';

export const BACKUP_APP = 'DASOM OS';
/** 파일 형식 번호. 형식이 바뀌면 올리고, 읽기에서 예전 형식을 함께 처리한다 */
export const BACKUP_FORMAT = 1;
export const BACKUP_MAX_BYTES = 5 * 1024 * 1024;
/** 표 하나당 최대 항목 수(브라우저 저장 공간과 화면 성능 보호) */
export const BACKUP_MAX_ROWS = 5000;

export type BackupTables = Omit<DataSnapshot, 'profile'>;

const TABLES: TableName[] = ['businesses', 'milestones', 'contacts', 'links', 'tasks', 'events', 'notes'];

export function buildBackup(
  snap: DataSnapshot,
  meta: { mode: AppMode | null; experience: string | null; appVersion: string; now?: Date },
): string {
  return JSON.stringify(
    {
      app: BACKUP_APP,
      format: BACKUP_FORMAT,
      version: meta.appVersion,
      exported_at: (meta.now ?? new Date()).toISOString(),
      mode: meta.mode,
      experience: meta.experience,
      ...snap,
    },
    null,
    2,
  );
}

export interface ParsedBackup {
  tables: BackupTables;
  displayName: string | null;
  /** 지워지지 않은 항목 수(미리보기용) */
  counts: Record<TableName, number>;
  /** 규칙에 맞지 않거나 중복이라 뺀 항목 수 */
  skipped: number;
  exportedAt: string | null;
  sourceMode: AppMode | null;
  /** DEMO 백업이면 어느 체험에서 만든 파일인지(기본 체험/예시 데이터). 알 수 없으면 null */
  sourceExperience: 'basic' | 'sample' | null;
  /**
   * 파일 안에 없는 사업체를 가리키던 업무·일정·메모 id. 복원(D38)은 앱 규칙대로 '개인'으로 풀어 넣고,
   * 서버로 옮기기(D53)는 원래 구분을 알 수 없으므로 사용자가 고르기 전에는 옮기지 않는다.
   */
  orphaned: ReadonlySet<string>;
}

export type ParseResult = { ok: true; backup: ParsedBackup } | { ok: false; error: string };

const NOT_BACKUP = 'DASOM OS 백업 파일이 아니에요. 설정 > 데이터 > 전체 백업으로 내려받은 JSON 파일을 골라 주세요.';

/* ───────────── 칸 검사 도구 ───────────── */

type Raw = Record<string, unknown>;
const isObj = (v: unknown): v is Raw => !!v && typeof v === 'object' && !Array.isArray(v);
const ID_RE = /^[A-Za-z0-9_-]{1,64}$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const REMINDERS = [0, 10, 30, 60, 1440];

/** 문자열(또는 숫자)만 글자로 받는다. 객체·배열은 빈 값 */
const text = (v: unknown, max: number): string => (typeof v === 'string' || typeof v === 'number' ? cleanText(v, max) : '');
const optText = (v: unknown, max: number): string | null => text(v, max) || null;
const oneOf = <T extends string>(list: readonly T[], v: unknown, d: T): T =>
  typeof v === 'string' && (list as readonly string[]).includes(v) ? (v as T) : d;
const tsOrNull = (v: unknown): string | null => {
  if (typeof v !== 'string' || v.length > 40) return null;
  const t = Date.parse(v);
  return Number.isNaN(t) ? null : new Date(t).toISOString();
};
const dateOrNull = (v: unknown): string | null => (isValidISODate(v) ? v : null);
const timeOrNull = (v: unknown): string | null => (typeof v === 'string' && TIME_RE.test(v) ? v : null);
const num = (v: unknown, d: number): number => (typeof v === 'number' && Number.isFinite(v) ? Math.max(-1e6, Math.min(1e6, v)) : d);
const bool = (v: unknown, d: boolean): boolean => (typeof v === 'boolean' ? v : d);
/** 앱의 주소 규칙(safeUrl: http/https만, 아이디·비밀번호 포함 불가)을 통과한 것만. 이미 완전한 주소면 원래 표기 그대로 */
const urlOrNull = (v: unknown): string | null => {
  if (typeof v !== 'string') return null;
  const safe = safeUrl(v);
  if (!safe) return null;
  const t = v.trim();
  return /^https?:\/\/[^\s\u0000-\u001f]+$/i.test(t) && t.length <= LIMITS.url ? t : safe;
};
const recurrence = (v: unknown): Recurrence | null =>
  isObj(v) && ['daily', 'weekly', 'monthly', 'yearly'].includes(v.freq as string) ? normalizeRecurrence(v as unknown as Recurrence) : null;

function baseOf(r: Raw, now: string) {
  if (typeof r.id !== 'string' || !ID_RE.test(r.id)) return null;
  const created = tsOrNull(r.created_at) ?? now;
  return {
    id: r.id,
    version: typeof r.version === 'number' && Number.isInteger(r.version) && r.version >= 1 && r.version < 1e9 ? r.version : 1,
    created_at: created,
    updated_at: tsOrNull(r.updated_at) ?? created,
    deleted_at: tsOrNull(r.deleted_at),
  };
}

const INFO_KEYS: (keyof BusinessInfo)[] = ['reg_no', 'corp_no', 'founded_on', 'ceo', 'address', 'tax_accountant', 'memo'];
function info(v: unknown): BusinessInfo {
  const out: BusinessInfo = {};
  if (!isObj(v)) return out;
  for (const k of INFO_KEYS) {
    const t = text(v[k], k === 'memo' ? 2000 : 120);
    if (t) out[k] = t;
  }
  return out;
}

/* ───────────── 표별 변환 ───────────── */

function toBusiness(r: Raw, now: string): Business | null {
  const b = baseOf(r, now);
  const name = text(r.name, LIMITS.name);
  if (!b || !name) return null;
  return {
    ...b,
    name,
    short_name: optText(r.short_name, 20),
    icon: oneOf(BUSINESS_ICON_KEYS, r.icon, 'building'),
    color: oneOf(BUSINESS_COLORS, r.color, 'violet'),
    status: oneOf(['operating', 'preparing', 'inactive'] as const, r.status, 'operating'),
    kind: oneOf(['existing', 'new_corp', 'other'] as const, r.kind, 'existing'),
    sort_order: num(r.sort_order, 0),
    external_ax_url: urlOrNull(r.external_ax_url),
    info: info(r.info),
    visibility: 'private',
  };
}

function toMilestone(r: Raw, now: string, biz: Set<string>): Milestone | null {
  const b = baseOf(r, now);
  const title = text(r.title, LIMITS.title);
  if (!b || !title || typeof r.business_id !== 'string' || !biz.has(r.business_id)) return null;
  const status = oneOf(['todo', 'doing', 'done'] as const, r.status, 'todo');
  return {
    ...b,
    business_id: r.business_id,
    title,
    status,
    sort_order: num(r.sort_order, 0),
    note: optText(r.note, LIMITS.memo),
    done_on: status === 'done' ? dateOrNull(r.done_on) : null,
  };
}

function toContact(r: Raw, now: string, biz: Set<string>): Contact | null {
  const b = baseOf(r, now);
  const name = text(r.name, 60);
  if (!b || !name || typeof r.business_id !== 'string' || !biz.has(r.business_id)) return null;
  return {
    ...b,
    business_id: r.business_id,
    name,
    role: optText(r.role, 60),
    phone: optText(r.phone, 40),
    email: optText(r.email, 200),
    memo: optText(r.memo, 2000),
  };
}

function toLink(r: Raw, now: string, biz: Set<string>): BizLink | null {
  const b = baseOf(r, now);
  const title = text(r.title, 60);
  const url = urlOrNull(r.url);
  if (!b || !title || !url || typeof r.business_id !== 'string' || !biz.has(r.business_id)) return null;
  return { ...b, business_id: r.business_id, title, url, kind: oneOf(['ax', 'official', 'other'] as const, r.kind, 'other'), sort_order: num(r.sort_order, 0) };
}

/** 없는 사업체를 가리키면 연결을 풀고 '개인'으로(앱의 저장 규칙과 같음) */
function owner(r: Raw, biz: Set<string>): { business_id: string | null; scope: Task['scope'] } {
  if (typeof r.business_id === 'string' && biz.has(r.business_id)) return { business_id: r.business_id, scope: null };
  return { business_id: null, scope: oneOf(['personal', 'common'] as const, r.scope, 'personal') };
}

function toTask(r: Raw, now: string, biz: Set<string>): Task | null {
  const b = baseOf(r, now);
  const title = text(r.title, LIMITS.title);
  if (!b || !title) return null;
  const status = oneOf(['todo', 'doing', 'waiting', 'done'] as const, r.status, 'todo');
  const due_on = dateOrNull(r.due_on);
  return {
    ...b,
    ...owner(r, biz),
    title,
    memo: optText(r.memo, LIMITS.memo),
    status,
    priority: oneOf(['high', 'normal', 'low'] as const, r.priority, 'normal'),
    due_on,
    due_time: due_on ? timeOrNull(r.due_time) : null,
    recurrence: recurrence(r.recurrence),
    waiting_on: optText(r.waiting_on, 60),
    requested_on: dateOrNull(r.requested_on),
    expected_reply_on: dateOrNull(r.expected_reply_on),
    next_check_on: dateOrNull(r.next_check_on),
    // 상태와 맞지 않는 시각은 앱 규칙대로 맞춘다(완료가 아니면 완료 시각 없음 등)
    waiting_since: status === 'waiting' ? (tsOrNull(r.waiting_since) ?? b.updated_at) : status === 'done' ? tsOrNull(r.waiting_since) : null,
    completed_at: status === 'done' ? (tsOrNull(r.completed_at) ?? b.updated_at) : null,
    spawned_task_id: typeof r.spawned_task_id === 'string' ? r.spawned_task_id : null,
    source_note_id: typeof r.source_note_id === 'string' ? r.source_note_id : null,
    visibility: 'private',
  };
}

function toEvent(r: Raw, now: string, biz: Set<string>): CalEvent | null {
  const b = baseOf(r, now);
  const title = text(r.title, LIMITS.title);
  const date = dateOrNull(r.date);
  if (!b || !title || !date) return null;
  let start = timeOrNull(r.start_time);
  let end = timeOrNull(r.end_time);
  const all_day = bool(r.all_day, !start);
  if (all_day) start = end = null;
  if (!start || (end && end < start)) end = null;
  let reminder = typeof r.reminder_minutes === 'number' && REMINDERS.includes(r.reminder_minutes) ? r.reminder_minutes : null;
  if (all_day && reminder !== null && reminder < 1440) reminder = null;
  return {
    ...b,
    ...owner(r, biz),
    title,
    date,
    all_day,
    start_time: start,
    end_time: end,
    location: optText(r.location, 200),
    memo: optText(r.memo, LIMITS.memo),
    recurrence: recurrence(r.recurrence),
    reminder_minutes: reminder,
    visibility: 'private',
  };
}

function toNote(r: Raw, now: string, biz: Set<string>): Note | null {
  const b = baseOf(r, now);
  const body = text(r.body, LIMITS.note);
  if (!b || !body) return null;
  return {
    ...b,
    ...owner(r, biz),
    body,
    pinned: bool(r.pinned, false),
    converted_task_id: typeof r.converted_task_id === 'string' ? r.converted_task_id : null,
    visibility: 'private',
  };
}

/** 한 표를 변환: 잘못된 항목·같은 id 중복은 빼고 뺀 개수를 센다 */
function convert<T extends { id: string }>(raw: unknown[], fn: (r: Raw) => T | null): { rows: T[]; skipped: number } {
  const rows: T[] = [];
  const seen = new Set<string>();
  let skipped = 0;
  for (const item of raw) {
    const row = isObj(item) ? fn(item) : null;
    if (!row || seen.has(row.id)) {
      skipped++;
      continue;
    }
    seen.add(row.id);
    rows.push(row);
  }
  return { rows, skipped };
}

/* ───────────── 읽기 ───────────── */

export function parseBackup(textIn: string, opts: { now?: Date } = {}): ParseResult {
  if (textIn.length > BACKUP_MAX_BYTES) return { ok: false, error: '파일이 너무 커요. 5MB 이하 백업 파일만 가져올 수 있어요.' };
  let data: unknown;
  try {
    data = JSON.parse(textIn.replace(/^﻿/, ''));
  } catch {
    return { ok: false, error: NOT_BACKUP };
  }
  if (!isObj(data) || data.app !== BACKUP_APP) return { ok: false, error: NOT_BACKUP };
  if (data.format !== undefined && !(typeof data.format === 'number' && Number.isInteger(data.format) && data.format >= 1)) {
    return { ok: false, error: NOT_BACKUP };
  }
  if (typeof data.format === 'number' && data.format > BACKUP_FORMAT) {
    return { ok: false, error: '더 새 버전의 DASOM OS에서 만든 백업이라 가져올 수 없어요.' };
  }
  for (const t of TABLES) {
    const v = data[t];
    if (v !== undefined && !Array.isArray(v)) return { ok: false, error: NOT_BACKUP };
    if (Array.isArray(v) && v.length > BACKUP_MAX_ROWS) return { ok: false, error: `항목이 너무 많아 가져올 수 없어요. (한 종류당 ${BACKUP_MAX_ROWS}개까지)` };
  }
  const arr = (t: TableName) => (Array.isArray(data[t]) ? (data[t] as unknown[]) : []);
  const now = (opts.now ?? new Date()).toISOString();

  const businesses = convert(arr('businesses'), (r) => toBusiness(r, now));
  const biz = new Set(businesses.rows.map((b) => b.id));
  const milestones = convert(arr('milestones'), (r) => toMilestone(r, now, biz));
  const contacts = convert(arr('contacts'), (r) => toContact(r, now, biz));
  const links = convert(arr('links'), (r) => toLink(r, now, biz));
  // 없는 사업체를 가리키던 항목 표시(받아들인 항목만)
  const lostOwner = new WeakSet<object>();
  const mark = <R extends object>(r: Raw, row: R | null): R | null => {
    if (row && typeof r.business_id === 'string' && r.business_id && !biz.has(r.business_id)) lostOwner.add(row);
    return row;
  };
  const tasks = convert(arr('tasks'), (r) => mark(r, toTask(r, now, biz)));
  const events = convert(arr('events'), (r) => mark(r, toEvent(r, now, biz)));
  const notes = convert(arr('notes'), (r) => mark(r, toNote(r, now, biz)));
  const orphaned = new Set<string>([...tasks.rows, ...events.rows, ...notes.rows].filter((r) => lostOwner.has(r)).map((r) => r.id));

  // 다른 항목을 가리키는 칸은 가져온 항목 안에 있을 때만 유지
  const taskIds = new Set(tasks.rows.map((t) => t.id));
  const noteIds = new Set(notes.rows.map((n) => n.id));
  for (const t of tasks.rows) {
    if (t.spawned_task_id && !taskIds.has(t.spawned_task_id)) t.spawned_task_id = null;
    if (t.source_note_id && !noteIds.has(t.source_note_id)) t.source_note_id = null;
  }
  for (const n of notes.rows) if (n.converted_task_id && !taskIds.has(n.converted_task_id)) n.converted_task_id = null;

  const tables: BackupTables = {
    businesses: businesses.rows,
    milestones: milestones.rows,
    contacts: contacts.rows,
    links: links.rows,
    tasks: tasks.rows,
    events: events.rows,
    notes: notes.rows,
  };
  const counts = Object.fromEntries(TABLES.map((t) => [t, (tables[t] as { deleted_at: string | null }[]).filter((r) => !r.deleted_at).length])) as Record<
    TableName,
    number
  >;
  const total = TABLES.reduce((n, t) => n + tables[t].length, 0);
  if (total === 0) return { ok: false, error: '가져올 기록이 없는 백업 파일이에요.' };

  const skipped = [businesses, milestones, contacts, links, tasks, events, notes].reduce((n, x) => n + x.skipped, 0);
  const profile = isObj(data.profile) ? data.profile : {};
  return {
    ok: true,
    backup: {
      tables,
      displayName: text(profile.display_name, 30) || null,
      counts,
      skipped,
      exportedAt: tsOrNull(data.exported_at),
      sourceMode: data.mode === 'demo' || data.mode === 'live' ? data.mode : null,
      sourceExperience: data.experience === 'basic' || data.experience === 'sample' ? data.experience : null,
      orphaned,
    },
  };
}
