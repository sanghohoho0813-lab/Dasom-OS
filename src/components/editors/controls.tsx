'use client';
/** 입력 화면 공통 선택 컨트롤 — 업무·일정·메모 편집기가 같은 컨트롤을 사용 */
import { useEffect, useId, useLayoutEffect, useRef, useState, type ChangeEvent, type ReactNode } from 'react';
import { Building2, CalendarDays, type LucideIcon } from 'lucide-react';
import { addDays, formatShortDate } from '@/lib/dates';
import { alive, sortBusinesses } from '@/lib/domain';
import { useToday } from '@/lib/hooks';
import { useData } from '@/lib/store';
import type { Id, PersonalScope, Priority, Recurrence } from '@/lib/types';
import { BIZ_COLORS } from '../biz/visual';
import { cx } from '../ui/primitives';

export interface Owner {
  business_id: Id | null;
  scope: PersonalScope | null;
}

/** 연도 칸을 네 자리로 묶는다. 없으면 PC에서 날짜를 이어 적을 때 연도가 여섯 자리까지 먹어 엉뚱한 날짜가 된다 */
export const MAX_DATE = '9999-12-31';

/**
 * 날짜를 숫자로 이어 적는 동안에는 값이 비거나(월·일이 덜 찬 때) 연도가 '0020'처럼 된다.
 * 그때 값을 되돌리거나 저장하면 적던 것이 엉뚱한 날짜로 바뀌므로, 온전한 날짜가 될 때까지 입력칸에만 둔다.
 */
function useDateField(value: string | null, onChange: (v: string | null) => void, allowNone = true) {
  const [typing, setTyping] = useState<string | null>(null);
  return {
    type: 'date',
    max: MAX_DATE,
    value: typing ?? value ?? '',
    onChange: (e: ChangeEvent<HTMLInputElement>) => {
      const v = e.target.value;
      const whole = v ? v >= '1900' : allowNone;
      setTyping(whole ? null : v);
      if (whole) onChange(v || null);
    },
    onBlur: () => setTyping(null),
  };
}

const chipBase =
  'press inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full px-4 text-[0.9375rem] font-semibold whitespace-nowrap';
const chipOn = 'bg-primary text-primary-fg';
const chipOff = 'bg-surface-2 text-ink-2 hover:bg-surface-3';

/**
 * 편집 시트 맨 아래 버튼 줄. 시트의 아래 여백(pb-5)까지 덮어야 스크롤되는 내용이 버튼 밑으로 비치지 않는다.
 */
export const SHEET_FOOTER = 'sticky -bottom-5 -mx-5 -mb-5 flex gap-2 border-t border-line bg-surface px-5 pb-5 pt-3 lg:-mx-6 lg:rounded-b-[24px] lg:px-6';

/**
 * 저장하는 동안 입력을 잠근다. 연결이 느리면 저장이 몇 초 걸리는데, 그사이 더 쓴 글은 저장되지 않은 채 시트와 함께 사라졌다(7차).
 * 저장하지 못했으면 쓰던 칸으로 돌아간다.
 */
export function SaveLock({ saving, className, children }: { saving: boolean; className: string; children: ReactNode }) {
  const field = useRef<HTMLElement | null>(null);
  useEffect(() => {
    const el = field.current;
    if (!saving || !el) return;
    return () => {
      if (el.isConnected && !document.activeElement?.matches('input,textarea,button')) el.focus({ preventScroll: true });
    };
  }, [saving]);
  return (
    <div
      inert={saving}
      aria-busy={saving}
      className={className}
      onFocusCapture={(e) => (field.current = e.target as HTMLElement)}
      onBlurCapture={() => !saving && (field.current = null)}
    >
      {children}
    </div>
  );
}

export function Label({ children, htmlFor, id }: { children: React.ReactNode; htmlFor?: string; id?: string }) {
  return (
    <label id={id} htmlFor={htmlFor} className="mb-1.5 block text-[0.9375rem] font-semibold text-ink-2">
      {children}
    </label>
  );
}

/** 아이콘으로 시작하는 한 줄 선택 영역 (입력 시트를 가볍게: 제목 라벨 대신 아이콘 + 화면 읽기용 이름) */
export function IconRow({ icon: Icon, labelId, label, children }: { icon: LucideIcon; labelId: string; label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-start gap-2.5">
      <span className="grid h-11 w-6 shrink-0 place-items-center text-ink-3" aria-hidden="true">
        <Icon size={19} />
      </span>
      <span id={labelId} className="sr-only">
        {label}
      </span>
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}

/** 개인 / 공통 / 사업체 구분. 필터와 같은 순서이고, 지금 고른 것이 가려지지 않게 그 칩까지 옆으로 밀어 둔다(7차) */
export function OwnerPicker({
  value,
  onChange,
  testId = 'owner-picker',
  compact,
}: {
  value: Owner;
  onChange: (v: Owner) => void;
  testId?: string;
  compact?: boolean;
}) {
  const businesses = useData((s) => s.businesses);
  const list = sortBusinesses(alive(businesses).filter((b) => b.status !== 'inactive' || b.id === value.business_id));
  const lid = useId();
  const row = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const box = row.current;
    const on = box?.querySelector<HTMLElement>('[aria-checked=true]');
    if (!box || !on) return;
    const [b, c] = [box.getBoundingClientRect(), on.getBoundingClientRect()];
    if (c.right > b.right) box.scrollLeft += c.right - b.right + 24; // 다음 칩이 조금 보이게
    else if (c.left < b.left) box.scrollLeft -= b.left - c.left + 24;
  }, [value.business_id, value.scope]);
  const isOn = (o: Owner) => (o.business_id ? value.business_id === o.business_id : !value.business_id && (value.scope ?? 'personal') === o.scope);
  const chips = (
      <div ref={row} role="radiogroup" aria-labelledby={lid} data-testid={testId} className="no-scrollbar -mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
        {(['personal', 'common'] as const).map((s) => {
          const on = isOn({ business_id: null, scope: s });
          return (
            <button
              key={s}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => onChange({ business_id: null, scope: s })}
              className={cx(chipBase, on ? chipOn : chipOff)}
            >
              {s === 'personal' ? '개인' : '공통'}
            </button>
          );
        })}
        {list.map((b) => {
          const on = isOn({ business_id: b.id, scope: null });
          const c = BIZ_COLORS[b.color] ?? BIZ_COLORS.violet;
          return (
            <button
              key={b.id}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => onChange({ business_id: b.id, scope: null })}
              className={cx(chipBase, on ? chipOn : chipOff)}
            >
              <span className="h-2.5 w-2.5 rounded-full" style={{ background: on ? '#fff' : c.fg }} aria-hidden="true" />
              {b.short_name || b.name}
            </button>
          );
        })}
      </div>
  );
  if (compact) {
    return (
      <IconRow icon={Building2} labelId={lid} label="구분 (사업체·개인·공통)">
        {chips}
      </IconRow>
    );
  }
  return (
    <div>
      <Label id={lid}>구분</Label>
      {chips}
    </div>
  );
}

/** 날짜 빠른 선택: 없음 / 오늘 / 내일 / 날짜 선택 */
export function DateQuick({
  label,
  value,
  onChange,
  allowNone = true,
  testId,
  compact,
}: {
  label: string;
  value: string | null;
  onChange: (v: string | null) => void;
  allowNone?: boolean;
  testId?: string;
  /** 아이콘 줄 형태. '없음' 대신 선택한 날짜를 다시 누르면 해제 */
  compact?: boolean;
}) {
  const today = useToday();
  const tomorrow = addDays(today, 1);
  const inputId = useId();
  const lid = useId();
  const custom = value && value !== today && value !== tomorrow;
  const field = useDateField(value, onChange, allowNone);
  const pick = (v: string) => onChange(compact && allowNone && value === v ? null : v);
  const group = (
      <div role="group" aria-labelledby={lid} className="flex flex-wrap items-center gap-2">
        {allowNone && !compact && (
          <button type="button" aria-pressed={!value} onClick={() => onChange(null)} className={cx(chipBase, !value ? chipOn : chipOff)}>
            없음
          </button>
        )}
        <button type="button" aria-pressed={value === today} onClick={() => pick(today)} className={cx(chipBase, value === today ? chipOn : chipOff)}>
          오늘
        </button>
        <button
          type="button"
          aria-pressed={value === tomorrow}
          onClick={() => pick(tomorrow)}
          className={cx(chipBase, value === tomorrow ? chipOn : chipOff)}
        >
          내일
        </button>
        <label htmlFor={inputId} className={cx(chipBase, 'relative cursor-pointer', custom ? chipOn : chipOff)}>
          <CalendarDays size={17} aria-hidden="true" />
          <span>{custom ? formatShortDate(value!, today) : '날짜 선택'}</span>
          <input
            id={inputId}
            {...field}
            className="date-cover absolute inset-0 h-full w-full cursor-pointer opacity-0"
            aria-label={`${label} 날짜 선택`}
          />
        </label>
        {compact && allowNone && value && (
          <button type="button" onClick={() => onChange(null)} className="press min-h-11 rounded-full px-2 text-[0.875rem] font-medium text-ink-3 hover:text-ink-2">
            지우기
          </button>
        )}
      </div>
  );
  if (compact) {
    return (
      <div data-testid={testId}>
        <IconRow icon={CalendarDays} labelId={lid} label={label}>
          {group}
        </IconRow>
      </div>
    );
  }
  return (
    <div data-testid={testId}>
      <Label id={lid}>{label}</Label>
      {group}
    </div>
  );
}

export function DateInput({
  label,
  value,
  onChange,
  testId,
}: {
  label: string;
  value: string | null;
  onChange: (v: string | null) => void;
  testId?: string;
}) {
  const id = useId();
  const field = useDateField(value, onChange);
  return (
    <div>
      <Label htmlFor={id}>{label}</Label>
      <input
        id={id}
        {...field}
        data-testid={testId}
        className="min-h-12 w-full rounded-2xl border border-transparent bg-surface-2 px-4 text-[1rem] text-ink outline-none focus:border-primary focus:bg-surface"
      />
    </div>
  );
}

export function TimeInput({
  label,
  value,
  onChange,
  testId,
}: {
  label: string;
  value: string | null;
  onChange: (v: string | null) => void;
  testId?: string;
}) {
  const id = useId();
  return (
    <div>
      <Label htmlFor={id}>{label}</Label>
      <input
        id={id}
        type="time"
        value={value ?? ''}
        data-testid={testId}
        onChange={(e) => onChange(e.target.value || null)}
        className="min-h-12 w-full rounded-2xl border border-transparent bg-surface-2 px-4 text-[1rem] text-ink outline-none focus:border-primary focus:bg-surface"
      />
    </div>
  );
}

export function ChoiceRow<T extends string | number>({
  label,
  value,
  options,
  onChange,
  testId,
  icon,
}: {
  label: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
  testId?: string;
  /** 있으면 라벨 대신 아이콘 줄 형태 */
  icon?: LucideIcon;
}) {
  const lid = useId();
  const group = (
      <div role="radiogroup" aria-labelledby={lid} data-testid={testId} className="flex flex-wrap gap-2">
        {options.map((o) => {
          const on = o.value === value;
          return (
            <button
              key={String(o.value)}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => onChange(o.value)}
              className={cx(chipBase, on ? chipOn : chipOff)}
            >
              {o.label}
            </button>
          );
        })}
      </div>
  );
  if (icon) {
    return (
      <IconRow icon={icon} labelId={lid} label={label}>
        {group}
      </IconRow>
    );
  }
  return (
    <div>
      <Label id={lid}>{label}</Label>
      {group}
    </div>
  );
}

export const PRIORITY_OPTIONS: { value: Priority; label: string }[] = [
  { value: 'high', label: '중요' },
  { value: 'normal', label: '보통' },
  { value: 'low', label: '낮음' },
];

export type RecurrenceKey = 'none' | 'daily' | 'weekdays' | 'weekly' | 'monthly' | 'yearly';

export const RECURRENCE_OPTIONS: { value: RecurrenceKey; label: string }[] = [
  { value: 'none', label: '반복 안 함' },
  { value: 'daily', label: '매일' },
  { value: 'weekdays', label: '평일' },
  { value: 'weekly', label: '매주' },
  { value: 'monthly', label: '매월' },
  { value: 'yearly', label: '매년' },
];

export function recurrenceToKey(r: Recurrence | null): RecurrenceKey {
  if (!r) return 'none';
  if (r.freq === 'weekly' && r.weekdays && r.weekdays.length === 5 && [1, 2, 3, 4, 5].every((d) => r.weekdays!.includes(d))) {
    return 'weekdays';
  }
  return r.freq;
}

/** 기존 규칙의 간격·요일은 같은 종류를 유지하는 한 보존 */
export function keyToRecurrence(k: RecurrenceKey, prev: Recurrence | null): Recurrence | null {
  if (k === 'none') return null;
  if (k === 'weekdays') return { freq: 'weekly', interval: 1, weekdays: [1, 2, 3, 4, 5] };
  if (prev && prev.freq === k && recurrenceToKey(prev) === k) return prev;
  return { freq: k, interval: 1 };
}
