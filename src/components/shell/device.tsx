'use client';
/**
 * DeviceControlHost — 기기 보기 전환 (MD v5.x DeviceControlHost 규칙)
 *
 * - deviceView: auto(실제 기기) / pc / mobile / dual(PC+모바일)
 * - renderContext: actual(실제 화면) / previewFrame(같은 출처 iframe 안)
 * - 미리보기 프레임 안에서는 다시 미리보기를 만들지 않는다(재귀 금지).
 * - 프레임↔호스트 통신은 postMessage + origin·source 검증.
 * - 미리보기 중에도 상단 도구막대(보기 전환·미리보기 종료)는 항상 보인다(모바일 포함).
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Monitor, MonitorSmartphone, Smartphone, SquareSplitHorizontal, X } from 'lucide-react';
import { setDeviceViewLocal, usePrefs } from '@/lib/prefs';
import { useRenderContext } from '@/lib/hooks';
import type { DeviceView } from '@/lib/types';
import { cx } from '../ui/primitives';
import { LogoMark } from './parts';

const FRAME_PATH_KEY = 'dasom:framePath';
const DEVICE_VIEWS: DeviceView[] = ['auto', 'pc', 'mobile', 'dual'];
const isDeviceView = (v: unknown): v is DeviceView => DEVICE_VIEWS.includes(v as DeviceView);

/** 같은 앱 내부 경로만 허용 (외부 URL·프로토콜 상대 경로 차단) */
export function isSafeAppPath(p: unknown): p is string {
  return typeof p === 'string' && p.startsWith('/') && !p.startsWith('//') && !p.includes('\\') && p.length < 512;
}

function readFramePath(): string | null {
  try {
    const p = sessionStorage.getItem(FRAME_PATH_KEY);
    return isSafeAppPath(p) ? p : null;
  } catch {
    return null;
  }
}
function writeFramePath(p: string | null) {
  try {
    if (p) sessionStorage.setItem(FRAME_PATH_KEY, p);
    else sessionStorage.removeItem(FRAME_PATH_KEY);
  } catch {
    /* noop */
  }
}

/** 실제 화면에서 미리보기 무대가 필요한지 */
export function needsPreview(view: DeviceView, isDesktop: boolean): boolean {
  if (view === 'dual') return true;
  if (view === 'pc') return !isDesktop;
  if (view === 'mobile') return isDesktop;
  return false;
}

function currentPath() {
  return window.location.pathname + window.location.search;
}

/** 설정 화면·톱니·도구막대가 공통으로 쓰는 기기 보기 제어 */
export function useDeviceControl() {
  const view = usePrefs((s) => s.deviceView);
  const ctx = useRenderContext();
  const router = useRouter();
  const setView = useCallback(
    (v: DeviceView, opts: { fromPreview?: boolean } = {}) => {
      if (ctx === 'previewFrame') {
        // 프레임 안에서는 호스트에 요청만 보낸다 (현재 프레임 경로를 함께 전달)
        window.parent.postMessage({ type: 'dasom:device', view: v, path: currentPath() }, window.location.origin);
        return;
      }
      const isDesktop = window.matchMedia('(min-width: 1024px)').matches;
      if (!needsPreview(v, isDesktop)) {
        // 미리보기 종료: 프레임에서 보던 화면으로 돌아간다
        const p = opts.fromPreview ? readFramePath() : null;
        writeFramePath(null);
        setDeviceViewLocal(v);
        if (p && p !== currentPath()) router.replace(p);
        return;
      }
      if (!opts.fromPreview) writeFramePath(currentPath());
      setDeviceViewLocal(v);
    },
    [ctx, router],
  );
  return { view, setView, ctx };
}

/* ───────────── 프레임 안: 경로를 호스트에 알리고, 호스트의 이동 요청을 받는다 ───────────── */
export function FrameBridge() {
  const pathname = usePathname();
  const search = useSearchParams();
  const router = useRouter();
  const full = pathname + (search.toString() ? `?${search.toString()}` : '');

  useEffect(() => {
    window.parent.postMessage({ type: 'dasom:route', path: full }, window.location.origin);
  }, [full]);

  useEffect(() => {
    const onMsg = (e: MessageEvent) => {
      if (e.origin !== window.location.origin || e.source !== window.parent) return;
      const d = e.data as { type?: string; path?: unknown };
      if (d?.type === 'dasom:navigate' && isSafeAppPath(d.path) && d.path !== currentPath()) {
        router.replace(d.path);
      }
    };
    window.addEventListener('message', onMsg);
    return () => window.removeEventListener('message', onMsg);
  }, [router]);
  return null;
}

/* ───────────── 실제 화면: 미리보기 무대 ───────────── */
const PC = { w: 1280, h: 800 };
const MOBILE = { w: 390, h: 844 };

function ScaledFrame({
  kind,
  src,
  scale,
  frameRef,
}: {
  kind: 'pc' | 'mobile';
  src: string;
  scale: number;
  frameRef: React.RefObject<HTMLIFrameElement | null>;
}) {
  const size = kind === 'pc' ? PC : MOBILE;
  return (
    <figure className="flex flex-col items-center gap-2">
      <div
        className={cx('relative overflow-hidden bg-surface shadow-2 ring-1 ring-line', kind === 'mobile' ? 'rounded-[28px]' : 'rounded-xl')}
        style={{ width: Math.round(size.w * scale), height: Math.round(size.h * scale) }}
      >
        <iframe
          ref={frameRef}
          name={`dasom-frame-${kind}`}
          title={kind === 'pc' ? 'PC 화면 미리보기' : '모바일 화면 미리보기'}
          src={src}
          data-testid={`preview-frame-${kind}`}
          className="absolute left-0 top-0 origin-top-left border-0 bg-canvas"
          style={{ width: size.w, height: size.h, transform: `scale(${scale})` }}
        />
      </div>
      <figcaption className="tnum text-[0.8125rem] text-ink-3">
        {kind === 'pc' ? 'PC' : '모바일'} {size.w} × {size.h} · {Math.round(scale * 100)}%
      </figcaption>
    </figure>
  );
}

const TOOL_OPTIONS: { value: DeviceView; short: string; icon: typeof Monitor }[] = [
  { value: 'auto', short: '실제 기기', icon: MonitorSmartphone },
  { value: 'pc', short: 'PC', icon: Monitor },
  { value: 'mobile', short: '모바일', icon: Smartphone },
  { value: 'dual', short: 'PC+모바일', icon: SquareSplitHorizontal },
];

export function PreviewStage({ view }: { view: Exclude<DeviceView, 'auto'> }) {
  const { setView } = useDeviceControl();
  const pcRef = useRef<HTMLIFrameElement>(null);
  const mobileRef = useRef<HTMLIFrameElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const [src] = useState(() => {
    const p = readFramePath() ?? currentPath();
    writeFramePath(p);
    return p;
  });
  const [box, setBox] = useState({ w: 0, h: 0 });

  useLayoutEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const measure = () => setBox({ w: el.clientWidth, h: el.clientHeight });
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const onMsg = (e: MessageEvent) => {
      if (e.origin !== window.location.origin) return;
      const frames = [pcRef.current, mobileRef.current].filter((f): f is HTMLIFrameElement => !!f);
      const from = frames.find((f) => f.contentWindow === e.source);
      if (!from) return; // 우리 프레임이 보낸 메시지만 처리
      const d = e.data as { type?: string; path?: unknown; view?: unknown };
      if (d?.type === 'dasom:route' && isSafeAppPath(d.path)) {
        writeFramePath(d.path);
        for (const f of frames) {
          if (f !== from) f.contentWindow?.postMessage({ type: 'dasom:navigate', path: d.path }, window.location.origin);
        }
      } else if (d?.type === 'dasom:device' && isDeviceView(d.view)) {
        if (isSafeAppPath(d.path)) writeFramePath(d.path);
        setView(d.view, { fromPreview: true });
      }
    };
    window.addEventListener('message', onMsg);
    return () => window.removeEventListener('message', onMsg);
  }, [setView]);

  // 배치 계산
  const pad = 24;
  const W = Math.max(0, box.w - pad * 2);
  const H = Math.max(0, box.h - pad * 2 - 28);
  let pcScale = 0;
  let mScale = 0;
  let stacked = false;
  if (view === 'pc') pcScale = Math.min(1, W / PC.w, Math.max(H, 200) / PC.h);
  if (view === 'mobile') mScale = Math.min(1, W / MOBILE.w, Math.max(H, 300) / MOBILE.h);
  if (view === 'dual') {
    stacked = box.w < 760;
    if (stacked) {
      pcScale = Math.min(1, W / PC.w);
      mScale = Math.min(1, W / MOBILE.w);
    } else {
      mScale = Math.min(1, H / MOBILE.h);
      pcScale = Math.min(1, (W - MOBILE.w * mScale - 32) / PC.w, H / PC.h);
    }
  }
  const ready = box.w > 0;

  return (
    <div className="flex h-dvh flex-col bg-surface-3" data-testid="preview-stage" data-view={view}>
      <div className="safe-top z-10 border-b border-line bg-surface" data-testid="preview-toolbar">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2.5 sm:px-5">
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <LogoMark size={24} />
            <p className="truncate text-[0.9375rem] font-bold text-ink">화면 미리보기</p>
          </div>
          <button
            type="button"
            onClick={() => setView('auto', { fromPreview: true })}
            data-testid="preview-exit"
            className="press order-2 inline-flex min-h-11 items-center gap-1.5 rounded-2xl bg-primary px-4 text-[0.9375rem] font-bold text-primary-fg shadow-1 sm:order-3"
          >
            <X size={18} aria-hidden="true" />
            미리보기 종료
          </button>
          <div
            role="radiogroup"
            aria-label="기기 보기"
            className="order-3 flex w-full max-w-full gap-1 rounded-2xl bg-surface-2 p-1 sm:order-2 sm:w-auto"
          >
            {TOOL_OPTIONS.map((o) => {
              const on = o.value === view;
              return (
                <button
                  key={o.value}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  data-testid={`preview-opt-${o.value}`}
                  onClick={() => setView(o.value, { fromPreview: true })}
                  className={cx(
                    'press flex min-h-11 min-w-0 flex-1 items-center justify-center gap-1 rounded-xl px-1.5 text-[0.875rem] font-semibold min-[400px]:px-2.5 sm:flex-none',
                    on ? 'bg-surface text-soft-fg shadow-1 ring-1 ring-line' : 'text-ink-2',
                  )}
                >
                  {/* 좁은 화면(400px 미만)에서는 글자만 표시해 4개 선택지가 한 줄에 들어가게 */}
                  <o.icon size={17} aria-hidden="true" className="hidden shrink-0 min-[400px]:block" />
                  <span className="whitespace-nowrap">{o.short}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>
      <div ref={stageRef} className="min-h-0 flex-1 overflow-auto">
        {ready && (
          <div
            className={cx(
              'flex min-h-full items-start justify-center gap-8 p-6',
              stacked ? 'flex-col items-center' : 'flex-row',
              view !== 'dual' && 'items-center',
            )}
          >
            {(view === 'pc' || view === 'dual') && <ScaledFrame kind="pc" src={src} scale={pcScale} frameRef={pcRef} />}
            {(view === 'mobile' || view === 'dual') && <ScaledFrame kind="mobile" src={src} scale={mScale} frameRef={mobileRef} />}
          </div>
        )}
      </div>
    </div>
  );
}
