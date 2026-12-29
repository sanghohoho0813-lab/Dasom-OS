/**
 * AI 업무 기능 — 규칙 기반 엔진 (외부 AI API 미연결)
 *
 * 실제 등록된 업무·일정·사업체 데이터만 사용하며, 결과에 작동 방식을 항상 표시한다.
 * 같은 SSOT 도메인 함수(domain.ts)를 홈·업무 목록과 공유한다.
 * 향후 LLM을 연결해도 이 입력/출력 계약을 유지하고, 계산값은 모델이 바꾸지 못하게 한다.
 */
import { diffDays, formatShortDate, todayKst } from './dates';
import {
  BUSINESS_STATUS_LABEL,
  STALE_TASK_DAYS,
  alive,
  businessProgress,
  expandEvents,
  isOpen,
  overdueTasks,
  rankTasks,
  turnOf,
  todayTasks,
  waitingInfo,
  waitingNeedingCheck,
  waitingTasks,
} from './domain';
import type { Business, CalEvent, Milestone, Task } from './types';

export type AIActionId = 'ai.today_briefing' | 'ai.priority' | 'ai.followup_check';

export interface AIActionDef {
  actionId: AIActionId;
  label: string;
  route: string;
  purpose: string;
  inputs: string;
  method: 'RULE';
  methodVersion: string;
  output: string;
  nextActions: string;
  status: '규칙 기반 작동 중';
  future: string;
}

/** AI_ACTION_REGISTRY — 설정 > AI 기능 및 연결 상태 화면이 이 정의를 그대로 보여준다 */
export const AI_ACTIONS: Record<AIActionId, AIActionDef> = {
  'ai.today_briefing': {
    actionId: 'ai.today_briefing',
    label: 'AI 오늘 업무 브리핑',
    route: '홈',
    purpose: '오늘 먼저 볼 업무·일정·회신 확인을 한 번에 정리',
    inputs: '업무(상태·마감·중요도·회신 대기), 오늘 일정',
    method: 'RULE',
    methodVersion: 'rule-v1',
    output: '요약 한 줄, 먼저 할 일 최대 3건과 근거, 오늘 일정, 회신 확인',
    nextActions: '업무 열기, 완료 처리, 일정 확인',
    status: '규칙 기반 작동 중',
    future: '승인 후 LLM으로 요약 문장 다듬기 (계산 결과는 그대로)',
  },
  'ai.priority': {
    actionId: 'ai.priority',
    label: 'AI 업무 우선순위 추천',
    route: '업무',
    purpose: '열린 업무 중 지금 처리할 순서를 근거와 함께 추천',
    inputs: '마감일·지난 일수, 중요도, 진행 상태, 회신 확인 필요 여부, 등록 경과일',
    method: 'RULE',
    methodVersion: 'rule-v1',
    output: '1순위와 근거 1~3개, 다음 후보 최대 4건',
    nextActions: '업무 열기, 완료 처리',
    status: '규칙 기반 작동 중',
    future: '사용 이력이 쌓이면 개인 처리 패턴 반영 검토',
  },
  'ai.followup_check': {
    actionId: 'ai.followup_check',
    label: 'AI 회신 대기·누락 점검',
    route: '홈 · 업무',
    purpose: '오래된 회신 대기, 지난 마감, 방치된 업무, 진행 단계에 빠진 업무를 찾기',
    inputs: '회신 대상·요청일·회신 예정일·확인 예정일, 마감일, 마지막 수정일, 사업체 진행 단계',
    method: 'RULE',
    methodVersion: 'rule-v1',
    output: '확인이 필요한 항목 목록과 이유',
    nextActions: '업무 열기, 사업체 열기',
    status: '규칙 기반 작동 중',
    future: '승인 후 회신 요청 문구 초안 작성 연결 검토',
  },
};

export const AI_MODE_LABEL = '규칙 기반 분석 · 외부 AI 미연결';

export interface AIItem {
  key: string;
  title: string;
  meta?: string;
  reasons: string[];
  tone: 'danger' | 'warning' | 'info' | 'default';
  target?: { kind: 'task' | 'business' | 'calendar'; id: string; date?: string };
}

export interface AISection {
  title: string;
  items: AIItem[];
}

export interface AIResult {
  actionId: AIActionId;
  mode: string;
  methodVersion: string;
  generatedAt: string;
  basis: string;
  headline: string;
  insufficient: string | null;
  sections: AISection[];
}

export interface AIInput {
  tasks: Task[];
  events: CalEvent[];
  businesses: Business[];
  milestones: Milestone[];
  now?: Date;
}

function bizName(businesses: Business[], id: string | null): string | undefined {
  if (!id) return undefined;
  const b = businesses.find((x) => x.id === id);
  return b ? (b.short_name || b.name) : undefined;
}

function base(actionId: AIActionId, input: AIInput, openCount: number) {
  const now = input.now ?? new Date();
  return {
    actionId,
    mode: AI_MODE_LABEL,
    methodVersion: AI_ACTIONS[actionId].methodVersion,
    generatedAt: now.toISOString(),
    basis: `열린 업무 ${openCount}건 기준`,
  };
}

/* ───────────── 1. 오늘 업무 브리핑 ───────────── */

export function runTodayBriefing(input: AIInput): AIResult {
  const now = input.now ?? new Date();
  const today = todayKst(now);
  const tasks = alive(input.tasks);
  const open = tasks.filter(isOpen);
  const b = base('ai.today_briefing', input, open.length);
  const todaysEvents = expandEvents(input.events, today, today);

  if (open.length === 0 && todaysEvents.length === 0) {
    return {
      ...b,
      headline: '판단할 자료가 부족해요',
      insufficient: '열린 업무와 오늘 일정이 없어요. 업무나 일정을 등록하면 오늘 브리핑을 만들어 드려요.',
      sections: [],
    };
  }

  const overdue = overdueTasks(tasks, today);
  const dueToday = todayTasks(tasks, today).filter((t) => t.due_on === today);
  const checks = waitingNeedingCheck(tasks, today);
  const parts: string[] = [];
  if (dueToday.length) parts.push(`오늘 마감 ${dueToday.length}건`);
  if (overdue.length) parts.push(`지난 마감 ${overdue.length}건`);
  if (checks.length) parts.push(`회신 확인 ${checks.length}건`);
  if (todaysEvents.length) parts.push(`오늘 일정 ${todaysEvents.length}건`);
  const ranked = rankTasks(tasks, today).filter((s) => s.score > 0 && turnOf(s.task, today) !== 2);
  const headline = parts.length
    ? `${parts.join(', ')}이 있어요.${ranked[0] ? ` 먼저 '${ranked[0].task.title}'부터 보세요.` : ''}`
    : '오늘 급한 마감이나 확인할 회신은 없어요.';

  const sections: AISection[] = [];
  if (ranked.length) {
    sections.push({
      title: '먼저 할 일',
      items: ranked.slice(0, 3).map((s) => ({
        key: s.task.id,
        title: s.task.title,
        meta: bizName(input.businesses, s.task.business_id),
        reasons: s.reasons.slice(0, 3),
        tone: s.reasons.some((r) => r.includes('지남')) ? 'danger' : 'default',
        target: { kind: 'task', id: s.task.id },
      })),
    });
  }
  if (todaysEvents.length) {
    sections.push({
      title: '오늘 일정',
      items: todaysEvents.slice(0, 5).map((o) => ({
        key: `${o.event.id}:${o.date}`,
        title: o.event.title,
        meta: [o.event.all_day ? '하루 종일' : `${o.event.start_time ?? ''}${o.event.end_time ? `~${o.event.end_time}` : ''}`, bizName(input.businesses, o.event.business_id)]
          .filter(Boolean)
          .join(' · '),
        reasons: [],
        tone: 'default',
        target: { kind: 'calendar', id: o.event.id, date: o.date },
      })),
    });
  }
  if (checks.length) {
    sections.push({
      title: '회신 확인',
      items: checks.slice(0, 3).map(({ task, info }) => ({
        key: task.id,
        title: task.title,
        meta: [task.waiting_on, bizName(input.businesses, task.business_id)].filter(Boolean).join(' · '),
        reasons: [info.reason ?? '확인 필요'],
        tone: 'warning',
        target: { kind: 'task', id: task.id },
      })),
    });
  }
  return { ...b, headline, insufficient: null, sections };
}

/* ───────────── 2. 업무 우선순위 추천 ───────────── */

export function runPriority(input: AIInput): AIResult {
  const now = input.now ?? new Date();
  const today = todayKst(now);
  const tasks = alive(input.tasks);
  const open = tasks.filter(isOpen);
  const b = base('ai.priority', input, open.length);
  const ranked = rankTasks(tasks, today).filter((s) => turnOf(s.task, today) !== 2); // 이번 차례를 끝낸 반복 업무는 추천하지 않는다(홈과 같게)

  if (open.length === 0) {
    return {
      ...b,
      headline: '판단할 자료가 부족해요',
      insufficient: '우선순위를 정할 열린 업무가 없어요. 업무를 등록하면 처리 순서를 추천해 드려요.',
      sections: [],
    };
  }
  if (ranked.length === 0) {
    return {
      ...b,
      headline: '지금 처리할 업무가 없어요',
      insufficient: '열린 업무가 모두 회신 대기 중이거나, 다음 차례를 기다리는 반복 업무예요.',
      sections: [],
    };
  }

  const top = ranked[0]; // 홈의 '먼저 할 일'과 같은 순서
  const sections: AISection[] = [
    {
      title: '1순위 추천',
      items: [
        {
          key: top.task.id,
          title: top.task.title,
          meta: bizName(input.businesses, top.task.business_id),
          reasons: top.reasons.length ? top.reasons.slice(0, 3) : ['급한 업무가 없어 먼저 등록한 순서로 골랐어요'],
          tone: top.reasons.some((r) => r.includes('지남')) ? 'danger' : 'default',
          target: { kind: 'task', id: top.task.id },
        },
      ],
    },
  ];
  const rest = ranked.filter((s) => s.task.id !== top.task.id).slice(0, 4);
  if (rest.length) {
    sections.push({
      title: '다음 후보',
      items: rest.map((s) => ({
        key: s.task.id,
        title: s.task.title,
        meta: bizName(input.businesses, s.task.business_id),
        reasons: s.reasons.slice(0, 2),
        tone: 'default',
        target: { kind: 'task', id: s.task.id },
      })),
    });
  }
  const noDue = open.filter((t) => !t.due_on && t.status !== 'waiting').length;
  const headline = `'${top.task.title}'부터 처리하세요.`;
  if (noDue >= 3) {
    sections.push({
      title: '참고',
      items: [
        {
          key: 'nodue',
          title: `마감일이 없는 업무 ${noDue}건`,
          reasons: ['마감일을 정하면 추천이 더 정확해져요'],
          tone: 'info',
        },
      ],
    });
  }
  return { ...b, headline, insufficient: null, sections };
}

/* ───────────── 3. 회신 대기·누락 업무 점검 ───────────── */

export function runFollowupCheck(input: AIInput): AIResult {
  const now = input.now ?? new Date();
  const today = todayKst(now);
  const tasks = alive(input.tasks);
  const open = tasks.filter(isOpen);
  const b = base('ai.followup_check', input, open.length);

  if (tasks.length === 0) {
    return {
      ...b,
      headline: '판단할 자료가 부족해요',
      insufficient: '등록된 업무가 없어요. 업무를 등록하면 놓친 회신과 마감을 점검해 드려요.',
      sections: [],
    };
  }

  const sections: AISection[] = [];

  const checks = waitingNeedingCheck(tasks, today);
  if (checks.length) {
    sections.push({
      title: '회신 확인 필요',
      items: checks.map(({ task, info }) => ({
        key: task.id,
        title: task.title,
        meta: [task.waiting_on, bizName(input.businesses, task.business_id)].filter(Boolean).join(' · '),
        reasons: [info.reason ?? '확인 필요'],
        tone: 'warning',
        target: { kind: 'task', id: task.id },
      })),
    });
  }

  const noFollowDate = waitingTasks(tasks).filter(
    (t) => !t.next_check_on && !t.expected_reply_on && !waitingInfo(t, today).needsCheck,
  );
  if (noFollowDate.length) {
    sections.push({
      title: '확인 날짜가 없는 회신 대기',
      items: noFollowDate.map((t) => {
        const w = waitingInfo(t, today);
        return {
          key: t.id,
          title: t.title,
          meta: [t.waiting_on, bizName(input.businesses, t.business_id)].filter(Boolean).join(' · '),
          reasons: [`${w.days !== null ? `${w.days}일째 대기 · ` : ''}확인 예정일을 정해두면 놓치지 않아요`],
          tone: 'info',
          target: { kind: 'task', id: t.id },
        };
      }),
    });
  }

  const overdue = overdueTasks(tasks, today);
  if (overdue.length) {
    sections.push({
      title: '마감이 지난 업무',
      items: overdue
        .sort((a, b2) => (a.due_on ?? '').localeCompare(b2.due_on ?? ''))
        .map((t) => ({
          key: t.id,
          title: t.title,
          meta: bizName(input.businesses, t.business_id),
          reasons: [`마감 ${diffDays(t.due_on!, today)}일 지남 (${formatShortDate(t.due_on!, today)})`],
          tone: 'danger',
          target: { kind: 'task', id: t.id },
        })),
    });
  }

  const stale = open.filter(
    (t) => t.status !== 'waiting' && !t.due_on && diffDays(todayKst(new Date(t.updated_at)), today) >= STALE_TASK_DAYS,
  );
  if (stale.length) {
    sections.push({
      title: '오래 멈춰 있는 업무',
      items: stale.map((t) => ({
        key: t.id,
        title: t.title,
        meta: bizName(input.businesses, t.business_id),
        reasons: [`마감 없이 ${diffDays(todayKst(new Date(t.updated_at)), today)}일째 변화 없음`],
        tone: 'info',
        target: { kind: 'task', id: t.id },
      })),
    });
  }

  // 설립 준비 사업체: 현재 단계에 연결된 열린 업무가 없으면 안내
  const gaps: AIItem[] = [];
  for (const biz of alive(input.businesses).filter((x) => x.status === 'preparing')) {
    const prog = businessProgress(input.milestones.filter((m) => m.business_id === biz.id));
    const hasOpen = open.some((t) => t.business_id === biz.id);
    if (prog.current && !hasOpen) {
      gaps.push({
        key: biz.id,
        title: biz.name,
        meta: BUSINESS_STATUS_LABEL[biz.status],
        reasons: [`현재 단계 '${prog.current.title}'에 등록된 업무가 없어요`],
        tone: 'info',
        target: { kind: 'business', id: biz.id },
      });
    }
  }
  if (gaps.length) sections.push({ title: '진행 단계에 빠진 업무', items: gaps });

  const attention = checks.length + overdue.length;
  const waitingCount = waitingTasks(tasks).length;
  const headline =
    sections.length === 0
      ? `놓친 업무가 없어요.${waitingCount ? ` 회신 대기 ${waitingCount}건 모두 일정 안에 있어요.` : ''}`
      : attention
        ? `지금 확인이 필요한 항목이 ${attention}건 있어요.`
        : '급한 항목은 없지만 정리하면 좋은 업무가 있어요.';

  return { ...b, headline, insufficient: null, sections };
}

export function runAIAction(id: AIActionId, input: AIInput): AIResult {
  switch (id) {
    case 'ai.today_briefing':
      return runTodayBriefing(input);
    case 'ai.priority':
      return runPriority(input);
    case 'ai.followup_check':
      return runFollowupCheck(input);
  }
}
