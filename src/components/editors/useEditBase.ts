'use client';
/**
 * 편집 충돌 보호
 * - 편집기를 연 시점의 원본을 기억해 두고, 저장할 때는 "사용자가 바꾼 칸"만 보낸다.
 *   (다른 기기·창에서 바뀐 다른 칸을 옛 값으로 덮어쓰지 않음)
 * - 같은 칸을 다른 곳에서 먼저 바꿨다면 저장을 멈추고 알린다.
 *   한 번 더 저장하면 지금 입력한 값으로 저장한다(사용자가 확인한 뒤의 선택).
 */
import { useRef } from 'react';
import { changedFields } from '@/lib/domain';
import { beginEditorSave, refreshData, takeEditorConflict, useData } from '@/lib/store';
import { toast } from '@/lib/toast';
import type { RowByTable, TableName } from '@/lib/types';

const FIELD_LABEL: Record<string, string> = {
  title: '제목',
  memo: '메모',
  status: '상태',
  priority: '중요도',
  due_on: '마감일',
  due_time: '시간',
  recurrence: '반복',
  waiting_on: '회신 대상',
  requested_on: '요청일',
  expected_reply_on: '회신 예정일',
  next_check_on: '다음 확인일',
  business_id: '구분',
  scope: '구분',
  body: '내용',
  pinned: '고정',
  name: '이름',
  short_name: '짧은 이름',
  kind: '유형',
  icon: '아이콘',
  color: '색',
  external_ax_url: 'AX 시스템 주소',
  info: '기본 정보',
  date: '날짜',
  all_day: '종일',
  start_time: '시작 시간',
  end_time: '종료 시간',
  reminder_minutes: '알림',
  location: '장소',
};

export type EditGuardResult<R> = { kind: 'save'; patch: Partial<R> } | { kind: 'unchanged' } | { kind: 'blocked' };

/**
 * 수정 저장. 바꾼 칸만 보내고, 끝나면 true(편집기를 닫아도 됨).
 * 서버에서 버전 충돌이 나면(다른 기기 변경이 아직 화면에 오기 전) 최신 내용을 읽고 같은 규칙으로 다시 판단한다:
 * 같은 칸이면 그 칸 이름을 알리고 멈춤(다음 저장에 반영), 다른 칸이면 내 변경만 한 번 더 저장.
 */
export function useEditBase<T extends TableName>(table: T, row: RowByTable[T] | undefined) {
  const guard = useEditGuard(table, row);
  return async (payload: Partial<RowByTable[T]>, update: (patch: Partial<RowByTable[T]>) => Promise<boolean>): Promise<boolean> => {
    const g = guard(payload);
    if (g.kind === 'unchanged') return true;
    if (g.kind === 'blocked') return false;
    if (!row) return update(g.patch);
    const done = beginEditorSave(table, row.id);
    let ok = false;
    let conflict = false;
    try {
      ok = await update(g.patch);
      conflict = takeEditorConflict(table, row.id);
    } finally {
      done();
    }
    if (ok || !conflict) return ok;
    await refreshData();
    const again = guard(payload);
    if (again.kind === 'unchanged') return true;
    if (again.kind === 'blocked') return false;
    return update(again.patch);
  };
}

function useEditGuard<T extends TableName>(table: T, row: RowByTable[T] | undefined) {
  const base = useRef(row);
  return (payload: Partial<RowByTable[T]>): EditGuardResult<RowByTable[T]> => {
    const b = base.current;
    if (!b) return { kind: 'save', patch: payload };
    const mine = changedFields(b, payload);
    if (Object.keys(mine).length === 0) return { kind: 'unchanged' };
    const latest = (useData.getState()[table] as RowByTable[T][]).find((r) => r.id === b.id);
    if (!latest || latest.deleted_at) {
      toast('이미 삭제된 항목이라 저장할 수 없어요.', { tone: 'error' });
      return { kind: 'blocked' };
    }
    if (latest.version !== b.version) {
      const theirs = changedFields(b, latest as Partial<RowByTable[T]>);
      const overlap = Object.keys(mine).filter((k) => k in theirs);
      if (overlap.length) {
        const pick: Record<string, unknown> = {};
        for (const k of overlap) pick[k] = (latest as unknown as Record<string, unknown>)[k];
        base.current = { ...b, ...pick, version: latest.version } as RowByTable[T];
        const labels = Array.from(new Set(overlap.map((k) => FIELD_LABEL[k] ?? k))).join(', ');
        toast(`다른 기기나 창에서 '${labels}'이(가) 먼저 바뀌었어요. 저장을 한 번 더 누르면 지금 입력한 내용으로 바꿔요.`, {
          tone: 'error',
        });
        return { kind: 'blocked' };
      }
    }
    return { kind: 'save', patch: mine };
  };
}
