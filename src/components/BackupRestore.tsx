'use client';
/**
 * 백업 파일로 복원 (DEMO = 이 브라우저에만 저장하는 모드 전용)
 * 흐름: 파일 고르기 → 내용 미리보기(개수·백업 시각·뺀 항목) → '이 내용으로 바꾸기' → 되돌리기 토스트.
 * 파일은 앱의 입력 규칙으로 모두 다시 검사한다(lib/backup.ts). 실제 운영(LIVE) 데이터에는 가져오지 않는다(D39).
 */
import { useRef, useState } from 'react';
import { ChevronRight, Upload } from 'lucide-react';
import { BACKUP_MAX_BYTES, parseBackup, type ParsedBackup } from '@/lib/backup';
import { formatKDate, nowTimeKst, todayKst } from '@/lib/dates';
import { importDemoBackup, undoDemoReset } from '@/lib/store';
import { toast } from '@/lib/toast';
import { Button } from './ui/primitives';

type State = { kind: 'idle' } | { kind: 'error'; msg: string } | { kind: 'preview'; name: string; backup: ParsedBackup };

function exportedLabel(iso: string | null): string {
  if (!iso) return '백업 시각 정보 없음';
  const d = new Date(iso);
  return `${formatKDate(todayKst(d), true)} ${nowTimeKst(d)} 백업`;
}

export function BackupRestore({ experienceLabel }: { experienceLabel: string }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [state, setState] = useState<State>({ kind: 'idle' });
  const [busy, setBusy] = useState(false);

  const onFile = async (file: File | undefined) => {
    if (inputRef.current) inputRef.current.value = ''; // 같은 파일을 다시 골라도 동작하게
    if (!file) return;
    if (file.size > BACKUP_MAX_BYTES) {
      setState({ kind: 'error', msg: '파일이 너무 커요. 5MB 이하 백업 파일만 가져올 수 있어요.' });
      return;
    }
    let text: string;
    try {
      text = await file.text();
    } catch {
      setState({ kind: 'error', msg: '파일을 읽지 못했어요. 다시 골라 주세요.' });
      return;
    }
    const res = parseBackup(text);
    setState(res.ok ? { kind: 'preview', name: file.name.slice(0, 80), backup: res.backup } : { kind: 'error', msg: res.error });
  };

  const apply = async () => {
    if (state.kind !== 'preview' || busy) return;
    setBusy(true);
    const ticket = await importDemoBackup(state.backup.tables, state.backup.displayName);
    setBusy(false);
    if (!ticket) return; // 실패 안내는 저장소에서 토스트로
    setState({ kind: 'idle' });
    toast('백업 파일 내용으로 바꿨어요.', {
      duration: 8000,
      ...(ticket.token
        ? {
            action: {
              label: '되돌리기',
              onClick: () => {
                void undoDemoReset(ticket).then((ok) =>
                  toast(ok ? '가져오기 전으로 되돌렸어요.' : '지금은 되돌릴 수 없어요. 체험을 바꿨거나 이미 되돌렸어요.', ok ? undefined : { tone: 'error' }),
                );
              },
            },
          }
        : {}),
    });
  };

  return (
    <div className="space-y-3">
      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        className="press flex min-h-14 w-full items-center gap-3 rounded-2xl px-1 text-left hover:bg-surface-2"
        data-testid="import-json"
      >
        <Upload size={20} className="text-ink-2" aria-hidden="true" />
        <span className="flex-1 text-[1rem] font-semibold text-ink">백업 파일로 복원</span>
        <ChevronRight size={18} className="text-ink-3" aria-hidden="true" />
      </button>
      <input
        ref={inputRef}
        type="file"
        accept="application/json,.json"
        className="sr-only"
        tabIndex={-1}
        aria-hidden="true"
        data-testid="import-file"
        onChange={(e) => void onFile(e.target.files?.[0])}
      />

      {state.kind === 'error' && (
        <p role="alert" className="rounded-xl bg-danger-soft px-3.5 py-2.5 text-[0.9375rem] text-danger" data-testid="import-error">
          {state.msg}
        </p>
      )}

      {state.kind === 'preview' && (
        <div className="rounded-2xl bg-surface-2 p-4" role="region" aria-label="가져올 백업 내용" data-testid="import-preview">
          <p className="break-all text-[1rem] font-bold text-ink">{state.name}</p>
          <p className="mt-1 text-[0.9375rem] text-ink-2">
            {exportedLabel(state.backup.exportedAt)}
            {state.backup.sourceMode === 'live' ? ' · 실제 운영 데이터에서 내보낸 파일' : ''}
          </p>
          <p className="mt-2 text-[1rem] font-semibold text-ink" data-testid="import-summary">
            사업체 {state.backup.counts.businesses}곳 · 업무 {state.backup.counts.tasks}건 · 일정 {state.backup.counts.events}건 · 메모 {state.backup.counts.notes}건
          </p>
          {state.backup.skipped > 0 && (
            <p className="mt-1 text-[0.9375rem] text-warning" data-testid="import-skipped">
              형식이 맞지 않는 항목 {state.backup.skipped}개는 빼고 가져와요.
            </p>
          )}
          <p className="mt-2 text-[0.9375rem] leading-relaxed text-ink-2" data-testid="import-replace-note">
            지금 보고 있는 &lsquo;{experienceLabel}&rsquo; 기록에 <span className="font-semibold text-ink">합치지 않고 통째로 바꿔요</span>. 파일에
            없는 지금 기록은 사라지지만, 바꾼 뒤 바로 되돌릴 수 있어요. 이 브라우저에만 저장돼요.
          </p>
          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            <Button onClick={() => void apply()} disabled={busy} data-testid="import-apply">
              {busy ? '바꾸는 중…' : '이 내용으로 바꾸기'}
            </Button>
            <Button variant="ghost" onClick={() => setState({ kind: 'idle' })} disabled={busy} data-testid="import-cancel">
              취소
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
