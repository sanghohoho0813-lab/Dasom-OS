'use client';
import { useRef, useState } from 'react';
import { ArrowUp, Plus } from 'lucide-react';
import { addTask } from '@/lib/actions';
import { ui } from '@/lib/ui';
import type { Task } from '@/lib/types';
import { cx } from './ui/primitives';

/** 한 줄 빠른 업무 추가 — 제목 입력 후 Enter (구분·마감은 '자세히'에서) */
export function QuickAdd({ preset, placeholder = '할 일을 입력하고 Enter', testId = 'quick-add' }: { preset?: Partial<Task>; placeholder?: string; testId?: string }) {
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
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
      className="flex items-center gap-2 rounded-[20px] bg-surface p-1.5 pl-4 shadow-1 ring-1 ring-line focus-within:ring-2 focus-within:ring-primary"
      data-testid={testId}
    >
      <Plus size={20} className="shrink-0 text-ink-3" aria-hidden="true" />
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
        className="min-h-11 min-w-0 flex-1 bg-transparent text-[1rem] text-ink outline-none"
        data-testid={`${testId}-input`}
      />
      <button
        type="button"
        onClick={() => {
          ui.newTask({ ...preset, title: title.trim() || undefined } as Partial<Task>);
          setTitle('');
        }}
        className="press min-h-10 shrink-0 rounded-xl px-2.5 text-[0.875rem] font-semibold text-ink-2 hover:bg-surface-2"
      >
        자세히
      </button>
      <button
        type="submit"
        aria-label="추가"
        disabled={!title.trim() || busy}
        className={cx('press grid h-10 w-10 shrink-0 place-items-center rounded-xl', title.trim() ? 'bg-primary text-primary-fg' : 'bg-surface-3 text-ink-3')}
        data-testid={`${testId}-submit`}
      >
        <ArrowUp size={20} aria-hidden="true" />
      </button>
    </form>
  );
}
