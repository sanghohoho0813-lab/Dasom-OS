/**
 * DEMO 전용 가상 데이터.
 * - 실제 사업체명·인물·사업자번호 등 실제 정보를 쓰지 않는다(공개 저장소).
 * - 날짜는 '오늘' 기준 상대값이라 언제 열어도 현재처럼 보인다.
 * - 실제 운영(LIVE)에는 절대 삽입하지 않는다.
 */
import { addDays, endOfWeek, startOfWeek, todayKst } from '../dates';
import { NEW_CORP_STEPS, STARTBIZ_URL } from '../domain';
import { makeBusiness, makeEvent, makeLink, makeMilestone, makeNote, makeTask, makeContact } from '../factory';
import type { DataSnapshot } from '../types';

export function buildDemoSeed(now: Date = new Date()): DataSnapshot {
  const today = todayKst(now);
  const d = (n: number) => addDays(today, n);
  const ago = (days: number, hours = 0) => new Date(now.getTime() - (days * 24 + hours) * 3600_000).toISOString();

  const gaon = makeBusiness({ name: '가온테크', icon: 'building', color: 'indigo', status: 'operating', kind: 'existing', sort_order: 0 });
  const daonCo = makeBusiness({ name: '다온컴퍼니', icon: 'layers', color: 'violet', status: 'operating', kind: 'existing', sort_order: 1 });
  const daonPlace = makeBusiness({ name: '다온플레이스', icon: 'grid', color: 'rose', status: 'operating', kind: 'existing', sort_order: 2 });
  const axCorp = makeBusiness({
    name: 'AX 신설법인',
    short_name: 'AX 신설',
    icon: 'box',
    color: 'violet',
    status: 'preparing',
    kind: 'new_corp',
    sort_order: 3,
  });
  const beauty = makeBusiness({
    name: '뷰티 신설법인',
    short_name: '뷰티',
    icon: 'flask',
    color: 'amber',
    status: 'preparing',
    kind: 'new_corp',
    sort_order: 4,
  });
  const businesses = [gaon, daonCo, daonPlace, axCorp, beauty];

  const ms = (business_id: string, titles: string[], statuses: ('todo' | 'doing' | 'done')[]) =>
    titles.map((title, i) =>
      makeMilestone({ business_id, title, status: statuses[i] ?? 'todo', sort_order: i, done_on: statuses[i] === 'done' ? d(-(10 - i)) : null }),
    );

  const milestones = [
    ...ms(daonCo.id, ['법인 등기', '사업자등록', '세무사 선임'], ['done', 'done', 'doing']),
    ...ms(daonPlace.id, ['사업자등록', '세무사 선임'], ['done', 'todo']),
    ...ms(axCorp.id, NEW_CORP_STEPS, ['done', 'doing', 'todo', 'todo']),
    ...ms(beauty.id, NEW_CORP_STEPS, ['doing', 'todo', 'todo', 'todo']),
  ];

  const links = [
    makeLink({ business_id: axCorp.id, title: '온라인 법인설립시스템', url: STARTBIZ_URL, kind: 'official' }),
    makeLink({ business_id: beauty.id, title: '온라인 법인설립시스템', url: STARTBIZ_URL, kind: 'official' }),
  ];

  const contacts = [
    makeContact({ business_id: daonCo.id, name: '김세무 (가상)', role: '담당 세무사', phone: '010-0000-0000' }),
    makeContact({ business_id: beauty.id, name: '이공장 (가상)', role: 'OEM 제조사 담당' }),
  ];

  const friday = addDays(startOfWeek(today), 4);
  const tasks = [
    makeTask({
      title: '세무사 회신 확인',
      business_id: daonCo.id,
      status: 'waiting',
      waiting_on: '담당 세무사',
      requested_on: d(-8),
      next_check_on: today,
      priority: 'high',
      created_at: ago(9),
      waiting_since: ago(8),
    }),
    makeTask({ title: '법인 설립 신청 진행', business_id: axCorp.id, due_on: today, priority: 'high', created_at: ago(5) }),
    makeTask({ title: '현장 진행 상황 업데이트', business_id: gaon.id, due_on: today, status: 'doing', created_at: ago(3) }),
    makeTask({ title: 'OEM 미팅 일정 조율', business_id: beauty.id, due_on: d(1), created_at: ago(2) }),
    makeTask({ title: '사업자등록 서류 보완', business_id: daonPlace.id, due_on: d(2), memo: '임대차계약서 사본 추가 필요', created_at: ago(4) }),
    makeTask({ title: '법인명 후보 정리', business_id: axCorp.id, due_on: d(-1), created_at: ago(6) }),
    makeTask({
      title: '거래처 견적 회신 대기',
      business_id: gaon.id,
      status: 'waiting',
      waiting_on: '거래처 구매 담당자',
      requested_on: d(-3),
      expected_reply_on: d(2),
      created_at: ago(3),
      waiting_since: ago(3),
    }),
    makeTask({
      title: '법인 관련 서류 확인 대기',
      business_id: daonCo.id,
      status: 'waiting',
      waiting_on: '법무사 사무실',
      requested_on: d(-2),
      created_at: ago(2),
      waiting_since: ago(2),
    }),
    makeTask({
      title: '제조업체 상담 결과 대기',
      business_id: beauty.id,
      status: 'waiting',
      waiting_on: 'OEM 제조사',
      requested_on: d(-4),
      next_check_on: d(1),
      created_at: ago(4),
      waiting_since: ago(4),
    }),
    makeTask({
      title: '주간 업무 점검',
      scope: 'personal',
      due_on: friday >= today ? friday : addDays(friday, 7),
      recurrence: { freq: 'weekly', interval: 1 },
      created_at: ago(20),
    }),
    makeTask({
      title: '월간 비용 정리',
      scope: 'common',
      due_on: endOfWeek(d(14)),
      recurrence: { freq: 'monthly', interval: 1 },
      created_at: ago(30),
    }),
    makeTask({ title: '정관 초안 검토', business_id: axCorp.id, status: 'done', completed_at: ago(1, 2), created_at: ago(7) }),
    makeTask({ title: '법인 인감 준비 목록 정리', business_id: axCorp.id, status: 'done', completed_at: ago(3), created_at: ago(8) }),
  ];

  const events = [
    makeEvent({ title: '세무사 미팅', business_id: daonCo.id, date: today, start_time: '10:00', end_time: '11:00', reminder_minutes: 30 }),
    makeEvent({ title: 'AX 개발 회의', business_id: axCorp.id, date: today, start_time: '14:00', end_time: '15:00' }),
    makeEvent({ title: 'OEM 업체 상담', business_id: beauty.id, date: d(1), start_time: '16:00', end_time: '17:00', location: '제조사 회의실' }),
    makeEvent({
      title: '주간 현장 회의',
      business_id: gaon.id,
      date: startOfWeek(today),
      start_time: '09:30',
      end_time: '10:30',
      recurrence: { freq: 'weekly', interval: 1 },
    }),
    makeEvent({ title: '사업장 계약 검토', business_id: daonPlace.id, date: d(3), all_day: true }),
    makeEvent({ title: '건강검진', scope: 'personal', date: d(5), start_time: '08:30', end_time: '10:00' }),
  ];

  const notes = [
    makeNote({
      body: 'OEM 후보 3곳 비교\n- 최소 주문 수량, 단가, 샘플 기간 확인\n- 다음 상담 때 견적서 요청',
      business_id: beauty.id,
      pinned: true,
      created_at: ago(1, 3),
    }),
    makeNote({ body: '현장 미팅 메모: 다음 주까지 공정표 업데이트 요청 받음', business_id: gaon.id, created_at: ago(2) }),
    makeNote({ body: '법인명 후보: 가칭 A, 가칭 B — 상표 검색 후 결정', business_id: axCorp.id, created_at: ago(3) }),
    makeNote({ body: '다음 달 개인 일정 미리 정리하기', scope: 'personal', created_at: ago(4) }),
  ];

  return {
    profile: { user_id: null, display_name: '다솜', preferences: {}, version: 1, updated_at: null },
    businesses,
    milestones,
    contacts,
    links,
    tasks,
    events,
    notes,
  };
}
