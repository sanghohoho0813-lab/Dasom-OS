'use client';
/**
 * 일정 — 단순 월간 달력(월요일 시작) + 선택한 날짜 목록
 * - 업무 마감일은 따로 입력하지 않아도 달력에 함께 보인다(중복 입력 없음)
 * - 간편하게 보기: 이번 주 7일 띠 + 목록
 * - 주소: ?date=YYYY-MM-DD  ?view=week  ?biz=<id>|self|personal|common (업무·메모와 같은 구분 필터)
 */
import { Suspense, useMemo } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { CalendarPlus, ChevronLeft, ChevronRight } from 'lucide-react';
import {
  WEEKDAYS_KO,
  addDays,
  addMonths,
  formatKDate,
  isValidISODate,
  monthMatrix,
  monthOf,
  startOfWeek,
  toISODate,
} from '@/lib/dates';
import { alive, expandEvents, matchesOwner, ownerPresetFor } from '@/lib/domain';
import { useToday } from '@/lib/hooks';
import { usePrefs } from '@/lib/prefs';
import { useData } from '@/lib/store';
import { ui } from '@/lib/ui';
import type { Business } from '@/lib/types';
import { BIZ_COLORS } from '@/components/biz/visual';
import { EventRow, RowList, TaskRow } from '@/components/items';
import { OwnerFilterBar, useCreateFilter, useFilterBusinesses, useOwnerFilterParam } from '@/components/OwnerFilter';
import { Fab } from '@/components/ui/Fab';
import { Button, Card, cx, IconButton, PageTitle } from '@/components/ui/primitives';

const MON_FIRST = [1, 2, 3, 4, 5, 6, 0];

function CalendarInner() {
  const sp = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const today = useToday();
  const density = usePrefs((s) => s.density);
  const tasks = useData((s) => s.tasks);
  const events = useData((s) => s.events);
  const businesses = useData((s) => s.businesses);

  const [owner, setOwner] = useOwnerFilterParam();
  const filterBiz = useFilterBusinesses(owner);
  const showBiz = owner === 'all' || owner === 'self';
  const newPreset = ownerPresetFor(useCreateFilter(owner));
  const dateParam = sp.get('date');
  const selected = dateParam && isValidISODate(dateParam) ? dateParam : today;
  const weekMode = density === 'simple' || sp.get('view') === 'week';

  const go = (date: string, view?: 'week' | null) => {
    const next = new URLSearchParams(sp.toString());
    if (date === today) next.delete('date');
    else next.set('date', date);
    if (view === null) next.delete('view');
    else if (view) next.set('view', view);
    const s = next.toString();
    router.replace(s ? `${pathname}?${s}` : pathname, { scroll: false });
  };

  const { y, m } = monthOf(selected);
  const weeks = useMemo(() => (weekMode ? [Array.from({ length: 7 }, (_, i) => addDays(startOfWeek(selected), i))] : monthMatrix(y, m)), [weekMode, selected, y, m]);
  const rangeStart = weeks[0][0];
  const rangeEnd = weeks[weeks.length - 1][6];

  const bizById = useMemo(() => new Map(businesses.map((b) => [b.id, b] as const)), [businesses]);
  const occ = useMemo(
    () => expandEvents(events.filter((e) => matchesOwner(e, owner)), rangeStart, rangeEnd),
    [events, owner, rangeStart, rangeEnd],
  );
  const dueTasks = useMemo(
    () => alive(tasks).filter((t) => t.due_on && t.due_on >= rangeStart && t.due_on <= rangeEnd && matchesOwner(t, owner)),
    [tasks, owner, rangeStart, rangeEnd],
  );

  const byDay = useMemo(() => {
    const map = new Map<string, { colors: string[]; ev: number; task: number; openTask: number }>();
    const get = (d: string) => {
      let v = map.get(d);
      if (!v) map.set(d, (v = { colors: [], ev: 0, task: 0, openTask: 0 }));
      return v;
    };
    const color = (b: Business | undefined) => (b ? (BIZ_COLORS[b.color] ?? BIZ_COLORS.violet).fg : BIZ_COLORS.slate.fg);
    for (const o of occ) {
      const v = get(o.date);
      v.ev += 1;
      if (v.colors.length < 3) v.colors.push(color(o.event.business_id ? bizById.get(o.event.business_id) : undefined));
    }
    for (const t of dueTasks) {
      const v = get(t.due_on!);
      v.task += 1;
      if (t.status !== 'done') v.openTask += 1;
    }
    return map;
  }, [occ, dueTasks, bizById]);

  const dayEvents = occ.filter((o) => o.date === selected);
  const dayTasks = dueTasks
    .filter((t) => t.due_on === selected)
    .sort((a, b) => Number(a.status === 'done') - Number(b.status === 'done') || (a.due_time ?? '99').localeCompare(b.due_time ?? '99'));

  const title = weekMode
    ? `${monthDay(rangeStart)} ~ ${monthDay(rangeEnd)}`
    : `${y}년 ${m}월`;
  const shift = (dir: -1 | 1) => (weekMode ? go(addDays(selected, dir * 7)) : go(addMonths(toISODate(y, m, 1), dir)));

  return (
    <div data-testid="calendar-page">
      <PageTitle
        title="일정"
        actions={
          <div className="hidden lg:block">
            <Button size="sm" variant="soft" icon={CalendarPlus} onClick={() => ui.newEvent({ ...newPreset, date: selected })}>
              일정 추가
            </Button>
          </div>
        }
      />

      <div className="mb-4">
        <OwnerFilterBar value={owner} onChange={setOwner} businesses={filterBiz} />
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] xl:grid-cols-[minmax(0,1fr)_380px] xl:gap-8">
        <Card className="p-3 sm:p-4" data-testid={weekMode ? 'week-strip' : 'month-grid'}>
          <div className="mb-2 flex items-center gap-1">
            <h2 className="tnum min-w-0 flex-1 pl-2 text-[1.125rem] font-bold leading-tight text-ink" data-testid="calendar-title" aria-live="polite">
              {title}
            </h2>
            <Button size="sm" variant="ghost" onClick={() => go(today)} disabled={selected === today} data-testid="calendar-today">
              오늘
            </Button>
            <IconButton icon={ChevronLeft} label={weekMode ? '이전 주' : '이전 달'} onClick={() => shift(-1)} data-testid="calendar-prev" />
            <IconButton icon={ChevronRight} label={weekMode ? '다음 주' : '다음 달'} onClick={() => shift(1)} data-testid="calendar-next" />
          </div>

          <div role="grid" aria-label={title}>
            <div role="row" className="grid grid-cols-7">
              {MON_FIRST.map((wd) => (
                <div
                  role="columnheader"
                  key={wd}
                  className={cx('py-1.5 text-center text-[0.8125rem] font-semibold', wd === 0 ? 'text-danger' : wd === 6 ? 'text-info' : 'text-ink-3')}
                >
                  {WEEKDAYS_KO[wd]}
                </div>
              ))}
            </div>
            {weeks.map((week) => (
              <div role="row" key={week[0]} className="grid grid-cols-7">
                {week.map((day, i) => {
                  const inMonth = weekMode || monthOf(day).m === m;
                  const info = byDay.get(day);
                  const isSel = day === selected;
                  const isToday = day === today;
                  const dnum = Number(day.slice(8));
                  const label = `${formatKDate(day)}${info?.ev ? `, 일정 ${info.ev}건` : ''}${info?.openTask ? `, 마감 업무 ${info.openTask}건` : ''}`;
                  return (
                    <div role="gridcell" key={day} aria-selected={isSel}>
                      <button
                        type="button"
                        onClick={() => go(day)}
                        aria-label={label}
                        aria-current={isToday ? 'date' : undefined}
                        data-testid={`day-${day}`}
                        className={cx(
                          'press flex w-full flex-col items-center gap-1 rounded-2xl pb-1.5 pt-1.5',
                          weekMode ? 'min-h-[76px]' : 'min-h-[58px] sm:min-h-[72px]',
                          isSel ? 'bg-active' : 'hover:bg-surface-2',
                        )}
                      >
                        <span
                          className={cx(
                            'tnum grid h-8 w-8 place-items-center rounded-full text-[0.9375rem]',
                            isToday ? 'bg-primary font-bold text-primary-fg' : isSel ? 'font-bold text-soft-fg' : inMonth ? 'font-medium text-ink' : 'text-ink-3',
                            !isToday && inMonth && i === 6 && 'text-danger',
                            !isToday && inMonth && i === 5 && 'text-info',
                          )}
                        >
                          {dnum}
                        </span>
                        <span className="flex h-2 items-center gap-0.5" aria-hidden="true">
                          {info?.colors.map((c, k) => (
                            <span key={k} className="h-1.5 w-1.5 rounded-full" style={{ background: c }} />
                          ))}
                          {info && info.openTask > 0 && <span className="h-1.5 w-1.5 rounded-full border border-ink-3" />}
                        </span>
                      </button>
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
          <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 px-2 text-[0.8125rem] text-ink-3 sm:gap-x-4">
            {/* 휴대폰은 왼쪽: 오른쪽에 두면 화면 높이에 따라 + 버튼에 가려진다 */}
            {density !== 'simple' && (
              <button type="button" className="press -ml-2 min-h-11 rounded-lg px-2 font-semibold text-ink-2 sm:order-last sm:-mr-2 sm:ml-auto" onClick={() => go(selected, weekMode ? null : 'week')}>
                {weekMode ? '월간 보기' : '주간 보기'}
              </button>
            )}
            <span className="inline-flex items-center gap-1.5">
              <span className="h-1.5 w-1.5 rounded-full bg-ink-3" aria-hidden="true" />
              일정(사업체 색)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-1.5 w-1.5 rounded-full border border-ink-3" aria-hidden="true" />
              마감 업무
            </span>
          </p>
        </Card>

        <section aria-labelledby="day-title" data-testid="day-panel">
          <div className="mb-2.5 flex min-h-10 items-center justify-between gap-2">
            <h2 id="day-title" className="text-[1.125rem] font-bold text-ink" data-testid="day-title">
              {selected === today ? `오늘 · ${formatKDate(selected)}` : formatKDate(selected, selected.slice(0, 4) !== today.slice(0, 4))}
            </h2>
            <button
              type="button"
              onClick={() => ui.newEvent({ ...newPreset, date: selected })}
              className="press inline-flex min-h-11 shrink-0 items-center gap-1 rounded-xl px-2 text-[0.9375rem] font-semibold text-soft-fg"
              data-testid="day-add-event"
            >
              <CalendarPlus size={17} aria-hidden="true" />이 날 일정
            </button>
          </div>
          {dayEvents.length === 0 && dayTasks.length === 0 ? (
            <p className="px-1 py-2 text-[1rem] text-ink-3" data-testid="day-empty">
              이 날은 일정과 마감 업무가 없어요
            </p>
          ) : (
            <div className="space-y-4">
              {dayEvents.length > 0 && (
                <Card className="overflow-hidden">
                  <RowList label="일정">
                    {dayEvents.map((o) => (
                      <li key={`${o.event.id}:${o.date}`}>
                        <EventRow ev={o.event} date={o.date} showBiz={showBiz} />
                      </li>
                    ))}
                  </RowList>
                </Card>
              )}
              {dayTasks.length > 0 && (
                <div>
                  <h3 className="mb-1.5 px-1 text-[0.9375rem] font-bold text-ink-2">이 날 마감 업무</h3>
                  <Card className="overflow-hidden">
                    <RowList>
                      {dayTasks.map((t) => (
                        <li key={t.id}>
                          <TaskRow task={t} showBiz={showBiz} />
                        </li>
                      ))}
                    </RowList>
                  </Card>
                </div>
              )}
            </div>
          )}
          <p className="mt-3 px-1 text-[0.8125rem] text-ink-3">세금 신고 등 법정 기한은 자동으로 넣지 않아요. 확인된 날짜만 직접 등록해 주세요.</p>
        </section>
      </div>

      <Fab label="일정 추가" onClick={() => ui.newEvent({ ...newPreset, date: selected })} testId="fab-event" />
    </div>
  );
}

/** 12.28 — 휴대폰에서도 주간 제목이 잘리지 않게 짧게 */
const monthDay = (d: string) => `${Number(d.slice(5, 7))}.${Number(d.slice(8))}`;

export default function CalendarPage() {
  return (
    <Suspense fallback={null}>
      <CalendarInner />
    </Suspense>
  );
}
