'use client';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, Building2, ChevronRight, Plus, User } from 'lucide-react';
import { moveBusiness } from '@/lib/actions';
import { alive, businessProgress, isCorpNamePending, isOpen, nextTaskOf, sortBusinesses } from '@/lib/domain';
import { useToday } from '@/lib/hooks';
import { useData } from '@/lib/store';
import { ui } from '@/lib/ui';
import type { Business } from '@/lib/types';
import { BizIcon, StatusPill } from '@/components/biz/visual';
import { AxLink } from '@/components/biz/AxLink';
import { RowList } from '@/components/items';
import { Button, Card, cx, EmptyState, IconButton, PageTitle, Segmented } from '@/components/ui/primitives';

type Filter = 'all' | 'operating' | 'preparing' | 'inactive';

export default function BusinessesPage() {
  const today = useToday();
  const businesses = useData((s) => s.businesses);
  const milestones = useData((s) => s.milestones);
  const tasks = useData((s) => s.tasks);
  const [filter, setFilter] = useState<Filter>('all');
  const [reorderOn, setReorder] = useState(false);
  const reorder = reorderOn && filter === 'all'; // 일부만 보는 동안에는 순서를 바꾸지 않는다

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
      return {
        // 홈 '내 사업체'와 같은 문장(설립 준비 표시는 이 줄 하나로 — 이름 옆 배지와 겹치지 않게)
        line1: prog.current
          ? `${isCorpNamePending(b) ? '' : '설립 준비 · '}지금 ${prog.current.title} (${prog.done}/${prog.total})`
          : `설립 단계 모두 완료 (${prog.done}/${prog.total})`,
        pct: prog.pct,
        done: prog.done,
        total: prog.total,
        open,
      };
    }
    return { line1: next ? `다음: ${next.title}` : '열린 업무 없음', pct: null as number | null, done: 0, total: 0, open };
  };

  return (
    <div data-testid="businesses-page">
      <PageTitle
        title="사업체"
        sub={list.some((b) => b.external_ax_url) ? 'AX ↗ 버튼은 외부 AX 시스템을 새 창으로 열어요' : undefined}
        subClassName="hidden lg:block"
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
          <RowList>
            {list.map((b, idx) => {
              const s = sub(b);
              return (
                <li key={b.id} className="flex items-stretch" data-testid="biz-row">
                  <Link href={`/businesses/${b.id}`} prefetch className="tap flex min-w-0 flex-1 items-center gap-3.5 pl-4 sm:pl-5">
                    <BizIcon biz={b} />
                    <span className="row-line-target flex min-h-[76px] min-w-0 flex-1 flex-col justify-center py-3 pr-2">
                      <span className="flex min-w-0 items-center gap-2">
                        <span className="truncate text-[1.0625rem] font-bold text-ink">{b.name}</span>
                        {b.status !== 'operating' && s.pct === null && <StatusPill status={b.status} />}
                      </span>
                      <span className="mt-0.5 block truncate text-[0.875rem] text-ink-3">
                        {isCorpNamePending(b) && <span data-testid="corp-name-pending">법인명 미정 · </span>}
                        {s.line1}
                      </span>
                      {s.pct !== null && (
                        <span className="mt-2 flex max-w-[240px] gap-1" aria-hidden="true">
                          {Array.from({ length: s.total }).map((_, i) => (
                            <span key={i} className={cx('h-1.5 flex-1 rounded-full', i < s.done ? 'bg-primary' : 'bg-surface-3')} />
                          ))}
                        </span>
                      )}
                    </span>
                  </Link>
                  <span className="row-line-target flex shrink-0 items-center gap-1 pr-3 sm:pr-4">
                    {!reorder && (
                      <>
                        <span className="tnum hidden pr-1 text-[0.875rem] text-ink-3 sm:inline">열린 업무 {s.open}</span>
                        <AxLink biz={b} testId="biz-ax" />
                        <ChevronRight size={19} className="text-ink-3" aria-hidden="true" />
                      </>
                    )}
                    {reorder && (
                      <>
                        <IconButton icon={ArrowUp} label={`${b.name} 위로`} disabled={idx === 0} onClick={() => void moveBusiness(b.id, -1)} className="disabled:opacity-30" />
                        <IconButton icon={ArrowDown} label={`${b.name} 아래로`} disabled={idx === list.length - 1} onClick={() => void moveBusiness(b.id, 1)} className="disabled:opacity-30" />
                      </>
                    )}
                  </span>
                </li>
              );
            })}
          </RowList>
        </Card>
      )}

      {filter === 'all' && (
        <Link
          href="/tasks?biz=self"
          className={cx('tap mt-3 flex min-h-16 items-center gap-3.5 rounded-[20px] bg-surface px-4 shadow-1 sm:px-5')}
          data-testid="personal-row"
        >
          <span className="grid h-11 w-11 place-items-center rounded-2xl bg-surface-2 text-ink-2">
            <User size={22} aria-hidden="true" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-[1.0625rem] font-bold text-ink">개인 · 공통</span>
            <span className="block text-[0.875rem] text-ink-2">사업체 외 열린 업무 {personalOpen}건</span>
          </span>
          <ChevronRight size={19} className="shrink-0 text-ink-3" aria-hidden="true" />
        </Link>
      )}
    </div>
  );
}
