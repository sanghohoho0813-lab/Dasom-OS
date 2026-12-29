'use client';
/**
 * 업무 입력·수정 (모바일 Bottom Sheet / PC Dialog)
 * - 제목만 입력하고 Enter 또는 저장 → 바로 등록 (5초 등록 목표)
 * - 구분·마감은 한 번에 보이고, 나머지는 '더 입력하기'에서 단계적으로 노출
 */
import { useMemo, useRef, useState } from 'react';
import { ChevronDown, Flag, Trash2 } from 'lucide-react';
import { addTask, softDelete, updateTask } from '@/lib/actions';
import { formatKDate, moveRecurrence, recurrenceLabel, todayKst } from '@/lib/dates';
import { STATUS_LABEL, waitingInfo } from '@/lib/domain';
import { useSlow, useToday } from '@/lib/hooks';
import { useData } from '@/lib/store';
import { ui, useUI } from '@/lib/ui';
import type { Task, TaskStatus } from '@/lib/types';
import { Overlay } from '../ui/Overlay';
import { Button, cx, Segmented, TextArea, TextInput, TitleInput } from '../ui/primitives';
import {
  ChoiceRow,
  DateInput,
  DateQuick,
  Label,
  OwnerPicker,
  PRIORITY_OPTIONS,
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

type Draft = Pick<
  Task,
  | 'title'
  | 'memo'
  | 'status'
  | 'priority'
  | 'due_on'
  | 'due_time'
  | 'recurrence'
  | 'waiting_on'
  | 'requested_on'
  | 'expected_reply_on'
  | 'next_check_on'
> &
  Owner;

function toDraft(t: Partial<Task> | undefined): Draft {
  return {
    title: t?.title ?? '',
    memo: t?.memo ?? null,
    status: t?.status ?? 'todo',
    priority: t?.priority ?? 'normal',
    due_on: t?.due_on ?? null,
    due_time: t?.due_time ?? null,
    recurrence: t?.recurrence ?? null,
    waiting_on: t?.waiting_on ?? null,
    requested_on: t?.requested_on ?? null,
    expected_reply_on: t?.expected_reply_on ?? null,
    next_check_on: t?.next_check_on ?? null,
    business_id: t?.business_id ?? null,
    scope: t?.business_id ? null : (t?.scope ?? 'personal'),
  };
}

function TaskForm({ task, preset, resume, onDone }: { task?: Task; preset?: Partial<Task>; resume?: string; onDone: () => void }) {
  const editing = !!task;
  const [d, setD] = useState<Draft>(() => toDraft(task ?? preset));
  const [more, setMore] = useState(() => editing || (preset?.status ?? 'todo') !== 'todo');
  const [saving, setSaving] = useState(false);
  const today = useToday();
  const titleRef = useRef<HTMLTextAreaElement>(null);
  const slow = useSlow(saving);
  const edit = useEditBase('tasks', task);
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setD((p) => ({ ...p, [k]: v }));
  const draft = useDraft({
    kind: 'tasks',
    id: task?.id,
    form: d,
    textKeys: ['title', 'memo'],
    apply: (p) => {
      setD((cur) => ({ ...cur, ...p }));
      if (p.memo || p.recurrence || p.due_time || (p.status && p.status !== 'todo')) setMore(true);
    },
    startFrom: edit.startFrom,
    resume,
    reopen: (uid) => (task ? ui.editTask(task.id, { resume: uid }) : ui.newTask(preset, { resume: uid })),
  });
  const save = async () => {
    if (saving) return;
    if (!d.title.trim()) {
      titleRef.current?.focus();
      setD((p) => ({ ...p, title: '' }));
      return;
    }
    setSaving(true);
    const payload: Partial<Task> = { ...d };
    if (!payload.due_on) payload.due_time = null;
    if (payload.recurrence && !payload.due_on) payload.due_on = todayKst();
    const ok = await draft.save(async () =>
      editing
        ? edit.submit(payload, (patch, editor) => updateTask(task!.id, patch, editor))
        : !!(await addTask({ ...payload, id: draft.rowId(), title: d.title })),
    );
    setSaving(false);
    if (ok && draft.isOpen()) onDone();
  };

  const statusOptions: { value: TaskStatus; label: string; testId: string }[] = (
    editing ? (['todo', 'doing', 'waiting', 'done'] as TaskStatus[]) : (['todo', 'doing', 'waiting'] as TaskStatus[])
  ).map((s) => ({ value: s, label: STATUS_LABEL[s], testId: `status-${s}` }));

  const repeatFrom = d.due_on ?? today; // 저장할 때도 마감일이 없으면 오늘로 채운다
  const wInfo = task && d.status === 'waiting' ? waitingInfo({ ...task, ...d }, today) : null;

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
      className="space-y-4"
      data-testid="task-form"
    >
      <SaveLock saving={saving} className="space-y-4">
      <DraftNotice draft={draft} editing={editing} />
      <div>
        <label htmlFor="task-title" className="sr-only">
          업무 제목
        </label>
        <TitleInput
          id="task-title"
          ref={titleRef}
          data-autofocus
          value={d.title}
          onValue={(v) => set('title', v)}
          placeholder="무엇을 해야 하나요?"
          maxLength={200}
          className="text-[1.125rem]"
          data-testid="task-title"
        />
        {!d.title.trim() && !editing && (
          <p className="mt-1.5 px-1 text-[0.875rem] text-ink-3">제목만 적고 저장해도 돼요. 아래는 필요할 때만 골라 주세요.</p>
        )}
      </div>

      {editing && (
        <div>
          <Label>상태</Label>
          <Segmented<TaskStatus> label="상태" testId="task-status" full value={d.status} onChange={(v) => set('status', v)} options={statusOptions} />
          {task?.completed_at && d.status === 'done' && (
            <p className="mt-1.5 text-[0.875rem] text-ink-3">
              {formatKDate(todayKst(new Date(task.completed_at)), true)} 완료
            </p>
          )}
        </div>
      )}

      <div className="space-y-2">
        <OwnerPicker compact value={{ business_id: d.business_id, scope: d.scope }} onChange={(o) => setD((p) => ({ ...p, ...o }))} />
        <DateQuick compact label="마감일" value={d.due_on} onChange={(v) => set('due_on', v)} testId="task-due" />
        <ChoiceRow icon={Flag} label="중요도" value={d.priority} options={PRIORITY_OPTIONS} onChange={(v) => set('priority', v)} testId="task-priority" />
      </div>

      {!more && (
        <button
          type="button"
          onClick={() => setMore(true)}
          className="press inline-flex min-h-11 items-center gap-1 rounded-xl px-1 text-[0.9375rem] font-semibold text-ink-2 hover:text-ink"
          data-testid="task-more"
        >
          상태·시각·반복·회신 대기·메모
          <ChevronDown size={18} aria-hidden="true" />
        </button>
      )}

      {more && (
        <div className="anim-in space-y-5 border-t border-line pt-5">
          {!editing && (
            <div>
              <Label>상태</Label>
              <Segmented<TaskStatus> label="상태" testId="task-status" full value={d.status} onChange={(v) => set('status', v)} options={statusOptions} />
            </div>
          )}
          {d.due_on && (
            <div className="max-w-[220px]">
              <TimeInput label="마감 시각 (선택)" value={d.due_time} onChange={(v) => set('due_time', v)} testId="task-time" />
            </div>
          )}
          <div>
            <ChoiceRow
              label="반복"
              value={recurrenceToKey(d.recurrence)}
              options={RECURRENCE_OPTIONS}
              onChange={(k) => set('recurrence', keyToRecurrence(k, d.recurrence))}
              testId="task-recurrence"
            />
            {d.recurrence && (
              <p className="mt-1.5 text-[0.875rem] text-ink-3">
                {recurrenceLabel(repeatFrom === task?.due_on ? d.recurrence : moveRecurrence(d.recurrence, repeatFrom), repeatFrom)} · 완료하면 다음 회차가 자동으로 등록돼요.
                {!d.due_on && ' (마감일이 없으면 오늘 기준)'}
              </p>
            )}
          </div>

          {d.status === 'waiting' && (
            <fieldset className="space-y-4 rounded-2xl border border-line p-4" data-testid="waiting-fields">
              <legend className="sr-only">회신 대기 정보</legend>
              <div className="flex items-center justify-between gap-2">
                <p className="text-[1rem] font-bold text-ink">회신 대기 정보 (선택)</p>
                {wInfo?.days !== null && wInfo?.days !== undefined && (
                  <span className="tnum text-[0.875rem] font-semibold text-ink-2">대기 {wInfo.days}일째</span>
                )}
              </div>
              <div>
                <Label htmlFor="waiting-on">회신 대상</Label>
                <TextInput
                  id="waiting-on"
                  value={d.waiting_on ?? ''}
                  onChange={(e) => set('waiting_on', e.target.value || null)}
                  placeholder="예: 세무사 사무실"
                  maxLength={60}
                />
              </div>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <DateInput label="요청일" value={d.requested_on} onChange={(v) => set('requested_on', v)} />
                <DateInput label="회신 예정일" value={d.expected_reply_on} onChange={(v) => set('expected_reply_on', v)} />
                <DateInput label="다음 확인일" value={d.next_check_on} onChange={(v) => set('next_check_on', v)} testId="next-check" />
              </div>
              <p className="text-[0.875rem] text-ink-3">
                확인일이 되거나 회신 예정일·마감일이 지나면 홈에서 알려드려요. 날짜가 없으면 7일째부터 알려요.
              </p>
            </fieldset>
          )}

          <div>
            <Label htmlFor="task-memo">메모</Label>
            <TextArea
              id="task-memo"
              value={d.memo ?? ''}
              onChange={(e) => set('memo', e.target.value || null)}
              placeholder="필요한 내용만 짧게"
              maxLength={5000}
              rows={3}
            />
          </div>
        </div>
      )}

      </SaveLock>
      <div className={SHEET_FOOTER}>
        {editing && (
          <Button
            variant="danger"
            icon={Trash2}
            onClick={() => {
              void softDelete('tasks', task!.id);
              draft.settle();
              onDone();
            }}
            aria-label="업무 삭제"
            data-testid="task-delete"
            className="px-4"
          >
            <span className="hidden sm:inline">삭제</span>
          </Button>
        )}
        <Button type="submit" block disabled={saving} data-testid="task-save" className="flex-1">
          {slow ? '저장 중…' : editing ? '저장' : '업무 등록'}
        </Button>
      </div>
    </form>
  );
}

export function TaskEditor() {
  const st = useUI((s) => s.task);
  const tasks = useData((s) => s.tasks);
  const task = useMemo(() => (st.id ? tasks.find((t) => t.id === st.id && !t.deleted_at) : undefined), [st.id, tasks]);
  const [key, setKey] = useState(0);
  const [lastOpen, setLastOpen] = useState(false);
  if (st.open !== lastOpen) {
    setLastOpen(st.open);
    if (st.open) setKey((k) => k + 1);
  }
  const missing = st.open && st.id && !task;
  // 열린 채로 다른 업무를 열면(토스트 '구분 바꾸기' 등) 폼을 새로 만든다 — 이전 입력이 다른 업무에 저장되지 않게(4차 Red Team)
  return (
    <Overlay
      open={st.open}
      onClose={ui.closeTask}
      title={st.id ? '업무 수정' : '새 업무'}
      testId="task-editor"
      size="lg"
    >
      {missing ? (
        <p className={cx('py-8 text-center text-ink-3')}>삭제되었거나 찾을 수 없는 업무예요.</p>
      ) : (
        <TaskForm key={`${key}:${st.id ?? 'new'}:${st.resume ?? ''}`} task={task} preset={st.preset} resume={st.resume} onDone={ui.closeTask} />
      )}
    </Overlay>
  );
}

