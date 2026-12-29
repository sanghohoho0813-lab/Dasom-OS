'use client';
import { useMemo, useState } from 'react';
import { ChevronDown, Trash2 } from 'lucide-react';
import { addEvent, softDelete, updateEvent } from '@/lib/actions';
import { addDays, formatKDate, occurrencesBetween, recurrenceLabel } from '@/lib/dates';
import { useSlow, useToday } from '@/lib/hooks';
import { useData } from '@/lib/store';
import { ui, useUI } from '@/lib/ui';
import type { CalEvent } from '@/lib/types';
import { Overlay } from '../ui/Overlay';
import { Button, cx, Switch, TextArea, TextInput, TitleInput } from '../ui/primitives';
import {
  ChoiceRow,
  DateQuick,
  Label,
  OwnerPicker,
  RECURRENCE_OPTIONS,
  TimeInput,
  keyToRecurrence,
  recurrenceToKey,
  type Owner,
  SaveLock,
  SHEET_FOOTER,
} from './controls';
import { DraftNotice, useDraft } from './useDraft';
import { useEditBase } from './useEditBase';

type Draft = Pick<CalEvent, 'title' | 'date' | 'all_day' | 'start_time' | 'end_time' | 'location' | 'memo' | 'recurrence' | 'reminder_minutes'> &
  Owner;

const REMINDER_OPTIONS: { value: number; label: string }[] = [
  { value: -1, label: '없음' },
  { value: 0, label: '시작 시각' },
  { value: 10, label: '10분 전' },
  { value: 30, label: '30분 전' },
  { value: 60, label: '1시간 전' },
  { value: 1440, label: '하루 전' },
];

function EventForm({ ev, preset, resume, onDone }: { ev?: CalEvent; preset?: Partial<CalEvent>; resume?: string; onDone: () => void }) {
  const today = useToday();
  const src = ev ?? preset;
  const [d, setD] = useState<Draft>(() => ({
    title: src?.title ?? '',
    date: src?.date ?? today,
    all_day: (src?.all_day ?? true) || (!!ev && !ev.start_time), // 전에 시각 없이 저장된 일정은 목록에 보이는 대로 '하루 종일'
    start_time: src?.start_time ?? null,
    end_time: src?.end_time ?? null,
    location: src?.location ?? null,
    memo: src?.memo ?? null,
    recurrence: src?.recurrence ?? null,
    reminder_minutes: src?.reminder_minutes ?? null,
    business_id: src?.business_id ?? null,
    scope: src?.business_id ? null : (src?.scope ?? 'personal'),
  }));
  const [more, setMore] = useState(() => !!ev && !!(ev.location || ev.memo || ev.recurrence || ev.reminder_minutes !== null));
  const [saving, setSaving] = useState(false);
  const slow = useSlow(saving);
  const edit = useEditBase('events', ev);
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setD((p) => ({ ...p, [k]: v }));
  const draft = useDraft({
    kind: 'events',
    id: ev?.id,
    form: d,
    textKeys: ['title', 'memo', 'location'],
    apply: (p) => {
      setD((cur) => ({ ...cur, ...p }));
      if (p.memo || p.location || p.recurrence || p.reminder_minutes != null) setMore(true);
    },
    startFrom: edit.startFrom,
    resume,
    reopen: (uid) => (ev ? ui.editEvent(ev.id, undefined, { resume: uid }) : ui.newEvent(preset, { resume: uid })),
  });

  /** 시각이 맞지 않으면 저장하지 않고 이유를 보인다(전에는 종료 시각이 말없이 지워지거나 거꾸로 저장됐다) */
  const timeError =
    d.all_day
      ? null
      : !d.start_time
        ? d.end_time ? '시작 시각도 골라 주세요.' : '시작 시각을 골라 주세요. 시각이 없으면 하루 종일을 켜 두세요.'
        : d.end_time && d.end_time < d.start_time
          ? '종료가 시작보다 빨라요. 자정을 넘기는 일정은 종료를 비워 주세요.'
          : null;
  const blocked = saving || !d.title.trim() || !!timeError;
  /** 주말에 '평일'을 고르면 고른 날에는 일정이 없다. 저장이 안 된 것처럼 보이지 않게 첫 날짜를 알린다 */
  const firstDate = d.recurrence ? occurrencesBetween(d.recurrence, d.date, d.date, addDays(d.date, 7))[0] : null;

  const save = async () => {
    if (blocked) return;
    setSaving(true);
    const payload = { ...d, reminder_minutes: d.all_day && d.reminder_minutes !== null && d.reminder_minutes < 1440 ? null : d.reminder_minutes };
    const ok = await draft.save(async () =>
      ev ? edit.submit(payload, (patch, editor) => updateEvent(ev.id, patch, editor)) : !!(await addEvent({ ...payload, id: draft.rowId() })),
    );
    setSaving(false);
    if (ok && draft.isOpen()) onDone();
  };

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
      className="space-y-5"
      data-testid="event-form"
    >
      <SaveLock saving={saving} className="space-y-5">
      <DraftNotice draft={draft} editing={!!ev} />
      <div>
        <label htmlFor="event-title" className="sr-only">
          일정 제목
        </label>
        <TitleInput
          id="event-title"
          data-autofocus
          value={d.title}
          onValue={(v) => set('title', v)}
          placeholder="어떤 일정인가요?"
          maxLength={200}
          className="text-[1.125rem]"
          data-testid="event-title"
        />
      </div>

      <DateQuick label="날짜" value={d.date} onChange={(v) => set('date', v ?? today)} allowNone={false} testId="event-date" />

      <div className="space-y-4">
        <div className="flex min-h-11 items-center justify-between">
          <span className="text-[0.9375rem] font-semibold text-ink-2">하루 종일</span>
          <Switch checked={d.all_day} onChange={(v) => set('all_day', v)} label="하루 종일" testId="event-allday" />
        </div>
        {!d.all_day && (
          <div className="grid grid-cols-2 gap-3">
            <TimeInput label="시작" value={d.start_time} onChange={(v) => set('start_time', v)} testId="event-start" />
            <TimeInput label="종료 (선택)" value={d.end_time} onChange={(v) => set('end_time', v)} testId="event-end" />
            {timeError && (
              <p role="alert" className={cx('col-span-2 -mt-1 px-1 text-[0.875rem] font-medium', d.end_time ? 'text-danger' : 'text-ink-2')} data-testid="event-time-error">
                {timeError}
              </p>
            )}
          </div>
        )}
      </div>

      <OwnerPicker value={{ business_id: d.business_id, scope: d.scope }} onChange={(o) => setD((p) => ({ ...p, ...o }))} testId="event-owner" />

      {!more ? (
        <button
          type="button"
          onClick={() => setMore(true)}
          className="press inline-flex min-h-11 items-center gap-1 rounded-xl px-1 text-[0.9375rem] font-semibold text-soft-fg"
          data-testid="event-more"
        >
          반복·알림·장소·메모 더 입력하기
          <ChevronDown size={18} aria-hidden="true" />
        </button>
      ) : (
        <div className="space-y-5">
          <div>
            <ChoiceRow
              label="반복"
              value={recurrenceToKey(d.recurrence)}
              options={RECURRENCE_OPTIONS}
              onChange={(k) => set('recurrence', keyToRecurrence(k, d.recurrence))}
              testId="event-recurrence"
            />
            {d.recurrence && (
              <p className="mt-1.5 text-[0.875rem] text-ink-3">
                {recurrenceLabel(d.recurrence, d.date)}
                {firstDate && firstDate !== d.date && ` · 첫 일정은 ${formatKDate(firstDate)}`}
                {ev?.recurrence && ' · 수정·삭제는 모든 회차에 함께 적용돼요.'}
              </p>
            )}
          </div>
          <div>
            <ChoiceRow
              label="알림"
              value={d.reminder_minutes ?? -1}
              options={d.all_day ? REMINDER_OPTIONS.filter((o) => o.value === -1 || o.value === 1440) : REMINDER_OPTIONS}
              onChange={(v) => set('reminder_minutes', v < 0 ? null : v)}
              testId="event-reminder"
            />
            <p className="mt-1.5 text-[0.875rem] text-ink-3">앱이 열려 있을 때 화면 안에서 알려드려요. (휴대폰 푸시 알림은 아직 없어요)</p>
          </div>
          <div>
            <Label htmlFor="event-location">장소</Label>
            <TextInput id="event-location" value={d.location ?? ''} onChange={(e) => set('location', e.target.value || null)} maxLength={200} />
          </div>
          <div>
            <Label htmlFor="event-memo">메모</Label>
            <TextArea id="event-memo" value={d.memo ?? ''} onChange={(e) => set('memo', e.target.value || null)} rows={3} maxLength={5000} />
          </div>
        </div>
      )}

      </SaveLock>
      <div className={SHEET_FOOTER}>
        {ev && (
          <Button
            variant="danger"
            icon={Trash2}
            aria-label="일정 삭제"
            data-testid="event-delete"
            className="px-4"
            onClick={() => {
              void softDelete('events', ev.id);
              draft.settle();
              onDone();
            }}
          >
            <span className="hidden sm:inline">삭제</span>
          </Button>
        )}
        <Button type="submit" className="flex-1" disabled={blocked} data-testid="event-save">
          {slow ? '저장 중…' : ev ? '저장' : '일정 등록'}
        </Button>
      </div>
    </form>
  );
}

export function EventEditor() {
  const st = useUI((s) => s.event);
  const events = useData((s) => s.events);
  const ev = useMemo(() => (st.id ? events.find((e) => e.id === st.id && !e.deleted_at) : undefined), [st.id, events]);
  const [key, setKey] = useState(0);
  const [lastOpen, setLastOpen] = useState(false);
  if (st.open !== lastOpen) {
    setLastOpen(st.open);
    if (st.open) setKey((k) => k + 1);
  }
  return (
    <Overlay open={st.open} onClose={ui.closeEvent} title={st.id ? '일정 수정' : '새 일정'} testId="event-editor" size="lg">
      {st.id && !ev ? (
        <p className="py-8 text-center text-ink-3">삭제되었거나 찾을 수 없는 일정이에요.</p>
      ) : (
        <EventForm key={`${key}:${st.id ?? 'new'}:${st.resume ?? ''}`} ev={ev} preset={st.preset} resume={st.resume} onDone={ui.closeEvent} />
      )}
    </Overlay>
  );
}
