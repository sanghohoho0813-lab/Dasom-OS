'use client';
/**
 * 외부 AX 시스템 바로가기 — 사업체 이름(앱 안 상세 화면)과 구분되는 별도 버튼.
 * 항상 새 창으로 열고, 화살표(↗)와 접근성 이름으로 '외부 사이트'임을 알린다.
 */
import { ArrowUpRight } from 'lucide-react';
import { safeUrl } from '@/lib/domain';
import type { Business } from '@/lib/types';
import { cx } from '../ui/primitives';

export function axHost(url: string) {
  return url.replace(/^https?:\/\//, '').replace(/\/$/, '');
}

export function AxLink({
  biz,
  variant = 'pill',
  testId,
  className,
}: {
  biz: Pick<Business, 'name' | 'external_ax_url'>;
  variant?: 'pill' | 'block';
  testId?: string;
  className?: string;
}) {
  const url = safeUrl(biz.external_ax_url);
  if (!url) return null;
  const label = `${biz.name} AX 시스템 열기 (새 창, 외부 사이트)`;
  if (variant === 'block') {
    return (
      <a
        href={url}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={label}
        data-testid={testId}
        className={cx('press flex min-h-14 items-center gap-3 rounded-[20px] bg-surface px-4 text-left shadow-1 hover:bg-surface-2', className)}
      >
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-active text-[0.8125rem] font-extrabold text-soft-fg">AX</span>
        <span className="min-w-0 flex-1">
          <span className="block text-[1rem] font-bold text-ink">AX 시스템 열기</span>
          <span className="block truncate text-[0.8125rem] text-ink-3">{axHost(url)} · 새 창</span>
        </span>
        <ArrowUpRight size={20} className="shrink-0 text-ink-2" aria-hidden="true" />
      </a>
    );
  }
  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={label}
      title="AX 시스템 열기 (새 창)"
      data-testid={testId}
      className={cx(
        'press inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center gap-0.5 rounded-full bg-surface-2 px-3 text-[0.875rem] font-bold text-ink-2 hover:bg-surface-3 hover:text-ink',
        className,
      )}
    >
      AX
      <ArrowUpRight size={16} strokeWidth={2.2} aria-hidden="true" />
    </a>
  );
}
