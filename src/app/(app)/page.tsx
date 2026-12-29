'use client';
/**
 * 홈 — 10초 안에 오늘 핵심 업무 파악
 * 순서: 날짜·인사·핵심 숫자 → (있을 때만) 마감 지난 업무 → 먼저 할 일 3건(+바로 추가)
 *       → (있을 때만) 회신 대기 → 이번 주 일정 → 내 사업체
 * 빈 상태는 카드를 반복하지 않고 한 줄로 안내한다. PC는 2단(왼쪽 업무, 오른쪽 사업체).
 */
import Link from 'next/link';
import { useMemo } from 'react';
import { AlertCircle, ChevronRight, Sparkles } from 'lucide-react';
import { AI_MODE_LABEL, runTodayBriefing } from '@/lib/ai';
import { formatKDate } from '@/lib/dates';
import {
  alive,
  businessProgress,
  nextTaskOf,
  overdueTasks,
  rankTasks,
  firstOfEach,
  remainingWeekEvents,
  sortBusinesses,
  todayTasks,
  waitingNeedingCheck,
  waitingTasks,
  isCorpNamePending,
} from '@/lib/domain';
import { GREETINGS, useGreeting } from '@/lib/greeting';
import { useToday } from '@/lib/hooks';
import { usePrefs } from '@/lib/prefs';
import { useData } from '@/lib/store';
import { ui } from '@/lib/ui';
import type { Business, Milestone, Task } from '@/lib/types';
import { BizIcon } from '@/components/biz/visual';
import { AxLink } from '@/components/biz/AxLink';
import { EventRow, RowList, TaskRow } from '@/components/items';
import { QuickAdd } from '@/components/QuickAdd';
import { Onboarding } from '@/components/Onboarding';
import { DemoNotice } from '@/components/DemoNotice';
import { Fab } from '@/components/ui/Fab';
import { Card, cx, SectionHeader } from '@/components/ui/primitives';

function Metric({
  href,
  label,
  value,
  sub,
  subTone = 'warning',
  testId,
}: {
  href: string;
  label: string;
  value: number;
  sub?: string;
  subTone?: 'warning' | 'danger';
  testId: string;
}) {
  return (
    <Link href={href} className="press tap flex min-w-0 flex-1 flex-col rounded-2xl px-2 py-2.5 sm:px-3 lg:px-4" data-testid={testId}>
      <span className="truncate text-[0.875rem] font-medium text-ink-3">{label}</span>
      <span className="tnum mt-0.5 text-[1.75rem] font-bold leading-tight tracking-[-0.02em] text-ink" data-testid={`${testId}-value`}>
        {value}
        <span className="ml-0.5 text-[1rem] font-semibold text-ink-3">건</span>
      </span>
      <span className={cx('min-h-5 truncate text-[0.8125rem] font-semibold', subTone === 'danger' ? 'text-danger' : 'text-warning')}>{sub ?? ''}</span>
    </Link>
  );
}

function BizLine({ b, milestones, tasks, today, simple }: { b: Business; milestones: Milestone[]; tasks: Task[]; today: string; simple: boolean }) {
  const prog = businessProgress(milestones.filter((m) => m.business_id === b.id));
  const next = nextTaskOf(tasks, b.id, today);
  const pending = isCorpNamePending(b);
  const sub =
    b.status === 'preparing' && prog.total > 0
      ? prog.current
        ? `${pending ? '' : '설립 준비 · '}지금 ${prog.current.title} (${prog.done}/${prog.total})`
        : `설립 단계 모두 완료 (${prog.done}/${prog.total})`
      : next
        ? `다음: ${next.title}`
        : '열린 업무 없음';
  return (
    <li className="flex items-stretch">
      <Link href={`/businesses/${b.id}`} prefetch className="tap flex min-w-0 flex-1 items-center gap-3 pl-4 sm:pl-5" data-testid="home-biz-row">
        <BizIcon biz={b} size="sm" />
        <span className="row-line-target flex min-h-[64px] min-w-0 flex-1 flex-col justify-center py-2.5 pr-2">
          <span className="truncate text-[1rem] font-semibold text-ink">{b.name}</span>
          {(pending || !simple) && (
            <span className="truncate text-[0.875rem] text-ink-3">
              {pending && <span data-testid="corp-name-pending">법인명 미정</span>}
              {pending && !simple && ' · '}
              {!simple && sub}
            </span>
          )}
        </span>
      </Link>
      <span className="row-line-target flex shrink-0 items-center gap-1 pr-3 sm:pr-4">
        <AxLink biz={b} testId="home-biz-ax" />
        <ChevronRight size={18} className="text-ink-3" aria-hidden="true" />
      </span>
    </li>
  );
}

export default function HomePage() {
  const today = useToday();
  const greeting = useGreeting();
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
    // 위 '마감 지난 업무'와 아래 '회신 대기'에 보이는 업무는 '먼저 할 일'에서 반복하지 않는다
    const shownOverdue = new Set(overdue.slice(0, 3).map((t) => t.id));
    const ranked = rankTasks(
      live.filter((t) => !shownOverdue.has(t.id) && t.status !== 'waiting'),
      today,
    );
    const checkIds = new Set(checks.map((c) => c.task.id));
    const waitingShown = [...checks.map((c) => c.task), ...waiting.filter((t) => !checkIds.has(t.id))];
    const bizList = sortBusinesses(alive(businesses).filter((b) => b.status !== 'inactive'));
    const briefing = runTodayBriefing({ tasks, events, businesses, milestones });
    const openCount = live.filter((t) => t.status !== 'done').length;
    return { overdue, todays, waiting, checks, waitingShown, week, ranked, bizList, briefing, openCount };
  }, [tasks, events, businesses, milestones, today]);

  const displayName = name?.trim();
  const showOnboarding = mode === 'live' && alive(businesses).length === 0;
  // 숫자를 눌렀을 때 빈 날이 아니라 남은 첫 일정이 있는 날이 열리게
  const weekHref = `/calendar?view=week${d.week.length && d.week[0].date !== today ? `&date=${d.week[0].date}` : ''}`;
  // 간편 보기에서는 오늘 일정만. 4건까지 보이되 오늘 일정은 빠뜨리지 않는다
  const weekList = firstOfEach(simple ? d.week.filter((o) => o.date === today) : d.week).filter((o, i) => i < 4 || o.date === today);
  const top = d.ranked.slice(0, 3);
  const rest = d.ranked.length - top.length;
  // 간편 보기에서도 확인이 필요한 회신(실제 위험)은 숨기지 않는다
  const waitingList = simple ? d.checks.map((c) => c.task).slice(0, 3) : d.waitingShown.slice(0, 3);

  return (
    <div className="space-y-7 lg:space-y-9" data-testid="home">
      <DemoNotice />

      <header className="flex flex-col gap-4 pt-1 lg:flex-row lg:items-end lg:justify-between">
        <div className="min-w-0">
          <p className="text-[0.9375rem] font-medium text-ink-3" data-testid="home-date">
            {formatKDate(today, true)}
          </p>
          <h1 className="mt-1 text-balance text-[1.625rem] font-bold leading-tight tracking-[-0.02em] text-ink lg:text-[2rem]" data-testid="home-greeting">
            {displayName ? `${displayName}님, ` : ''}
            {/* 서버에서 그린 첫 화면에서는 보이지 않는 문장으로 자리만 잡고(줄이 밀리지 않게), 브라우저에서 고른 문장을 보인다 */}
            {greeting ?? <span className="invisible">{GREETINGS[0]}</span>}
          </h1>
        </div>
        {/* 첫 등록 전(서버, 사업체·기록 0)에는 0만 있는 요약 대신 등록 안내를 바로 보인다 */}
        {!(showOnboarding && d.openCount === 0 && d.week.length === 0) && (
        <nav aria-label="오늘 요약" className="flex rounded-[22px] bg-surface p-1.5 lg:w-[380px] lg:shrink-0 xl:w-[460px]" data-testid="home-summary">
          <Metric
            href="/tasks?filter=today"
            label="오늘 할 일"
            value={d.todays.length}
            sub={d.overdue.length ? `마감 지남 ${d.overdue.length}` : undefined}
            subTone="danger"
            testId="stat-today"
          />
          <Metric
            href="/tasks?status=waiting"
            label="회신 대기"
            value={d.waiting.length}
            sub={d.checks.length ? `확인 필요 ${d.checks.length}` : undefined}
            testId="stat-waiting"
          />
          <Metric href={weekHref} label="이번 주 일정" value={d.week.length} testId="stat-week" />
        </nav>
        )}
      </header>

      {showOnboarding && <Onboarding />}

      {d.overdue.length > 0 && (
        <section aria-labelledby="overdue-title" className="overflow-hidden rounded-[20px] bg-danger-soft" data-testid="overdue-section">
          <div className="flex items-center justify-between gap-2 px-4 pt-3.5 sm:px-5">
            <h2 id="overdue-title" className="flex items-center gap-2 text-[1.0625rem] font-bold text-danger">
              <AlertCircle size={20} aria-hidden="true" />
              마감이 지난 업무 {d.overdue.length}건
            </h2>
            {d.overdue.length > 3 && (
              <Link href="/tasks?filter=overdue" className="press -mr-2 inline-flex min-h-11 items-center rounded-xl px-2 text-[0.9375rem] font-semibold text-danger">
                모두 보기
                <ChevronRight size={17} aria-hidden="true" />
              </Link>
            )}
          </div>
          <RowList className="pb-1">
            {d.overdue.slice(0, 3).map((t) => (
              <li key={t.id}>
                <TaskRow task={t} />
              </li>
            ))}
          </RowList>
        </section>
      )}

      <div className="grid grid-cols-1 gap-7 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] xl:grid-cols-[minmax(0,1fr)_minmax(320px,380px)] xl:gap-8">
        <div className="min-w-0 space-y-7 lg:space-y-9">
          <section aria-labelledby="prio-title" data-testid="priority-section">
            <SectionHeader
              id="prio-title"
              title="먼저 할 일"
              action={
                <button
                  type="button"
                  onClick={() => ui.openAI('ai.today_briefing')}
                  className="press -mr-2 ml-auto inline-flex min-h-11 items-center gap-1 rounded-full px-3 text-[0.9375rem] font-semibold text-ai hover:bg-ai-soft"
                  data-testid="ai-briefing-open"
                >
                  <Sparkles size={17} aria-hidden="true" />
                  AI 브리핑
                </button>
              }
            />
            <Card className="overflow-hidden">
              {top.length === 0 ? (
                <p className="px-4 pb-3 pt-4 text-[1rem] text-ink-2 sm:px-5" data-testid="today-empty">
                  {d.openCount === 0 ? '아직 등록된 업무가 없어요. 제목만 적어도 바로 저장돼요.' : '지금 급한 업무는 없어요.'}
                </p>
              ) : (
                <RowList>
                  {top.map((p) => (
                    <li key={p.task.id} className="anim-in">
                      {/* 근거(오늘 마감·중요 등)는 줄 안의 표시와 겹쳐 화면만 길어지므로 'AI 브리핑'에서만 보여 준다 */}
                      <TaskRow task={p.task} large={simple} />
                    </li>
                  ))}
                </RowList>
              )}
              <QuickAdd variant="inline" ownerSelectable />
              {!d.briefing.insufficient && !simple && (
                <button
                  type="button"
                  onClick={() => ui.openAI('ai.today_briefing')}
                  className="tap flex min-h-12 w-full items-center gap-2.5 border-t border-line px-4 py-2.5 text-left sm:px-5"
                  data-testid="ai-card"
                >
                  <Sparkles size={17} className="shrink-0 text-ai" aria-hidden="true" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[0.9375rem] text-ink-2" data-testid="ai-card-headline">
                      {d.briefing.headline}
                    </span>
                    {/* 모든 AI 결과에 방식 표시 유지 (CLAUDE.md §2-8) */}
                    <span className="block text-[0.8125rem] text-ink-3" data-testid="ai-mode">
                      {AI_MODE_LABEL}
                    </span>
                  </span>
                  <ChevronRight size={17} className="shrink-0 text-ink-3" aria-hidden="true" />
                </button>
              )}
            </Card>
            {rest > 0 && (
              <Link href="/tasks" className="press mt-1.5 inline-flex min-h-11 items-center gap-0.5 rounded-xl px-1 text-[0.9375rem] font-semibold text-ink-2" data-testid="priority-more">
                나머지 {rest}건 모두 보기
                <ChevronRight size={17} aria-hidden="true" />
              </Link>
            )}
          </section>

          {waitingList.length > 0 && (
            <section aria-labelledby="wait-title" data-testid="waiting-section">
              <SectionHeader
                id="wait-title"
                title={
                  <>
                    회신 기다리는 중 <span className="tnum text-ink-3">{d.waiting.length}</span>
                  </>
                }
                href="/tasks?status=waiting"
              />
              <Card className="overflow-hidden">
                <RowList>
                  {waitingList.map((t) => (
                    <li key={t.id}>
                      <TaskRow task={t} />
                    </li>
                  ))}
                </RowList>
              </Card>
            </section>
          )}

          {(!simple || weekList.length > 0) && (
            <section aria-labelledby="week-title" data-testid={simple ? 'today-events' : 'week-section'}>
              <SectionHeader id="week-title" title={simple ? '오늘 일정' : '이번 주 일정'} href={weekHref} />
              {d.week.length === 0 ? (
                <div className="flex items-center justify-between gap-3 px-1" data-testid="week-empty">
                  <p className="text-[1rem] text-ink-3">이번 주 남은 일정이 없어요</p>
                  <button type="button" onClick={() => ui.newEvent()} className="press min-h-11 shrink-0 rounded-xl px-3 text-[0.9375rem] font-semibold text-soft-fg hover:bg-surface">
                    일정 추가
                  </button>
                </div>
              ) : (
                <Card className="overflow-hidden">
                  <RowList>
                    {weekList.map((o) => (
                      <li key={`${o.event.id}:${o.date}`}>
                        <EventRow ev={o.event} date={o.date} showDate />
                      </li>
                    ))}
                  </RowList>
                </Card>
              )}
            </section>
          )}
        </div>

        {!showOnboarding && (
          <div className="min-w-0">
            <section aria-labelledby="biz-title" data-testid="biz-section">
              <SectionHeader id="biz-title" title="내 사업체" href="/businesses" />
              {d.bizList.length === 0 ? (
                <div className="flex items-center justify-between gap-3 px-1">
                  <p className="text-[1rem] text-ink-3">등록된 사업체가 없어요</p>
                  <button type="button" onClick={() => ui.newBusiness()} className="press min-h-11 shrink-0 rounded-xl px-3 text-[0.9375rem] font-semibold text-soft-fg hover:bg-surface">
                    사업체 추가
                  </button>
                </div>
              ) : (
                <Card className="overflow-hidden">
                  <RowList>
                    {d.bizList.map((b) => (
                      <BizLine key={b.id} b={b} milestones={milestones} tasks={tasks} today={today} simple={simple} />
                    ))}
                  </RowList>
                </Card>
              )}
            </section>
          </div>
        )}
      </div>

      <Fab label="업무 추가" onClick={() => ui.newTask()} />
    </div>
  );
}
