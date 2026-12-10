'use client';
/**
 * 목록 항목 — 홈·업무·일정·사업체 화면이 같은 항목 컴포넌트를 사용
 * 행은 카드 가장자리까지 눌림 면을 쓰고, 구분선은 내용 시작 위치부터 그린다(list-inset).
 */
import { Check, ChevronRight, Clock3, Flag, MapPin, Pin, Repeat, Reply } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { toggleTaskDone } from '@/lib/actions';
import { dueInfo, formatShortDate, relativeTime } from '@/lib/dates';
import { STATUS_LABEL, waitingInfo } from '@/lib/domain';
import { useToday } from '@/lib/hooks';
import { useData } from '@/lib/store';
import { ui } from '@/lib/ui';
import type { CalEvent, Note, Task } from '@/lib/types';
import { BIZ_COLORS, BizChip } from './biz/visual';
import { cx } from './ui/primitives';

function useBiz(id: string | null) {
  return useData((s) => (id ? s.businesses.find((b) => b.id === id) : undefined));
}

/** 카드 안 목록(구분선은 내용 시작 위치부터) */
export function RowList({ children, className, label, testId }: { children: ReactNode; className?: string; label?: string; testId?: string }) {
  return (
    <ul className={cx('list-inset', className)} aria-label={label} data-testid={testId}>
      {children}
    </ul>
  );
}

export function TaskCheck({ task, size = 'md' }: { task: Task; size?: 'md' | 'lg' }) {
  const done = task.status === 'done';
  const [pop, setPop] = useState(false);
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={done}
      aria-label={done ? `'${task.title}' 완료 취소` : `'${task.title}' 완료`}
      data-testid="task-check"
      onClick={(e) => {
        e.stopPropagation();
        setPop(!done);
        void toggleTaskDone(task);
      }}
      className="press -m-1.5 grid h-11 w-11 shrink-0 place-items-center rounded-full"
    >
      <span
        className={cx(
          'grid place-items-center rounded-full border-2 transition-colors duration-150',
          size === 'lg' ? 'h-7 w-7' : 'h-[1.375rem] w-[1.375rem]',
          done ? 'border-primary bg-primary text-primary-fg' : 'border-line-strong bg-surface hover:border-primary',
        )}
      >
        {done && <Check size={size === 'lg' ? 17 : 14} strokeWidth={3} className={pop ? 'anim-check' : ''} aria-hidden="true" />}
      </span>
    </button>
  );
}

const DUE_TONE: Record<string, string> = {
  overdue: 'text-danger font-semibold',
  today: 'text-soft-fg font-semibold',
  soon: 'text-ink-2',
  later: 'text-ink-3',
  none: 'text-ink-3',
};

export function TaskRow({
  task,
  showBiz = true,
  reason,
  large,
}: {
  task: Task;
  showBiz?: boolean;
  /** 우선 업무 근거 등 보조 설명 */
  reason?: string;
  large?: boolean;
}) {
  const today = useToday();
  const biz = useBiz(task.business_id);
  const done = task.status === 'done';
  const due = dueInfo(task.due_on, today);
  const w = task.status === 'waiting' ? waitingInfo(task, today) : null;
  const note = reason ?? (w?.needsCheck ? w.reason : undefined);
  return (
    <div className="tap flex items-start gap-3 pl-4 sm:pl-5" data-testid="task-row" data-task-id={task.id} data-status={task.status}>
      <div className="pt-3.5">
        <TaskCheck task={task} size={large ? 'lg' : 'md'} />
      </div>
      <button
        type="button"
        onClick={() => ui.editTask(task.id)}
        className="row-line-target min-w-0 flex-1 py-3.5 pr-4 text-left sm:pr-5"
        data-testid="task-open"
      >
        <span
          className={cx(
            'block break-any font-semibold leading-snug',
            large ? 'text-[1.125rem]' : 'text-[1rem]',
            done ? 'text-ink-3 line-through decoration-ink-3/60' : 'text-ink',
          )}
        >
          {task.priority === 'high' && !done && (
            <span className="mr-1.5 inline-flex translate-y-[-1px] items-center gap-0.5 align-middle text-[0.8125rem] font-bold text-danger">
              <Flag size={13} strokeWidth={2.4} aria-hidden="true" />
              중요
            </span>
          )}
          {task.title}
        </span>
        <span className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[0.875rem]">
          {showBiz && <BizChip biz={biz} scope={task.scope} />}
          {task.status === 'doing' && <span className="font-semibold text-info">{STATUS_LABEL.doing}</span>}
          {task.status === 'waiting' && (
            <span className={cx('inline-flex items-center gap-1 font-semibold', w?.needsCheck ? 'text-warning' : 'text-ink-2')}>
              <Reply size={14} aria-hidden="true" />
              {task.waiting_on ? `${task.waiting_on} 회신 대기` : '회신 대기'}
              {w?.days !== null && w?.days !== undefined && <span className="tnum font-medium">· {w.days}일째</span>}
            </span>
          )}
          {!done && task.due_on && (
            <span className={cx('tnum inline-flex items-center gap-1', DUE_TONE[due.tone])}>
              <Clock3 size={14} aria-hidden="true" />
              {due.label}
              {task.due_time && ` ${task.due_time}`}
            </span>
          )}
          {done && task.completed_at && <span className="text-ink-3">{relativeTime(task.completed_at)} 완료</span>}
          {task.recurrence && (
            <span className="inline-flex items-center text-ink-3" title="반복 업무">
              <Repeat size={14} aria-label="반복" />
            </span>
          )}
        </span>
        {note && <span className="mt-1 block text-[0.875rem] text-ink-3">{note}</span>}
      </button>
    </div>
  );
}

export function TaskList({ tasks, showBiz = true, large }: { tasks: Task[]; showBiz?: boolean; large?: boolean }) {
  return (
    <RowList>
      {tasks.map((t) => (
        <li key={t.id} className="anim-in">
          <TaskRow task={t} showBiz={showBiz} large={large} />
        </li>
      ))}
    </RowList>
  );
}

export function EventRow({ ev, date, showDate, showBiz = true }: { ev: CalEvent; date: string; showDate?: boolean; showBiz?: boolean }) {
  const today = useToday();
  const biz = useBiz(ev.business_id);
  const c = biz ? (BIZ_COLORS[biz.color] ?? BIZ_COLORS.violet) : BIZ_COLORS.slate;
  return (
    <button
      type="button"
      onClick={() => ui.editEvent(ev.id, date)}
      className="tap flex w-full items-stretch gap-3 pl-4 text-left sm:pl-5"
      data-testid="event-row"
    >
      <span className="w-[4.25rem] shrink-0 py-3.5 text-[0.875rem]">
        {showDate && <span className="block font-semibold text-ink">{formatShortDate(date, today)}</span>}
        <span className={cx('tnum block', showDate ? 'text-ink-3' : 'font-semibold text-ink-2')}>
          {ev.all_day || !ev.start_time ? '종일' : ev.start_time}
        </span>
      </span>
      <span className="row-line-target flex min-w-0 flex-1 gap-3 py-3.5 pr-4 sm:pr-5">
        <span className="mt-0.5 w-[3px] shrink-0 self-stretch rounded-full" style={{ background: c.fg }} aria-hidden="true" />
        <span className="min-w-0 flex-1">
          <span className="block break-any text-[1rem] font-semibold text-ink">{ev.title}</span>
          <span className="mt-0.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[0.875rem] text-ink-3">
            {showBiz && <BizChip biz={biz} scope={ev.scope} />}
            {!ev.all_day && ev.end_time && <span className="tnum">~{ev.end_time}</span>}
            {ev.location && (
              <span className="inline-flex items-center gap-0.5">
                <MapPin size={13} aria-hidden="true" />
                {ev.location}
              </span>
            )}
            {ev.recurrence && <Repeat size={13} aria-label="반복 일정" />}
          </span>
        </span>
      </span>
    </button>
  );
}

export function NoteRow({ note, showBiz = true }: { note: Note; showBiz?: boolean }) {
  const biz = useBiz(note.business_id);
  const lines = note.body.split('\n').filter((l) => l.trim());
  return (
    <button
      type="button"
      onClick={() => ui.editNote(note.id)}
      className="press block w-full rounded-[20px] bg-surface p-4 text-left shadow-1 hover:bg-surface-2/60 sm:p-5"
      data-testid="note-row"
    >
      <span className="flex items-start gap-2">
        <span className="min-w-0 flex-1">
          <span className="block break-any text-[1rem] font-semibold leading-snug text-ink">{lines[0] ?? ''}</span>
          {lines.length > 1 && (
            <span className="mt-1 line-clamp-2 block break-any text-[0.9375rem] leading-relaxed text-ink-2">{lines.slice(1).join(' ')}</span>
          )}
        </span>
        {note.pinned && <Pin size={16} className="mt-1 shrink-0 text-soft-fg" aria-label="고정됨" />}
      </span>
      <span className="mt-3 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[0.8125rem] text-ink-3">
        {showBiz && <BizChip biz={biz} scope={note.scope} />}
        <span>{relativeTime(note.updated_at)}</span>
        {note.converted_task_id && <span className="font-semibold text-soft-fg">업무로 전환됨</span>}
      </span>
    </button>
  );
}

export function MoreLink({ onClick, children, testId }: { onClick: () => void; children: React.ReactNode; testId?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      data-testid={testId}
      className="press mt-1 inline-flex min-h-11 items-center gap-0.5 rounded-xl px-1 text-[0.9375rem] font-semibold text-ink-2 hover:text-ink"
    >
      {children}
      <ChevronRight size={17} aria-hidden="true" />
    </button>
  );
}
