'use client';
/**
 * 빠른 추가에서 저장하지 못한 업무 모으기 (7차, D60)
 *
 * 연결이 나쁠 때 여러 건을 연달아 적으면 하나씩 따로 실패한다. 저장이 끝날 때까지 모두 이 기기에 남겨 두고,
 * 남은 것을 한 번에 알려 `다시 저장` 한 번으로 보낸다. 같은 번호로 보내므로 두 번 생기지 않는다(D59).
 * 스스로 다시 보내지는 않는다. 다시 연결되면 한 번 더 알린다.
 */
import { addTask } from './actions';
import { dropDraft, readDrafts, type Draft } from './drafts';
import { carryOverEdits } from './resume';
import { draftSpace, onNextSync, useData } from './store';
import { dismissToast, toast } from './toast';
import type { Id } from './types';
import { useUI } from './ui';

/** 저장하지 못한 것들(먼저 적은 것부터). 저장 중인 것은 목록에 이미 보이므로 뺀다 */
export function unsavedQuickAdds(space: string): Draft[] {
  const rows = useData.getState().tasks;
  const out: Draft[] = [];
  for (const d of readDrafts(space, 'task-quick').reverse()) {
    if (sending.has(d.uid)) continue;
    // 같은 번호의 업무가 있으면 실은 저장된 것이다(그 뒤에 제목을 고쳤더라도). 새로 적은 글은 늘 새 번호를 쓴다
    if (rows.some((r) => r.id === d.uid)) dropDraft(space, 'task-quick', undefined, d.uid);
    else out.push(d);
  }
  return out;
}

const sending = new Set<Id>();
/** 저장이 끝날 때까지 '보내는 중'으로 둔다. 실패하면 남겨 두고, 그사이 목록에서 열어 고치고 있었으면 새 업무 시트로 이어 쓰게 한다 */
export async function sendQuickAdd(space: string | null, draft: Draft) {
  sending.add(draft.uid);
  const saved = await addTask({ ...(draft.patch as { title: string }), id: draft.uid }, { silent: true }).finally(() => sending.delete(draft.uid));
  if (!space) return saved;
  if (saved) dropDraft(space, 'task-quick', undefined, draft.uid);
  else if (carryOverEdits(space, 'tasks', draft)) {
    dropDraft(space, 'task-quick', undefined, draft.uid);
    const sheet = useUI.getState().task;
    if (sheet.open && sheet.resume === draft.uid) toast('저장하지 못했어요. 고친 내용까지 이 시트에 남아 있어요.', { tone: 'error' });
  }
  return saved;
}

let shown: number | null = null;
let waiting = false;

/** again: 안내를 놓쳤을 때를 위해, 다시 연결되면 한 번 더 알린다(그 뒤로는 되풀이하지 않는다) */
export function announceUnsaved(space: string, again = true) {
  const list = unsavedQuickAdds(space);
  if (shown !== null) dismissToast(shown);
  shown = null;
  if (!list.length || draftSpace() !== space) return;
  const first = String(list[0].patch.title ?? '');
  const text = list.length > 1 ? `업무 ${list.length}건을 저장하지 못했어요` : `저장하지 못했어요 · ${first.length > 14 ? `${first.slice(0, 14)}…` : first}`;
  shown = toast(text, { tone: 'error', duration: 12000, action: { label: '다시 저장', onClick: () => void resend(space) } });
  if (again && !waiting) {
    waiting = true;
    onNextSync(() => {
      waiting = false;
      announceUnsaved(space, false);
    });
  }
}

async function resend(space: string) {
  if (draftSpace() !== space) return;
  let ok = 0;
  for (const d of unsavedQuickAdds(space)) {
    if (await sendQuickAdd(space, d)) ok += 1;
    else break; // 연결이 아직이면 같은 안내를 여러 번 띄우지 않는다
  }
  if (ok) toast(ok > 1 ? `업무 ${ok}건을 등록했어요` : '업무를 등록했어요');
  announceUnsaved(space);
}
