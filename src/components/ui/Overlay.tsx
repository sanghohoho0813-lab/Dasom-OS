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

/**
 * 모바일 키보드가 가리는 높이(px). 화면 아래에 붙은 시트를 키보드 위로 올릴 때 쓴다.
 * iOS·Android(Chrome 108+)는 키보드가 열려도 레이아웃 크기는 그대로이고 보이는 영역(visualViewport)만 줄어든다.
 * 주소창이 접히는 정도의 작은 변화는 무시한다(80px 미만).
 */
export function keyboardInset(
  innerHeight: number,
  vv: { height: number; offsetTop: number } | null | undefined,
): { bottom: number; maxHeight: number } | null {
  if (!vv) return null;
  // 키보드가 열렸는지는 줄어든 높이로만 본다(iOS가 보이는 영역을 위아래로 옮겨도(offsetTop) 키보드는 그대로)
  const kb = Math.round(innerHeight - vv.height);
  if (kb < 80) return null;
  const top = Math.max(0, Math.round(vv.offsetTop));
  return {
    // 시트 아래끝 = 보이는 영역 아래끝
    bottom: Math.max(0, kb - top),
    // 시트 위끝이 보이는 영역 위로 넘어가지 않게
    maxHeight: Math.round(Math.min(vv.height, innerHeight - top)) - 12,
  };
}

function useKeyboardInset(active: boolean) {
  const [state, setState] = useState<{ bottom: number; maxHeight: number } | null>(null);
  useEffect(() => {
    const vv = window.visualViewport;
    if (!active || !vv) return;
    const wide = window.matchMedia('(min-width: 1024px)'); // PC 대화상자는 가운데라 올리지 않는다
    let raf = 0;
    const update = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const next = wide.matches ? null : keyboardInset(window.innerHeight, vv);
        setState((prev) => (prev && next && prev.bottom === next.bottom && prev.maxHeight === next.maxHeight ? prev : next));
      });
    };
    update();
    vv.addEventListener('resize', update);
    vv.addEventListener('scroll', update);
    return () => {
      cancelAnimationFrame(raf);
      vv.removeEventListener('resize', update);
      vv.removeEventListener('scroll', update);
      setState(null);
    };
  }, [active]);
  return state;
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
  size?: 'md' | 'lg';
  initialFocus?: 'first' | 'panel';
  hideClose?: boolean;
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
  const keyboard = useKeyboardInset(open && variant === 'sheet');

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
      // 여러 줄 칸은 코드로 포커스하면 커서가 맨 앞에 놓인다. 쓰던 글 뒤에 이어 쓰게 끝으로 옮긴다
      if (target instanceof HTMLTextAreaElement) target.setSelectionRange(target.value.length, target.value.length);
    }, 30);
    const onKey = (e: KeyboardEvent) => {
      if (stack[stack.length - 1] !== id) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'Tab' && panelRef.current) {
        const els = Array.from(panelRef.current.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
          (el) => el.offsetParent !== null && !el.closest('[inert]'),
        );
        const first = els[0];
        const last = els[els.length - 1];
        // 저장하는 동안 입력이 잠기면 포커스가 시트 밖으로 빠진다 → 뒤의 화면으로 넘어가지 않게 시트 안으로 돌린다
        if (!first || !panelRef.current.contains(document.activeElement)) {
          e.preventDefault();
          (e.shiftKey ? last : first)?.focus();
        } else if (e.shiftKey && document.activeElement === first) {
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
    ? 'anim-drawer fixed inset-y-0 left-0 flex w-[min(88vw,340px)] flex-col bg-shell pl-[env(safe-area-inset-left)] text-shell-fg shadow-3 safe-top safe-bottom'
    : [
        'anim-sheet fixed inset-x-0 bottom-0 flex max-h-[92dvh] flex-col rounded-t-[28px] bg-surface shadow-3 safe-bottom safe-x',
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
        style={keyboard ? { bottom: keyboard.bottom, maxHeight: keyboard.maxHeight, paddingBottom: 0 } : undefined}
        data-testid={testId}
        data-variant={variant}
        data-keyboard={keyboard ? 'open' : undefined}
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
