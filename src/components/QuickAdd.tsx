'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowUp, ChevronDown, Plus } from 'lucide-react';
import { alive, changedFields, sortBusinesses } from '@/lib/domain';
import { dropDraft, putDraft, readDrafts, type Draft } from '@/lib/drafts';
import { newId } from '@/lib/factory';
import { announceUnsaved, inInput, sendQuickAdd } from '@/lib/quickAdds';
import { draftSpace, useData } from '@/lib/store';
import { toast } from '@/lib/toast';
import { ui, useUI } from '@/lib/ui';
import type { Id, Task } from '@/lib/types';
import { BIZ_COLORS } from './biz/visual';
import type { Owner } from './editors/controls';
import { carryOverEdits } from './editors/useDraft';
import { filterToOwner, OwnerSheet, ownerToFilter } from './OwnerFilter';
import { cx } from './ui/primitives';

/**
 * 한 줄 빠른 업무 추가 — 제목 입력 후 Enter (마감 등은 '자세히'에서)
 * - card: 단독 입력 상자
 * - inline: 목록 카드의 마지막 줄 (홈 '먼저 할 일' 아래)
 * - ownerSelectable: 홈처럼 구분이 정해지지 않은 곳. 기본은 개인, 버튼 하나로 사업체·공통을 고른다(고른 값은 다음 입력에도 유지).
 * 누르면 입력칸을 바로 비워 다음 일을 이어서 적을 수 있다(목록에는 곧바로 보인다).
 * 저장하지 못하면 글을 입력칸에 돌려주고, 여러 건이면 모아서 `다시 저장`으로 알린다(quickAdds.ts).
 * 저장 안내에 '구분 바꾸기'를 두어 등록한 뒤에도 바로 다른 사업체로 옮길 수 있다.
 */
export function QuickAdd({
  preset,
  placeholder,
  testId = 'quick-add',
  variant = 'card',
  ownerSelectable = false,
}: {
  preset?: Partial<Task>;
  placeholder?: string;
  testId?: string;
  variant?: 'card' | 'inline';
  ownerSelectable?: boolean;
}) {
  const [title, setTitle] = useState('');
  const [owner, setOwner] = useState<Owner>({ business_id: null, scope: 'personal' });
  const [sheet, setSheet] = useState(false);
  const all = useData((s) => s.businesses);
  const bizList = useMemo(() => sortBusinesses(alive(all).filter((b) => b.status !== 'inactive')), [all]);
  const ref = useRef<HTMLInputElement>(null);
  /** 저장하지 못해 입력칸에 돌려준 글 */
  const [returned, setReturned] = useState<{ id: Id; text: string } | null>(null);
  const settleReturned = (drop: boolean) => {
    if (!returned) return;
    inInput.delete(returned.id);
    const space = draftSpace();
    if (drop && space) dropDraft(space, 'task-quick', undefined, returned.id);
    setReturned(null);
  };
  const ownerBiz = ownerSelectable && owner.business_id ? bizList.find((b) => b.id === owner.business_id) : undefined;
  // 고른 사업체가 그사이 삭제·쉬는 상태가 되면 개인으로 저장한다(없는 사업체에 묶이지 않게)
  const ownerFields: Partial<Task> = !ownerSelectable ? {} : owner.business_id && !ownerBiz ? { business_id: null, scope: 'personal' } : owner;
  const labelOf = (t: Task) => {
    const b = t.business_id ? all.find((x) => x.id === t.business_id) : undefined;
    return b ? b.short_name || b.name : t.scope === 'common' ? '공통' : '개인';
  };
  const submit = async () => {
    const t = title.trim();
    if (!t) return;
    const input = { ...preset, ...ownerFields, title: t };
    const space = draftSpace();
    // 아직 저장되지 않은 같은 내용이 있으면 같은 번호로 보낸다. 앞의 것이 실은 들어갔어도 업무 하나만 생기게(D59)
    const same = (p: Draft['patch']) => Object.keys(changedFields(p, input)).length === 0;
    const id = (space && readDrafts(space, 'task-quick').find((d) => same(d.patch))?.uid) || (returned?.text === t ? returned.id : newId());
    settleReturned(returned?.id !== id); // 돌려받은 글을 고쳐 다시 적었으면 앞의 것은 버린다
    // 저장이 끝날 때까지 임시로 남긴다. 그사이 앱이 닫히거나 로그인이 풀려도 다시 보낼 수 있다(D60)
    const draft: Draft = { uid: id, at: new Date().toISOString(), patch: input };
    if (space) putDraft(space, 'task-quick', undefined, draft);
    setTitle('');
    ref.current?.focus();
    const saved = await sendQuickAdd(space, { ...input, id });
    if (saved) {
      toast(`업무를 등록했어요 · ${labelOf(saved)}`, {
        action: {
          label: '구분 바꾸기',
          // 업무 시트에 다른 내용을 쓰는 중이면 바꾸지 않는다(쓰던 내용 보호)
          onClick: () => {
            if (!useUI.getState().task.open) ui.editTask(saved.id);
          },
        },
      });
      return;
    }
    if (!space) return;
    if (carryOverEdits(space, 'tasks', draft)) dropDraft(space, 'task-quick', undefined, id);
    else if (ref.current && !ref.current.value.trim()) {
      // 그사이 적던 다음 글이 있으면 섞지 않는다
      setTitle(t);
      inInput.add(id);
      setReturned({ id, text: t });
    } else announceUnsaved(space);
  };

  // 돌려준 글이 실은 저장되어 있었으면(응답만 못 받음) 입력칸을 비운다. 다시 눌러 두 건이 되거나 헷갈리지 않게
  const landed = useData((s) => !!returned && s.tasks.some((x) => x.id === returned.id));
  useEffect(() => {
    if (!landed || !returned) return;
    const same = title.trim() === returned.text;
    settleReturned(true);
    if (!same) return;
    setTitle('');
    toast('업무를 등록했어요');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [landed]);
  // 화면을 떠나면 돌려줄 입력칸이 없으므로, 남은 것은 모아서 알린다
  const left = useRef(returned);
  left.current = returned;
  useEffect(
    () => () => {
      const space = draftSpace();
      if (left.current && inInput.delete(left.current.id) && space) announceUnsaved(space);
    },
    [],
  );

  /** 적던 글을 시트로 옮긴다. 돌려받은 글이면 같은 번호로 이어 써서 두 번 생기지 않게 한다 */
  const openSheet = () => {
    const t = title.trim();
    setTitle('');
    if (returned && returned.text === t) {
      inInput.delete(returned.id);
      setReturned(null);
      ui.newTask(undefined, { resume: returned.id });
      return;
    }
    settleReturned(true);
    ui.newTask({ ...preset, ...ownerFields, title: t || undefined } as Partial<Task>);
  };
  const has = !!title.trim();
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
      className={cx(
        'flex items-center gap-2',
        variant === 'card'
          ? 'rounded-[20px] bg-surface py-1.5 pl-4 pr-1.5 shadow-1 ring-1 ring-transparent focus-within:ring-2 focus-within:ring-primary'
          : 'border-t border-line py-1.5 pl-4 pr-2 focus-within:bg-surface-2/50 sm:pl-5',
      )}
      data-testid={testId}
    >
      <span className={cx('grid shrink-0 place-items-center rounded-full', variant === 'inline' ? 'h-[1.375rem] w-[1.375rem] text-soft-fg' : 'text-ink-3')}>
        <Plus size={variant === 'inline' ? 20 : 20} strokeWidth={2.2} aria-hidden="true" />
      </span>
      <label htmlFor={`${testId}-input`} className="sr-only">
        빠른 업무 추가
      </label>
      <input
        id={`${testId}-input`}
        ref={ref}
        value={title}
        onChange={(e) => {
          setTitle(e.target.value);
          if (!e.target.value.trim()) settleReturned(true); // 돌려받은 글을 스스로 지웠다
        }}
        // 구분 버튼이 있으면 입력칸이 좁아지므로 짧은 안내(360px에서 잘리지 않게)
        placeholder={placeholder ?? (ownerSelectable ? '할 일 추가' : '할 일을 적고 Enter')}
        maxLength={200}
        enterKeyHint="done"
        autoComplete="off"
        className="min-h-11 min-w-0 flex-1 bg-transparent pl-1 text-[1rem] text-ink outline-none"
        data-testid={`${testId}-input`}
      />
      {ownerSelectable && (
        <button
          type="button"
          onClick={() => setSheet(true)}
          aria-haspopup="dialog"
          aria-label={`구분: ${ownerBiz ? ownerBiz.name : owner.scope === 'common' ? '공통' : '개인'} (바꾸기)`}
          className="press inline-flex min-h-11 max-w-[6.5rem] shrink-0 items-center gap-1 rounded-xl px-2 text-[0.875rem] font-semibold text-ink-2 hover:bg-surface-2"
          data-testid={`${testId}-owner`}
        >
          <span
            className="h-2 w-2 shrink-0 rounded-full"
            style={{ background: ownerBiz ? (BIZ_COLORS[ownerBiz.color] ?? BIZ_COLORS.violet).fg : 'var(--n-text-3)' }}
            aria-hidden="true"
          />
          <span className="truncate">{ownerBiz ? ownerBiz.short_name || ownerBiz.name : owner.scope === 'common' ? '공통' : '개인'}</span>
          <ChevronDown size={15} className="shrink-0 text-ink-3" aria-hidden="true" />
        </button>
      )}
      <button
        type="button"
        onClick={openSheet}
        className="press min-h-11 shrink-0 rounded-xl px-2.5 text-[0.875rem] font-semibold text-ink-3 hover:bg-surface-2 hover:text-ink-2"
      >
        자세히
      </button>
      <button
        type="submit"
        aria-label="추가"
        disabled={!has}
        className={cx(
          'press grid h-11 w-11 shrink-0 place-items-center rounded-full transition-colors',
          has ? 'bg-primary text-primary-fg' : 'bg-surface-2 text-ink-3',
        )}
        data-testid={`${testId}-submit`}
      >
        <ArrowUp size={20} strokeWidth={2.2} aria-hidden="true" />
      </button>
      {ownerSelectable && (
        <OwnerSheet
          open={sheet}
          onClose={() => setSheet(false)}
          title="어디에 등록할까요?"
          businesses={bizList}
          selected={ownerToFilter(owner)}
          onPick={(f) => {
            setOwner(filterToOwner(f));
            ref.current?.focus({ preventScroll: true });
          }}
          testId="quick-owner-sheet"
        />
      )}
    </form>
  );
}
