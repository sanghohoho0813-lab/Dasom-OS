'use client';
import { AlertCircle, CheckCircle2 } from 'lucide-react';
import { dismissToast, useToasts } from '@/lib/toast';
import { cx } from './primitives';

export function Toasts() {
  const items = useToasts((s) => s.items);
  return (
    <div
      className="pointer-events-none fixed inset-x-0 bottom-[calc(var(--bottom-nav-h)+16px+env(safe-area-inset-bottom))] z-[100] flex flex-col items-center gap-2 px-4 lg:bottom-8"
      aria-live="polite"
      role="status"
    >
      {items.map((t) => (
        <div
          key={t.id}
          data-testid="toast"
          className={cx(
            'anim-toast pointer-events-auto flex w-full max-w-[440px] items-center gap-3 rounded-2xl px-4 py-3 text-[0.9375rem] font-medium shadow-3',
            t.tone === 'error' ? 'bg-[#3A1D22] text-white' : 'bg-[#25222C] text-white',
          )}
        >
          {t.tone === 'error' ? (
            <AlertCircle size={19} className="shrink-0 text-[#FFB4B4]" aria-hidden="true" />
          ) : (
            <CheckCircle2 size={19} className="shrink-0 text-[#C9B5F0]" aria-hidden="true" />
          )}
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
      ))}
    </div>
  );
}
