import { describe, expect, it } from 'vitest';
import {
  addDays,
  diffDays,
  dueInfo,
  endOfWeek,
  formatClock,
  formatShortDate,
  monthMatrix,
  moveRecurrence,
  nextOccurrence,
  occurrencesBetween,
  recurrenceLabel,
  startOfWeek,
  todayKst,
} from '@/lib/dates';

describe('KST 시계·날짜', () => {
  it('UTC 15:00 이후는 한국 날짜로 다음 날', () => {
    const d = new Date('2026-12-09T15:30:05Z'); // KST 12-10 00:30:05
    expect(todayKst(d)).toBe('2026-12-10');
    expect(formatClock(d)).toEqual({ date: '2026.12.10 (목)', time: '00:30:05' });
  });
  it('24시간 표기, 초 단위', () => {
    expect(formatClock(new Date('2026-12-10T14:05:09Z')).time).toBe('23:05:09');
  });
});

describe('주·달력 계산 (월요일 시작)', () => {
  it('startOfWeek/endOfWeek', () => {
    expect(startOfWeek('2026-12-10')).toBe('2026-12-07'); // 목 → 월
    expect(endOfWeek('2026-12-10')).toBe('2026-12-13'); // 일
    expect(startOfWeek('2026-12-13')).toBe('2026-12-07'); // 일요일은 그 주의 끝
  });
  it('monthMatrix 첫 칸은 월요일, 모든 주 7일', () => {
    const m = monthMatrix(2026, 12);
    expect(m[0][0]).toBe('2026-11-30');
    expect(m.every((w) => w.length === 7)).toBe(true);
    expect(m.flat()).toContain('2026-12-31');
  });
  it('diffDays / addDays 월·연 경계', () => {
    expect(diffDays('2026-12-30', '2027-01-02')).toBe(3);
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
  });
  it('가까운 날은 해가 바뀌어도 요일로, 멀리 떨어진 다른 해는 연도로', () => {
    expect(formatShortDate('2026-12-31', '2026-12-30')).toBe('12.31 (목)');
    expect(formatShortDate('2027-01-01', '2026-12-30')).toBe('1.1 (금)');
    expect(formatShortDate('2026-12-28', '2027-01-04')).toBe('12.28 (월)');
    expect(formatShortDate('2027-03-30', '2026-12-30')).toBe('3.30 (화)');
    expect(formatShortDate('2027-03-31', '2026-12-30')).toBe('2027.03.31');
    expect(formatShortDate('2025-12-30', '2026-12-30')).toBe('2025.12.30');
  });

  it('dueInfo 표기', () => {
    expect(dueInfo('2026-12-09', '2026-12-10')).toEqual({ label: '어제 마감', tone: 'overdue' });
    expect(dueInfo('2026-12-05', '2026-12-10').label).toBe('5일 지남');
    expect(dueInfo('2026-12-10', '2026-12-10').tone).toBe('today');
    expect(dueInfo('2026-12-11', '2026-12-10').label).toBe('내일');
  });
});

describe('반복 규칙', () => {
  it('매주(기준 요일)', () => {
    expect(nextOccurrence({ freq: 'weekly', interval: 1 }, '2026-12-10', '2026-12-03')).toBe('2026-12-17');
  });
  it('평일', () => {
    const r = { freq: 'weekly' as const, interval: 1, weekdays: [1, 2, 3, 4, 5] };
    expect(nextOccurrence(r, '2026-12-11', '2026-12-07')).toBe('2026-12-14'); // 금 → 월
  });
  it('2주마다', () => {
    expect(nextOccurrence({ freq: 'weekly', interval: 2 }, '2026-12-07', '2026-12-07')).toBe('2026-12-21');
  });
  it('매월 31일 → 짧은 달은 말일, 다음 달은 다시 31일', () => {
    const r = { freq: 'monthly' as const, interval: 1 };
    expect(nextOccurrence(r, '2027-01-31', '2027-01-31')).toBe('2027-02-28');
    expect(nextOccurrence(r, '2027-02-28', '2027-01-31')).toBe('2027-03-31');
  });
  it('매년 2월 29일 → 평년은 28일', () => {
    expect(nextOccurrence({ freq: 'yearly', interval: 1 }, '2028-02-29', '2028-02-29')).toBe('2029-02-28');
  });
  it('기준일 이전에서 시작하면 기준일', () => {
    expect(nextOccurrence({ freq: 'daily', interval: 1 }, '2026-12-01', '2026-12-05')).toBe('2026-12-05');
  });
  it('occurrencesBetween: 구간 안 회차만, 기준일 이전 없음', () => {
    const occ = occurrencesBetween({ freq: 'weekly', interval: 1 }, '2026-12-03', '2026-11-01', '2026-12-31');
    expect(occ).toEqual(['2026-12-03', '2026-12-10', '2026-12-17', '2026-12-24', '2026-12-31']);
    expect(occurrencesBetween(null, '2026-12-03', '2026-12-01', '2026-12-31')).toEqual(['2026-12-03']);
    // 토요일에 만든 평일 반복은 월요일부터, 평일에 만들면 그날부터
    const weekdays = { freq: 'weekly' as const, interval: 1, weekdays: [1, 2, 3, 4, 5] };
    expect(occurrencesBetween(weekdays, '2026-12-05', '2026-12-05', '2026-12-08')).toEqual(['2026-12-07', '2026-12-08']);
    expect(occurrencesBetween(weekdays, '2026-12-04', '2026-12-04', '2026-12-07')).toEqual(['2026-12-04', '2026-12-07']);
  });
  it('마감일을 옮기면 기준 일자도 옮긴 날로, 짧은 달에 밀린 것은 원래 일자로 적는다', () => {
    const rule = { freq: 'monthly' as const, interval: 1, day: 25 };
    expect(moveRecurrence(rule, '2027-01-10')).toEqual({ freq: 'monthly', interval: 1, day: 10 });
    expect(nextOccurrence(moveRecurrence(rule, '2027-01-10')!, '2027-01-10')).toBe('2027-02-10');
    expect(moveRecurrence({ freq: 'weekly', interval: 1 }, '2027-01-10')).toEqual({ freq: 'weekly', interval: 1 });
    expect(recurrenceLabel({ freq: 'monthly', interval: 1, day: 31 }, '2027-02-28')).toBe('매월 31일');
    expect(recurrenceLabel({ freq: 'yearly', interval: 1, day: 29 }, '2027-02-28')).toBe('매년 2월 29일');
  });
  it('recurrenceLabel', () => {
    expect(recurrenceLabel({ freq: 'weekly', interval: 1 }, '2026-12-10')).toBe('매주 목');
    expect(recurrenceLabel({ freq: 'monthly', interval: 1 }, '2026-12-25')).toBe('매월 25일');
    expect(recurrenceLabel(null)).toBe('반복 안 함');
  });
});
