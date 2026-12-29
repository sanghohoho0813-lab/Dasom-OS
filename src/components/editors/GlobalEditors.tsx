'use client';
import { useEffect, useRef } from 'react';
import { expandEvents } from '@/lib/domain';
import { dropDraft, interruptedDraft, isAlreadySaved, pruneDrafts, putDraft, type DraftHit } from '@/lib/drafts';
import { getRenderContext } from '@/lib/hooks';
import { addDays, nowTimeKst, todayKst } from '@/lib/dates';
import { draftSpace, useData } from '@/lib/store';
import { toast } from '@/lib/toast';
import { ui, useUI } from '@/lib/ui';
import { AIPanel } from './AIPanel';
import { BusinessEditor } from './BusinessEditor';
import { EventEditor } from './EventEditor';
import { NoteEditor } from './NoteEditor';
import { TaskEditor } from './TaskEditor';
import { showResumeToast } from './useDraft';

const FIRED_KEY = 'dasom:reminders-fired';

function toMinutes(hhmm: string) {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

/**
 * 일정 알림 (앱이 열려 있을 때만, 화면 안 안내)
 * - 같은 알림은 한 번만 (sessionStorage 기록)
 * - 휴대폰 푸시 알림은 구현하지 않음 (서버 푸시 인프라 필요 → 백로그)
 */
function ReminderWatcher() {
  useEffect(() => {
    const check = () => {
      const st = useData.getState();
      if (st.status !== 'ready') return;
      const now = new Date();
      const today = todayKst(now);
      const nowMin = toMinutes(nowTimeKst(now));
      let fired: string[] = [];
      try {
        fired = JSON.parse(sessionStorage.getItem(FIRED_KEY) || '[]');
      } catch {
        fired = [];
      }
      const occ = expandEvents(st.events, today, addDays(today, 1));
      for (const { event: ev, date } of occ) {
        if (ev.reminder_minutes === null) continue;
        const key = `${ev.id}:${date}:${ev.reminder_minutes}`;
        if (fired.includes(key)) continue;
        let due = false;
        if (ev.all_day || !ev.start_time) {
          // 하루 종일 일정: '하루 전' 알림만 → 전날 09:00 이후
          due = ev.reminder_minutes >= 1440 && date === addDays(today, 1) && nowMin >= 9 * 60;
        } else {
          const start = (date === today ? 0 : 1440) + toMinutes(ev.start_time);
          const at = start - ev.reminder_minutes;
          due = nowMin >= at && nowMin <= start;
        }
        if (due) {
          fired.push(key);
          const when = ev.all_day || !ev.start_time ? '내일' : date === today ? `오늘 ${ev.start_time}` : `내일 ${ev.start_time}`;
          toast(`일정 알림 · ${when} ${ev.title}`, {
            tone: 'info',
            duration: 10000,
            action: { label: '보기', onClick: () => !useUI.getState().event.open && ui.editEvent(ev.id, date) },
          });
        }
      }
      try {
        sessionStorage.setItem(FIRED_KEY, JSON.stringify(fired.slice(-200)));
      } catch {
        /* noop */
      }
    };
    check();
    const t = window.setInterval(check, 30_000);
    return () => window.clearInterval(t);
  }, []);
  return null;
}

/**
 * 쓰는 도중 화면이 사라졌던 내용 안내(새로 고침·앱 종료·로그인 만료) — 앱을 열 때 한 번만.
 * 사용자가 스스로 닫은 것은 닫을 때 이미 안내했으므로 다시 알리지 않는다.
 */
function DraftRescue() {
  const status = useData((s) => s.status);
  const shown = useRef(false);
  useEffect(() => {
    if (status !== 'ready' || shown.current || getRenderContext() !== 'actual') return;
    shown.current = true;
    pruneDrafts();
    const space = draftSpace();
    if (!space) return;
    const rows = (k: DraftHit['kind']) => useData.getState()[k] as { id: string; deleted_at: string | null }[];
    let hit = interruptedDraft(space);
    // 저장은 됐는데 응답을 받기 전에 화면이 사라진 것은 남은 내용이 아니다
    while (hit && !hit.id && isAlreadySaved(rows(hit.kind), hit.draft)) {
      dropDraft(space, hit.kind, undefined, hit.draft.uid);
      hit = interruptedDraft(space);
    }
    if (!hit) return;
    const { kind, id, draft } = hit;
    putDraft(space, kind, id, { ...draft, closed: true });
    // 그사이 지워진 항목을 고치던 내용은 열 곳이 없다
    if (id && !rows(kind).some((r) => r.id === id && !r.deleted_at)) return;
    const open = { resume: draft.uid };
    showResumeToast('저장하지 못한 내용이 남아 있어요', 12000, () => {
      if (kind === 'tasks') return id ? ui.editTask(id, open) : ui.newTask(undefined, open);
      if (kind === 'events') return id ? ui.editEvent(id, undefined, open) : ui.newEvent(undefined, open);
      if (kind === 'notes') return id ? ui.editNote(id, open) : ui.newNote(undefined, open);
      return id ? ui.editBusiness(id, open) : ui.newBusiness(undefined, open);
    });
  }, [status]);
  return null;
}

export function GlobalEditors() {
  return (
    <>
      <TaskEditor />
      <EventEditor />
      <NoteEditor />
      <BusinessEditor />
      <AIPanel />
      <ReminderWatcher />
      <DraftRescue />
    </>
  );
}
