'use client';
/**
 * 편집 시트의 쓰던 내용 보호 (7차, D60) — 업무·일정·메모·사업체 시트가 함께 쓴다.
 * - 바뀔 때마다 임시 보관하고, 저장 없이 닫히면 '이어 쓰기'를 안내한다.
 * - 다음에 같은 시트를 열면 위에 한 줄로 알린다. 누르기 전에는 채워 넣지 않는다.
 */
import { useEffect, useRef, useState } from 'react';
import { changedFields } from '@/lib/domain';
import { newId } from '@/lib/factory';
import { dropDraft, foldEdits, isAlreadySaved, pickKnown, putDraft, readDrafts, type Draft, type SheetKind } from '@/lib/drafts';
import { unsavedQuickAdds } from '@/lib/quickAdds';
import { draftSpace, isUnsent, useData } from '@/lib/store';
import { dismissToast, toast } from '@/lib/toast';
import type { Id } from '@/lib/types';
import { ui, useUI } from '@/lib/ui';
import { cx } from '../ui/primitives';

/** 떠 있는 '이어 쓰기' 안내. 시트를 열면 시트 안의 안내가 대신하므로 걷는다(두 번 묻고 버튼을 가리지 않게) */
let resumeToast: number | null = null;
export function showResumeToast(message: string, duration: number, onClick: () => void) {
  if (resumeToast !== null) dismissToast(resumeToast);
  resumeToast = toast(message, { tone: 'info', duration, action: { label: '이어 쓰기', onClick } });
}

/** 보관본을 되살리며 시트를 연다. id가 있으면 그 항목을 고치던 것 */
export function openDraft(kind: SheetKind, id: Id | undefined, uid: Id) {
  const o = { resume: uid };
  if (kind === 'tasks') return id ? ui.editTask(id, o) : ui.newTask(undefined, o);
  if (kind === 'events') return id ? ui.editEvent(id, undefined, o) : ui.newEvent(undefined, o);
  if (kind === 'notes') return id ? ui.editNote(id, o) : ui.newNote(undefined, o);
  return id ? ui.editBusiness(id, o) : ui.newBusiness(undefined, o);
}

const SHEET = { tasks: 'task', events: 'event', notes: 'note', businesses: 'business' } as const;

/**
 * 등록하지 못한 새 항목을 그사이 목록에서 열어 고치고 있었으면, 고친 것까지 합쳐 새 항목으로 이어 쓰게 한다.
 * 그 시트가 열려 있으면 그 자리에서 바로 이어진다. 고치던 것이 없으면 false.
 */
export function carryOverEdits(space: string, kind: SheetKind, draft: Draft): boolean {
  const s = useUI.getState()[SHEET[kind]];
  const here = s.open && s.id === draft.uid;
  if (!here && !readDrafts(space, kind, draft.uid).length) return false;
  putDraft(space, kind, undefined, { ...foldEdits(space, kind, draft), closed: true });
  if (here) openDraft(kind, undefined, draft.uid);
  else showResumeToast('등록하지 못한 내용이 남아 있어요', 12000, () => openDraft(kind, undefined, draft.uid));
  return true;
}

const isText = (v: unknown): boolean =>
  typeof v === 'string' ? v.trim() !== '' : typeof v === 'object' && v !== null && Object.values(v).some(isText);

type Row = { id: Id; deleted_at: string | null };

export interface DraftKeeper {
  /** 보여 줄 안내가 있으면 그 내용. 이미 무언가 입력하기 시작했으면 null */
  offer: { preview: string; changedSince: boolean } | null;
  resume: () => void;
  discard: () => void;
  /**
   * 저장을 감싼다. 성공하면 보관본을 지운다.
   * 저장하는 동안 시트가 닫혔으면 결과를 기다렸다가, 실패했을 때만 '이어 쓰기'를 안내한다.
   */
  save: (run: () => Promise<boolean>) => Promise<boolean>;
  /** 새 항목의 번호. 저장에 실패해 다시 누르거나 이어 써도 같은 번호를 쓴다(같은 항목이 두 번 생기지 않게, D59) */
  rowId: () => Id;
  /** 저장은 됐고 시트는 계속 열려 있음: 지금 내용을 새 기준으로 삼는다 */
  rebase: () => void;
  /** 삭제 등으로 더 지킬 내용이 없음 */
  settle: () => void;
  /** 아직 이 시트가 열려 있는지(저장이 늦게 끝났을 때 그사이 연 다른 시트를 닫지 않게) */
  isOpen: () => boolean;
}

export function useDraft<F extends object>(opts: {
  kind: SheetKind;
  id?: Id;
  /** 칸 이름은 저장되는 항목과 같아야 한다(충돌 확인에 그대로 쓴다) */
  form: F;
  /** 새 항목에서 이 칸 중 하나라도 글이 있어야 지킬 내용으로 본다(날짜만 눌러 본 것은 묻지 않음) */
  textKeys: (keyof F)[];
  apply: (patch: Partial<F>) => void;
  /** 이어 쓴 칸들의 '바꾸기 전 값'(useEditBase.startFrom) */
  startFrom: (from: Partial<NoInfer<F>>) => void;
  /** '이어 쓰기'로 열렸으면 되살릴 보관본의 번호 */
  resume?: Id;
  /** 같은 시트를 '이어 쓰기' 상태로 다시 연다 */
  reopen: (uid: Id) => void;
}): DraftKeeper {
  const { kind, id, form, textKeys } = opts;
  const [space] = useState(draftSpace);
  const rows = () => useData.getState()[kind] as Row[];
  const initial = useRef(form);
  // 예전에 쓰다 만 것들. 새 항목은 이미 저장된 것(지금 저장 중인 것 포함)을 뺀다
  const [found, setFound] = useState<Draft[]>(() => {
    if (!space) return [];
    // 빠른 추가에서 저장하지 못한 업무도 새 업무 시트에서 이어 쓸 수 있다
    const quick = kind === 'tasks' && !id ? unsavedQuickAdds(space) : [];
    return [...readDrafts(space, kind, id).filter((d) => !isAlreadySaved(rows(), d, id)), ...quick];
  });
  const forget = (u: Id) => {
    if (!space) return;
    dropDraft(space, kind, id, u);
    if (kind === 'tasks' && !id) dropDraft(space, 'task-quick', undefined, u);
  };
  const settled = useRef(false);
  const saving = useRef(false);
  const [firstUid] = useState(newId);
  const uid = useRef(firstUid);
  const mounted = useRef(true);
  const latest = useRef(opts);
  latest.current = opts;

  /** 지금 지킬 내용. 없으면 null */
  const current = (f: F): Draft | null => {
    const base = { uid: uid.current, at: new Date().toISOString() };
    if (!id) return textKeys.some((k) => isText(f[k])) ? { ...base, patch: { ...(f as Record<string, unknown>) } } : null;
    const patch = changedFields(initial.current, f) as Record<string, unknown>;
    const keys = Object.keys(patch);
    if (keys.length === 0) return null;
    return { ...base, patch, from: Object.fromEntries(keys.map((k) => [k, (initial.current as Record<string, unknown>)[k]])) };
  };
  const currentRef = useRef(current);
  currentRef.current = current;
  const drop = () => forget(uid.current);

  const resumeDraft = (d: Draft | undefined) => {
    if (!d) return;
    setFound((list) => list.filter((x) => x.uid !== d.uid));
    if (space && kind === 'tasks' && !id) dropDraft(space, 'task-quick', undefined, d.uid); // 곧바로 이 시트의 것으로 다시 보관된다
    uid.current = d.uid;
    if (d.from) {
      const from = pickKnown(form, d.from);
      initial.current = { ...initial.current, ...from };
      latest.current.startFrom(from);
    }
    latest.current.apply(pickKnown(form, d.patch));
  };

  // '이어 쓰기'로 열린 경우: 한 번만 바로 되살린다
  const resumed = useRef(false);
  useEffect(() => {
    if (!latest.current.resume || resumed.current) return;
    resumed.current = true;
    resumeDraft(found.find((d) => d.uid === latest.current.resume));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 자기 번호의 것만 쓰고 지운다. 예전 것이나 다른 시트가 저장 중인 것은 건드리지 않는다
  useEffect(() => {
    if (!space || settled.current) return;
    const d = currentRef.current(form);
    if (d) putDraft(space, kind, id, d);
    else dropDraft(space, kind, id, uid.current);
  }, [form, space, kind, id]);

  /** 닫힌 시트에 남은 내용을 보관하고 되살릴 길을 알린다 */
  const keepClosed = (announce: boolean) => {
    if (settled.current || !space) return;
    const o = latest.current;
    // 등록하지 못한 항목을 고치던 것: 등록하려던 쪽이 이 내용까지 모아 새 항목으로 이어 준다(carryOverEdits)
    if (o.id && isUnsent(o.id)) return;
    const d = currentRef.current(o.form);
    if (!d) return;
    if (!o.id && announce && carryOverEdits(space, o.kind, d)) return;
    putDraft(space, o.kind, o.id, { ...d, closed: true });
    if (!announce) return;
    if (o.id && !rows().some((r) => r.id === o.id && !r.deleted_at)) {
      // 고치는 동안 다른 기기에서 삭제됨: 열 곳이 없으므로 되살리는 방법을 알린다
      toast('다른 곳에서 삭제된 항목이에요. 휴지통에서 되살리면 쓰던 내용을 이어 쓸 수 있어요.', { tone: 'error' });
      return;
    }
    showResumeToast('저장하지 않고 닫았어요', 8000, () => {
      // 그사이 체험을 바꿨다면 다른 체험의 내용을 열지 않는다
      if (draftSpace() === space) o.reopen(d.uid);
      else toast('쓰던 체험으로 돌아가면 이어서 쓸 수 있어요.', { tone: 'error' });
    });
  };
  const keepClosedRef = useRef(keepClosed);
  keepClosedRef.current = keepClosed;

  useEffect(() => {
    mounted.current = true;
    // '이어 쓰기'로 바꿔 연 경우에는, 방금 밀려난 내용의 안내를 남겨 둔다
    if (resumeToast !== null && !latest.current.resume) {
      dismissToast(resumeToast);
      resumeToast = null;
    }
    return () => {
      // 시트가 닫힘(바깥 터치·뒤로가기·X·Esc). 저장 중이면 결과가 나온 뒤에 판단한다
      mounted.current = false;
      keepClosedRef.current(!saving.current);
    };
  }, []);

  const settle = () => {
    settled.current = true;
    drop();
  };

  const offered = current(form) ? undefined : found[0];
  const preview = offered && (textKeys.map((k) => offered.patch[k as string]).find((v) => typeof v === 'string' && isText(v)) as string | undefined);
  return {
    offer: offered
      ? {
          preview: (preview ?? '').trim().replace(/\s+/g, ' ').slice(0, 40),
          changedSince: !!offered.from && Object.keys(changedFields(form, pickKnown(form, offered.from))).length > 0,
        }
      : null,
    resume: () => resumeDraft(offered),
    discard: () => {
      if (!offered) return;
      forget(offered.uid);
      setFound((list) => list.filter((d) => d.uid !== offered.uid));
    },
    save: async (run) => {
      saving.current = true;
      let ok = false;
      try {
        ok = await run();
      } finally {
        saving.current = false;
      }
      if (ok) settle();
      else if (!mounted.current) keepClosedRef.current(true);
      return ok;
    },
    rebase: () => {
      initial.current = latest.current.form;
      drop();
    },
    rowId: () => uid.current,
    settle,
    isOpen: () => mounted.current,
  };
}

/** 시트 맨 위 한 줄 안내. 지킬 내용이 있을 때만 보인다 */
export function DraftNotice({ draft, editing }: { draft: DraftKeeper; editing: boolean }) {
  if (!draft.offer) return null;
  const { preview, changedSince } = draft.offer;
  return (
    <div className="flex flex-wrap items-center justify-end gap-x-1 rounded-2xl bg-surface-2 py-1 pl-4 pr-1" role="note" data-testid="draft-notice">
      <p className={cx('min-w-0 flex-1 py-1.5 text-[0.9375rem] leading-snug text-ink-2', changedSince && 'basis-full pr-3 sm:basis-0')}>
        {editing ? '쓰다 만 수정이 있어요' : '쓰다 만 내용이 있어요'}
        {preview && <span className="block truncate text-[0.875rem] text-ink-3">{preview}</span>}
        {changedSince && <span className="block text-[0.875rem] text-warning">그사이 이 항목이 바뀌었으니 확인하고 저장해 주세요.</span>}
      </p>
      <button type="button" onClick={draft.discard} className="press min-h-11 shrink-0 rounded-xl px-2.5 text-[0.9375rem] font-semibold text-ink-3 hover:bg-surface-3" data-testid="draft-discard">
        지우기
      </button>
      <button type="button" onClick={draft.resume} className="press min-h-11 shrink-0 rounded-xl px-2.5 text-[0.9375rem] font-bold text-soft-fg hover:bg-surface-3" data-testid="draft-resume">
        이어 쓰기
      </button>
    </div>
  );
}
