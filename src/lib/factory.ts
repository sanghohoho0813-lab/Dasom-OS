/** 행(row) 기본값 생성기 — DEMO 시드와 실제 등록이 같은 함수를 사용 */
import { normalizeRecurrence } from './dates';
import type {
  BizLink,
  Business,
  CalEvent,
  Contact,
  Id,
  Milestone,
  Note,
  Task,
} from './types';

export function newId(): Id {
  const c = globalThis.crypto as Crypto | undefined;
  if (c && typeof c.randomUUID === 'function') return c.randomUUID();
  // 비보안 컨텍스트(예: http LAN 주소) 대비 v4 UUID 생성
  const b = new Uint8Array(16);
  if (c && typeof c.getRandomValues === 'function') c.getRandomValues(b);
  else for (let i = 0; i < 16; i++) b[i] = Math.floor(Math.random() * 256);
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

const nowIso = () => new Date().toISOString();

const base = () => ({
  id: newId(),
  version: 1,
  created_at: nowIso(),
  updated_at: nowIso(),
  deleted_at: null as string | null,
});

export function makeTask(input: Partial<Task> & { title: string }): Task {
  const status = input.status ?? 'todo';
  return {
    ...base(),
    business_id: input.business_id ?? null,
    scope: input.business_id ? null : (input.scope ?? 'personal'),
    title: input.title,
    memo: input.memo ?? null,
    status,
    priority: input.priority ?? 'normal',
    due_on: input.due_on ?? null,
    due_time: input.due_time ?? null,
    recurrence: normalizeRecurrence(input.recurrence ?? null),
    waiting_on: input.waiting_on ?? null,
    requested_on: input.requested_on ?? null,
    expected_reply_on: input.expected_reply_on ?? null,
    next_check_on: input.next_check_on ?? null,
    waiting_since: status === 'waiting' ? (input.waiting_since ?? nowIso()) : null,
    completed_at: status === 'done' ? (input.completed_at ?? nowIso()) : null,
    spawned_task_id: null,
    source_note_id: input.source_note_id ?? null,
    visibility: 'private',
    ...(input.id ? { id: input.id } : {}),
    ...(input.created_at ? { created_at: input.created_at, updated_at: input.created_at } : {}),
  };
}

export function makeEvent(input: Partial<CalEvent> & { title: string; date: string }): CalEvent {
  const allDay = input.all_day ?? !input.start_time;
  return {
    ...base(),
    business_id: input.business_id ?? null,
    scope: input.business_id ? null : (input.scope ?? 'personal'),
    title: input.title,
    date: input.date,
    all_day: allDay,
    start_time: allDay ? null : (input.start_time ?? null),
    end_time: allDay ? null : (input.end_time ?? null),
    location: input.location ?? null,
    memo: input.memo ?? null,
    recurrence: normalizeRecurrence(input.recurrence ?? null),
    reminder_minutes: input.reminder_minutes ?? null,
    visibility: 'private',
  };
}

export function makeNote(input: Partial<Note> & { body: string }): Note {
  return {
    ...base(),
    business_id: input.business_id ?? null,
    scope: input.business_id ? null : (input.scope ?? 'personal'),
    body: input.body,
    pinned: input.pinned ?? false,
    converted_task_id: input.converted_task_id ?? null,
    visibility: 'private',
    ...(input.created_at ? { created_at: input.created_at, updated_at: input.created_at } : {}),
  };
}

export function makeBusiness(input: Partial<Business> & { name: string }): Business {
  return {
    ...base(),
    name: input.name,
    short_name: input.short_name ?? null,
    icon: input.icon ?? 'building',
    color: input.color ?? 'violet',
    status: input.status ?? 'operating',
    kind: input.kind ?? 'existing',
    sort_order: input.sort_order ?? 0,
    external_ax_url: input.external_ax_url ?? null,
    info: input.info ?? {},
    visibility: 'private',
  };
}

export function makeMilestone(input: Partial<Milestone> & { business_id: Id; title: string }): Milestone {
  return {
    ...base(),
    business_id: input.business_id,
    title: input.title,
    status: input.status ?? 'todo',
    sort_order: input.sort_order ?? 0,
    note: input.note ?? null,
    done_on: input.done_on ?? null,
  };
}

export function makeContact(input: Partial<Contact> & { business_id: Id; name: string }): Contact {
  return {
    ...base(),
    business_id: input.business_id,
    name: input.name,
    role: input.role ?? null,
    phone: input.phone ?? null,
    email: input.email ?? null,
    memo: input.memo ?? null,
  };
}

export function makeLink(input: Partial<BizLink> & { business_id: Id; title: string; url: string }): BizLink {
  return {
    ...base(),
    business_id: input.business_id,
    title: input.title,
    url: input.url,
    kind: input.kind ?? 'other',
    sort_order: input.sort_order ?? 0,
  };
}
