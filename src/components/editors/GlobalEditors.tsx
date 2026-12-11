'use client';
import { useEffect } from 'react';
import { expandEvents } from '@/lib/domain';
import { addDays, nowTimeKst, todayKst } from '@/lib/dates';
import { useData } from '@/lib/store';
import { toast } from '@/lib/toast';
import { ui, useUI } from '@/lib/ui';
import { AIPanel } from './AIPanel';
import { BusinessEditor } from './BusinessEditor';
import { EventEditor } from './EventEditor';
import { NoteEditor } from './NoteEditor';
import { TaskEditor } from './TaskEditor';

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

export function GlobalEditors() {
  return (
    <>
      <TaskEditor />
      <EventEditor />
      <NoteEditor />
      <BusinessEditor />
      <AIPanel />
      <ReminderWatcher />
    </>
  );
}
