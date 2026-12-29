'use client';
import { AlertCircle, CheckCircle2, Info } from 'lucide-react';
import { dismissToast, holdToast, releaseToast, useToasts } from '@/lib/toast';
import { cx } from './primitives';

const ICON = { default: CheckCircle2, info: Info, error: AlertCircle };

export function Toasts() {
  const items = useToasts((s) => s.items);
  return (
    <div
      className="toasts pointer-events-none fixed inset-x-0 bottom-[calc(var(--bottom-nav-h)+var(--fab-lift)+16px+env(safe-area-inset-bottom))] z-[100] flex flex-col items-center gap-2 px-4 lg:bottom-8"
      aria-live="polite"
      role="status"
    >
      {items.map((t) => {
        const Icon = ICON[t.tone];
        return (
        <div
          key={t.id}
          data-testid="toast"
          // '올려 둠'은 실제로 움직이거나 누를 때만. 멈춰 있는 마우스 아래로 안내가 나타나거나 밀려 온 것은 치지 않는다(영영 안 사라짐)
          onPointerMove={() => holdToast(t.id)}
          onPointerDown={() => holdToast(t.id)}
          onPointerLeave={() => releaseToast(t.id)}
          onFocus={() => holdToast(t.id)}
          onBlur={() => releaseToast(t.id)}
          className={cx(
            'anim-toast pointer-events-auto flex w-full max-w-[440px] items-center gap-3 rounded-2xl px-4 py-3 text-[0.9375rem] font-medium shadow-3',
            t.tone === 'error' ? 'bg-[#3A1D22] text-white' : 'bg-[#25222C] text-white',
          )}
        >
          <Icon size={19} className={cx('shrink-0', t.tone === 'error' ? 'text-[#FFB4B4]' : 'text-[#C9B5F0]')} aria-hidden="true" />
          <span className="min-w-0 flex-1">{t.message}</span>
          {t.action && (
            <button
              type="button"
              data-testid="toast-action"
              onClick={() => {
                t.action!.onClick();
                dismissToast(t.id);
              }}
              className="press -my-1.5 min-h-11 shrink-0 rounded-xl px-3 font-bold text-[#D9C8F0] hover:bg-white/10"
            >
              {t.action.label}
            </button>
          )}
        </div>
        );
      })}
    </div>
  );
}
