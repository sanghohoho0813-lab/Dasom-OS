'use client';
import Link from 'next/link';
import { useRouter, usePathname } from 'next/navigation';
import { useState } from 'react';
import { ChevronRight, Cloud, CloudOff, HardDrive, Smartphone } from 'lucide-react';
import { formatClock, relativeTime } from '@/lib/dates';
import { useNow } from '@/lib/hooks';
import { useData } from '@/lib/store';
import { NAV_ITEMS, activeNavId } from '@/lib/nav';
import { alive, sortBusinesses } from '@/lib/domain';
import { BizIcon } from '../biz/visual';
import { Overlay, useOverlayAfterClose } from '../ui/Overlay';
import { Button, cx } from '../ui/primitives';

export function LogoMark({ size = 30 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" className="shrink-0">
      <ellipse cx="13" cy="18.5" rx="10" ry="7.5" transform="rotate(-28 13 18.5)" fill="var(--t-primary)" />
      <ellipse cx="20" cy="12.5" rx="9" ry="7" transform="rotate(-28 20 12.5)" fill="var(--t-secondary)" opacity="0.82" />
      <ellipse cx="17.5" cy="14.5" rx="3.4" ry="2.4" transform="rotate(-28 17.5 14.5)" fill="#fff" opacity="0.35" />
    </svg>
  );
}

export function Logo({ onShell = false }: { onShell?: boolean }) {
  return (
    <span className="flex items-center gap-2">
      <LogoMark />
      <span className={cx('text-[1.125rem] font-extrabold tracking-[-0.01em]', onShell ? 'text-shell-fg' : 'text-ink')}>DASOM OS</span>
    </span>
  );
}

/** 상단 고정 시계 — 2026.12.10 (목) 09:41:08 (한국 시간, 초 단위) */
export function HeaderClock({ className }: { className?: string }) {
  const now = useNow();
  const c = now ? formatClock(new Date(now)) : null;
  return (
    <span
      className={cx('tnum inline-flex items-center gap-1.5 whitespace-nowrap', className)}
      data-testid="header-clock"
      aria-label={c ? `현재 시각 ${c.date} ${c.time}` : '현재 시각'}
      aria-live="off"
    >
      <span data-testid="header-clock-date">{c ? c.date : '----.--.-- (-)'}</span>
      <span data-testid="header-clock-time" className="font-semibold text-ink">
        {c ? c.time : '--:--:--'}
      </span>
    </span>
  );
}

/**
 * 저장 위치 표시. 누르면 '이 기록은 어디에 저장되나요?'를 짧게 알려 준다(DEMO와 실제 운영의 차이).
 * 휴대폰에서 적은 체험 기록이 PC에 보이지 않는 이유를 사용자가 바로 이해하도록(4차, D44).
 */
export function ModeBadge({ compact }: { compact?: boolean }) {
  const mode = useData((s) => s.mode);
  const exp = useData((s) => s.experience);
  const offline = useData((s) => s.offline);
  const [open, setOpen] = useState(false);
  if (!mode) return null;
  const demo = mode === 'demo';
  const sample = demo && exp === 'sample';
  const label = offline ? '연결 안 됨' : demo ? (sample ? (compact ? 'DEMO · 예시' : 'DEMO · 예시 데이터') : compact ? 'DEMO · 기본' : 'DEMO · 기본 체험') : compact ? '실제 운영' : '실제 운영 데이터';
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        data-testid="mode-badge"
        data-experience={demo ? (exp ?? 'basic') : undefined}
        data-offline={offline || undefined}
        title={demo ? '이 브라우저에만 저장돼요. 눌러서 자세히 보기' : offline ? '서버에 연결하지 못하고 있어요. 눌러서 자세히 보기' : '서버에 저장돼요. 눌러서 자세히 보기'}
        className={cx(
          'press relative inline-flex min-h-7 shrink-0 items-center gap-1.5 rounded-full px-2.5 text-[0.8125rem] font-bold',
          // 보이는 크기는 작게, 누르는 영역은 44px
          'after:absolute after:-inset-x-1 after:-inset-y-2 after:content-[""]',
          demo || offline ? 'bg-warning-soft text-warning' : 'bg-success-soft text-success',
        )}
      >
        <span className={cx('h-1.5 w-1.5 rounded-full', demo || offline ? 'bg-warning' : 'bg-success')} aria-hidden="true" />
        {label}
      </button>
      <ModeInfo open={open} onClose={() => setOpen(false)} demo={demo} offline={offline} />
    </>
  );
}

function ModeInfo({ open, onClose, demo, offline }: { open: boolean; onClose: () => void; demo: boolean; offline: boolean }) {
  const router = useRouter();
  const after = useOverlayAfterClose();
  const syncedAt = useData((s) => s.lastSyncedAt);
  const lines = offline
    ? [
        {
          icon: CloudOff,
          text: syncedAt
            ? `서버에 연결하지 못하고 있어요. 지금 보이는 것은 ${relativeTime(syncedAt)} 불러온 기록이에요.`
            : '서버에 연결하지 못해 아직 기록을 불러오지 못했어요.',
        },
        { icon: HardDrive, text: '이 상태에서는 저장되지 않아요. 쓰던 내용은 이 기기에 임시로 남겨 두니, 연결된 뒤 이어서 저장해 주세요.' },
        { icon: Cloud, text: '연결되면 자동으로 최신 기록을 다시 불러와요.' },
      ]
    : demo
    ? [
        { icon: HardDrive, text: '지금은 체험(DEMO)이에요. 업무·일정·메모는 이 기기의 이 브라우저에만 저장돼요.' },
        { icon: Smartphone, text: '그래서 휴대폰에서 적은 내용은 PC에 보이지 않아요. 반대도 같아요.' },
        { icon: Cloud, text: '실제 운영(서버 연결)을 시작하면 로그인한 모든 기기에서 같은 기록을 봐요. 체험 기록은 자동으로 옮겨지지 않아요.' },
      ]
    : [
        { icon: Cloud, text: '실제 운영 데이터예요. 서버에 저장되어 로그인한 PC·휴대폰에서 같은 기록을 봐요.' },
        { icon: Smartphone, text: '다른 기기에서 바꾼 내용은 화면으로 돌아오거나 1분마다 자동으로 반영돼요.' },
      ];
  return (
    <Overlay open={open} onClose={onClose} title={offline ? '서버에 연결되지 않아요' : demo ? '이 기록은 이 브라우저에만 있어요' : '서버에 저장되는 실제 기록이에요'} testId="mode-info" afterCloseRef={after}>
      <ul className="space-y-3.5 pb-1">
        {lines.map((l) => (
          <li key={l.text} className="flex items-start gap-3">
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-surface-2 text-ink-2">
              <l.icon size={18} aria-hidden="true" />
            </span>
            <p className="pt-1.5 text-[1rem] leading-relaxed text-ink-2">{l.text}</p>
          </li>
        ))}
      </ul>
      {demo && (
        <div className="mt-5 grid gap-2 sm:grid-cols-2">
          <Button
            variant="soft"
            onClick={() => {
              after.current = () => router.push('/settings#s-data');
              onClose();
            }}
            data-testid="mode-info-backup"
          >
            백업·복원 열기
          </Button>
          <Button variant="ghost" onClick={onClose}>
            확인
          </Button>
        </div>
      )}
    </Overlay>
  );
}

/** 사이드바·전체 메뉴 공통 목록 (NavigationRegistry 사용) */
export function NavList({ onNavigate, variant }: { onNavigate?: (href: string) => void; variant: 'sidebar' | 'drawer' }) {
  const pathname = usePathname();
  const router = useRouter();
  const active = activeNavId(pathname);
  const businesses = useData((s) => s.businesses);
  const list = sortBusinesses(alive(businesses).filter((b) => b.status !== 'inactive'));
  const go = (href: string) => (e: React.MouseEvent) => {
    if (!onNavigate) return;
    e.preventDefault();
    onNavigate(href);
  };
  const itemCls = (on: boolean) =>
    cx(
      'press flex min-h-12 items-center gap-3 rounded-2xl px-3.5 text-[1rem]',
      on ? 'bg-shell-active font-bold text-shell-active-fg' : 'font-medium text-shell-muted hover:bg-shell-active/60',
    );
  const main = NAV_ITEMS.filter((n) => n.group === 'main');
  const system = NAV_ITEMS.filter((n) => n.group === 'system');
  return (
    <nav aria-label="전체 메뉴" className="flex min-h-0 flex-1 flex-col" data-testid={`nav-list-${variant}`}>
      {/* PC: 창이 낮아도 '설정'은 늘 보이고, 그 위 목록만 밀린다 */}
      <div className={variant === 'sidebar' ? 'no-scrollbar min-h-0 flex-1 overflow-y-auto' : undefined}>
        <ul className="space-y-1">
          {main.map((n) => {
            const on = active === n.id;
            return (
              <li key={n.id}>
                <Link
                  href={n.href}
                  onClick={go(n.href)}
                  className={itemCls(on)}
                  aria-current={on ? 'page' : undefined}
                  data-testid={`${variant}-link-${n.id}`}
                >
                  <n.icon size={21} strokeWidth={on ? 2.3 : 1.9} aria-hidden="true" className={on ? 'text-shell-icon-active' : ''} />
                  {n.label}
                </Link>
              </li>
            );
          })}
        </ul>

        {list.length > 0 && (
          <div className="mt-5">
            <p className="mb-1.5 px-3.5 text-[0.8125rem] font-semibold text-shell-label">사업체 바로가기</p>
            <ul className="space-y-0.5">
              {list.map((b) => {
                const href = `/businesses/${b.id}`;
                const on = pathname === href;
                return (
                  <li key={b.id}>
                    <Link
                      href={href}
                      prefetch
                      onClick={(e) => {
                        if (onNavigate) {
                          e.preventDefault();
                          onNavigate(href);
                        } else router.push(href);
                      }}
                      className={cx(itemCls(on), 'min-h-11 text-[0.9375rem]')}
                      aria-current={on ? 'page' : undefined}
                    >
                      <BizIcon biz={b} size="sm" />
                      <span className="truncate">{b.name}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        )}

      </div>

      <div className={cx('mt-auto', variant === 'drawer' && 'pt-5')}>
        <div className="mb-2 border-t border-shell-border" />
        <ul className="space-y-1">
          {system.map((n) => {
            const on = active === n.id;
            return (
              <li key={n.id}>
                <Link
                  href={n.href}
                  onClick={go(n.href)}
                  className={itemCls(on)}
                  aria-current={on ? 'page' : undefined}
                  data-testid={`${variant}-link-${n.id}`}
                >
                  <n.icon size={21} strokeWidth={on ? 2.3 : 1.9} aria-hidden="true" className={on ? 'text-shell-icon-active' : ''} />
                  {n.label}
                </Link>
              </li>
            );
          })}
        </ul>
      </div>
    </nav>
  );
}

/** 현재 위치 (PC 상단 / 모바일 상세 화면) */
export function useBreadcrumb(): { label: string; href?: string }[] {
  const pathname = usePathname();
  const businesses = useData((s) => s.businesses);
  const id = activeNavId(pathname);
  const root = NAV_ITEMS.find((n) => n.id === id);
  const crumbs: { label: string; href?: string }[] = [];
  if (root) crumbs.push({ label: root.label, href: root.href });
  const m = pathname.match(/^\/businesses\/([^/]+)/);
  if (m) {
    const b = businesses.find((x) => x.id === m[1]);
    crumbs.push({ label: b?.name ?? '사업체 상세' });
  }
  if (pathname === '/settings/trash') crumbs.push({ label: '휴지통' });
  return crumbs;
}

export function Breadcrumb() {
  const crumbs = useBreadcrumb();
  return (
    <nav aria-label="현재 위치" className="flex min-w-0 items-center gap-1 text-[0.9375rem]" data-testid="breadcrumb">
      {crumbs.map((c, i) => {
        const last = i === crumbs.length - 1;
        return (
          <span key={i} className="flex min-w-0 items-center gap-1">
            {i > 0 && <ChevronRight size={16} className="shrink-0 text-ink-3" aria-hidden="true" />}
            {c.href && !last ? (
              <Link href={c.href} className="truncate rounded-lg px-1 font-medium text-ink-2 hover:text-ink">
                {c.label}
              </Link>
            ) : (
              <span className="truncate px-1 font-bold text-ink" aria-current={last ? 'page' : undefined}>
                {c.label}
              </span>
            )}
          </span>
        );
      })}
    </nav>
  );
}
