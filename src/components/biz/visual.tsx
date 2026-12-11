'use client';
import {
  Box,
  Briefcase,
  Building2,
  Coffee,
  Cpu,
  Droplets,
  Factory,
  HardHat,
  MapPin,
  FlaskConical,
  HeartPulse,
  Hotel,
  House,
  Layers,
  Leaf,
  Package,
  Palette,
  Shirt,
  Store,
  Truck,
  Wrench,
  LayoutGrid,
  User,
  type LucideIcon,
} from 'lucide-react';
import type { Business, BusinessColor, BusinessIconKey, BusinessStatus } from '@/lib/types';
import { BUSINESS_STATUS_LABEL } from '@/lib/domain';
import { cx } from '../ui/primitives';

export const BIZ_ICONS: Record<BusinessIconKey, LucideIcon> = {
  building: Building2,
  hardhat: HardHat,
  place: MapPin,
  cpu: Cpu,
  droplet: Droplets,
  layers: Layers,
  grid: LayoutGrid,
  box: Box,
  flask: FlaskConical,
  leaf: Leaf,
  store: Store,
  briefcase: Briefcase,
  factory: Factory,
  home: House,
  hotel: Hotel,
  package: Package,
  palette: Palette,
  shirt: Shirt,
  truck: Truck,
  wrench: Wrench,
  coffee: Coffee,
  heart: HeartPulse,
};

export const BIZ_ICON_LABEL: Record<BusinessIconKey, string> = {
  building: '건물',
  hardhat: '현장',
  place: '공간',
  cpu: 'AX·기술',
  droplet: '화장품',
  layers: '레이어',
  grid: '격자',
  box: '상자',
  flask: '연구',
  leaf: '잎',
  store: '매장',
  briefcase: '서류가방',
  factory: '공장',
  home: '집',
  hotel: '숙박',
  package: '택배',
  palette: '디자인',
  shirt: '의류',
  truck: '운송',
  wrench: '공구',
  coffee: '카페',
  heart: '건강',
};

/** 사업체 구분색 (사용자가 고르는 분류색 — 테마와 무관, 대비 4.5:1 이상) */
export const BIZ_COLORS: Record<BusinessColor, { bg: string; fg: string; name: string }> = {
  violet: { bg: '#F1EAF8', fg: '#69408C', name: '보라' },
  indigo: { bg: '#ECEDFB', fg: '#3F43A3', name: '남색' },
  blue: { bg: '#E7F0FC', fg: '#285BB0', name: '파랑' },
  teal: { bg: '#E2F3F1', fg: '#136B66', name: '청록' },
  green: { bg: '#E6F4EA', fg: '#286F40', name: '초록' },
  amber: { bg: '#FBF0DA', fg: '#8A5808', name: '황색' },
  orange: { bg: '#FCEADF', fg: '#9C4A1B', name: '주황' },
  rose: { bg: '#FBE8EE', fg: '#A23656', name: '장미' },
  slate: { bg: '#EDEFF2', fg: '#475161', name: '회색' },
};

export function BizIcon({ biz, size = 'md' }: { biz: Pick<Business, 'icon' | 'color'> | null; size?: 'sm' | 'md' | 'lg' }) {
  const Icon = biz ? (BIZ_ICONS[biz.icon] ?? Building2) : User;
  const c = biz ? (BIZ_COLORS[biz.color] ?? BIZ_COLORS.violet) : BIZ_COLORS.slate;
  const box = size === 'lg' ? 'h-14 w-14 rounded-[18px]' : size === 'sm' ? 'h-10 w-10 rounded-[14px]' : 'h-11 w-11 rounded-2xl';
  const px = size === 'lg' ? 28 : size === 'sm' ? 20 : 22;
  // 같은 색의 위쪽을 조금 밝게 + 얇은 안쪽 빛 → 평면 색 상자보다 단정한 앱 아이콘 느낌(테두리·그림자 없이)
  return (
    <span
      className={cx('grid shrink-0 place-items-center', box)}
      style={{
        background: `linear-gradient(160deg, color-mix(in srgb, ${c.bg} 55%, #fff) 0%, ${c.bg} 70%)`,
        boxShadow: 'inset 0 0 0 1px rgba(255,255,255,0.55)',
        color: c.fg,
      }}
      aria-hidden="true"
      data-biz-icon
    >
      <Icon size={px} strokeWidth={2} />
    </span>
  );
}

/** 사업체 표시: 사업체색 점 + 이름 (면을 채우지 않아 목록이 가볍게 보인다) */
export function BizChip({ biz, scope }: { biz: Business | null | undefined; scope?: string | null }) {
  if (!biz) {
    return (
      <span className="inline-flex min-h-6 max-w-[11rem] items-center gap-1.5 font-medium text-ink-2">
        <span className="h-2 w-2 shrink-0 rounded-full bg-ink-3/50" aria-hidden="true" />
        <span className="truncate">{scope === 'common' ? '공통' : '개인'}</span>
      </span>
    );
  }
  const c = BIZ_COLORS[biz.color] ?? BIZ_COLORS.violet;
  return (
    <span className="inline-flex min-h-6 max-w-[12rem] items-center gap-1.5 font-medium text-ink-2">
      <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: c.fg }} aria-hidden="true" />
      <span className="truncate">{biz.short_name || biz.name}</span>
      {biz.deleted_at && <span className="shrink-0 text-ink-3">· 휴지통</span>}
    </span>
  );
}

export function StatusPill({ status }: { status: BusinessStatus }) {
  const cls =
    status === 'operating'
      ? 'bg-success-soft text-success'
      : status === 'preparing'
        ? 'bg-active text-soft-fg'
        : 'bg-surface-3 text-ink-2';
  return (
    <span className={cx('inline-flex min-h-7 shrink-0 items-center rounded-full px-2.5 text-[0.8125rem] font-semibold', cls)}>
      {BUSINESS_STATUS_LABEL[status]}
    </span>
  );
}
