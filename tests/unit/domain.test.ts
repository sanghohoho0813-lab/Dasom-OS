import { describe, expect, it } from 'vitest';
import {
  businessProgress,
  expandEvents,
  firstOfEach,
  groupOpenTasks,
  nextRecurringDue,
  dialNumber,
  noteToTaskTitle,
  overdueTasks,
  rankTasks,
  safeUrl,
  scoreTask,
  todayTasks,
  topPriorities,
  waitingInfo,
} from '@/lib/domain';
import { makeEvent, makeMilestone, makeTask } from '@/lib/factory';
import { objectParticle } from '@/lib/actions';

const TODAY = '2026-12-10';

describe('회신 대기', () => {
  it('확인 예정일 도래 → 확인 필요', () => {
    const t = makeTask({ title: 'a', status: 'waiting', next_check_on: TODAY, waiting_since: '2026-12-08T00:00:00Z' });
    expect(waitingInfo(t, TODAY)).toMatchObject({ needsCheck: true, reason: '오늘 확인 예정' });
  });
  it('회신 예정일 지남 → 확인 필요', () => {
    const t = makeTask({ title: 'a', status: 'waiting', expected_reply_on: '2026-12-07', requested_on: '2026-12-01' });
    expect(waitingInfo(t, TODAY)).toMatchObject({ needsCheck: true, days: 9, reason: '회신 예정일 3일 지남' });
  });
  it('날짜 없이 7일 이상 → 확인 필요, 6일은 아님', () => {
    const seven = makeTask({ title: 'a', status: 'waiting', requested_on: '2026-12-03' });
    const six = makeTask({ title: 'a', status: 'waiting', requested_on: '2026-12-04' });
    expect(waitingInfo(seven, TODAY).needsCheck).toBe(true);
    expect(waitingInfo(six, TODAY).needsCheck).toBe(false);
  });
  it('기다리는 사이 마감이 지나면 확인일이 아직이어도 확인 필요, 근거를 두 번 적지 않음', () => {
    const t = makeTask({ title: 'a', status: 'waiting', requested_on: '2026-12-05', expected_reply_on: '2026-12-20', due_on: '2026-12-08' });
    expect(waitingInfo(t, TODAY)).toMatchObject({ needsCheck: true, reason: '마감 2일 지남' });
    expect(scoreTask(t, TODAY)!.reasons).toEqual(['회신 확인 필요 · 마감 2일 지남']);
    expect(waitingInfo({ ...t, due_on: TODAY }, TODAY).needsCheck).toBe(false);
  });
  it('확인 예정일이 미래면 오래 기다려도 알리지 않음', () => {
    const t = makeTask({ title: 'a', status: 'waiting', requested_on: '2026-11-01', next_check_on: '2026-12-20' });
    expect(waitingInfo(t, TODAY).needsCheck).toBe(false);
  });
});

describe('우선순위', () => {
  const overdue = makeTask({ title: '지남', due_on: '2026-12-08' });
  const todayHigh = makeTask({ title: '오늘 중요', due_on: TODAY, priority: 'high' });
  const today = makeTask({ title: '오늘', due_on: TODAY });
  const later = makeTask({ title: '나중', due_on: '2026-12-30' });
  const waitingQuiet = makeTask({ title: '대기', status: 'waiting', requested_on: '2026-12-09' });
  const done = makeTask({ title: '완료', status: 'done', due_on: '2026-12-01' });

  it('지난 마감 > 오늘 중요 > 오늘 > 나머지, 완료·조용한 회신 대기는 제외', () => {
    const ranked = rankTasks([later, today, todayHigh, overdue, waitingQuiet, done], TODAY).map((s) => s.task.title);
    expect(ranked).toEqual(['지남', '오늘 중요', '오늘', '나중']);
  });
  it('근거가 함께 나온다', () => {
    expect(scoreTask(overdue, TODAY)?.reasons).toContain('마감 2일 지남');
    expect(scoreTask(todayHigh, TODAY)?.reasons).toEqual(['오늘 마감', '중요 표시']);
  });
  it('홈 우선 업무는 최대 3건, 점수 0 이하 제외', () => {
    const low = makeTask({ title: '낮음', priority: 'low' });
    const top = topPriorities([later, today, todayHigh, overdue, low], TODAY);
    expect(top).toHaveLength(3);
    expect(top.map((s) => s.task.title)).not.toContain('낮음');
  });
  it('오늘 할 일 = 할 일·진행 중 중 마감 ≤ 오늘 (회신 대기 제외)', () => {
    const w = makeTask({ title: 'w', status: 'waiting', due_on: TODAY });
    expect(todayTasks([overdue, today, later, w, done], TODAY).map((t) => t.title)).toEqual(['지남', '오늘']);
    expect(overdueTasks([overdue, today, w, done], TODAY).map((t) => t.title)).toEqual(['지남']);
  });
  it('목록 그룹', () => {
    const groups = groupOpenTasks([later, today, overdue, makeTask({ title: '없음' })], TODAY).map((g) => g.key);
    expect(groups).toEqual(['overdue', 'today', 'later', 'nodate']);
  });
});

describe('먼저 할 일: 방금 끝낸 반복 업무의 다음 회차는 맨 뒤(D67)', () => {
  const titles = (list: Parameters<typeof rankTasks>[0]) => rankTasks(list, TODAY).map((s) => s.task.title);
  const plain = makeTask({ title: '날짜 없음' });
  const rep = (title: string, due_on: string, freq: 'daily' | 'weekly' | 'monthly' | 'yearly', more: object = {}, t: object = {}) =>
    makeTask({ title, due_on, recurrence: { freq, interval: 1, ...more }, ...t });
  it('한 주기가 통째로 남은 매일·평일·매주·매월 업무는 중요 표시가 있어도 날짜 없는 업무 뒤', () => {
    for (const t of [
      rep('매일', '2026-12-11', 'daily'),
      rep('평일', '2026-12-11', 'weekly', { weekdays: [1, 2, 3, 4, 5] }),
      rep('매주', '2026-12-17', 'weekly'),
      rep('매주(사흘 늦게 끝냄)', '2026-12-14', 'weekly'),
      rep('매월', '2027-01-10', 'monthly', { day: 10 }, { priority: 'high' }),
      rep('매년', '2027-12-10', 'yearly', { day: 10 }, { priority: 'high' }),
    ]) expect(titles([t, plain])).toEqual(['날짜 없음', t.title]);
  });
  it('차례가 다가온 반복 업무와 이미 시작한 것, 오늘·지난 것은 앞', () => {
    for (const t of [
      rep('매주 3일 뒤', '2026-12-13', 'weekly'),
      rep('매월 7일 뒤', '2026-12-17', 'monthly', { day: 17 }),
      rep('매월 시작함', '2027-01-10', 'monthly', { day: 10 }, { status: 'doing' }),
      rep('매일 오늘', TODAY, 'daily'),
      rep('매일 어제', '2026-12-09', 'daily'),
      rep('이틀마다 내일', '2026-12-11', 'daily', { interval: 2 }),
    ]) expect(titles([plain, t])).toEqual([t.title, '날짜 없음']);
  });
  it('반복이 아닌 먼 마감은 점수가 같을 때만 날짜 없는 업무 뒤, 중요하면 앞', () => {
    expect(titles([makeTask({ title: '다음 달', due_on: '2027-01-10' }), plain])).toEqual(['날짜 없음', '다음 달']);
    expect(titles([plain, makeTask({ title: '중요한 다음 달', due_on: '2027-01-10', priority: 'high' })])).toEqual(['중요한 다음 달', '날짜 없음']);
  });
});

describe('시각이 없는 일정은 하루 종일', () => {
  it('하루 종일이 꺼진 채 시각이 없으면 하루 종일로 만든다', () => {
    expect(makeEvent({ title: 'a', date: TODAY, all_day: false })).toMatchObject({ all_day: true, start_time: null });
    expect(makeEvent({ title: 'a', date: TODAY, start_time: '09:00' })).toMatchObject({ all_day: false, start_time: '09:00' });
  });
});

describe('반복 업무 다음 회차', () => {
  it('마감일 기준 다음 회차', () => {
    const t = makeTask({ title: 'r', due_on: '2026-12-10', recurrence: { freq: 'weekly', interval: 1 } });
    expect(nextRecurringDue(t, TODAY)).toBe('2026-12-17');
  });
  it('밀린 반복 업무는 오늘 이후 첫 회차로', () => {
    const t = makeTask({ title: 'r', due_on: '2026-11-02', recurrence: { freq: 'daily', interval: 1 } });
    expect(nextRecurringDue(t, TODAY)).toBe('2026-12-10');
  });
  it('반복 없음 → null', () => {
    expect(nextRecurringDue(makeTask({ title: 'x' }), TODAY)).toBeNull();
  });
});

describe('사업체 진행 단계', () => {
  it('완료 수·현재 단계', () => {
    const ms = ['설립 준비', '법인 등기', '사업자등록', '운영 준비'].map((title, i) =>
      makeMilestone({ business_id: 'b', title, sort_order: i, status: i === 0 ? 'done' : i === 1 ? 'doing' : 'todo' }),
    );
    expect(businessProgress(ms)).toMatchObject({ done: 1, total: 4, pct: 25 });
    expect(businessProgress(ms).current?.title).toBe('법인 등기');
  });
});

describe('입력 검증', () => {
  it('safeUrl: http(s)만 허용', () => {
    expect(safeUrl('example.com')).toBe('https://example.com/');
    expect(safeUrl('javascript:alert(1)')).toBeNull();
    expect(safeUrl('data:text/html,x')).toBeNull();
    expect(safeUrl('ftp://a.com')).toBeNull();
    expect(safeUrl('')).toBeNull();
  });
  it('메모 → 업무 제목', () => {
    expect(noteToTaskTitle('\n  첫 줄\n둘째 줄')).toEqual({ title: '첫 줄', memo: '둘째 줄' });
    expect(noteToTaskTitle('   ').title).toBe('');
  });
  it('목적격 조사', () => {
    expect(objectParticle('업무')).toBe('를');
    expect(objectParticle('일정')).toBe('을');
    expect(objectParticle('연락처')).toBe('를');
  });
});

describe('짧은 일정 목록: 일정마다 가장 가까운 한 번(7차)', () => {
  it('매일 반복 일정이 있어도 뒤쪽의 한 번짜리 일정이 밀려나지 않는다', () => {
    const daily = makeEvent({ title: '매일 점검', date: '2026-01-01', recurrence: { freq: 'daily', interval: 1 } });
    const once = makeEvent({ title: '계약 갱신 미팅', date: '2026-05-20' });
    const past = makeEvent({ title: '지난 일정', date: '2026-01-05' });
    const out = firstOfEach(expandEvents([daily, once, past], '2026-03-02', '2026-05-31'));
    expect(out.map((o) => [o.event.title, o.date])).toEqual([
      ['매일 점검', '2026-03-02'],
      ['계약 갱신 미팅', '2026-05-20'],
    ]);
  });
});

describe('메모 → 업무: 긴 메모(D69)', () => {
  it('업무 메모 한도(5,000자)를 넘으면 잘라 옮기고 그렇다고 적는다', () => {
    const long = `제목\n${'가'.repeat(9000)}`;
    const { title, memo } = noteToTaskTitle(long);
    expect(title).toBe('제목');
    expect(memo).toHaveLength(5000);
    expect(memo).toMatch(/전체 내용은 원래 메모에 있어요\)$/);
    expect(noteToTaskTitle(`제목\n${'가'.repeat(5000)}`).memo).toBe('가'.repeat(5000));
    expect(noteToTaskTitle('가'.repeat(6000)).memo).toHaveLength(5000);
  });
});

describe('링크 주소에 설명을 함께 붙여 넣었을 때(D69)', () => {
  it('주소 자리에 띄어쓰기가 있으면 저장하지 않고, 경로의 띄어쓰기는 그대로 받는다', () => {
    for (const bad of ['www.example.com 예시 사이트', 'https://www.example.com 예시', '예시 https://www.example.com']) expect(safeUrl(bad)).toBeNull();
    expect(safeUrl('https://www.example.com/파일 이름.pdf')).toContain('https://www.example.com/');
    expect(safeUrl(' www.example.com ')).toBe('https://www.example.com/');
  });
});

describe('전화 걸 번호(D69·D70)', () => {
  it.each([
    ['010-0000-1234', '01000001234'],
    ['02-000-0000 (내선 12)', '020000000'],
    ['02-0000-1111 / 010-0000-2222', '0200001111'],
    ['+82 10-0000-3333', '+821000003333'],
    ['010–0000–1234', '01000001234'],
    ['010‑0000‑1234', '01000001234'],
    ['０１０－００００－１２３４', '01000001234'],
    ['010・0000・1234', '01000001234'],
    ['010/0000/1234', '01000001234'],
    ['02–0000–1111 / 010–0000–2222', '0200001111'],
    ['3층 02-000-4567', '020004567'],
    ['1588-0000', '15880000'],
    ['119', '119'],
    ['114, 119', '114'],
    ['내선 101 / 102', '101'],
    ['02/000-4567', '020004567'],
    ['문의는 메일로', ''],
  ])('%s → %s', (raw, want) => expect(dialNumber(raw)).toBe(want));
});
