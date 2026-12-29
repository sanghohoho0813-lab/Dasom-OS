'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowUp, ChevronDown, Plus } from 'lucide-react';
import { alive, changedFields, sortBusinesses } from '@/lib/domain';
import { putDraft, type Draft } from '@/lib/drafts';
import { newId } from '@/lib/factory';
import { announceUnsaved, sendQuickAdd, unsavedQuickAdds } from '@/lib/quickAdds';
import { draftSpace, useData } from '@/lib/store';
import { toast } from '@/lib/toast';
import { ui, useUI } from '@/lib/ui';
import type { Task } from '@/lib/types';
import { BIZ_COLORS } from './biz/visual';
import type { Owner } from './editors/controls';
import { filterToOwner, OwnerSheet, ownerToFilter } from './OwnerFilter';
import { cx } from './ui/primitives';

/** 등록하지 않고 화면을 옮긴 글: 돌아오면 같은 칸에 그대로 있게 앱이 열려 있는 동안만 기억한다 */
const typed = new Map<string, { title: string; owner: Owner }>();

/**
 * 한 줄 빠른 업무 추가 — 제목 입력 후 Enter (마감 등은 '자세히'에서)
 * - card: 단독 입력 상자
 * - inline: 목록 카드의 마지막 줄 (홈 '먼저 할 일' 아래)
 * - ownerSelectable: 홈처럼 구분이 정해지지 않은 곳. 기본은 개인, 버튼 하나로 사업체·공통을 고른다(고른 값은 다음 입력에도 유지).
 * 누르면 입력칸을 바로 비워 다음 일을 이어서 적을 수 있다(목록에는 곧바로 보인다).
 * 저장하지 못한 것은 이 기기에 남겨 두고 모아서 `다시 저장`으로 알린다(quickAdds.ts).
 * 저장 안내에 '구분 바꾸기'를 두어 등록한 뒤에도 바로 다른 사업체로 옮길 수 있다.
 */
export function QuickAdd({
  preset,
  testId = 'quick-add',
  variant = 'card',
  ownerSelectable = false,
}: {
  preset?: Partial<Task>;
  testId?: string;
  variant?: 'card' | 'inline';
  ownerSelectable?: boolean;
}) {
  const place = `${draftSpace()}:${testId}:${preset?.business_id ?? ''}`;
  const [title, setTitle] = useState(() => typed.get(place)?.title ?? '');
  /** 휴대폰: 입력칸을 누르면 한 줄을 다 쓴다(버튼은 아래 줄). 누르려던 버튼이 움직이지 않게 다시 접지 않는다 */
  const [wide, setWide] = useState(false);
  const [owner, setOwner] = useState<Owner>(() => typed.get(place)?.owner ?? { business_id: null, scope: 'personal' });
  useEffect(() => {
    if (title.trim()) typed.set(place, { title, owner });
    else typed.delete(place);
  }, [place, title, owner]);
  const [sheet, setSheet] = useState(false);
  const all = useData((s) => s.businesses);
  const bizList = useMemo(() => sortBusinesses(alive(all).filter((b) => b.status !== 'inactive')), [all]);
  const ref = useRef<HTMLInputElement>(null);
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
    // 저장하지 못한 같은 내용이 남아 있으면 같은 번호로 보낸다. 앞의 것이 실은 들어갔어도 업무 하나만 생기게(D59)
    const same = (d: Draft) => Object.keys(changedFields(d.patch, input)).length === 0;
    const id = (space && unsavedQuickAdds(space).find(same)?.uid) || newId();
    // 저장이 끝날 때까지 임시로 남긴다. 그사이 앱이 닫히거나 로그인이 풀려도 다시 보낼 수 있다(D60)
    const draft: Draft = { uid: id, at: new Date().toISOString(), patch: input };
    const kept = !!space && putDraft(space, 'task-quick', undefined, draft);
    setTitle('');
    ref.current?.focus();
    const saved = await sendQuickAdd(space, draft);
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
    if (kept) return announceUnsaved(space);
    // 이 기기에도 남기지 못했다(저장 공간 부족 등): 입력칸에라도 돌려준다
    const empty = ref.current && !ref.current.value;
    if (empty) setTitle(t);
    toast(empty ? '저장하지 못했어요. 적은 글은 입력칸에 있어요.' : `저장하지 못했어요 · ${t}`, { tone: 'error' });
  };

  const has = !!title.trim();
  const under = wide && 'max-sm:ml-7';
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
      className={cx(
        'flex items-center gap-2',
        wide && 'max-sm:flex-wrap max-sm:gap-y-0',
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
        onChange={(e) => setTitle(e.target.value)}
        onFocus={() => setWide(true)}
        placeholder="할 일 추가"
        maxLength={200}
        enterKeyHint="done"
        autoComplete="off"
        className={cx('min-h-11 min-w-0 flex-1 bg-transparent pl-1 text-[1rem] text-ink outline-none', wide && 'max-sm:basis-[calc(100%-2.5rem)]')}
        data-testid={`${testId}-input`}
      />
      {ownerSelectable && (
        <button
          type="button"
          onClick={() => setSheet(true)}
          aria-haspopup="dialog"
          aria-label={`구분: ${ownerBiz ? ownerBiz.name : owner.scope === 'common' ? '공통' : '개인'} (바꾸기)`}
          className={cx('press inline-flex min-h-11 max-w-[6.5rem] shrink-0 items-center gap-1 rounded-xl px-2 text-[0.875rem] font-semibold text-ink-2 hover:bg-surface-2', wide && 'max-sm:max-w-[7rem]', under)}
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
        onClick={() => {
          ui.newTask({ ...preset, ...ownerFields, title: title.trim() || undefined } as Partial<Task>);
          setTitle('');
        }}
        className={cx('press min-h-11 shrink-0 rounded-xl px-2.5 text-[0.875rem] font-semibold text-ink-3 hover:bg-surface-2 hover:text-ink-2', !ownerSelectable && under, !wide && 'max-sm:hidden')}
      >
        자세히
      </button>
      <button
        type="submit"
        aria-label="추가"
        disabled={!has}
        className={cx(
          'press grid h-11 w-11 shrink-0 place-items-center rounded-full transition-colors',
          wide && 'max-sm:ml-auto',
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
