'use client';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, Building2, ChevronRight, ExternalLink, Plus, User } from 'lucide-react';
import { moveBusiness } from '@/lib/actions';
import { alive, businessProgress, isOpen, nextTaskOf, safeUrl, sortBusinesses } from '@/lib/domain';
import { useToday } from '@/lib/hooks';
import { useData } from '@/lib/store';
import { ui } from '@/lib/ui';
import type { Business } from '@/lib/types';
import { BizIcon, StatusPill } from '@/components/biz/visual';
import { Button, Card, cx, EmptyState, IconButton, PageTitle, Segmented } from '@/components/ui/primitives';

type Filter = 'all' | 'operating' | 'preparing' | 'inactive';

export default function BusinessesPage() {
  const today = useToday();
  const businesses = useData((s) => s.businesses);
  const milestones = useData((s) => s.milestones);
  const tasks = useData((s) => s.tasks);
  const [filter, setFilter] = useState<Filter>('all');
  const [reorder, setReorder] = useState(false);

  const all = useMemo(() => sortBusinesses(alive(businesses)), [businesses]);
  const hasInactive = all.some((b) => b.status === 'inactive');
  const list = all.filter((b) => (filter === 'all' ? b.status !== 'inactive' : b.status === filter));
  const personalOpen = alive(tasks).filter((t) => !t.business_id && isOpen(t)).length;

  const options: { value: Filter; label: string }[] = [
    { value: 'all', label: '전체' },
    { value: 'operating', label: '운영 중' },
    { value: 'preparing', label: '설립 준비' },
    ...(hasInactive ? [{ value: 'inactive' as Filter, label: '보관됨' }] : []),
  ];

  const sub = (b: Business) => {
    const prog = businessProgress(milestones.filter((m) => m.business_id === b.id));
    const open = alive(tasks).filter((t) => t.business_id === b.id && isOpen(t)).length;
    const next = nextTaskOf(tasks, b.id, today);
    if (b.status === 'preparing' && prog.total > 0) {
      return { line1: `${prog.done}/${prog.total} 단계 완료${prog.current ? ` · 지금: ${prog.current.title}` : ''}`, pct: prog.pct, open };
    }
    return { line1: next ? `다음: ${next.title}` : '열린 업무 없음', pct: null as number | null, open };
  };

  return (
    <div data-testid="businesses-page">
      <PageTitle
        title="사업체"
        sub="사업체별 진행 상황과 다음 할 일"
        actions={
          <div className="flex items-center gap-1.5">
            {filter === 'all' && list.length > 1 && (
              <Button size="sm" variant={reorder ? 'primary' : 'ghost'} onClick={() => setReorder((v) => !v)} data-testid="biz-reorder">
                {reorder ? '완료' : '순서 변경'}
              </Button>
            )}
            <Button size="sm" variant="soft" icon={Plus} onClick={() => ui.newBusiness()} data-testid="biz-add">
              추가
            </Button>
          </div>
        }
      />

      <div className="mb-4">
        <Segmented<Filter> label="사업체 상태" value={filter} onChange={setFilter} options={options} testId="biz-filter" full />
      </div>

      {list.length === 0 ? (
        <Card className="px-4">
          <EmptyState
            icon={Building2}
            title={filter === 'all' ? '등록된 사업체가 없어요' : '해당하는 사업체가 없어요'}
            description={filter === 'all' ? '관리할 사업체를 추가해 보세요. 신설법인은 설립 4단계가 함께 만들어져요.' : undefined}
            action={
              filter === 'all' ? (
                <Button variant="soft" onClick={() => ui.newBusiness()}>
                  사업체 추가
                </Button>
              ) : undefined
            }
          />
        </Card>
      ) : (
        <Card className="overflow-hidden">
          <ul className="divide-y divide-line">
            {list.map((b, idx) => {
              const s = sub(b);
              return (
                <li key={b.id} className="flex items-center" data-testid="biz-row">
                  <Link href={`/businesses/${b.id}`} className="press flex min-h-[76px] min-w-0 flex-1 items-center gap-3 px-4 py-3 hover:bg-surface-2 sm:px-5">
                    <BizIcon biz={b} />
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <span className="truncate text-[1.0625rem] font-bold text-ink">{b.name}</span>
                        <StatusPill status={b.status} />
                      </span>
                      <span className="mt-0.5 block truncate text-[0.875rem] text-ink-2">{s.line1}</span>
                      {s.pct !== null && (
                        <span className="mt-1.5 block h-1.5 w-full max-w-[220px] overflow-hidden rounded-full bg-surface-3" aria-hidden="true">
                          <span className="block h-full rounded-full bg-primary" style={{ width: `${s.pct}%` }} />
                        </span>
                      )}
                    </span>
                    {!reorder && (
                      <>
                        <span className="tnum hidden shrink-0 text-[0.875rem] text-ink-3 sm:inline">열린 업무 {s.open}</span>
                        <ChevronRight size={19} className="shrink-0 text-ink-3" aria-hidden="true" />
                      </>
                    )}
                  </Link>
                  {!reorder && safeUrl(b.external_ax_url) && (
                    <a
                      href={safeUrl(b.external_ax_url)!}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="press mr-2 grid h-11 w-11 shrink-0 place-items-center rounded-full text-ink-2 hover:bg-surface-2"
                      aria-label={`${b.name} AX 시스템 열기 (새 창)`}
                      title="AX 시스템 열기"
                    >
                      <ExternalLink size={19} aria-hidden="true" />
                    </a>
                  )}
                  {reorder && (
                    <span className="mr-2 flex shrink-0">
                      <IconButton icon={ArrowUp} label={`${b.name} 위로`} disabled={idx === 0} onClick={() => void moveBusiness(b.id, -1)} className="disabled:opacity-30" />
                      <IconButton icon={ArrowDown} label={`${b.name} 아래로`} disabled={idx === list.length - 1} onClick={() => void moveBusiness(b.id, 1)} className="disabled:opacity-30" />
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
        </Card>
      )}

      {filter === 'all' && (
        <Link
          href="/tasks?biz=personal"
          className={cx('press mt-4 flex min-h-16 items-center gap-3 rounded-[22px] bg-surface px-4 shadow-1 hover:bg-surface-2 sm:px-5')}
          data-testid="personal-row"
        >
          <span className="grid h-11 w-11 place-items-center rounded-2xl bg-surface-3 text-ink-2">
            <User size={22} aria-hidden="true" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-[1.0625rem] font-bold text-ink">개인 · 공통</span>
            <span className="block text-[0.875rem] text-ink-2">사업체에 속하지 않은 열린 업무 {personalOpen}건</span>
          </span>
          <ChevronRight size={19} className="shrink-0 text-ink-3" aria-hidden="true" />
        </Link>
      )}
    </div>
  );
}
