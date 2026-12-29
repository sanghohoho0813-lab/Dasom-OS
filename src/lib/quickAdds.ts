'use client';
/**
 * 빠른 추가에서 저장하지 못한 업무 모으기 (7차, D60)
 *
 * 연결이 나쁠 때 여러 건을 연달아 적으면 하나씩 따로 실패한다. 저장이 끝날 때까지 모두 이 기기에 남겨 두고,
 * 남은 것을 한 번에 알려 `다시 저장` 한 번으로 보낸다. 같은 번호로 보내므로 두 번 생기지 않는다(D59).
 * 스스로 다시 보내지는 않는다. 다시 연결되면 한 번 더 알린다.
 */
import { addTask } from './actions';
import { dropDraft, isAlreadySaved, readDrafts, type Draft } from './drafts';
import { draftSpace, onNextSync, useData } from './store';
import { dismissToast, toast } from './toast';
import type { Id } from './types';

/** 저장하지 못해 입력칸으로 돌려준 것. 사용자가 보고 있으므로 따로 알리지 않는다 */
export const inInput = new Set<Id>();

/** 저장하지 못한 것들(먼저 적은 것부터). 저장 중인 것은 목록에 이미 보이므로 뺀다 */
export function unsavedQuickAdds(space: string): Draft[] {
  const rows = useData.getState().tasks;
  const out: Draft[] = [];
  for (const d of readDrafts(space, 'task-quick').reverse()) {
    if (isAlreadySaved(rows, d)) {
      // 화면에 보이는 것 중 저장이 끝난 것만 지운다(서버가 준 시각이 있음). 저장 중인 것은 끝날 때 지운다
      if (!sending.has(d.uid)) dropDraft(space, 'task-quick', undefined, d.uid);
    } else if (!sending.has(d.uid) && !inInput.has(d.uid)) out.push(d);
  }
  return out;
}

const sending = new Set<Id>();
/** 저장이 끝날 때까지 '보내는 중'으로 둔다 */
export async function sendQuickAdd(space: string | null, input: Parameters<typeof addTask>[0] & { id: Id }) {
  sending.add(input.id);
  try {
    const saved = await addTask(input, { silent: true });
    if (saved && space) dropDraft(space, 'task-quick', undefined, input.id);
    return saved;
  } finally {
    sending.delete(input.id);
  }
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
    if (await sendQuickAdd(space, { ...(d.patch as { title: string }), id: d.uid })) ok += 1;
    else break; // 연결이 아직이면 같은 안내를 여러 번 띄우지 않는다
  }
  if (ok) toast(ok > 1 ? `업무 ${ok}건을 등록했어요` : '업무를 등록했어요');
  announceUnsaved(space);
}
