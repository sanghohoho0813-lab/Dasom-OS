'use client';
import Link from 'next/link';
import { Check, ChevronRight, type LucideIcon } from 'lucide-react';
import { forwardRef, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type TextareaHTMLAttributes } from 'react';

const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ');
export { cx };

type BtnVariant = 'primary' | 'soft' | 'ghost' | 'outline' | 'danger' | 'ai';

const BTN: Record<BtnVariant, string> = {
  primary: 'bg-primary text-primary-fg hover:brightness-[1.06]',
  soft: 'bg-active text-soft-fg hover:brightness-[0.98]',
  ghost: 'text-ink-2 hover:bg-surface-2',
  outline: 'bg-surface-2 text-ink hover:bg-surface-3',
  danger: 'bg-danger-soft text-danger hover:brightness-[0.98]',
  ai: 'bg-ai text-white hover:brightness-[1.06]',
};

export const Button = forwardRef<
  HTMLButtonElement,
  ButtonHTMLAttributes<HTMLButtonElement> & { variant?: BtnVariant; size?: 'md' | 'sm'; icon?: LucideIcon; block?: boolean }
>(function Button({ variant = 'primary', size = 'md', icon: Icon, block, className, children, type = 'button', ...rest }, ref) {
  return (
    <button
      ref={ref}
      type={type}
      className={cx(
        'press inline-flex items-center justify-center gap-1.5 rounded-2xl font-semibold disabled:cursor-not-allowed disabled:opacity-50',
        size === 'md' ? 'min-h-12 px-5 text-[1rem]' : 'min-h-11 px-3.5 text-[0.9375rem]',
        block && 'w-full',
        BTN[variant],
        className,
      )}
      {...rest}
    >
      {Icon && <Icon size={size === 'md' ? 20 : 18} aria-hidden="true" />}
      {children}
    </button>
  );
});

export function IconButton({
  icon: Icon,
  label,
  className,
  size = 22,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { icon: LucideIcon; label: string; size?: number }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={cx('press grid h-11 w-11 shrink-0 place-items-center rounded-full text-ink-2 hover:bg-surface-2', className)}
      {...rest}
    >
      <Icon size={size} aria-hidden="true" />
    </button>
  );
}

export function Card({ className, children, ...rest }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={cx('rounded-[20px] bg-surface shadow-1', className)} {...rest}>
      {children}
    </div>
  );
}

export function SectionHeader({
  title,
  href,
  linkLabel = '전체보기',
  action,
  id,
}: {
  title: ReactNode;
  href?: string;
  linkLabel?: string;
  action?: ReactNode;
  id?: string;
}) {
  return (
    <div className="mb-2 flex min-h-11 items-center justify-between gap-3 px-1">
      <h2 id={id} className="text-[1.1875rem] font-bold tracking-[-0.01em] text-ink">
        {title}
      </h2>
      {action}
      {href && (
        <Link href={href} className="press -mr-2 inline-flex min-h-11 items-center gap-0.5 rounded-xl px-2 text-[0.9375rem] font-medium text-ink-3 hover:bg-surface-2 hover:text-ink-2">
          {linkLabel}
          <ChevronRight size={18} aria-hidden="true" />
        </Link>
      )}
    </div>
  );
}

export function Chip({
  selected,
  children,
  className,
  count,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { selected?: boolean; count?: number }) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      className={cx(
        'press inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full border px-4 text-[0.9375rem] font-semibold',
        selected ? 'border-transparent bg-primary text-primary-fg' : 'border-ctl-edge bg-surface text-ink-2 hover:bg-surface-2',
        className,
      )}
      {...rest}
    >
      {children}
      {count !== undefined && <span className={cx('tnum', !selected && 'text-ink-3')}>{count}</span>}
    </button>
  );
}

export function Segmented<T extends string>({
  value,
  onChange,
  options,
  label,
  testId,
  full,
}: {
  value: T;
  onChange: (v: T) => void;
  options: { value: T; label: string; icon?: LucideIcon; testId?: string }[];
  label: string;
  testId?: string;
  full?: boolean;
}) {
  return (
    <div role="group" aria-label={label} data-testid={testId} className={cx('no-scrollbar flex max-w-full gap-1 overflow-x-auto rounded-2xl bg-surface-2 p-1', full && 'w-full')}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            aria-pressed={on}
            data-testid={o.testId}
            onClick={() => onChange(o.value)}
            className={cx(
              'press flex min-h-11 flex-1 shrink-0 items-center justify-center gap-1 whitespace-nowrap rounded-xl px-2 text-[0.9375rem] sm:gap-1.5 sm:px-3 font-semibold',
              on ? 'bg-surface text-ink shadow-1' : 'text-ink-3 hover:text-ink',
            )}
          >
            {o.icon && <o.icon size={18} aria-hidden="true" />}
            <span className="whitespace-nowrap">{o.label}</span>
            {on && <Check size={16} aria-hidden="true" className="-mr-1 text-soft-fg" />}
          </button>
        );
      })}
    </div>
  );
}

export const TextInput = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(function TextInput(
  { className, ...rest },
  ref,
) {
  return (
    <input
      ref={ref}
      className={cx(
        'min-h-12 w-full rounded-2xl border border-transparent bg-surface-2 px-4 text-[1rem] text-ink outline-none transition-colors focus:border-primary focus:bg-surface focus:ring-2 focus:ring-[color-mix(in_srgb,var(--t-primary)_16%,transparent)]',
        className,
      )}
      {...rest}
    />
  );
});

/**
 * 제목 입력칸. 긴 제목이 휴대폰에서 잘려 보이지 않게 글에 맞춰 줄이 늘어난다(뒤의 보이지 않는 글이 높이를 정한다).
 * 한 줄 입력처럼 쓴다: Enter는 저장, 붙여 넣은 줄바꿈은 띄어쓰기로 바꾼다.
 */
export const TitleInput = forwardRef<
  HTMLTextAreaElement,
  Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'value' | 'onChange'> & { value: string; onValue: (v: string) => void }
>(function TitleInput({ className, value, onValue, ...rest }, ref) {
  const text = 'col-start-1 row-start-1 min-h-14 w-full min-w-0 whitespace-pre-wrap break-words border px-4 py-3.5 leading-snug';
  return (
    <div className={cx('grid grid-cols-1 font-semibold', className)}>
      <div aria-hidden="true" className={cx(text, 'invisible border-transparent')}>
        {value + ' '}
      </div>
      <textarea
        ref={ref}
        rows={1}
        value={value}
        onChange={(e) => {
          // 휴대폰 한글 키보드는 Enter를 키 입력이 아니라 줄바꿈으로만 알려 주기도 한다. 그때도 저장으로 본다
          if (/^insert(LineBreak|Paragraph)$/.test((e.nativeEvent as InputEvent).inputType ?? '')) e.target.form?.requestSubmit();
          else onValue(e.target.value.replace(/\s*\n\s*/g, ' '));
        }}
        onKeyDown={(e) => {
          // 한글을 조합하는 중의 Enter는 글자를 확정하는 것이라 저장하지 않는다
          if (e.key !== 'Enter' || e.nativeEvent.isComposing || e.keyCode === 229) return;
          e.preventDefault();
          e.currentTarget.form?.requestSubmit();
        }}
        enterKeyHint="done"
        autoComplete="off"
        className={cx(
          text,
          'resize-none overflow-hidden rounded-2xl border-transparent bg-surface-2 text-ink outline-none transition-colors focus:border-primary focus:bg-surface focus:ring-2 focus:ring-[color-mix(in_srgb,var(--t-primary)_16%,transparent)]',
        )}
        {...rest}
      />
    </div>
  );
});

export const TextArea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(function TextArea(
  { className, ...rest },
  ref,
) {
  return (
    <textarea
      ref={ref}
      className={cx(
        'min-h-24 w-full resize-y rounded-2xl border border-transparent bg-surface-2 px-4 py-3 text-[1rem] leading-relaxed text-ink outline-none transition-colors focus:border-primary focus:bg-surface focus:ring-2 focus:ring-[color-mix(in_srgb,var(--t-primary)_16%,transparent)]',
        className,
      )}
      {...rest}
    />
  );
});

export function Switch({ checked, onChange, label, testId }: { checked: boolean; onChange: (v: boolean) => void; label: string; testId?: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      data-testid={testId}
      onClick={() => onChange(!checked)}
      className={cx('press relative h-8 w-[52px] shrink-0 rounded-full', checked ? 'bg-primary' : 'bg-line-strong')}
    >
      <span
        className={cx(
          'absolute top-1 h-6 w-6 rounded-full bg-white shadow-1 transition-[left] duration-150',
          checked ? 'left-[24px]' : 'left-1',
        )}
      />
    </button>
  );
}

export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
  compact,
}: {
  icon: LucideIcon;
  title: string;
  description?: string;
  action?: ReactNode;
  compact?: boolean;
}) {
  return (
    <div className={cx('flex flex-col items-center text-center', compact ? 'py-7' : 'py-12')} data-testid="empty-state">
      <div className="mb-3.5 grid h-14 w-14 place-items-center rounded-[20px] bg-active text-soft-fg">
        <Icon size={26} strokeWidth={1.9} aria-hidden="true" />
      </div>
      <p className="text-[1.0625rem] font-bold tracking-[-0.01em] text-ink">{title}</p>
      {description && <p className="mt-1 max-w-[280px] text-[0.9375rem] leading-relaxed text-ink-3">{description}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function PageTitle({ title, sub, actions, back, subClassName }: { title: ReactNode; sub?: ReactNode; actions?: ReactNode; back?: ReactNode; subClassName?: string }) {
  return (
    <div className="mb-5 flex items-start gap-2 pt-1 lg:mb-7">
      {back}
      <div className="min-w-0 flex-1">
        <h1 className="text-[1.75rem] font-bold leading-tight tracking-[-0.02em] text-ink lg:text-[2rem]">{title}</h1>
        {sub && <p className={cx('mt-1 text-[0.9375rem] text-ink-3', subClassName)}>{sub}</p>}
      </div>
      {actions && <div className="-mr-2 flex shrink-0 items-center">{actions}</div>}
    </div>
  );
}
