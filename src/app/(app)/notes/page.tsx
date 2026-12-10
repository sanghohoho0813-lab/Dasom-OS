'use client';
/** 메모 — 텍스트 중심. 사업체 또는 개인·공통으로 분류하고, 업무로 전환할 수 있다. */
import { useEffect, useMemo, useState } from 'react';
import { NotebookPen, Search } from 'lucide-react';
import { addNote } from '@/lib/actions';
import { alive, sortBusinesses } from '@/lib/domain';
import { useData } from '@/lib/store';
import { ui } from '@/lib/ui';
import { NoteRow } from '@/components/items';
import { OwnerPicker, type Owner } from '@/components/editors/controls';
import { Fab } from '@/components/ui/Fab';
import { Button, Card, Chip, EmptyState, PageTitle, TextArea } from '@/components/ui/primitives';

const DRAFT_KEY = 'dasom:note-draft';

export default function NotesPage() {
  const notes = useData((s) => s.notes);
  const businesses = useData((s) => s.businesses);
  const [body, setBody] = useState('');
  const [owner, setOwner] = useState<Owner>({ business_id: null, scope: 'personal' });
  const [showOwner, setShowOwner] = useState(false);
  const [filter, setFilter] = useState<string>('all');
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);

  // 작성 중인 메모 임시 보관 (새로고침·화면 이동 시 유실 방지)
  useEffect(() => {
    try {
      const d = sessionStorage.getItem(DRAFT_KEY);
      if (d) setBody(d);
    } catch {
      /* noop */
    }
  }, []);
  useEffect(() => {
    try {
      if (body) sessionStorage.setItem(DRAFT_KEY, body);
      else sessionStorage.removeItem(DRAFT_KEY);
    } catch {
      /* noop */
    }
  }, [body]);

  const bizList = useMemo(() => sortBusinesses(alive(businesses).filter((b) => b.status !== 'inactive')), [businesses]);
  const list = useMemo(() => {
    let l = alive(notes);
    if (filter === 'personal' || filter === 'common') l = l.filter((n) => !n.business_id && (n.scope ?? 'personal') === filter);
    else if (filter !== 'all') l = l.filter((n) => n.business_id === filter);
    const needle = q.trim().toLowerCase();
    if (needle) l = l.filter((n) => n.body.toLowerCase().includes(needle));
    return l.sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.updated_at.localeCompare(a.updated_at));
  }, [notes, filter, q]);

  const save = async () => {
    if (!body.trim() || busy) return;
    setBusy(true);
    const saved = await addNote({ body, ...owner });
    setBusy(false);
    if (saved) {
      setBody('');
      setShowOwner(false);
    }
  };

  return (
    <div data-testid="notes-page">
      <PageTitle title="메모" sub="생각나는 대로 적고, 필요하면 업무로 바꿔요" />

      <Card className="p-3 sm:p-4" data-testid="note-quick">
        <label htmlFor="note-quick" className="sr-only">
          새 메모
        </label>
        <TextArea
          id="note-quick"
          value={body}
          onChange={(e) => setBody(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
              e.preventDefault();
              void save();
            }
          }}
          placeholder="메모를 입력하세요"
          rows={3}
          maxLength={10000}
          className="min-h-24 border-0 bg-surface-2 focus:ring-0"
          data-testid="note-quick-input"
        />
        {showOwner && (
          <div className="mt-3">
            <OwnerPicker value={owner} onChange={setOwner} testId="note-quick-owner" />
          </div>
        )}
        <div className="mt-3 flex items-center gap-2">
          {!showOwner && (
            <button type="button" onClick={() => setShowOwner(true)} className="press min-h-11 rounded-xl px-2 text-[0.9375rem] font-semibold text-ink-2 hover:bg-surface-2">
              구분: {owner.business_id ? (bizList.find((b) => b.id === owner.business_id)?.name ?? '사업체') : owner.scope === 'common' ? '공통' : '개인'}
            </button>
          )}
          <span className="flex-1" />
          <Button onClick={() => void save()} disabled={!body.trim() || busy} data-testid="note-quick-save">
            저장
          </Button>
        </div>
      </Card>

      <div className="mt-5 space-y-3">
        <div className="relative">
          <Search size={19} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-ink-3" aria-hidden="true" />
          <label htmlFor="note-search" className="sr-only">
            메모 검색
          </label>
          <input
            id="note-search"
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="메모 검색"
            className="min-h-12 w-full rounded-2xl bg-surface pl-11 pr-4 text-[1rem] text-ink shadow-1 outline-none ring-1 ring-line focus:ring-2 focus:ring-primary"
          />
        </div>
        <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:px-0" role="group" aria-label="구분">
          <Chip selected={filter === 'all'} onClick={() => setFilter('all')} className="min-h-9 px-3 text-[0.875rem]">
            전체
          </Chip>
          {bizList.map((b) => (
            <Chip key={b.id} selected={filter === b.id} onClick={() => setFilter(b.id)} className="min-h-9 px-3 text-[0.875rem]">
              {b.short_name || b.name}
            </Chip>
          ))}
          <Chip selected={filter === 'personal'} onClick={() => setFilter('personal')} className="min-h-9 px-3 text-[0.875rem]">
            개인
          </Chip>
          <Chip selected={filter === 'common'} onClick={() => setFilter('common')} className="min-h-9 px-3 text-[0.875rem]">
            공통
          </Chip>
        </div>
      </div>

      <div className="mt-4">
        {list.length === 0 ? (
          <Card className="px-4">
            <EmptyState icon={NotebookPen} title={q ? `'${q}' 메모가 없어요` : '메모가 없어요'} description={q ? undefined : '위 입력칸에 바로 적어 보세요.'} />
          </Card>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3" data-testid="note-list">
            {list.map((n) => (
              <NoteRow key={n.id} note={n} />
            ))}
          </div>
        )}
      </div>

      <Fab label="메모 추가" onClick={() => ui.newNote()} testId="fab-note" />
    </div>
  );
}
