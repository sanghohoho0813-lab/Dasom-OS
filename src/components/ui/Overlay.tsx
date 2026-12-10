'use client';
/**
 * 공통 오버레이: 모바일 Bottom Sheet / PC Dialog / 왼쪽 Drawer
 * - 포커스 가두기·복귀, Esc, 바깥 터치, 브라우저 뒤로가기로 닫기
 * - 닫힐 때 즉시 언마운트 → 배경 잔존(ghost overlay)·스크롤 잠김 잔존 방지
 */
import { createPortal } from 'react-dom';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { X } from 'lucide-react';

const stack: string[] = [];
let lockCount = 0;

function lockScroll() {
  lockCount += 1;
  if (lockCount === 1) document.body.classList.add('scroll-locked');
}
function unlockScroll() {
  lockCount = Math.max(0, lockCount - 1);
  if (lockCount === 0) document.body.classList.remove('scroll-locked');
}

const FOCUSABLE =
  'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';

/** 열린 동안 히스토리 항목을 하나 추가해 '뒤로가기 = 닫기'를 보장 */
function useHistoryClose(open: boolean, onClose: () => void, id: string, afterClose: React.MutableRefObject<(() => void) | null>) {
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  useEffect(() => {
    if (!open) return;
    stack.push(id);
    let closedByPop = false;
    try {
      window.history.pushState({ ...(window.history.state ?? {}), __dasomOverlay: id }, '');
    } catch {
      /* noop */
    }
    const onPop = () => {
      if (stack[stack.length - 1] !== id) return;
      closedByPop = true;
      onCloseRef.current();
    };
    window.addEventListener('popstate', onPop);
    return () => {
      window.removeEventListener('popstate', onPop);
      const idx = stack.lastIndexOf(id);
      if (idx >= 0) stack.splice(idx, 1);
      const cb = afterClose.current;
      afterClose.current = null;
      if (!closedByPop && window.history.state?.__dasomOverlay === id) {
        if (cb) {
          const once = () => {
            window.removeEventListener('popstate', once);
            window.setTimeout(cb, 0);
          };
          window.addEventListener('popstate', once);
        }
        window.history.back();
      } else if (cb) {
        window.setTimeout(cb, 0);
      }
    };
  }, [open, id, afterClose]);
}

export interface OverlayProps {
  open: boolean;
  onClose: () => void;
  title?: ReactNode;
  /** 제목을 시각적으로 숨기고 접근성 이름만 제공 */
  ariaLabel?: string;
  variant?: 'sheet' | 'drawer-left';
  children: ReactNode;
  footer?: ReactNode;
  testId?: string;
  /** 닫은 뒤 실행 (예: 다른 화면으로 이동) — closeThen 으로 설정 */
  size?: 'md' | 'lg';
  initialFocus?: 'first' | 'panel';
  hideClose?: boolean;
}

export interface OverlayHandle {
  closeThen: (fn: () => void) => void;
}

/** 닫은 뒤 이동해야 하는 경우를 위한 헬퍼 */
export function useOverlayAfterClose() {
  return useRef<(() => void) | null>(null);
}

export function Overlay({
  open,
  onClose,
  title,
  ariaLabel,
  variant = 'sheet',
  children,
  footer,
  testId,
  size = 'md',
  initialFocus = 'first',
  hideClose,
  afterCloseRef,
}: OverlayProps & { afterCloseRef?: React.MutableRefObject<(() => void) | null> }) {
  const id = useId();
  const localAfter = useRef<(() => void) | null>(null);
  const after = afterCloseRef ?? localAfter;
  const panelRef = useRef<HTMLDivElement>(null);
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  useHistoryClose(open, onClose, id, after);

  useEffect(() => {
    if (!open) return;
    lockScroll();
    const prevFocus = document.activeElement as HTMLElement | null;
    const t = window.setTimeout(() => {
      const panel = panelRef.current;
      if (!panel) return;
      // 사용자가 이미 패널 안의 다른 입력칸을 눌렀다면 포커스를 빼앗지 않는다
      if (panel.contains(document.activeElement) && document.activeElement !== panel) return;
      const target =
        initialFocus === 'first'
          ? (panel.querySelector<HTMLElement>('[data-autofocus]') ?? panel.querySelector<HTMLElement>(FOCUSABLE))
          : panel;
      (target ?? panel).focus({ preventScroll: true });
    }, 30);
    const onKey = (e: KeyboardEvent) => {
      if (stack[stack.length - 1] !== id) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'Tab' && panelRef.current) {
        const els = Array.from(panelRef.current.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
          (el) => el.offsetParent !== null,
        );
        if (!els.length) return;
        const first = els[0];
        const last = els[els.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      window.clearTimeout(t);
      document.removeEventListener('keydown', onKey);
      unlockScroll();
      if (prevFocus && document.contains(prevFocus)) prevFocus.focus({ preventScroll: true });
    };
  }, [open, id, onClose, initialFocus]);

  if (!mounted || !open) return null;

  const isDrawer = variant === 'drawer-left';
  const titleId = `${id}-title`;

  const panelClass = isDrawer
    ? 'anim-drawer fixed inset-y-0 left-0 flex w-[min(88vw,340px)] flex-col bg-shell text-shell-fg shadow-3 safe-top safe-bottom'
    : [
        'anim-sheet fixed inset-x-0 bottom-0 flex max-h-[92dvh] flex-col rounded-t-[28px] bg-surface shadow-3 safe-bottom',
        'lg:anim-dialog lg:inset-auto lg:left-1/2 lg:top-1/2 lg:max-h-[86dvh] lg:-translate-x-1/2 lg:-translate-y-1/2 lg:rounded-[24px]',
        size === 'lg' ? 'lg:w-[640px]' : 'lg:w-[520px]',
      ].join(' ');

  return createPortal(
    <div className="fixed inset-0 z-[60]" data-testid={testId ? `${testId}-root` : undefined}>
      <div
        className="anim-fade absolute inset-0 bg-[var(--n-backdrop)]"
        aria-hidden="true"
        onClick={onClose}
        data-testid="overlay-backdrop"
      />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={title ? titleId : undefined}
        aria-label={title ? undefined : ariaLabel}
        tabIndex={-1}
        className={`${panelClass} outline-none`}
        data-testid={testId}
        data-variant={variant}
      >
        {!isDrawer && (
          <div className="flex justify-center pt-2.5 lg:hidden" aria-hidden="true">
            <span className="h-1.5 w-10 rounded-full bg-line-strong" />
          </div>
        )}
        {(title || !hideClose) && !isDrawer && (
          <div className="flex items-center gap-2 px-5 pb-2 pt-3 lg:px-6 lg:pt-5">
            {title ? (
              <h2 id={titleId} className="min-w-0 flex-1 text-[1.125rem] font-bold text-ink">
                {title}
              </h2>
            ) : (
              <span className="flex-1" />
            )}
            {!hideClose && (
              <button
                type="button"
                onClick={onClose}
                className="press -mr-2 grid h-11 w-11 place-items-center rounded-full text-ink-2 hover:bg-surface-2"
                aria-label="닫기"
                data-testid="overlay-close"
              >
                <X size={22} />
              </button>
            )}
          </div>
        )}
        <div className={isDrawer ? 'flex min-h-0 flex-1 flex-col' : 'min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-5 lg:px-6'}>
          {children}
        </div>
        {footer && <div className="border-t border-line px-5 py-3 lg:px-6">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}
