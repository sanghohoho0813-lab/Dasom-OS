'use client';
/**
 * App Shell 구성요소 — PC 사이드바·상단바 / 모바일 상단바·하단 메뉴·왼쪽 전체 메뉴·빠른 설정
 */
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { LayoutGrid, Menu, MonitorSmartphone, Plus, Settings2, X } from 'lucide-react';
import { useGreeting } from '@/lib/greeting';
import { NAV_ITEMS, activeNavId } from '@/lib/nav';
import { useData } from '@/lib/store';
import { ui, useUI } from '@/lib/ui';
import { currentOwnerPreset } from '../OwnerFilter';
import { Overlay } from '../ui/Overlay';
import { Button, cx } from '../ui/primitives';
import { Breadcrumb, HeaderClock, Logo, ModeBadge, NavList } from './parts';
import { DEVICE_OPTIONS, DensityToggle, ScreenSettings } from './ScreenSettings';
import { useDeviceControl } from './device';

function useDisplayName() {
  const name = useData((s) => s.profile.display_name);
  return name?.trim() || '';
}

/* ───────────── PC 사이드바 ───────────── */
export function Sidebar() {
  const name = useDisplayName();
  return (
    <aside
      className="fixed inset-y-0 left-0 z-30 hidden w-[264px] flex-col border-r border-shell-border bg-shell px-4 pb-5 pt-6 text-shell-fg lg:flex"
      data-testid="sidebar"
    >
      <Link href="/" className="mb-7 flex min-h-11 items-center rounded-xl px-2" aria-label="DASOM OS 홈">
        <Logo onShell />
      </Link>
      <NavList variant="sidebar" />
      {name && (
        <p className="mt-3 truncate px-3.5 text-[0.875rem] text-shell-label" title={name}>
          {name}님의 업무 공간
        </p>
      )}
    </aside>
  );
}

/* ───────────── PC 상단바 ───────────── */
function DeviceMenu() {
  const { view, setView } = useDeviceControl();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);
  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        data-testid="device-menu"
        title="기기 보기"
        className="press inline-flex min-h-11 items-center gap-1.5 rounded-full px-3 text-[0.9375rem] font-semibold text-ink-2 hover:bg-surface-2"
      >
        <MonitorSmartphone size={20} aria-hidden="true" />
        <span className="hidden xl:inline">기기 보기</span>
      </button>
      {open && (
        <div role="menu" className="anim-fade absolute right-0 top-12 z-40 w-56 rounded-2xl bg-surface p-1.5 shadow-2 ring-1 ring-line">
          {DEVICE_OPTIONS.map((o) => (
            <button
              key={o.value}
              type="button"
              role="menuitemradio"
              aria-checked={view === o.value}
              data-testid={`device-menu-${o.value}`}
              onClick={() => {
                setOpen(false);
                setView(o.value);
              }}
              className={cx(
                'press flex min-h-11 w-full items-center gap-2.5 rounded-xl px-3 text-left text-[0.9375rem]',
                view === o.value ? 'bg-active font-bold text-soft-fg' : 'font-medium text-ink hover:bg-surface-2',
              )}
            >
              <o.icon size={18} aria-hidden="true" />
              {o.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export function DesktopHeader() {
  return (
    <header
      className="sticky top-0 z-20 hidden h-16 items-center gap-2 border-b border-line bg-canvas/90 px-6 backdrop-blur-md lg:flex xl:gap-4 xl:px-10"
      data-testid="desktop-header"
    >
      <div className="min-w-0 flex-1">
        <Breadcrumb />
      </div>
      <ModeBadge />
      <HeaderClock className="text-[0.9375rem] text-ink-2" />
      <DeviceMenu />
      <button
        type="button"
        onClick={ui.openSettings}
        aria-label="빠른 화면 설정"
        title="빠른 화면 설정"
        data-testid="settings-button"
        className="press grid h-11 w-11 place-items-center rounded-full text-ink-2 hover:bg-surface-2"
      >
        <Settings2 size={21} aria-hidden="true" />
      </button>
      <Button size="sm" icon={Plus} onClick={() => ui.newTask(currentOwnerPreset())} data-testid="header-add-task">
        업무 추가
      </Button>
    </header>
  );
}

/* ───────────── 모바일 상단바 (시계 항상 표시. 세로로 든 폰은 2줄, 가로로 눕히거나 태블릿이면 1줄) ───────────── */
export function MobileHeader() {
  return (
    <header
      className="safe-top sticky top-0 z-20 bg-canvas/90 backdrop-blur-md sm:flex sm:items-center sm:gap-1 sm:px-2 lg:hidden"
      data-testid="mobile-header"
    >
      <div className="flex h-14 items-center gap-1 px-2 sm:contents">
        <button
          type="button"
          onClick={ui.openDrawer}
          aria-label="전체 메뉴 열기"
          data-testid="menu-button"
          className="press grid h-11 w-11 place-items-center rounded-full text-ink hover:bg-surface-2"
        >
          <Menu size={24} aria-hidden="true" />
        </button>
        <Link href="/" className="flex min-h-11 min-w-0 flex-1 items-center rounded-xl px-1" aria-label="DASOM OS 홈">
          <Logo />
        </Link>
        <button
          type="button"
          onClick={ui.openSettings}
          aria-label="빠른 화면 설정"
          data-testid="settings-button-mobile"
          className="press order-last grid h-11 w-11 place-items-center rounded-full text-ink-2 hover:bg-surface-2"
        >
          <Settings2 size={22} aria-hidden="true" />
        </button>
      </div>
      <div className="flex min-h-8 flex-wrap items-center justify-between gap-x-3 gap-y-1 px-4 pb-2 sm:min-h-14 sm:p-0">
        <HeaderClock className="text-[0.875rem] text-ink-2" />
        <ModeBadge compact />
      </div>
    </header>
  );
}

/* ───────────── 모바일 하단 메뉴: 홈/업무/일정/사업체/전체 ───────────── */
export function BottomNav() {
  const pathname = usePathname();
  const active = activeNavId(pathname);
  const drawer = useUI((s) => s.drawer);
  const items = NAV_ITEMS.filter((n) => n.bottom);
  const cls = (on: boolean) =>
    cx('press flex min-h-[60px] flex-1 flex-col items-center justify-center gap-0.5 rounded-2xl text-[0.8125rem]', on ? 'font-bold text-primary' : 'font-medium text-ink-3');
  return (
    <nav
      aria-label="주요 메뉴"
      className="safe-bottom fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface/95 backdrop-blur-md lg:hidden"
      data-testid="bottom-nav"
    >
      <ul className="mx-auto flex h-[68px] max-w-[560px] items-center px-1.5">
        {items.map((n) => {
          const on = active === n.id && !drawer;
          return (
            <li key={n.id} className="flex flex-1">
              <Link href={n.href} className={cls(on)} aria-current={on ? 'page' : undefined} data-testid={`bottom-${n.id}`}>
                <span className={cx('grid h-8 w-12 place-items-center rounded-full transition-colors', on && 'bg-active')}>
                  <n.icon size={22} strokeWidth={on ? 2.3 : 1.9} aria-hidden="true" />
                </span>
                {n.label}
              </Link>
            </li>
          );
        })}
        <li className="flex flex-1">
          <button
            type="button"
            onClick={ui.openDrawer}
            className={cls(drawer || active === 'notes' || active === 'settings')}
            aria-label="전체 메뉴"
            aria-expanded={drawer}
            data-testid="bottom-all"
          >
            <span className={cx('grid h-8 w-12 place-items-center rounded-full', (drawer || active === 'notes' || active === 'settings') && 'bg-active')}>
              <LayoutGrid size={22} aria-hidden="true" />
            </span>
            전체
          </button>
        </li>
      </ul>
    </nav>
  );
}

/* ───────────── 왼쪽 전체 메뉴 (모바일) ───────────── */
export function NavDrawer() {
  const open = useUI((s) => s.drawer);
  const router = useRouter();
  const after = useRef<(() => void) | null>(null);
  const name = useDisplayName();
  const greeting = useGreeting(); // 홈 인사말과 같은 문장
  return (
    <Overlay
      open={open}
      onClose={ui.closeDrawer}
      variant="drawer-left"
      ariaLabel="전체 메뉴"
      testId="nav-drawer"
      afterCloseRef={after}
    >
      <div className="flex items-center gap-2 px-4 pb-3 pt-4">
        <span className="flex-1">
          <Logo onShell />
        </span>
        <button
          type="button"
          onClick={ui.closeDrawer}
          aria-label="전체 메뉴 닫기"
          data-testid="drawer-close"
          className="press grid h-11 w-11 place-items-center rounded-full text-shell-muted hover:bg-shell-active"
        >
          <X size={22} aria-hidden="true" />
        </button>
      </div>
      {name && greeting && (
        <p className="px-6 pb-2 text-[0.9375rem] text-shell-muted" data-testid="drawer-greeting">
          {name}님, {greeting}
        </p>
      )}
      <div className="no-scrollbar flex min-h-0 flex-1 flex-col overflow-y-auto px-3 pb-3">
        <NavList
          variant="drawer"
          onNavigate={(href) => {
            after.current = () => router.push(href);
            ui.closeDrawer();
          }}
        />
      </div>
      <div className="border-t border-shell-border px-4 pb-4 pt-3">
        <p className="mb-2 text-[0.8125rem] font-semibold text-shell-label">보기 방식</p>
        <DensityToggle testId="drawer-density" />
      </div>
    </Overlay>
  );
}

/* ───────────── 빠른 화면 설정 (PC·모바일 공통) ───────────── */
export function SettingsSheet() {
  const open = useUI((s) => s.settings);
  const router = useRouter();
  const after = useRef<(() => void) | null>(null);
  return (
    <Overlay open={open} onClose={ui.closeSettings} title="화면 설정" testId="settings-sheet" size="lg" afterCloseRef={after}>
      <ScreenSettings onDevicePicked={ui.closeSettings} />
      <button
        type="button"
        onClick={() => {
          after.current = () => router.push('/settings');
          ui.closeSettings();
        }}
        className="press mt-6 flex min-h-12 w-full items-center justify-center rounded-2xl bg-surface-2 text-[0.9375rem] font-semibold text-ink-2"
      >
        전체 설정 열기
      </button>
    </Overlay>
  );
}
