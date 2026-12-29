'use client';
/**
 * 메모 — 텍스트 중심. 사업체 또는 개인·공통으로 분류하고, 업무로 전환할 수 있다.
 * 주소: ?biz=<id>|self|personal|common (업무·일정과 같은 구분 필터)
 */
import { Suspense, useEffect, useMemo, useState } from 'react';
import { NotebookPen, Search } from 'lucide-react';
import { addNote } from '@/lib/actions';
import { alive, matchesOwner, ownerPresetFor, type OwnerFilter } from '@/lib/domain';
import { dropDraft, isAlreadySaved, putDraft, readDrafts } from '@/lib/drafts';
import { newId } from '@/lib/factory';
import { useSlow } from '@/lib/hooks';
import { draftSpace, useData } from '@/lib/store';
import { toast } from '@/lib/toast';
import { ui } from '@/lib/ui';
import { NoteRow } from '@/components/items';
import { OwnerPicker, type Owner } from '@/components/editors/controls';
import { carryOverEdits } from '@/lib/resume';
import { filterToOwner, OwnerFilterBar, useCreateFilter, useFilterBusinesses, useOwnerFilterParam } from '@/components/OwnerFilter';
import { Fab } from '@/components/ui/Fab';
import { Button, Card, EmptyState, PageTitle, TextArea } from '@/components/ui/primitives';

/** 한 번에 그리는 메모 수. 더 있으면 '더 보기'(메모가 쌓여도 화면이 느려지지 않게, 7차) */
const PAGE_SIZE = 60;

/**
 * 빠른 메모 입력칸. 목록과 따로 그려서 글자를 칠 때 메모 전체를 다시 그리지 않는다.
 * 쓰던 내용은 화면을 옮기거나 새로 고쳐도 남는다(임시 보관, D60).
 */
function QuickNote({ createFilter }: { createFilter: OwnerFilter }) {
  const businesses = useData((s) => s.businesses);
  const [space] = useState(draftSpace);
  // 저장은 됐는데 응답을 받기 전에 화면을 떠난 것은 다시 채우지 않는다(같은 메모가 두 번 생기지 않게)
  const [saved0] = useState(() => (space ? readDrafts(space, 'note-quick').find((d) => !isAlreadySaved(useData.getState().notes, { ...d, patch: { body: d.patch.body } })) : undefined));
  const [body, setBody] = useState(() => (typeof saved0?.patch.body === 'string' ? saved0.patch.body : ''));
  // 새 메모의 구분: 직접 고르기 전까지는 지금 보고 있는 필터를 따른다(사업체를 보고 있으면 그 사업체)
  const [picked, setPicked] = useState<Owner | null>(() => pickedOwner(saved0?.patch.picked));
  const owner: Owner = picked ?? filterToOwner(createFilter);
  const [showOwner, setShowOwner] = useState(false);
  const [busy, setBusy] = useState(false);
  const slow = useSlow(busy);
  // 메모의 번호는 쓰는 동안 그대로다. 저장에 실패해 다시 누르거나 화면을 다녀와서 눌러도 메모 하나만 생긴다(D59)
  const [uid, setUid] = useState(() => saved0?.uid ?? newId());

  /** 입력칸을 새 메모로. 앞의 글과 같은 번호를 쓰면 앞의 메모를 덮어쓰게 된다 */
  const renew = () => {
    if (space) dropDraft(space, 'note-quick', undefined, uid);
    setUid(newId());
  };
  // 저장하지 못했다고 한 메모가 실은 들어가 있었으면(응답만 못 받음, 다른 창에서 저장함) 입력칸을 새 메모로 바꾼다
  const landed = useData((s) => (busy ? undefined : s.notes.find((n) => n.id === uid)));
  useEffect(() => {
    if (!landed) return;
    renew();
    if (landed.deleted_at || landed.body.trim() !== body.trim()) return; // 그사이 바꿔 적은 글은 남긴다
    setBody('');
    setPicked(null);
    toast('메모를 저장했어요');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [landed]);

  useEffect(() => {
    if (!space) return;
    if (body.trim()) putDraft(space, 'note-quick', undefined, { uid, at: new Date().toISOString(), patch: { body, picked } });
    else dropDraft(space, 'note-quick', undefined, uid);
  }, [body, picked, space, uid]);

  const save = async () => {
    if (!body.trim() || busy) return;
    setBusy(true);
    const saved = await addNote({ id: uid, body, ...owner });
    setBusy(false);
    // 그사이 목록에서 이 메모를 열어 고치고 있었으면 메모 시트로 이어 준다
    const draft = { uid, at: new Date().toISOString(), patch: { body, ...owner } };
    if (!saved && !(space && carryOverEdits(space, 'notes', draft))) return;
    // 저장하는 동안 다른 화면으로 갔어도 보관본은 여기서 바로 지운다(화면이 없으면 아래 상태 변경은 아무 일도 하지 않는다)
    renew();
    setBody('');
    setShowOwner(false);
    setPicked(null);
  };

  return (
    <Card className="p-3 sm:p-4" data-testid="note-quick">
      <label htmlFor="note-quick" className="sr-only">
        새 메모
      </label>
      <TextArea
        id="note-quick"
        value={body}
        onChange={(e) => {
          setBody(e.target.value);
          if (!e.target.value.trim()) renew(); // 비우고 새로 쓰는 것은 다른 메모다
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
            e.preventDefault();
            void save();
          }
        }}
        placeholder="메모를 입력하세요"
        rows={3}
        maxLength={10000}
        readOnly={busy} // 저장하는 동안 더 쓴 글이 함께 지워지지 않게
        className="min-h-24 border-0 bg-surface-2 focus:ring-0"
        data-testid="note-quick-input"
      />
      {showOwner && (
        <div className="mt-3">
          <OwnerPicker value={owner} onChange={setPicked} testId="note-quick-owner" />
        </div>
      )}
      <div className="mt-3 flex items-center gap-2">
        {!showOwner && (
          <button type="button" onClick={() => setShowOwner(true)} className="press min-h-11 rounded-xl px-2 text-[0.9375rem] font-semibold text-ink-2 hover:bg-surface-2">
            구분: {owner.business_id ? (businesses.find((b) => b.id === owner.business_id)?.name ?? '사업체') : owner.scope === 'common' ? '공통' : '개인'}
          </button>
        )}
        <span className="flex-1" />
        <Button onClick={() => void save()} disabled={!body.trim() || busy} data-testid="note-quick-save">
          {slow ? '저장 중…' : '저장'}
        </Button>
      </div>
    </Card>
  );
}

function pickedOwner(v: unknown): Owner | null {
  const o = v as Owner | null;
  if (!o || typeof o !== 'object') return null;
  if (typeof o.business_id === 'string') return { business_id: o.business_id, scope: null };
  return o.scope === 'personal' || o.scope === 'common' ? { business_id: null, scope: o.scope } : null;
}

function NotesInner() {
  const notes = useData((s) => s.notes);
  const [filter, setFilter] = useOwnerFilterParam();
  const createFilter = useCreateFilter(filter);
  const [q, setQ] = useState('');
  const [limit, setLimit] = useState(PAGE_SIZE);

  const bizList = useFilterBusinesses(filter);
  const matched = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return alive(notes)
      .filter((n) => !needle || n.body.toLowerCase().includes(needle))
      .sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.updated_at.localeCompare(a.updated_at));
  }, [notes, q]);
  const list = useMemo(() => matched.filter((n) => matchesOwner(n, filter)), [matched, filter]);
  /** 검색한 메모가 다른 구분에만 있는 건수 */
  const outside = q.trim() && !list.length ? matched.length : 0;

  return (
    <div data-testid="notes-page">
      <PageTitle title="메모" sub="생각나는 대로 적고, 필요하면 업무로 바꿔요" />

      <QuickNote createFilter={createFilter} />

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
            onChange={(e) => {
              setQ(e.target.value);
              setLimit(PAGE_SIZE);
            }}
            placeholder="메모 검색"
            className="min-h-12 w-full rounded-2xl border border-ctl-edge bg-surface pl-11 pr-4 text-[1rem] text-ink outline-none focus:ring-2 focus:ring-primary"
          />
        </div>
        <OwnerFilterBar
          value={filter}
          onChange={(f) => {
            setFilter(f);
            setLimit(PAGE_SIZE);
          }}
          businesses={bizList}
        />
      </div>

      <div className="mt-4">
        {list.length === 0 ? (
          <Card className="px-4">
            <EmptyState
              icon={NotebookPen}
              title={outside ? `다른 구분에 ${outside}건 있어요` : q ? `'${q}' 메모가 없어요` : '메모가 없어요'}
              description={outside ? `지금 고른 구분에는 '${q}' 검색 결과가 없어요` : q ? undefined : '위 입력칸에 바로 적어 보세요.'}
              action={
                outside ? (
                  <Button variant="soft" onClick={() => setFilter('all')} data-testid="search-elsewhere">
                    전체에서 보기
                  </Button>
                ) : undefined
              }
            />
          </Card>
        ) : (
          <>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3" data-testid="note-list">
              {list.slice(0, limit).map((n) => (
                <NoteRow key={n.id} note={n} />
              ))}
            </div>
            {list.length > limit && (
              <Button variant="outline" block className="mt-3" onClick={() => setLimit((n) => n + PAGE_SIZE)} data-testid="note-more">
                메모 더 보기 ({list.length - limit}건)
              </Button>
            )}
          </>
        )}
      </div>

      <Fab label="메모 추가" onClick={() => ui.newNote(ownerPresetFor(createFilter))} testId="fab-note" />
    </div>
  );
}

export default function NotesPage() {
  return (
    <Suspense fallback={null}>
      <NotesInner />
    </Suspense>
  );
}
