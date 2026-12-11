'use client';
/**
 * 구분(사업체·개인·공통) — 업무·일정·메모가 같은 모양으로 쓰는 필터와 선택 시트
 *
 * - 필터 막대: [전체] [개인·공통] + (PC) 사업체 칩 + [사업체 ▾ / 더보기]
 *   모바일은 사업체 이름을 길게 늘어놓지 않고 아래에서 올라오는 시트에서 고른다.
 * - 개인·공통을 함께 보는 것은 보기 방식일 뿐, 기록의 분류는 바꾸지 않는다(개인만·공통만도 시트에서 고를 수 있음).
 * - 주소 ?biz= 에 남겨 새로고침·뒤로가기에도 유지된다.
 */
import { useCallback, useMemo, useRef, useState } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Check, ChevronDown, Users } from 'lucide-react';
import { alive, ownerPresetFor, readOwnerFilter, sortBusinesses, type OwnerFilter } from '@/lib/domain';
import { useData } from '@/lib/store';
import type { Business, Id, PersonalScope } from '@/lib/types';
import { BIZ_COLORS, BizIcon } from './biz/visual';
import { Overlay, useOverlayAfterClose } from './ui/Overlay';
import { cx } from './ui/primitives';

/** display 값은 따로 붙인다(hidden과 inline-flex가 함께 있으면 어느 쪽이 이길지 보장되지 않음) */
const chipBody = 'press min-h-11 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-4 text-[0.9375rem] font-semibold';
const chip = `${chipBody} inline-flex`;
const chipOn = 'border-transparent bg-primary text-primary-fg';
// 가장자리는 페이지와 칸 배경이 같은 테마(Pure White)에서만 보인다(ctl-edge)
const chipOff = 'border-ctl-edge bg-surface text-ink-2 hover:bg-surface-2';

/**
 * 주소 조건(?a=&b=)을 바꾼다. router.replace는 주소를 조금 늦게 바꾸므로, 바로 이어서 두 번 바꾸면
 * (검색어 지연 반영 + 구분 고르기) 두 번째가 옛 주소를 읽어 앞의 변경을 지울 수 있다.
 * 그래서 1초 안에 이 화면이 요청한 주소가 있으면 그것을 기준으로 합친다(4차 회귀 중 발견).
 */
export function useReplaceParams(): (patch: Record<string, string | null>) => void {
  const router = useRouter();
  const pathname = usePathname();
  const pending = useRef<{ qs: string; at: number } | null>(null);
  return useCallback(
    (patch: Record<string, string | null>) => {
      const p = pending.current;
      const next = new URLSearchParams(p && Date.now() - p.at < 1000 ? p.qs : window.location.search);
      for (const [k, v] of Object.entries(patch)) {
        if (v === null || v === '') next.delete(k);
        else next.set(k, v);
      }
      const s = next.toString();
      pending.current = { qs: s, at: Date.now() };
      router.replace(s ? `${pathname}?${s}` : pathname, { scroll: false });
    },
    [router, pathname],
  );
}

/** 주소 ?biz= 와 연결된 필터 값. 다른 주소 조건은 그대로 둔다 */
export function useOwnerFilterParam(): [OwnerFilter, (f: OwnerFilter) => void] {
  const sp = useSearchParams();
  const replace = useReplaceParams();
  const value = readOwnerFilter(sp.get('biz'));
  const set = useCallback((f: OwnerFilter) => replace({ biz: f === 'all' ? null : f }), [replace]);
  return [value, set];
}

/** 필터에 보일 사업체: 운영 중·준비 중 + 지금 고른 사업체(휴지통·중단이어도) */
const NONE: Business[] = [];
export function useFilterBusinesses(selected: OwnerFilter, extra: Business[] = NONE): Business[] {
  const businesses = useData((s) => s.businesses);
  return useMemo(() => {
    const base = alive(businesses).filter((b) => b.status !== 'inactive' || b.id === selected);
    const ids = new Set(base.map((b) => b.id));
    for (const b of businesses) if (!ids.has(b.id) && (b.id === selected || extra.some((x) => x.id === b.id))) base.push(b);
    return sortBusinesses(base);
  }, [businesses, selected, extra]);
}

export const ownerFilterLabel = (f: OwnerFilter, list: Business[]): string => {
  if (f === 'all') return '전체';
  if (f === 'self') return '개인·공통';
  if (f === 'personal') return '개인만';
  if (f === 'common') return '공통만';
  const b = list.find((x) => x.id === f);
  return b ? b.short_name || b.name : '사업체';
};

export function OwnerFilterBar({
  value,
  onChange,
  businesses,
  testId = 'owner-filter',
}: {
  value: OwnerFilter;
  onChange: (f: OwnerFilter) => void;
  businesses: Business[];
  testId?: string;
}) {
  const [open, setOpen] = useState(false);
  const isBiz = value !== 'all' && value !== 'self' && value !== 'personal' && value !== 'common';
  const detail = value === 'personal' || value === 'common';
  const selBiz = isBiz ? businesses.find((b) => b.id === value) : undefined;
  const mobileLabel = selBiz ? selBiz.short_name || selBiz.name : detail ? ownerFilterLabel(value, businesses) : '사업체';
  const pcLabel = detail ? ownerFilterLabel(value, businesses) : '더보기';

  return (
    <>
      <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:px-0 lg:flex-wrap lg:overflow-visible" role="group" aria-label="구분" data-testid={testId}>
        <button type="button" aria-pressed={value === 'all'} onClick={() => onChange('all')} className={cx(chip, value === 'all' ? chipOn : chipOff)} data-testid={`${testId}-all`}>
          전체
        </button>
        <button type="button" aria-pressed={value === 'self'} onClick={() => onChange('self')} className={cx(chip, value === 'self' ? chipOn : chipOff)} data-testid={`${testId}-self`}>
          개인·공통
        </button>
        {businesses.map((b) => {
          const on = value === b.id;
          const c = BIZ_COLORS[b.color] ?? BIZ_COLORS.violet;
          return (
            <button
              key={b.id}
              type="button"
              aria-pressed={on}
              onClick={() => onChange(b.id)}
              className={cx(chipBody, 'hidden lg:inline-flex', on ? chipOn : chipOff)}
              data-testid={`${testId}-biz`}
              data-biz={b.id}
            >
              <span className="h-2 w-2 rounded-full" style={{ background: on ? 'currentColor' : c.fg }} aria-hidden="true" />
              {b.short_name || b.name}
              {b.deleted_at ? ' (휴지통)' : ''}
            </button>
          );
        })}
        <button
          type="button"
          aria-haspopup="dialog"
          onClick={() => setOpen(true)}
          className={cx(chip, 'pr-3', isBiz || detail ? chipOn : chipOff, isBiz && 'lg:bg-surface lg:text-ink-2')}
          data-testid={`${testId}-more`}
        >
          {selBiz && (
            <span className="h-2 w-2 rounded-full lg:hidden" style={{ background: 'currentColor' }} aria-hidden="true" />
          )}
          <span className="max-w-[9rem] truncate lg:hidden">{mobileLabel}</span>
          <span className="hidden lg:inline">{pcLabel}</span>
          <ChevronDown size={17} aria-hidden="true" />
        </button>
      </div>
      <OwnerSheet
        open={open}
        onClose={() => setOpen(false)}
        title="구분 선택"
        businesses={businesses}
        selected={value}
        includeViews
        onPick={(f) => onChange(f)}
        testId="owner-sheet"
      />
    </>
  );
}

/**
 * 구분 고르기 시트. includeViews = 필터용(전체·개인·공통 함께 보기 포함), 아니면 기록에 붙일 구분(개인·공통·사업체).
 */
export function OwnerSheet({
  open,
  onClose,
  title,
  businesses,
  selected,
  onPick,
  includeViews,
  testId,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  businesses: Business[];
  selected: OwnerFilter;
  onPick: (f: OwnerFilter) => void;
  includeViews?: boolean;
  testId: string;
}) {
  const after = useOverlayAfterClose();
  const pick = (f: OwnerFilter) => {
    // 시트를 닫은 뒤(뒤로가기 기록 정리 후) 반영해야 주소 갱신이 꼬이지 않는다
    after.current = () => onPick(f);
    onClose();
  };
  const views: { value: OwnerFilter; label: string; sub?: string }[] = includeViews
    ? [
        { value: 'all', label: '전체', sub: '모든 사업체와 개인·공통' },
        { value: 'self', label: '개인·공통', sub: '사업체에 속하지 않은 기록 모두' },
        { value: 'personal', label: '개인만' },
        { value: 'common', label: '공통만' },
      ]
    : [
        { value: 'personal', label: '개인' },
        { value: 'common', label: '공통', sub: '여러 사업체에 걸친 일' },
      ];
  return (
    <Overlay open={open} onClose={onClose} title={title} testId={testId} afterCloseRef={after}>
      <div role="radiogroup" aria-label={title} className="-mx-2 pb-1">
        {views.map((v) => (
          <SheetOption key={v.value} on={selected === v.value} onClick={() => pick(v.value)} label={v.label} sub={v.sub} icon={<span className="grid h-10 w-10 place-items-center rounded-[14px] bg-surface-2 text-ink-2"><Users size={19} aria-hidden="true" /></span>} />
        ))}
        {businesses.length > 0 && <p className="px-2 pb-1 pt-3 text-[0.875rem] font-semibold text-ink-3">사업체</p>}
        {businesses.map((b) => (
          <SheetOption key={b.id} on={selected === b.id} onClick={() => pick(b.id)} label={b.name} sub={b.deleted_at ? '휴지통' : undefined} icon={<BizIcon biz={b} size="sm" />} />
        ))}
      </div>
    </Overlay>
  );
}

function SheetOption({ on, onClick, label, sub, icon }: { on: boolean; onClick: () => void; label: string; sub?: string; icon: React.ReactNode }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={on}
      onClick={onClick}
      className={cx('press flex min-h-14 w-full items-center gap-3 rounded-2xl px-2 text-left', on ? 'bg-active' : 'hover:bg-surface-2')}
      data-testid="owner-option"
    >
      {icon}
      <span className="min-w-0 flex-1">
        <span className={cx('block truncate text-[1rem]', on ? 'font-bold text-soft-fg' : 'font-semibold text-ink')}>{label}</span>
        {sub && <span className="block truncate text-[0.875rem] text-ink-3">{sub}</span>}
      </span>
      {on && <Check size={20} className="shrink-0 text-soft-fg" aria-hidden="true" />}
    </button>
  );
}

/** 빠른 추가에서 쓰는 구분 값 ↔ 필터 값 */
export const ownerToFilter = (o: { business_id: Id | null; scope: PersonalScope | null }): OwnerFilter => o.business_id ?? o.scope ?? 'personal';
export const filterToOwner = (f: OwnerFilter): { business_id: Id | null; scope: PersonalScope | null } =>
  f === 'all' || f === 'self' || f === 'personal' ? { business_id: null, scope: 'personal' } : f === 'common' ? { business_id: null, scope: 'common' } : { business_id: f, scope: null };

/**
 * 새 기록의 기본 구분으로 쓸 필터. 보고 있는 사업체가 휴지통에 있으면 '전체'(기본값 없음)로 바꾼다
 * — 시트의 '휴지통' 사업체를 보고 있을 때 새 업무·일정·메모가 삭제된 사업체에 묶이지 않게(4차 Red Team).
 */
export function useCreateFilter(f: OwnerFilter): OwnerFilter {
  const ok = useData((s) => (f === 'all' || f === 'self' || f === 'personal' || f === 'common' ? true : s.businesses.some((b) => b.id === f && !b.deleted_at)));
  return ok ? f : 'all';
}

/**
 * 지금 보고 있는 화면의 구분(사업체 상세 = 그 사업체, 목록 = 고른 필터)을 새 기록의 기본값으로.
 * 화면 밖 버튼(PC 상단 '업무 추가')에서 누른 순간의 주소로 판단한다.
 */
export function currentOwnerPreset(): { business_id?: Id; scope?: PersonalScope } {
  if (typeof window === 'undefined') return {};
  const alive = (id: string) => useData.getState().businesses.some((b) => b.id === id && !b.deleted_at);
  const m = /^\/businesses\/([A-Za-z0-9_-]{1,64})\/?$/.exec(window.location.pathname);
  if (m) return alive(m[1]) ? { business_id: m[1] } : {};
  if (!/^\/(tasks|calendar|notes)\/?$/.test(window.location.pathname)) return {};
  const preset = ownerPresetFor(readOwnerFilter(new URLSearchParams(window.location.search).get('biz')));
  return preset.business_id && !alive(preset.business_id) ? {} : preset;
}
