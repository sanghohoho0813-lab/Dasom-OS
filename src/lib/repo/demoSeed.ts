/**
 * DEMO 체험 데이터 (브라우저에만 저장, 실제 운영(LIVE) DB에는 절대 넣지 않는다)
 *
 * - 기본 체험: 사업체 5곳만. 업무·일정·회신 대기·메모 0건. 연락처 없음.
 * - 예시 데이터 체험: 같은 사업체 5곳 + 적당한 양의 예시 업무·일정·메모.
 *   화면 상단에 '예시 데이터'로 항상 표시한다.
 *
 * 사업체 이름·AX 주소는 프리셋(서버 환경변수 또는 자리표시 이름)에서 온다.
 * 실제 기업 정보(대표자·사업자번호·설립일·세무사 등)는 어떤 체험에도 넣지 않는다.
 * 날짜는 '오늘' 기준 상대값이라 언제 열어도 현재처럼 보인다.
 */
import { addDays, endOfWeek, startOfWeek, todayKst } from '../dates';
import { NEW_CORP_STEPS, STARTBIZ_URL } from '../domain';
import { makeBusiness, makeEvent, makeLink, makeMilestone, makeNote, makeTask } from '../factory';
import { PRESET_FALLBACK, type PresetBusiness } from '../preset';
import type { Business, BizLink, DataSnapshot, Milestone, MilestoneStatus } from '../types';

export type DemoExperience = 'basic' | 'sample';

export const STARTBIZ_LINK_TITLE = '온라인 법인설립시스템';

/** 프리셋 → 사업체·신설법인 단계·법인설립 바로가기. LIVE 첫 등록과 DEMO가 같은 함수를 쓴다 */
export function presetRows(
  preset: readonly PresetBusiness[],
  stepStatus: (p: PresetBusiness, stepIndex: number) => MilestoneStatus = () => 'todo',
): { businesses: Business[]; milestones: Milestone[]; links: BizLink[] } {
  const businesses: Business[] = [];
  const milestones: Milestone[] = [];
  const links: BizLink[] = [];
  for (const p of preset) {
    const b = makeBusiness({
      name: p.name,
      short_name: p.short_name,
      icon: p.icon,
      color: p.color,
      status: p.status,
      kind: p.kind,
      sort_order: p.slot,
      external_ax_url: p.ax_url,
    });
    businesses.push(b);
    if (p.kind === 'new_corp') {
      NEW_CORP_STEPS.forEach((title, i) => {
        milestones.push(makeMilestone({ business_id: b.id, title, sort_order: i, status: stepStatus(p, i) }));
      });
      links.push(makeLink({ business_id: b.id, title: STARTBIZ_LINK_TITLE, url: STARTBIZ_URL, kind: 'official' }));
    }
  }
  return { businesses, milestones, links };
}

const profile = () => ({ user_id: null, display_name: '다솜', preferences: {}, version: 1, updated_at: null });

/** 기본 체험: 사업체 5곳만 */
export function buildBasicSeed(preset: readonly PresetBusiness[] = PRESET_FALLBACK): DataSnapshot {
  const { businesses, milestones, links } = presetRows(preset);
  return { profile: profile(), businesses, milestones, contacts: [], links, tasks: [], events: [], notes: [] };
}

/** 예시 데이터 체험: 같은 5곳 + 적당한 예시 */
export function buildSampleSeed(preset: readonly PresetBusiness[] = PRESET_FALLBACK, now: Date = new Date()): DataSnapshot {
  const today = todayKst(now);
  const d = (n: number) => addDays(today, n);
  const ago = (days: number, hours = 0) => new Date(now.getTime() - (days * 24 + hours) * 3600_000).toISOString();

  // 예시 진행 단계(신설법인만). 기존 사업체의 등기·사업자등록·세무 상태는 만들지 않는다.
  const { businesses, milestones, links } = presetRows(preset, (p, i) => {
    if (p.slot === 3) return i === 0 ? 'done' : i === 1 ? 'doing' : 'todo';
    if (p.slot === 4) return i === 0 ? 'doing' : 'todo';
    return 'todo';
  });
  for (const m of milestones) if (m.status === 'done') m.done_on = d(-6);
  const [site, place, company, ax, cosmetic] = businesses;

  const friday = addDays(startOfWeek(today), 4);
  // 예시 업무 12건: 기존 사업체(자리 1·2)에는 등기·사업자등록·세무 상태를 암시하지 않는 일반 업무만 둔다
  const tasks = [
    makeTask({ title: '법인 설립 신청 진행', business_id: ax.id, due_on: today, priority: 'high', created_at: ago(5) }),
    makeTask({ title: '현장 진행 상황 업데이트', business_id: site.id, due_on: today, status: 'doing', created_at: ago(3) }),
    makeTask({ title: '법인명 후보 정리', business_id: ax.id, due_on: d(-1), created_at: ago(6) }),
    makeTask({ title: 'OEM 미팅 일정 조율', business_id: cosmetic.id, due_on: d(1), created_at: ago(2) }),
    makeTask({ title: '사업자등록 서류 보완', business_id: cosmetic.id, due_on: d(2), memo: '임대차계약서 사본 추가 필요', created_at: ago(4) }),
    makeTask({ title: '거래처 미팅 준비', business_id: place.id, due_on: d(3), created_at: ago(4) }),
    makeTask({ title: '거래처 계약서 사본 정리', business_id: company.id, due_on: d(4), priority: 'low', created_at: ago(5) }),
    makeTask({
      title: '세무사 회신 확인',
      business_id: ax.id,
      status: 'waiting',
      waiting_on: '담당 세무사',
      requested_on: d(-8),
      next_check_on: today,
      priority: 'high',
      created_at: ago(9),
      waiting_since: ago(8),
    }),
    makeTask({
      title: '거래처 견적 회신 대기',
      business_id: site.id,
      status: 'waiting',
      waiting_on: '거래처 구매 담당자',
      requested_on: d(-3),
      expected_reply_on: d(2),
      created_at: ago(3),
      waiting_since: ago(3),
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
    makeTask({ title: '정관 초안 검토', business_id: ax.id, status: 'done', completed_at: ago(1, 2), created_at: ago(7) }),
  ];

  const events = [
    makeEvent({ title: '세무사 미팅', scope: 'common', date: today, start_time: '10:00', end_time: '11:00', reminder_minutes: 30 }),
    makeEvent({ title: 'AX 개발 회의', business_id: ax.id, date: today, start_time: '14:00', end_time: '15:00' }),
    makeEvent({ title: 'OEM 업체 상담', business_id: cosmetic.id, date: d(1), start_time: '16:00', end_time: '17:00', location: '제조사 회의실' }),
    makeEvent({
      title: '주간 현장 회의',
      business_id: site.id,
      date: startOfWeek(today),
      start_time: '09:30',
      end_time: '10:30',
      recurrence: { freq: 'weekly', interval: 1 },
    }),
  ];

  const notes = [
    makeNote({
      body: 'OEM 후보 비교\n- 최소 주문 수량, 단가, 샘플 기간 확인\n- 다음 상담 때 견적서 요청',
      business_id: cosmetic.id,
      pinned: true,
      created_at: ago(1, 3),
    }),
    makeNote({ body: '현장 미팅 메모: 다음 주까지 공정표 업데이트 요청 받음', business_id: site.id, created_at: ago(2) }),
    makeNote({ body: '법인명 후보: 가칭 A, 가칭 B — 상표 검색 후 결정', business_id: ax.id, created_at: ago(3) }),
  ];

  return { profile: profile(), businesses, milestones, contacts: [], links, tasks, events, notes };
}

export function buildSeed(exp: DemoExperience, preset: readonly PresetBusiness[] = PRESET_FALLBACK, now: Date = new Date()): DataSnapshot {
  return exp === 'sample' ? buildSampleSeed(preset, now) : buildBasicSeed(preset);
}

/** 예전 이름 호환(테스트용): 예시 데이터 체험 + 자리표시 이름 */
export function buildDemoSeed(now: Date = new Date()): DataSnapshot {
  return buildSampleSeed(PRESET_FALLBACK, now);
}
