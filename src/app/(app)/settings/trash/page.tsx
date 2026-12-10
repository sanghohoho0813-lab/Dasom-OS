'use client';
import Link from 'next/link';
import { useMemo } from 'react';
import { ArrowLeft, RotateCcw, Trash2 } from 'lucide-react';
import { purge, restore } from '@/lib/actions';
import { relativeTime } from '@/lib/dates';
import { useData } from '@/lib/store';
import type { TableName } from '@/lib/types';
import { ConfirmButton } from '@/components/ui/ConfirmButton';
import { Button, Card, EmptyState, PageTitle } from '@/components/ui/primitives';

const KIND: Record<TableName, string> = {
  tasks: '업무',
  events: '일정',
  notes: '메모',
  businesses: '사업체',
  milestones: '진행 단계',
  contacts: '연락처',
  links: '링크',
};

interface TrashItem {
  table: TableName;
  id: string;
  title: string;
  deleted_at: string;
  note?: string;
}

export default function TrashPage() {
  const s = useData();
  const items = useMemo(() => {
    const out: TrashItem[] = [];
    const bizName = new Map(s.businesses.map((b) => [b.id, b.name] as const));
    for (const b of s.businesses) if (b.deleted_at) out.push({ table: 'businesses', id: b.id, title: b.name, deleted_at: b.deleted_at, note: '영구 삭제하면 진행 단계·연락처·링크도 함께 지워지고, 업무·일정·메모는 개인으로 남아요.' });
    for (const t of s.tasks) if (t.deleted_at) out.push({ table: 'tasks', id: t.id, title: t.title, deleted_at: t.deleted_at });
    for (const e of s.events) if (e.deleted_at) out.push({ table: 'events', id: e.id, title: e.title, deleted_at: e.deleted_at });
    for (const n of s.notes) if (n.deleted_at) out.push({ table: 'notes', id: n.id, title: n.body.split('\n')[0].slice(0, 80), deleted_at: n.deleted_at });
    for (const m of s.milestones) if (m.deleted_at) out.push({ table: 'milestones', id: m.id, title: `${m.title} · ${bizName.get(m.business_id) ?? ''}`, deleted_at: m.deleted_at });
    for (const c of s.contacts) if (c.deleted_at) out.push({ table: 'contacts', id: c.id, title: `${c.name} · ${bizName.get(c.business_id) ?? ''}`, deleted_at: c.deleted_at });
    for (const l of s.links) if (l.deleted_at) out.push({ table: 'links', id: l.id, title: `${l.title} · ${bizName.get(l.business_id) ?? ''}`, deleted_at: l.deleted_at });
    return out.sort((a, b) => b.deleted_at.localeCompare(a.deleted_at));
  }, [s.businesses, s.tasks, s.events, s.notes, s.milestones, s.contacts, s.links]);

  return (
    <div data-testid="trash-page">
      <Link href="/settings" className="press -ml-1 mb-2 inline-flex min-h-10 items-center gap-1 rounded-xl px-1 text-[0.9375rem] font-medium text-ink-2">
        <ArrowLeft size={18} aria-hidden="true" />
        설정
      </Link>
      <PageTitle title="휴지통" sub="삭제한 항목을 복구하거나 영구 삭제할 수 있어요" />
      {items.length === 0 ? (
        <Card className="px-4">
          <EmptyState icon={Trash2} title="휴지통이 비어 있어요" />
        </Card>
      ) : (
        <Card className="px-4 sm:px-5">
          <ul className="divide-y divide-line">
            {items.map((it) => (
              <li key={`${it.table}:${it.id}`} className="py-3.5" data-testid="trash-item">
                <div className="flex flex-wrap items-center gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="text-[0.8125rem] font-semibold text-ink-3">
                      {KIND[it.table]} · {relativeTime(it.deleted_at)} 삭제
                    </p>
                    <p className="break-any text-[1rem] font-semibold text-ink">{it.title || '(제목 없음)'}</p>
                    {it.note && <p className="mt-0.5 text-[0.8125rem] text-ink-3">{it.note}</p>}
                  </div>
                  <div className="flex shrink-0 gap-2">
                    <Button size="sm" variant="soft" icon={RotateCcw} onClick={() => void restore(it.table, it.id)} data-testid="trash-restore">
                      복구
                    </Button>
                    <ConfirmButton size="sm" variant="ghost" label="영구 삭제" confirmLabel="한 번 더" onConfirm={() => purge(it.table, it.id)} testId="trash-purge" />
                  </div>
                </div>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}
