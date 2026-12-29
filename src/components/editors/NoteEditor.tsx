'use client';
import { useMemo, useRef, useState } from 'react';
import { ListTodo, Trash2 } from 'lucide-react';
import { addNote, convertNoteToTask, softDelete, updateNote } from '@/lib/actions';
import { relativeTime } from '@/lib/dates';
import { useSlow } from '@/lib/hooks';
import { useData } from '@/lib/store';
import { ui, useUI } from '@/lib/ui';
import type { Note, Task } from '@/lib/types';
import { Overlay } from '../ui/Overlay';
import { Button, Switch, TextArea } from '../ui/primitives';
import { OwnerPicker, type Owner, SaveLock, SHEET_FOOTER } from './controls';
import { DraftNotice, useDraft } from './useDraft';
import { useEditBase } from './useEditBase';

function NoteForm({
  note,
  preset,
  resume,
  onDone,
  onConverted,
}: {
  note?: Note;
  preset?: Partial<Note>;
  resume?: string;
  onDone: () => void;
  onConverted: (taskId: string) => void;
}) {
  const src = note ?? preset;
  const [body, setBody] = useState(src?.body ?? '');
  const [owner, setOwner] = useState<Owner>({ business_id: src?.business_id ?? null, scope: src?.business_id ? null : (src?.scope ?? 'personal') });
  const [pinned, setPinned] = useState(src?.pinned ?? false);
  const [saving, setSaving] = useState(false);
  const slow = useSlow(saving);
  const edit = useEditBase('notes', note);
  const form = useMemo(() => ({ body, pinned, ...owner }), [body, pinned, owner]);
  const draft = useDraft({
    kind: 'notes',
    id: note?.id,
    form,
    textKeys: ['body'],
    apply: (p) => {
      if (p.body !== undefined) setBody(p.body);
      if (p.pinned !== undefined) setPinned(p.pinned);
      setOwner((o) => ({ ...o, ...('business_id' in p ? { business_id: p.business_id ?? null } : {}), ...('scope' in p ? { scope: p.scope ?? null } : {}) }));
    },
    startFrom: edit.startFrom,
    resume,
    reopen: (uid) => (note ? ui.editNote(note.id, { resume: uid }) : ui.newNote(preset, { resume: uid })),
  });
  const converted = useData((s) => (note?.converted_task_id ? s.tasks.find((t) => t.id === note.converted_task_id && !t.deleted_at) : undefined));

  const save = async () => {
    if (saving || !body.trim()) return;
    setSaving(true);
    const ok = await draft.save(async () =>
      note ? edit.submit(form, (patch, editor) => updateNote(note.id, patch, editor)) : !!(await addNote({ id: draft.rowId(), ...form })),
    );
    setSaving(false);
    if (ok && draft.isOpen()) onDone();
  };

  /** 전환 전에 이 시트에서 바꾼 것(내용·구분·고정)을 먼저 저장한다. 저장하지 못하면 전환하지 않는다 */
  const convert = async () => {
    if (saving || !note || !body.trim()) return;
    setSaving(true);
    let task: Task | null = null;
    // 전환하는 동안 시트를 닫아도 '저장하지 않고 닫았어요'라고 하지 않게 저장으로 감싼다
    const ok = await draft.save(async () => {
      if (!(await edit.submit(form, (patch, editor) => updateNote(note.id, patch, editor)))) return false;
      draft.rebase();
      task = await convertNoteToTask(note.id);
      return !!task;
    });
    setSaving(false);
    if (ok && task && draft.isOpen()) onConverted((task as Task).id);
  };

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
      className="space-y-5"
      data-testid="note-form"
    >
      <SaveLock saving={saving} className="space-y-5">
      <DraftNotice draft={draft} editing={!!note} />
      <div>
        <label htmlFor="note-body" className="sr-only">
          메모 내용
        </label>
        <TextArea
          id="note-body"
          data-autofocus
          value={body}
          onChange={(e) => setBody(e.target.value)}
          placeholder="생각나는 대로 적어 두세요. 첫 줄은 업무 전환 시 제목이 돼요."
          rows={7}
          maxLength={10000}
          className="min-h-40 text-[1.0625rem]"
          data-testid="note-body"
        />
        {note && <p className="mt-1.5 text-[0.875rem] text-ink-3">{relativeTime(note.updated_at)} 수정</p>}
      </div>
      <OwnerPicker value={owner} onChange={setOwner} testId="note-owner" />
      <div className="flex min-h-11 items-center justify-between">
        <span className="text-[0.9375rem] font-semibold text-ink-2">위에 고정</span>
        <Switch checked={pinned} onChange={setPinned} label="메모 위에 고정" testId="note-pin" />
      </div>
      {note && (
        <div className="rounded-2xl bg-surface-2 p-4">
          {converted ? (
            <div className="flex items-center justify-between gap-3">
              <p className="min-w-0 text-[0.9375rem] text-ink-2">
                업무로 전환됨 · <span className="font-semibold text-ink">{converted.title}</span>
              </p>
              <Button size="sm" variant="outline" onClick={() => onConverted(converted.id)}>
                업무 보기
              </Button>
            </div>
          ) : (
            <Button
              variant="soft"
              icon={ListTodo}
              block
              data-testid="note-convert"
              disabled={saving || !body.trim()}
              onClick={() => void convert()}
            >
              이 메모를 업무로 전환
            </Button>
          )}
        </div>
      )}
      </SaveLock>
      <div className={SHEET_FOOTER}>
        {note && (
          <Button
            variant="danger"
            icon={Trash2}
            aria-label="메모 삭제"
            data-testid="note-delete"
            className="px-4"
            onClick={() => {
              void softDelete('notes', note.id);
              draft.settle();
              onDone();
            }}
          >
            <span className="hidden sm:inline">삭제</span>
          </Button>
        )}
        <Button type="submit" className="flex-1" disabled={saving || !body.trim()} data-testid="note-save">
          {slow ? '저장 중…' : note ? '저장' : '메모 저장'}
        </Button>
      </div>
    </form>
  );
}

export function NoteEditor() {
  const st = useUI((s) => s.note);
  const notes = useData((s) => s.notes);
  const note = useMemo(() => (st.id ? notes.find((n) => n.id === st.id && !n.deleted_at) : undefined), [st.id, notes]);
  const after = useRef<(() => void) | null>(null);
  const [key, setKey] = useState(0);
  const [lastOpen, setLastOpen] = useState(false);
  if (st.open !== lastOpen) {
    setLastOpen(st.open);
    if (st.open) setKey((k) => k + 1);
  }
  return (
    <Overlay open={st.open} onClose={ui.closeNote} title={st.id ? '메모' : '새 메모'} testId="note-editor" size="lg" afterCloseRef={after}>
      {st.id && !note ? (
        <p className="py-8 text-center text-ink-3">삭제되었거나 찾을 수 없는 메모예요.</p>
      ) : (
        <NoteForm
          key={`${key}:${st.id ?? 'new'}:${st.resume ?? ''}`}
          note={note}
          preset={st.preset}
          resume={st.resume}
          onDone={ui.closeNote}
          onConverted={(taskId) => {
            after.current = () => ui.editTask(taskId);
            ui.closeNote();
          }}
        />
      )}
    </Overlay>
  );
}
