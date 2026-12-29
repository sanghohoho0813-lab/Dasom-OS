/**
 * 순수 도메인 함수 (SSOT 계산 엔진)
 * 홈 KPI, 업무 목록, 캘린더, AI 분석이 모두 같은 함수를 사용한다.
 */
import {
  addDays,
  diffDays,
  endOfWeek,
  nextOccurrence,
  normalizeRecurrence,
  occurrencesBetween,
  todayKst,
} from './dates';
import type { Business, CalEvent, Id, ISODate, Milestone, PersonalScope, Recurrence, Task, TaskStatus } from './types';

export const WAITING_ALERT_DAYS = 7; // 회신 대기가 이 일수 이상이면 확인 필요
export const STALE_TASK_DAYS = 14; // 마감 없이 이 일수 이상 변화 없으면 점검 대상

export const STATUS_LABEL: Record<TaskStatus, string> = {
  todo: '할 일',
  doing: '진행 중',
  waiting: '회신 대기',
  done: '완료',
};

export const alive = <T extends { deleted_at: string | null }>(rows: T[]): T[] => rows.filter((r) => !r.deleted_at);

export const isOpen = (t: Task) => t.status !== 'done';

/* ───────────── 회신 대기 ───────────── */

export interface WaitingInfo {
  days: number | null; // 대기 일수 (요청일 또는 대기 전환 시점 기준)
  needsCheck: boolean;
  reason: string | null;
}

export function waitingInfo(t: Task, today: ISODate): WaitingInfo {
  if (t.status !== 'waiting') return { days: null, needsCheck: false, reason: null };
  const since = t.requested_on ?? (t.waiting_since ? todayKst(new Date(t.waiting_since)) : null);
  const days = since ? Math.max(0, diffDays(since, today)) : null;
  if (t.next_check_on && t.next_check_on <= today) {
    return {
      days,
      needsCheck: true,
      reason: t.next_check_on === today ? '오늘 확인 예정' : `확인 예정일 ${diffDays(t.next_check_on, today)}일 지남`,
    };
  }
  if (t.expected_reply_on && t.expected_reply_on < today) {
    return { days, needsCheck: true, reason: `회신 예정일 ${diffDays(t.expected_reply_on, today)}일 지남` };
  }
  if (!t.next_check_on && !t.expected_reply_on && days !== null && days >= WAITING_ALERT_DAYS) {
    return { days, needsCheck: true, reason: `${days}일째 회신 대기` };
  }
  // 회신을 기다리는 사이 업무의 마감이 지났으면, 정해 둔 확인일이 아직이어도 알린다
  if (t.due_on && t.due_on < today) return { days, needsCheck: true, reason: `마감 ${diffDays(t.due_on, today)}일 지남` };
  return { days, needsCheck: false, reason: null };
}

/* ───────────── 우선순위 점수 ───────────── */

export interface ScoredTask {
  task: Task;
  score: number;
  reasons: string[];
}

export function scoreTask(t: Task, today: ISODate): ScoredTask | null {
  if (!isOpen(t) || t.deleted_at) return null;
  let score = 0;
  const reasons: string[] = [];

  if (t.status === 'waiting') {
    const w = waitingInfo(t, today);
    if (!w.needsCheck) return null; // 다른 사람 차례인 업무는 우선 업무에서 제외
    score += 45;
    reasons.push(`회신 확인 필요 · ${w.reason}`);
  }

  if (t.due_on) {
    const diff = diffDays(today, t.due_on);
    if (diff < 0) {
      score += 120 + Math.min(-diff, 30) * 2; // 지난 마감은 오늘 마감(중요 포함 최대 105)보다 항상 앞
      const late = `마감 ${-diff}일 지남`;
      if (!reasons.some((r) => r.endsWith(late))) reasons.push(late);
    } else if (diff === 0) {
      score += 70;
      reasons.push(t.due_time ? `오늘 ${t.due_time} 마감` : '오늘 마감');
    } else if (diff === 1) {
      score += 40;
      reasons.push('내일 마감');
    } else {
      score += diff <= 3 ? 25 : diff <= 7 ? 10 : 0;
      reasons.push(`마감 ${diff}일 남음`);
    }
  }

  if (t.priority === 'high') {
    score += 35;
    reasons.push('중요 표시');
  } else if (t.priority === 'low') {
    score -= 10;
  }

  if (t.status === 'doing') {
    score += 12;
    reasons.push('진행 중인 업무');
  }

  if (!t.due_on && t.status !== 'waiting') {
    const age = diffDays(todayKst(new Date(t.created_at)), today);
    if (age >= STALE_TASK_DAYS) {
      score += 5;
      reasons.push(`마감 없이 ${age}일 경과`);
    }
  }

  return { task: t, score, reasons };
}

/** 반복 업무가 '이번 회차는 끝났고 다음 차례를 기다리는' 것으로 보는 남은 날수. 한 주기가 (거의) 통째로 남았거나 7일보다 멀 때 */
function restDays(r: Recurrence): number {
  if (r.freq === 'daily') return Math.min(8, r.interval);
  if (r.freq === 'weekly') return (r.weekdays?.length ?? 1) > 1 ? 1 : 4; // 며칠 늦게 끝낸 주간 업무도 포함
  return 8;
}

/**
 * 지금 손댈 차례인지: 0 = 그렇다, 1 = 마감이 7일보다 먼 업무(점수가 같으면 날짜 없는 업무 다음), 2 = 방금 끝낸 반복 업무의 다음 회차(맨 뒤).
 * 이 구분이 없으면 이번 달 것을 끝내자마자 같은 제목의 다음 달 것이 맨 앞에 와서, 완료가 안 된 것처럼 보인다(D67).
 */
export function turnOf(t: Task, today: ISODate): 0 | 1 | 2 {
  if (!t.due_on) return 0;
  const left = diffDays(today, t.due_on);
  if (t.recurrence && t.status === 'todo' && left >= restDays(t.recurrence)) return 2;
  return left > 7 ? 1 : 0;
}

export function rankTasks(tasks: Task[], today: ISODate): ScoredTask[] {
  const far = (s: ScoredTask) => turnOf(s.task, today);
  return tasks
    .map((t) => scoreTask(t, today))
    .filter((s): s is ScoredTask => !!s)
    .sort(
      (a, b) =>
        Number(far(a) === 2) - Number(far(b) === 2) ||
        b.score - a.score ||
        far(a) - far(b) ||
        (a.task.due_on ?? '9999').localeCompare(b.task.due_on ?? '9999') ||
        a.task.created_at.localeCompare(b.task.created_at),
    );
}

/** 홈 '오늘의 우선 업무' — 점수가 있는(=의미 있는 근거가 있는) 업무 최대 n건 */
export function topPriorities(tasks: Task[], today: ISODate, n = 3): ScoredTask[] {
  return rankTasks(tasks, today)
    .filter((s) => s.score > 0)
    .slice(0, n);
}

/* ───────────── 홈 KPI ───────────── */

export function todayTasks(tasks: Task[], today: ISODate): Task[] {
  return alive(tasks).filter(
    (t) => (t.status === 'todo' || t.status === 'doing') && !!t.due_on && t.due_on <= today,
  );
}

export function overdueTasks(tasks: Task[], today: ISODate): Task[] {
  return alive(tasks).filter((t) => isOpen(t) && t.status !== 'waiting' && !!t.due_on && t.due_on < today);
}

export function waitingTasks(tasks: Task[]): Task[] {
  return alive(tasks).filter((t) => t.status === 'waiting');
}

export function waitingNeedingCheck(tasks: Task[], today: ISODate): { task: Task; info: WaitingInfo }[] {
  return waitingTasks(tasks)
    .map((task) => ({ task, info: waitingInfo(task, today) }))
    .filter((x) => x.info.needsCheck);
}

/* ───────────── 일정 전개 ───────────── */

export interface EventOccurrence {
  event: CalEvent;
  date: ISODate;
}

/** 일정마다 가장 가까운 한 번만. 매일·매주 반복 일정이 짧은 목록을 채워 다른 일정을 밀어내지 않게(7차) */
export function firstOfEach(list: EventOccurrence[]): EventOccurrence[] {
  const seen = new Set<string>();
  return list.filter((o) => !seen.has(o.event.id) && !!seen.add(o.event.id));
}

export function expandEvents(events: CalEvent[], start: ISODate, end: ISODate): EventOccurrence[] {
  const out: EventOccurrence[] = [];
  for (const ev of alive(events)) {
    for (const date of occurrencesBetween(normalizeRecurrence(ev.recurrence), ev.date, start, end)) {
      out.push({ event: ev, date });
    }
  }
  return out.sort(
    (a, b) =>
      a.date.localeCompare(b.date) ||
      Number(b.event.all_day) - Number(a.event.all_day) ||
      (a.event.start_time ?? '').localeCompare(b.event.start_time ?? '') ||
      a.event.title.localeCompare(b.event.title),
  );
}

/** 이번 주(월~일) 중 오늘 이후 남은 일정 */
export function remainingWeekEvents(events: CalEvent[], today: ISODate): EventOccurrence[] {
  return expandEvents(events, today, endOfWeek(today));
}

/* ───────────── 업무 목록 그룹 ───────────── */

export type TaskGroupKey = 'overdue' | 'today' | 'tomorrow' | 'week' | 'later' | 'nodate';
export const TASK_GROUP_LABEL: Record<TaskGroupKey, string> = {
  overdue: '마감 지남',
  today: '오늘',
  tomorrow: '내일',
  week: '이번 주',
  later: '이후',
  nodate: '날짜 없음',
};

export function groupOpenTasks(tasks: Task[], today: ISODate): { key: TaskGroupKey; tasks: Task[] }[] {
  const groups: Record<TaskGroupKey, Task[]> = { overdue: [], today: [], tomorrow: [], week: [], later: [], nodate: [] };
  const weekEnd = endOfWeek(today);
  for (const t of tasks) {
    if (!t.due_on) groups.nodate.push(t);
    else if (t.due_on < today) groups.overdue.push(t);
    else if (t.due_on === today) groups.today.push(t);
    else if (t.due_on === addDays(today, 1)) groups.tomorrow.push(t);
    else if (t.due_on <= weekEnd) groups.week.push(t);
    else groups.later.push(t);
  }
  const prio = (t: Task) => (t.priority === 'high' ? 0 : t.priority === 'normal' ? 1 : 2);
  const sort = (arr: Task[]) =>
    arr.sort(
      (a, b) =>
        (a.due_on ?? '').localeCompare(b.due_on ?? '') ||
        (a.due_time ?? '99').localeCompare(b.due_time ?? '99') ||
        prio(a) - prio(b) ||
        b.created_at.localeCompare(a.created_at),
    );
  return (Object.keys(groups) as TaskGroupKey[])
    .filter((k) => groups[k].length)
    .map((key) => ({ key, tasks: sort(groups[key]) }));
}

/* ───────────── 반복 업무 ───────────── */

/** 반복 업무를 완료했을 때 생성할 다음 회차의 마감일 */
export function nextRecurringDue(t: Task, today: ISODate): ISODate | null {
  const rule = normalizeRecurrence(t.recurrence);
  if (!rule) return null;
  const anchor = t.due_on ?? today;
  const from = t.due_on && t.due_on > addDays(today, -1) ? t.due_on : addDays(today, -1);
  let next = nextOccurrence(rule, from < anchor ? anchor : from, anchor);
  if (t.due_on && next <= t.due_on) next = nextOccurrence(rule, t.due_on, anchor);
  return next;
}

/* ───────────── 사업체 ───────────── */

export const BUSINESS_STATUS_LABEL: Record<Business['status'], string> = {
  operating: '운영 중',
  preparing: '설립 준비',
  inactive: '보관됨',
};

export const MILESTONE_STATUS_LABEL: Record<Milestone['status'], string> = {
  todo: '대기',
  doing: '진행 중',
  done: '완료',
};

/** 신설법인 기본 진행 단계 (요청서 §9: 핵심 4단계만) */
export const NEW_CORP_STEPS = ['설립 준비', '법인 등기', '사업자등록', '운영 준비'];

/**
 * 온라인 법인설립시스템 (중소벤처기업부·창업진흥원 운영 '스타트비즈')
 * 2026-12-10 웹 검색으로 주소 확인(법제처 찾기쉬운 생활법령·정책브리핑 등 다수 출처).
 * 개발 환경 네트워크 제한으로 직접 접속 확인은 NOT RUN. 링크는 사업체 화면에서 수정 가능.
 */
export const STARTBIZ_URL = 'https://www.startbiz.go.kr';

export function businessProgress(milestones: Milestone[]): {
  done: number;
  total: number;
  pct: number;
  current: Milestone | null;
} {
  const ms = alive(milestones).sort((a, b) => a.sort_order - b.sort_order);
  const done = ms.filter((m) => m.status === 'done').length;
  const current = ms.find((m) => m.status === 'doing') ?? ms.find((m) => m.status !== 'done') ?? null;
  return { done, total: ms.length, pct: ms.length ? Math.round((done / ms.length) * 100) : 0, current };
}

/* ───────────── 구분 필터 (업무·일정·메모 공통, 주소 ?biz=) ───────────── */

/**
 * all = 전체, self = 개인·공통(사업체 없는 기록 모두), personal·common = 각각만, 그 밖의 값 = 사업체 id.
 * 개인·공통을 함께 보는 것은 보기 방식일 뿐 기록의 분류(scope)는 바꾸지 않는다(D43).
 */
export type OwnerFilter = 'all' | 'self' | 'personal' | 'common' | Id;

export function readOwnerFilter(v: string | null | undefined): OwnerFilter {
  if (!v) return 'all';
  if (v === 'self' || v === 'personal' || v === 'common') return v;
  return /^[A-Za-z0-9_-]{1,64}$/.test(v) && v !== 'all' ? v : 'all';
}

export function matchesOwner(row: { business_id: Id | null; scope?: PersonalScope | null }, f: OwnerFilter): boolean {
  if (f === 'all') return true;
  if (f === 'self') return !row.business_id;
  if (f === 'personal' || f === 'common') return !row.business_id && (row.scope ?? 'personal') === f;
  return row.business_id === f;
}

/** 필터를 켠 채 새로 만들 때 기본으로 고를 구분(개인·공통·전체는 개인이 기본) */
export function ownerPresetFor(f: OwnerFilter): { business_id?: Id; scope?: PersonalScope } {
  if (f === 'all' || f === 'self') return {};
  if (f === 'personal' || f === 'common') return { scope: f };
  return { business_id: f };
}

/**
 * 신설법인이 아직 정식 법인명이 아닌 이름(예: 'AX 신설법인', '○○(가칭)')을 쓰는지.
 * 화면에서 이름 아래 '법인명 미정'을 작게 보여 주는 데만 쓴다. 이름을 바꾸면 자동으로 사라진다(D42).
 */
export function isCorpNamePending(b: Pick<Business, 'kind' | 'name'>): boolean {
  return b.kind === 'new_corp' && /(신설\s*법인|가칭\)?|미정)\s*$/.test(b.name.trim());
}

export function sortBusinesses(list: Business[]): Business[] {
  return [...list].sort((a, b) => a.sort_order - b.sort_order || a.created_at.localeCompare(b.created_at));
}

export function nextTaskOf(tasks: Task[], businessId: string, today: ISODate): Task | null {
  const own = alive(tasks).filter((t) => t.business_id === businessId);
  const ranked = rankTasks(own, today);
  if (ranked[0]) return ranked[0].task;
  // 점수 대상이 없으면 열린 업무 중 가장 가까운 것
  const open = own.filter((t) => isOpen(t)).sort((a, b) => (a.due_on ?? '9999').localeCompare(b.due_on ?? '9999'));
  return open[0] ?? null;
}

/* ───────────── 입력 검증 ───────────── */

export const LIMITS = { title: 200, memo: 5000, name: 60, note: 10000, url: 2000 } as const;

export function cleanText(v: unknown, max: number): string {
  return String(v ?? '')
    .replace(/\r\n/g, '\n')
    .trim()
    .slice(0, max);
}

/** http(s) 링크만 허용 (javascript: 등 차단) */
export function safeUrl(v: unknown): string | null {
  const raw = String(v ?? '').trim();
  if (!raw) return null;
  // '주소 설명'처럼 붙여 넣으면 엉뚱한 주소로 저장된다
  if (/^([a-z][a-z0-9+.-]*:\/*)?[^/?#]*\s/i.test(raw)) return null;
  const withProto = /^[a-z][a-z0-9+.-]*:/i.test(raw) ? raw : `https://${raw}`;
  try {
    const u = new URL(withProto);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
    // 주소에 아이디·비밀번호를 넣어 저장하지 않는다(민감정보 저장 금지)
    if (u.username || u.password) return null;
    if (!u.hostname.includes('.') && u.hostname !== 'localhost') return null;
    return u.toString().slice(0, LIMITS.url);
  } catch {
    return null;
  }
}

/** 전화 걸 번호: 적힌 것 중 첫 번째 번호만. 내선·두 번째 번호까지 이어 붙이면 엉뚱한 곳으로 걸린다 */
export function dialNumber(phone: string): string {
  // 붙여 넣은 번호의 여러 가지 줄표·가운뎃점·전각 숫자
  const s = phone.normalize('NFKC').replace(/[\u2010-\u2015\u2212\u30FB\u00B7]/g, '-').trim();
  const digits = (v: string) => v.replace(/[^0-9+]/g, '');
  if (/^[\d/-]+$/.test(s) && /^0\d{8,10}$/.test(digits(s))) return digits(s); // 010/1234/5678
  const parts = (s.match(/\+?\d[\d\s().-]*/g) ?? []).map(digits);
  return parts.find((p) => p.length >= 7) ?? parts[0] ?? '';
}

const MORE_IN_NOTE = '\n…(전체 내용은 원래 메모에 있어요)';

/** 메모 첫 줄 → 업무 제목 */
export function noteToTaskTitle(body: string): { title: string; memo: string | null } {
  const lines = body.split('\n').map((l) => l.trim());
  const firstIdx = lines.findIndex((l) => l.length > 0);
  if (firstIdx < 0) return { title: '', memo: null };
  const first = lines[firstIdx];
  const title = first.length > 80 ? `${first.slice(0, 79)}…` : first;
  const rest = lines.slice(firstIdx + 1).join('\n').trim();
  const full = first.length > 80 ? body.trim() : rest || null;
  // 메모는 업무의 메모 칸보다 길 수 있다. 원래 메모에 모두 남아 있으므로 잘라 옮기고 그렇다고 적는다
  const memo = full && full.length > LIMITS.memo ? full.slice(0, LIMITS.memo - MORE_IN_NOTE.length) + MORE_IN_NOTE : full;
  return { title, memo };
}

/* ───────────── 로그인 후 이동 경로 ───────────── */

/** 로그인 후 돌아갈 경로: 같은 사이트의 앱 경로만 허용(외부 이동·제어문자·역슬래시 차단) */
export function safeNextPath(next: string | null | undefined): string {
  if (!next || typeof next !== 'string' || next.length > 512) return '/';
  if (!next.startsWith('/') || next.startsWith('//')) return '/';
  // 제어문자·공백·역슬래시는 브라우저가 다른 사이트 주소로 해석할 수 있다
  if (/[\u0000-\u0020\u007f\\]/.test(next)) return '/';
  try {
    const base = 'https://dasom.invalid';
    const u = new URL(next, base);
    if (u.origin !== base) return '/';
    const path = decodeURIComponent(u.pathname);
    if (path.startsWith('//') || /[\u0000-\u001f\u007f\\]/.test(path)) return '/';
    if (u.pathname === '/login' || u.pathname.startsWith('/login/')) return '/';
    return u.pathname + u.search + u.hash;
  } catch {
    return '/';
  }
}

/* ───────────── 편집 충돌 보호 ───────────── */

/** 저장할 때 서버·앱이 정리하는 차이(앞뒤 공백, 줄바꿈 표기, 빈 글자 ↔ 없음)는 같은 값으로 본다 */
function tidy(v: unknown): unknown {
  if (typeof v === 'string') return v.replace(/\r\n/g, '\n').trim() || null;
  if (v === null || typeof v !== 'object' || Array.isArray(v)) return v ?? null;
  return Object.fromEntries(Object.entries(v).filter(([, x]) => tidy(x) !== null));
}

function stable(raw: unknown): string {
  const v = tidy(raw);
  if (v === null || typeof v !== 'object') return JSON.stringify(v);
  if (Array.isArray(v)) return `[${v.map(stable).join(',')}]`;
  const o = v as Record<string, unknown>;
  return `{${Object.keys(o)
    .sort()
    .map((k) => `${JSON.stringify(k)}:${stable(o[k])}`)
    .join(',')}}`;
}

/** payload 중 원본과 실제로 다른 필드만 (편집기는 바꾼 칸만 저장한다) */
export function changedFields<T extends object>(original: T, payload: Partial<T>): Partial<T> {
  const out: Partial<T> = {};
  for (const k of Object.keys(payload) as (keyof T)[]) {
    if (stable(payload[k]) !== stable(original[k])) out[k] = payload[k];
  }
  return out;
}
