import { describe, expect, it } from 'vitest';
import {
  businessProgress,
  expandEvents,
  firstOfEach,
  groupOpenTasks,
  nextRecurringDue,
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
