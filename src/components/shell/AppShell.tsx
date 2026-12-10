'use client';
import { Suspense, useEffect, type ReactNode } from 'react';
import Link from 'next/link';
import { CloudOff, RefreshCw } from 'lucide-react';
import { bootPrefs, ensureData, NOT_CONFIGURED, setBootPreset } from '@/lib/boot';
import type { PresetBusiness } from '@/lib/preset';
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
          description="실제 데이터를 저장하려면 Supabase 연결 정보를 먼저 설정해야 해요. 그 전에는 데모로 둘러볼 수 있어요."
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
        <DataGate>{children}</DataGate>
      </main>
      <BottomNav />
      <NavDrawer />
      <SettingsSheet />
      <GlobalEditors />
      <Toasts />
      {inFrame && (
        <Suspense fallback={null}>
          <FrameBridge />
        </Suspense>
      )}
    </div>
  );
}

export function AppShell({
  children,
  preset,
  presetCustom,
}: {
  children: ReactNode;
  preset?: PresetBusiness[];
  presetCustom?: boolean;
}) {
  // 데이터 연결(ensureData) 전에 프리셋을 넘겨 둔다. 같은 값을 여러 번 넣어도 결과는 같다.
  setBootPreset(preset, presetCustom);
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
