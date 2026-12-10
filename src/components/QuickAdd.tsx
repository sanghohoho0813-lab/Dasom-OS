'use client';
import { useRef, useState } from 'react';
import { ArrowUp, Plus } from 'lucide-react';
import { addTask } from '@/lib/actions';
import { ui } from '@/lib/ui';
import type { Task } from '@/lib/types';
import { cx } from './ui/primitives';

/**
 * 한 줄 빠른 업무 추가 — 제목 입력 후 Enter (구분·마감은 '자세히'에서)
 * - card: 단독 입력 상자
 * - inline: 목록 카드의 마지막 줄 (홈 '먼저 할 일' 아래)
 */
export function QuickAdd({
  preset,
  placeholder = '할 일을 적고 Enter',
  testId = 'quick-add',
  variant = 'card',
}: {
  preset?: Partial<Task>;
  placeholder?: string;
  testId?: string;
  variant?: 'card' | 'inline';
}) {
  const [title, setTitle] = useState('');
  const [busy, setBusy] = useState(false);
  const ref = useRef<HTMLInputElement>(null);
  const submit = async () => {
    const t = title.trim();
    if (!t || busy) return;
    setBusy(true);
    const saved = await addTask({ ...preset, title: t });
    setBusy(false);
    if (saved) {
      setTitle('');
      ref.current?.focus();
    }
  };
  const has = !!title.trim();
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
      className={cx(
        'flex items-center gap-2',
        variant === 'card'
          ? 'rounded-[20px] bg-surface py-1.5 pl-4 pr-1.5 shadow-1 ring-1 ring-transparent focus-within:ring-2 focus-within:ring-primary'
          : 'border-t border-line py-1.5 pl-4 pr-2 focus-within:bg-surface-2/50 sm:pl-5',
      )}
      data-testid={testId}
    >
      <span className={cx('grid shrink-0 place-items-center rounded-full', variant === 'inline' ? 'h-[1.375rem] w-[1.375rem] text-soft-fg' : 'text-ink-3')}>
        <Plus size={variant === 'inline' ? 20 : 20} strokeWidth={2.2} aria-hidden="true" />
      </span>
      <label htmlFor={`${testId}-input`} className="sr-only">
        빠른 업무 추가
      </label>
      <input
        id={`${testId}-input`}
        ref={ref}
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        placeholder={placeholder}
        maxLength={200}
        enterKeyHint="done"
        autoComplete="off"
        className="min-h-11 min-w-0 flex-1 bg-transparent pl-1 text-[1rem] text-ink outline-none"
        data-testid={`${testId}-input`}
      />
      <button
        type="button"
        onClick={() => {
          ui.newTask({ ...preset, title: title.trim() || undefined } as Partial<Task>);
          setTitle('');
        }}
        className="press min-h-11 shrink-0 rounded-xl px-2.5 text-[0.875rem] font-semibold text-ink-3 hover:bg-surface-2 hover:text-ink-2"
      >
        자세히
      </button>
      <button
        type="submit"
        aria-label="추가"
        disabled={!has || busy}
        className={cx(
          'press grid h-11 w-11 shrink-0 place-items-center rounded-full transition-colors',
          has ? 'bg-primary text-primary-fg' : 'bg-surface-2 text-ink-3',
        )}
        data-testid={`${testId}-submit`}
      >
        <ArrowUp size={20} strokeWidth={2.2} aria-hidden="true" />
      </button>
    </form>
  );
}
