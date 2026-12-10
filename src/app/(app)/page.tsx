'use client';
/**
 * 홈 — 10초 안에 오늘 핵심 업무 파악
 * 순서: 인사·날짜 → (있을 때만) 마감 지난 업무 → 요약 3가지 → 빠른 추가 → 우선 업무 3건 → 회신 확인 → 사업체 → 이번 주 일정
 */
import Link from 'next/link';
import { useMemo } from 'react';
import { AlertCircle, CalendarDays, ChevronRight, ClipboardCheck, Reply, ScanSearch, Sparkles, SquareCheckBig } from 'lucide-react';
import { runTodayBriefing } from '@/lib/ai';
import { formatKDate, kstParts } from '@/lib/dates';
import {
  alive,
  businessProgress,
  nextTaskOf,
  overdueTasks,
  remainingWeekEvents,
  sortBusinesses,
  todayTasks,
  topPriorities,
  waitingNeedingCheck,
  waitingTasks,
} from '@/lib/domain';
import { useNow, useToday } from '@/lib/hooks';
import { usePrefs } from '@/lib/prefs';
import { useData } from '@/lib/store';
import { ui } from '@/lib/ui';
import { BizIcon, StatusPill } from '@/components/biz/visual';
import { EventRow, TaskRow } from '@/components/items';
import { QuickAdd } from '@/components/QuickAdd';
import { Onboarding } from '@/components/Onboarding';
import { AIModeTag } from '@/components/editors/AIPanel';
import { Fab } from '@/components/ui/Fab';
import { Card, cx, EmptyState, SectionHeader } from '@/components/ui/primitives';

function greeting(hour: number) {
  if (hour >= 5 && hour < 11) return '좋은 아침이에요';
  if (hour >= 11 && hour < 17) return '오늘도 차근차근 해봐요';
  if (hour >= 17 && hour < 22) return '오늘 하루 수고 많으셨어요';
  return '늦은 시간까지 수고 많으세요';
}

function Stat({
  href,
  label,
  value,
  sub,
  icon: Icon,
  testId,
  big,
}: {
  href: string;
  label: string;
  value: number;
  sub?: string;
  icon: typeof SquareCheckBig;
  testId: string;
  big?: boolean;
}) {
  return (
    <Link href={href} className="press flex min-w-0 flex-1 flex-col gap-1 rounded-2xl px-2.5 py-3 hover:bg-white/50 sm:px-4" data-testid={testId}>
      <span className="flex items-start gap-1 text-[0.875rem] font-semibold leading-tight text-soft-fg">
        <Icon size={16} aria-hidden="true" className="mt-px hidden shrink-0 min-[400px]:block" />
        <span>{label}</span>
      </span>
      <span className={cx('tnum font-bold leading-none text-ink', big ? 'text-[2.25rem]' : 'text-[1.875rem]')} data-testid={`${testId}-value`}>
        {value}
        <span className="ml-0.5 text-[1rem] font-semibold text-ink-2">건</span>
      </span>
      <span className="min-h-5 text-[0.8125rem] leading-snug text-ink-2">{sub ?? ''}</span>
    </Link>
  );
}

export default function HomePage() {
  const today = useToday();
  const now = useNow();
  const density = usePrefs((s) => s.density);
  const simple = density === 'simple';
  const tasks = useData((s) => s.tasks);
  const events = useData((s) => s.events);
  const businesses = useData((s) => s.businesses);
  const milestones = useData((s) => s.milestones);
  const name = useData((s) => s.profile.display_name);
  const mode = useData((s) => s.mode);

  const d = useMemo(() => {
    const live = alive(tasks);
    const overdue = overdueTasks(live, today).sort((a, b) => (a.due_on ?? '').localeCompare(b.due_on ?? ''));
    const todays = todayTasks(live, today);
    const waiting = waitingTasks(live);
    const checks = waitingNeedingCheck(live, today);
    const week = remainingWeekEvents(events, today);
    // 위 '마감 지난 업무'에 이미 보이는 업무는 우선 업무에서 반복하지 않는다
    const shownOverdue = new Set(overdue.slice(0, 3).map((t) => t.id));
    const priorities = topPriorities(live.filter((t) => !shownOverdue.has(t.id)), today, 3);
    const bizList = sortBusinesses(alive(businesses).filter((b) => b.status !== 'inactive'));
    const briefing = runTodayBriefing({ tasks, events, businesses, milestones });
    return { overdue, todays, waiting, checks, week, priorities, bizList, briefing };
  }, [tasks, events, businesses, milestones, today]);

  const hour = now ? kstParts(new Date(now)).hh : 9;
  const displayName = name?.trim();
  const showOnboarding = mode === 'live' && alive(businesses).length === 0;

  return (
    <div className="space-y-6 lg:space-y-8" data-testid="home">
      <header className="pt-1">
        <p className="text-[0.9375rem] font-medium text-ink-3" data-testid="home-date">
          {formatKDate(today, true)}
        </p>
        <h1 className="mt-1 text-[1.625rem] font-bold leading-tight tracking-[-0.01em] text-ink lg:text-[2rem]" data-testid="home-greeting">
          {displayName ? `${displayName}님, ` : ''}
          {greeting(hour)}
        </h1>
      </header>

      {showOnboarding && <Onboarding />}

      {d.overdue.length > 0 && (
        <section aria-labelledby="overdue-title" className="rounded-[22px] bg-danger-soft px-4 pb-2 pt-4 sm:px-5" data-testid="overdue-section">
          <div className="flex items-center justify-between gap-2">
            <h2 id="overdue-title" className="flex items-center gap-2 text-[1.0625rem] font-bold text-danger">
              <AlertCircle size={20} aria-hidden="true" />
              마감이 지난 업무 {d.overdue.length}건
            </h2>
            {d.overdue.length > 3 && (
              <Link href="/tasks?filter=overdue" className="press inline-flex min-h-10 items-center rounded-xl px-2 text-[0.9375rem] font-semibold text-danger">
                모두 보기
                <ChevronRight size={17} aria-hidden="true" />
              </Link>
            )}
          </div>
          <ul className="divide-y divide-danger/10">
            {d.overdue.slice(0, 3).map((t) => (
              <li key={t.id}>
                <TaskRow task={t} />
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_360px] lg:gap-8">
        <div className="min-w-0 space-y-6 lg:space-y-8">
          <section aria-label="오늘 요약" className="rounded-[24px] bg-soft p-1.5 sm:p-2" data-testid="home-summary">
            <div className="flex divide-x divide-[color-mix(in_srgb,var(--t-primary)_14%,transparent)]">
              <Stat
                href="/tasks?filter=today"
                label="오늘 할 일"
                value={d.todays.length}
                sub={d.overdue.length ? `마감 지남 ${d.overdue.length}` : undefined}
                icon={SquareCheckBig}
                testId="stat-today"
                big={simple}
              />
              <Stat
                href="/tasks?status=waiting"
                label="회신 대기"
                value={d.waiting.length}
                sub={d.checks.length ? `확인 필요 ${d.checks.length}` : undefined}
                icon={Reply}
                testId="stat-waiting"
                big={simple}
              />
              <Stat
                href="/calendar?view=week"
                label="이번 주 일정"
                value={d.week.length}
                sub={d.week.length ? '일요일까지' : undefined}
                icon={CalendarDays}
                testId="stat-week"
                big={simple}
              />
            </div>
          </section>

          <QuickAdd />

          <section aria-labelledby="prio-title" data-testid="priority-section">
            <SectionHeader id="prio-title" title="오늘의 우선 업무" href="/tasks" />
            <Card className="px-4 sm:px-5">
              {d.priorities.length === 0 ? (
                <EmptyState
                  compact
                  icon={ClipboardCheck}
                  title="지금 급한 업무가 없어요"
                  description="마감이 가깝거나 중요 표시한 업무가 생기면 여기에 최대 3건만 보여드려요."
                />
              ) : (
                <ul className="divide-y divide-line">
                  {d.priorities.map((p) => (
                    <li key={p.task.id}>
                      <TaskRow task={p.task} reason={simple ? undefined : p.reasons.slice(0, 2).join(' · ')} large={simple} />
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </section>

          {d.checks.length > 0 && (
            <section aria-labelledby="wait-title" data-testid="waiting-check-section">
              <SectionHeader id="wait-title" title={`회신 확인이 필요해요 ${d.checks.length}건`} href="/tasks?status=waiting" />
              <Card className="px-4 sm:px-5">
                <ul className="divide-y divide-line">
                  {d.checks.slice(0, simple ? 2 : 3).map(({ task }) => (
                    <li key={task.id}>
                      <TaskRow task={task} />
                    </li>
                  ))}
                </ul>
              </Card>
            </section>
          )}

          {!simple && (
            <section aria-labelledby="week-title" data-testid="week-section">
              <SectionHeader id="week-title" title="이번 주 일정" href="/calendar?view=week" />
              <Card className="px-4 sm:px-5">
                {d.week.length === 0 ? (
                  <EmptyState
                    compact
                    icon={CalendarDays}
                    title="남은 일정이 없어요"
                    action={
                      <button type="button" onClick={() => ui.newEvent()} className="press min-h-11 rounded-xl px-3 font-semibold text-soft-fg">
                        일정 추가
                      </button>
                    }
                  />
                ) : (
                  <ul className="divide-y divide-line">
                    {d.week.slice(0, 4).map((o) => (
                      <li key={`${o.event.id}:${o.date}`}>
                        <EventRow ev={o.event} date={o.date} showDate />
                      </li>
                    ))}
                  </ul>
                )}
              </Card>
            </section>
          )}
        </div>

        <div className="min-w-0 space-y-6 lg:space-y-8">
          <section aria-labelledby="ai-title" className="rounded-[22px] bg-surface p-4 shadow-1 sm:p-5" data-testid="ai-card">
            <div className="flex items-center gap-2">
              <span className="grid h-9 w-9 place-items-center rounded-xl bg-ai-soft text-ai">
                <Sparkles size={19} aria-hidden="true" />
              </span>
              <h2 id="ai-title" className="text-[1.0625rem] font-bold text-ink">
                AI 업무 브리핑
              </h2>
            </div>
            <p className="mt-3 text-[1rem] leading-relaxed text-ink-2" data-testid="ai-card-headline">
              {d.briefing.insufficient ? '업무나 일정을 등록하면 오늘 먼저 볼 일을 정리해 드려요.' : d.briefing.headline}
            </p>
            <div className="mt-3">
              <AIModeTag />
            </div>
            <div className="mt-4 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => ui.openAI('ai.today_briefing')}
                className="press inline-flex min-h-12 items-center justify-center gap-1.5 rounded-2xl bg-ai px-3 text-[0.9375rem] font-semibold text-white"
                data-testid="ai-briefing-open"
              >
                <Sparkles size={17} aria-hidden="true" />
                브리핑 보기
              </button>
              <button
                type="button"
                onClick={() => ui.openAI('ai.followup_check')}
                className="press inline-flex min-h-12 items-center justify-center gap-1.5 rounded-2xl bg-ai-soft px-3 text-[0.9375rem] font-semibold text-ai"
                data-testid="ai-followup-open"
              >
                <ScanSearch size={17} aria-hidden="true" />
                누락 점검
              </button>
            </div>
          </section>

          <section aria-labelledby="biz-title" data-testid="biz-section">
            <SectionHeader id="biz-title" title="사업체 현황" href="/businesses" />
            {d.bizList.length === 0 ? (
              <Card className="px-4">
                <EmptyState
                  compact
                  icon={ClipboardCheck}
                  title="등록된 사업체가 없어요"
                  action={
                    <button type="button" onClick={() => ui.newBusiness()} className="press min-h-11 rounded-xl px-3 font-semibold text-soft-fg">
                      사업체 추가
                    </button>
                  }
                />
              </Card>
            ) : (
              <Card className="overflow-hidden">
                <ul className="divide-y divide-line">
                  {d.bizList.map((b) => {
                    const ms = milestones.filter((m) => m.business_id === b.id);
                    const prog = businessProgress(ms);
                    const next = nextTaskOf(tasks, b.id, today);
                    const sub =
                      b.status === 'preparing' && prog.total > 0
                        ? `${prog.done}/${prog.total} 단계${prog.current ? ` · ${prog.current.title}` : ' · 모두 완료'}`
                        : next
                          ? `다음: ${next.title}`
                          : '열린 업무 없음';
                    return (
                      <li key={b.id}>
                        <Link
                          href={`/businesses/${b.id}`}
                          className="press flex min-h-[68px] items-center gap-3 px-4 py-3 hover:bg-surface-2 sm:px-5"
                          data-testid="home-biz-row"
                        >
                          <BizIcon biz={b} size="sm" />
                          <span className="min-w-0 flex-1">
                            <span className="flex items-center gap-2">
                              <span className="truncate text-[1rem] font-semibold text-ink">{b.name}</span>
                            </span>
                            {!simple && <span className="block truncate text-[0.875rem] text-ink-3">{sub}</span>}
                          </span>
                          <StatusPill status={b.status} />
                          <ChevronRight size={18} className="shrink-0 text-ink-3" aria-hidden="true" />
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </Card>
            )}
          </section>
        </div>
      </div>

      <Fab label="업무 추가" onClick={() => ui.newTask()} />
    </div>
  );
}
