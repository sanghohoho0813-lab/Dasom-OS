'use client';
/** `이어 쓰기` 안내와 보관본 되살리기 (7차, D60) — 편집 시트·빠른 추가·빠른 메모·연락처가 함께 쓴다 */
import { foldEdits, putDraft, readDrafts, type Draft, type SheetKind } from './drafts';
import { dismissToast, toast } from './toast';
import type { Id } from './types';
import { ui, useUI } from './ui';

/** 떠 있는 '이어 쓰기' 안내. 시트를 열면 시트 안의 안내가 대신하므로 걷는다(두 번 묻고 버튼을 가리지 않게) */
let resumeToast: number | null = null;
export function clearResumeToast() {
  if (resumeToast !== null) dismissToast(resumeToast);
  resumeToast = null;
}

export function showResumeToast(message: string, duration: number, onClick: () => void) {
  clearResumeToast();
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
