'use client';
import { useMemo, useRef, useState } from 'react';
import { ListTodo, Trash2 } from 'lucide-react';
import { addNote, convertNoteToTask, softDelete, updateNote } from '@/lib/actions';
import { relativeTime } from '@/lib/dates';
import { useData } from '@/lib/store';
import { ui, useUI } from '@/lib/ui';
import type { Note } from '@/lib/types';
import { Overlay } from '../ui/Overlay';
import { Button, Switch, TextArea } from '../ui/primitives';
import { OwnerPicker, type Owner } from './controls';
import { useEditBase } from './useEditBase';

function NoteForm({ note, preset, onDone, onConverted }: { note?: Note; preset?: Partial<Note>; onDone: () => void; onConverted: (taskId: string) => void }) {
  const src = note ?? preset;
  const [body, setBody] = useState(src?.body ?? '');
  const [owner, setOwner] = useState<Owner>({ business_id: src?.business_id ?? null, scope: src?.business_id ? null : (src?.scope ?? 'personal') });
  const [pinned, setPinned] = useState(src?.pinned ?? false);
  const [saving, setSaving] = useState(false);
  const guard = useEditBase('notes', note);
  const converted = useData((s) => (note?.converted_task_id ? s.tasks.find((t) => t.id === note.converted_task_id && !t.deleted_at) : undefined));

  const save = async () => {
    if (saving || !body.trim()) return;
    setSaving(true);
    if (note) {
      const g = guard({ body, pinned, ...owner });
      if (g.kind !== 'save') {
        setSaving(false);
        if (g.kind === 'unchanged') onDone();
        return;
      }
      const ok = await updateNote(note.id, g.patch);
      setSaving(false);
      if (ok) onDone();
      return;
    }
    const ok = !!(await addNote({ body, pinned, ...owner }));
    setSaving(false);
    if (ok) onDone();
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
              onClick={async () => {
                if (body !== note.body && body.trim()) await updateNote(note.id, { body });
                const t = await convertNoteToTask(note.id);
                if (t) onConverted(t.id);
              }}
            >
              이 메모를 업무로 전환
            </Button>
          )}
        </div>
      )}
      <div className="sticky bottom-0 -mx-5 flex gap-2 border-t border-line bg-surface px-5 pt-3 lg:-mx-6 lg:px-6">
        {note && (
          <Button
            variant="danger"
            icon={Trash2}
            aria-label="메모 삭제"
            data-testid="note-delete"
            className="px-4"
            onClick={() => {
              void softDelete('notes', note.id);
              onDone();
            }}
          >
            <span className="hidden sm:inline">삭제</span>
          </Button>
        )}
        <Button type="submit" className="flex-1" disabled={saving || !body.trim()} data-testid="note-save">
          {note ? '저장' : '메모 저장'}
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
          key={`${key}:${st.id ?? 'new'}`}
          note={note}
          preset={st.preset}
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
