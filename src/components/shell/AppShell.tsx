'use client';
import { Suspense, useEffect, useMemo, type ReactNode } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { CloudOff, RefreshCw } from 'lucide-react';
import { bootPrefs, ensureData, NOT_CONFIGURED } from '@/lib/boot';
import { useIsDesktop, useMounted, useRenderContext } from '@/lib/hooks';
import { usePrefs } from '@/lib/prefs';
import { useData } from '@/lib/store';
import { Toasts } from '../ui/Toasts';
import { Button, EmptyState } from '../ui/primitives';
import { BottomNav, DesktopHeader, MobileHeader, NavDrawer, SettingsSheet, Sidebar } from './chrome';
import { FrameBridge, PreviewStage, needsPreview } from './device';
import { GlobalEditors } from '../editors/GlobalEditors';

export function ShellSkeleton() {
  return (
    <div className="min-h-dvh lg:pl-[264px]" aria-busy="true" aria-label="불러오는 중">
      <div className="mx-auto max-w-[1180px] space-y-4 px-4 pt-24 sm:px-6 lg:px-10">
        <div className="skeleton h-9 w-48" />
        <div className="skeleton h-5 w-64" />
        <div className="grid grid-cols-3 gap-3">
          <div className="skeleton h-24" />
          <div className="skeleton h-24" />
          <div className="skeleton h-24" />
        </div>
        <div className="skeleton h-40" />
      </div>
    </div>
  );
}

function DataGate({ children }: { children: ReactNode }) {
  const status = useData((s) => s.status);
  const error = useData((s) => s.error);
  if (status === 'idle' || status === 'loading') {
    return (
      <div className="space-y-4 pt-2" aria-busy="true" aria-label="불러오는 중">
        <div className="skeleton h-9 w-44" />
        <div className="grid grid-cols-3 gap-3">
          <div className="skeleton h-24" />
          <div className="skeleton h-24" />
          <div className="skeleton h-24" />
        </div>
        <div className="skeleton h-48" />
      </div>
    );
  }
  if (status === 'error') {
    if (error === NOT_CONFIGURED) {
      return (
        <EmptyState
          icon={CloudOff}
          title="서버 연결 설정이 필요해요"
          description="실제 데이터를 저장하려면 Supabase 연결 정보를 먼저 설정해야 해요. (DEMO가 꺼져 있어 둘러보기도 쓸 수 없어요)"
          action={
            <Link href="/login" className="press inline-flex min-h-12 items-center rounded-2xl bg-primary px-5 font-semibold text-primary-fg">
              로그인 화면으로
            </Link>
          }
        />
      );
    }
    return (
      <EmptyState
        icon={CloudOff}
        title="데이터를 불러오지 못했어요"
        description={error || '네트워크 상태를 확인한 뒤 다시 시도해 주세요.'}
        action={
          <Button icon={RefreshCw} onClick={() => window.location.reload()}>
            다시 시도
          </Button>
        }
      />
    );
  }
  return <>{children}</>;
}

/**
 * 사업체 상세 화면을 미리 받아 둔다.
 * 링크가 화면에 보여야 자동으로 미리 불러오는데, 모바일 홈에서는 사업체 목록이 화면 아래에 있어
 * 사업체 화면에 처음 들어가자마자 누르면 서버 응답을 기다리게 된다. 데이터가 준비되면 한가할 때 받아 둔다.
 */
function PrefetchBusinessPages() {
  const router = useRouter();
  const status = useData((s) => s.status);
  const businesses = useData((s) => s.businesses);
  const key = useMemo(
    () =>
      businesses
        .filter((b) => !b.deleted_at)
        .map((b) => b.id)
        .join(','),
    [businesses],
  );
  useEffect(() => {
    if (status !== 'ready' || !key) return;
    const run = () => {
      for (const id of key.split(',').slice(0, 20)) router.prefetch(`/businesses/${id}`, { kind: 'full' });
    };
    const w = window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number };
    if (w.requestIdleCallback) w.requestIdleCallback(run, { timeout: 1500 });
    else window.setTimeout(run, 300);
  }, [status, key, router]);
  return null;
}

function AppFrame({ children, inFrame }: { children: ReactNode; inFrame: boolean }) {
  useEffect(() => {
    ensureData();
  }, []);
  return (
    <div className="min-h-dvh lg:pl-[264px]">
      <a
        href="#main"
        className="sr-only z-[70] rounded-xl bg-surface px-4 py-2 font-semibold text-ink shadow-2 focus:not-sr-only focus:fixed focus:left-3 focus:top-3"
      >
        본문 바로가기
      </a>
      <Sidebar />
      <MobileHeader />
      <DesktopHeader />
      <main
        id="main"
        className="mx-auto w-full max-w-[1180px] px-4 pb-[calc(var(--bottom-nav-h)+28px+env(safe-area-inset-bottom))] pt-3 sm:px-6 lg:px-10 lg:pb-14 lg:pt-7"
      >
        <DataGate>
          <PageEnter>{children}</PageEnter>
        </DataGate>
      </main>
      <BottomNav />
      <NavDrawer />
      <SettingsSheet />
      <GlobalEditors />
      <Toasts />
      <PrefetchBusinessPages />
      {inFrame && (
        <Suspense fallback={null}>
          <FrameBridge />
        </Suspense>
      )}
    </div>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const mounted = useMounted();
  const ctx = useRenderContext();
  const isDesktop = useIsDesktop();
  const view = usePrefs((s) => s.deviceView);
  const loaded = usePrefs((s) => s.loaded);

  useEffect(() => {
    bootPrefs();
  }, []);

  if (!mounted || !loaded) return <ShellSkeleton />;
  if (ctx === 'actual' && view !== 'auto' && needsPreview(view, isDesktop)) {
    return <PreviewStage key={view} view={view} />;
  }
  return <AppFrame inFrame={ctx === 'previewFrame'}>{children}</AppFrame>;
}

/** 화면(주소)이 바뀔 때만 짧게 떠오르는 전환. 같은 화면의 필터·검색(주소 조건)에는 다시 움직이지 않는다 */
function PageEnter({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  return (
    <div key={pathname} className="anim-page">
      {children}
    </div>
  );
}
