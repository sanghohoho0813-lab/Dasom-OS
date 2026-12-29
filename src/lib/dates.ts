/**
 * 날짜 유틸 — 모든 '오늘/이번 주' 판단은 한국 시간(Asia/Seoul) 기준.
 * 달력 날짜는 'YYYY-MM-DD' 문자열로 다루고, 계산은 UTC 자정 기준 Date로 수행한다.
 */
import type { ISODate, Recurrence } from './types';

export const TZ = 'Asia/Seoul';
export const WEEKDAYS_KO = ['일', '월', '화', '수', '목', '금', '토'];

const partsFmt = new Intl.DateTimeFormat('en-CA', {
  timeZone: TZ,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
});

export interface KstParts {
  y: number;
  m: number;
  d: number;
  hh: number;
  mm: number;
  ss: number;
  weekday: number;
}

export function kstParts(date: Date = new Date()): KstParts {
  const p: Record<string, string> = {};
  for (const part of partsFmt.formatToParts(date)) p[part.type] = part.value;
  const y = Number(p.year);
  const m = Number(p.month);
  const d = Number(p.day);
  let hh = Number(p.hour);
  if (hh === 24) hh = 0; // 일부 엔진의 24시 표기 방지
  return {
    y,
    m,
    d,
    hh,
    mm: Number(p.minute),
    ss: Number(p.second),
    weekday: new Date(Date.UTC(y, m - 1, d)).getUTCDay(),
  };
}

const pad = (n: number) => String(n).padStart(2, '0');

export function toISODate(y: number, m: number, d: number): ISODate {
  return `${y}-${pad(m)}-${pad(d)}`;
}

export function todayKst(now: Date = new Date()): ISODate {
  const p = kstParts(now);
  return toISODate(p.y, p.m, p.d);
}

/** 현재 한국 시각 'HH:mm' */
export function nowTimeKst(now: Date = new Date()): string {
  const p = kstParts(now);
  return `${pad(p.hh)}:${pad(p.mm)}`;
}

/** 상단 시계 표기: 2026.12.10 (목) 12:40:08 */
export function formatClock(now: Date = new Date()): { date: string; time: string } {
  const p = kstParts(now);
  return {
    date: `${p.y}.${pad(p.m)}.${pad(p.d)} (${WEEKDAYS_KO[p.weekday]})`,
    time: `${pad(p.hh)}:${pad(p.mm)}:${pad(p.ss)}`,
  };
}

export function parseISODate(iso: ISODate): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

export function fromUTCDate(dt: Date): ISODate {
  return toISODate(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
}

export function isValidISODate(v: unknown): v is ISODate {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const dt = parseISODate(v);
  return fromUTCDate(dt) === v;
}

export function addDays(iso: ISODate, n: number): ISODate {
  const dt = parseISODate(iso);
  dt.setUTCDate(dt.getUTCDate() + n);
  return fromUTCDate(dt);
}

/** b - a (일) */
export function diffDays(a: ISODate, b: ISODate): number {
  return Math.round((parseISODate(b).getTime() - parseISODate(a).getTime()) / 86400000);
}

export function weekdayOf(iso: ISODate): number {
  return parseISODate(iso).getUTCDay();
}

/** 월요일 시작 주의 첫날 */
export function startOfWeek(iso: ISODate): ISODate {
  const wd = weekdayOf(iso); // 0=일
  const offset = wd === 0 ? -6 : 1 - wd;
  return addDays(iso, offset);
}

export function endOfWeek(iso: ISODate): ISODate {
  return addDays(startOfWeek(iso), 6);
}

export function daysInMonth(y: number, m: number): number {
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

export function addMonths(iso: ISODate, n: number, anchorDay?: number): ISODate {
  const [y, m, d] = iso.split('-').map(Number);
  const total = y * 12 + (m - 1) + n;
  const ny = Math.floor(total / 12);
  const nm = (total % 12) + 1;
  const day = Math.min(anchorDay ?? d, daysInMonth(ny, nm));
  return toISODate(ny, nm, day);
}

/** 월간 달력(월요일 시작) — 6주 고정 대신 필요한 주만 */
export function monthMatrix(y: number, m: number): ISODate[][] {
  const first = toISODate(y, m, 1);
  const last = toISODate(y, m, daysInMonth(y, m));
  let cur = startOfWeek(first);
  const end = endOfWeek(last);
  const weeks: ISODate[][] = [];
  while (cur <= end) {
    const week: ISODate[] = [];
    for (let i = 0; i < 7; i++) week.push(addDays(cur, i));
    weeks.push(week);
    cur = addDays(cur, 7);
  }
  return weeks;
}

export function monthOf(iso: ISODate): { y: number; m: number } {
  const [y, m] = iso.split('-').map(Number);
  return { y, m };
}

/** 12월 10일 (목) */
export function formatKDate(iso: ISODate, withYear = false): string {
  const [y, m, d] = iso.split('-').map(Number);
  const wd = WEEKDAYS_KO[weekdayOf(iso)];
  return `${withYear ? `${y}년 ` : ''}${m}월 ${d}일 (${wd})`;
}

/** 12.12 (토) / 석 달 넘게 떨어진 다른 해: 2027.05.05 */
export function formatShortDate(iso: ISODate, today: ISODate): string {
  const [y, m, d] = iso.split('-').map(Number);
  const ty = Number(today.slice(0, 4));
  // 연말·연초의 가까운 날은 연도보다 요일이 도움이 된다(12월 30일에 본 1월 1일 → 1.1 (금))
  if (y !== ty && Math.abs(diffDays(today, iso)) > 90) return `${y}.${pad(m)}.${pad(d)}`;
  return `${m}.${d} (${WEEKDAYS_KO[weekdayOf(iso)]})`;
}

export type DueTone = 'overdue' | 'today' | 'soon' | 'later' | 'none';

export function dueInfo(due: ISODate | null, today: ISODate): { label: string; tone: DueTone } {
  if (!due) return { label: '', tone: 'none' };
  const diff = diffDays(today, due);
  if (diff < 0) return { label: diff === -1 ? '어제 마감' : `${-diff}일 지남`, tone: 'overdue' };
  if (diff === 0) return { label: '오늘', tone: 'today' };
  if (diff === 1) return { label: '내일', tone: 'soon' };
  if (diff <= 6) return { label: formatShortDate(due, today), tone: 'soon' };
  return { label: formatShortDate(due, today), tone: 'later' };
}

export function relativeTime(iso: string, now: Date = new Date()): string {
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return '';
  const sec = Math.round((now.getTime() - t) / 1000);
  if (sec < 60) return '방금';
  if (sec < 3600) return `${Math.floor(sec / 60)}분 전`;
  const today = todayKst(now);
  const day = todayKst(new Date(t));
  const dd = diffDays(day, today);
  if (dd === 0) return `${Math.floor(sec / 3600)}시간 전`;
  if (dd === 1) return '어제';
  if (dd < 7) return `${dd}일 전`;
  return formatShortDate(day, today);
}

/* ───────────── 반복 규칙 ───────────── */

export function normalizeRecurrence(r: Recurrence | null | undefined): Recurrence | null {
  if (!r) return null;
  const interval = Math.max(1, Math.min(99, Math.floor(Number(r.interval) || 1)));
  const freq = (['daily', 'weekly', 'monthly', 'yearly'] as const).includes(r.freq) ? r.freq : 'weekly';
  const weekdays =
    freq === 'weekly' && Array.isArray(r.weekdays)
      ? Array.from(new Set(r.weekdays.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))).sort()
      : undefined;
  const day =
    (freq === 'monthly' || freq === 'yearly') && Number.isInteger(r.day) && r.day! >= 1 && r.day! <= 31 ? r.day : undefined;
  return { freq, interval, ...(weekdays && weekdays.length ? { weekdays } : {}), ...(day ? { day } : {}) };
}

/** 월/연 반복에 기준 일자를 고정해 둔다(다음 회차가 짧은 달에 밀려도 원래 일자 유지) */
export function anchorRecurrence(r: Recurrence | null | undefined, due: ISODate | null): Recurrence | null {
  const n = normalizeRecurrence(r);
  if (!n || !due || n.day || (n.freq !== 'monthly' && n.freq !== 'yearly')) return n;
  return { ...n, day: Number(due.slice(8, 10)) };
}

/** 마감일을 옮기면 기준 일자도 옮긴 날로 다시 정한다. 화면의 '매월 N일'과 실제 다음 회차가 늘 같게 */
export function moveRecurrence(r: Recurrence | null, due: ISODate | null): Recurrence | null {
  return r?.day && due ? anchorRecurrence({ ...r, day: undefined }, due) : r;
}

/**
 * from 이후(초과) 첫 반복 날짜.
 * anchor: 반복 기준일(최초 날짜). monthly/yearly의 일자, weekly 간격 계산 기준.
 */
export function nextOccurrence(rule: Recurrence, from: ISODate, anchor: ISODate = from): ISODate {
  const r = normalizeRecurrence(rule)!;
  if (from < anchor) return anchor;
  if (r.freq === 'daily') {
    const passed = Math.max(0, diffDays(anchor, from));
    const steps = Math.floor(passed / r.interval) + 1;
    const next = addDays(anchor, steps * r.interval);
    return next > from ? next : addDays(next, r.interval);
  }
  if (r.freq === 'weekly') {
    const days = r.weekdays && r.weekdays.length ? r.weekdays : [weekdayOf(anchor)];
    const anchorWeek = startOfWeek(anchor);
    for (let i = 1; i <= 7 * r.interval * 2 + 7; i++) {
      const cand = addDays(from, i);
      if (!days.includes(weekdayOf(cand))) continue;
      const weeks = Math.round(diffDays(anchorWeek, startOfWeek(cand)) / 7);
      if (weeks >= 0 && weeks % r.interval === 0) return cand;
    }
    return addDays(from, 7 * r.interval);
  }
  if (r.freq === 'monthly') {
    const anchorDay = r.day ?? Number(anchor.slice(8, 10));
    const passedMonths = (() => {
      const a = monthOf(anchor);
      const f = monthOf(from);
      return (f.y - a.y) * 12 + (f.m - a.m);
    })();
    let k = Math.max(0, Math.floor(passedMonths / r.interval));
    for (let guard = 0; guard < 400; guard++, k++) {
      const cand = addMonths(anchor, k * r.interval, anchorDay);
      if (cand > from) return cand;
    }
    return addMonths(from, r.interval, anchorDay);
  }
  // yearly
  const [ay, am, anchorD] = anchor.split('-').map(Number);
  const ad = r.day ?? anchorD;
  const fy = Number(from.slice(0, 4));
  for (let y = Math.max(ay, fy - 1); y <= fy + 2 + r.interval * 2; y++) {
    if ((y - ay) % r.interval !== 0) continue;
    const cand = toISODate(y, am, Math.min(ad, daysInMonth(y, am)));
    if (cand > from) return cand;
  }
  return toISODate(fy + r.interval, am, Math.min(ad, daysInMonth(fy + r.interval, am)));
}

/** 기준일(anchor)부터 시작하는 반복의 [start, end] 구간 발생일 목록 */
export function occurrencesBetween(rule: Recurrence | null, anchor: ISODate, start: ISODate, end: ISODate): ISODate[] {
  if (!rule) return anchor >= start && anchor <= end ? [anchor] : [];
  const out: ISODate[] = [];
  if (anchor > end) return out;
  let cur = anchor;
  if (cur < start) {
    // 시작 직전으로 빠르게 이동
    cur = nextOccurrence(rule, addDays(start, -1), anchor);
  }
  // 주말에 만든 '평일' 일정은 만든 날이 아니라 다음 평일부터
  const fits = (d: ISODate) => rule.freq !== 'weekly' || !rule.weekdays?.length || rule.weekdays.includes(weekdayOf(d));
  let guard = 0;
  while (cur <= end && guard++ < 1000) {
    if (cur >= start && cur >= anchor && fits(cur)) out.push(cur);
    cur = nextOccurrence(rule, cur, anchor);
  }
  return out;
}

export function recurrenceLabel(rule: Recurrence | null, anchor?: ISODate | null): string {
  const r = normalizeRecurrence(rule);
  if (!r) return '반복 안 함';
  const every = (unit: string, base: string) => (r.interval === 1 ? base : `${r.interval}${unit}마다`);
  switch (r.freq) {
    case 'daily':
      return every('일', '매일');
    case 'weekly': {
      const days = r.weekdays?.length ? r.weekdays : anchor ? [weekdayOf(anchor)] : [];
      const names = days.map((d) => WEEKDAYS_KO[d]).join('·');
      return `${every('주', '매주')}${names ? ` ${names}` : ''}`;
    }
    case 'monthly':
      return `${every('개월', '매월')}${anchor ? ` ${r.day ?? Number(anchor.slice(8, 10))}일` : ''}`;
    case 'yearly':
      return `${every('년', '매년')}${anchor ? ` ${Number(anchor.slice(5, 7))}월 ${r.day ?? Number(anchor.slice(8, 10))}일` : ''}`;
  }
}
