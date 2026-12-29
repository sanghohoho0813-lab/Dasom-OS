'use client';
/**
 * 편집 충돌 보호
 * - 편집기를 연 시점의 원본을 기억해 두고, 저장할 때는 "사용자가 바꾼 칸"만 보낸다.
 *   (다른 기기·창에서 바뀐 다른 칸을 옛 값으로 덮어쓰지 않음)
 * - 같은 칸을 다른 곳에서 먼저 바꿨다면 저장을 멈추고 알린다.
 *   한 번 더 저장하면 지금 입력한 값으로 저장한다(사용자가 확인한 뒤의 선택).
 */
import { useEffect, useRef } from 'react';
import { changedFields } from '@/lib/domain';
import { refreshData, useData, type EditorSave } from '@/lib/store';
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
  'info.reg_no': '사업자등록번호',
  'info.corp_no': '법인등록번호',
  'info.founded_on': '설립일',
  'info.ceo': '대표자',
  'info.tax_accountant': '담당 세무사',
  'info.address': '주소',
  'info.memo': '메모',
  date: '날짜',
  all_day: '종일',
  start_time: '시작 시간',
  end_time: '종료 시간',
  reminder_minutes: '알림',
  location: '장소',
  role: '역할',
  phone: '전화번호',
  email: '이메일',
};

/**
 * 사업체의 '기본 정보'는 여러 칸이 한 덩어리(info)로 저장된다. 덩어리째 견주면 한 기기에서 세무사, 다른 기기에서 주소를 적었을 때
 * 나중에 저장한 쪽이 앞의 것을 지운다(D69). 그래서 견주는 동안은 칸마다 펼치고(info.address), 보낼 때 최신 내용 위에 바꾼 칸만 얹는다.
 */
const INFO = 'info.';
const INFO_KEYS = Object.keys(FIELD_LABEL).filter((k) => k.startsWith(INFO));
function spread<R extends object>(o: R): R {
  const { info, ...rest } = o as { info?: Record<string, unknown> };
  if (!info) return o;
  for (const k of new Set([...INFO_KEYS, ...Object.keys(info).map((x) => INFO + x)])) (rest as Record<string, unknown>)[k] = info[k.slice(INFO.length)] || null;
  return rest as R;
}
function gather<R extends object>(patch: Partial<R>, latest: R | undefined): Partial<R> {
  const keys = Object.keys(patch).filter((k) => k.startsWith(INFO));
  if (!keys.length) return patch;
  const out = { ...patch } as Record<string, unknown>;
  const info = { ...(latest as { info?: Record<string, unknown> } | undefined)?.info };
  for (const k of keys) {
    const name = k.slice(INFO.length);
    if (out[k]) info[name] = out[k];
    else delete info[name];
    delete out[k];
  }
  return { ...out, info } as unknown as Partial<R>;
}

export type EditGuardResult<R> = { kind: 'save'; patch: Partial<R> } | { kind: 'unchanged' } | { kind: 'blocked' };

const pickKeys = <R extends object>(payload: Partial<R>, tried: { patch: Partial<R> }[]): Partial<R> =>
  Object.fromEntries(Object.entries(payload).filter(([k]) => tried.some((t) => k in t.patch))) as Partial<R>;

export type EditUpdate<R> = (patch: Partial<R>, editor: EditorSave) => Promise<boolean>;

/**
 * 편집기 하나(항목 하나)에 대한 저장 판단. 화면과 떨어뜨려 단위 테스트로 검사한다(tests/unit/edit-session.test.ts).
 * - base: 편집기를 연 시점의 원본. 같은 칸 충돌을 알린 뒤에는 그 칸만 최신 값으로 올린다(다음 저장은 내 값으로).
 * - submit: 바꾼 칸만 보내고, 끝나면 true(편집기를 닫아도 됨).
 *   서버에서 버전 충돌이 나면(다른 기기 변경이 아직 화면에 오기 전) 최신 내용을 읽고 같은 규칙으로 다시 판단한다:
 *   같은 칸이면 그 칸 이름을 알리고 멈춤, 다른 칸이면 내 변경만 한 번 더 저장.
 * - 충돌 표시는 이 저장 호출에만 붙는다(EditorSave). 같은 항목의 완료 체크·되돌리기는 기존 안내를 그대로 받는다.
 * - 저장 도중 편집기가 닫히면(dispose) 다시 저장하지 않고 false를 돌려준다.
 */
export function createEditSession<T extends TableName>(table: T, row: RowByTable[T] | undefined) {
  let base = row && spread(row);
  let alive = true;
  /**
   * 저장을 눌렀지만 실패한 값. 서버에는 도착했을 수 있으므로
   * - 나중에 이 값이 보여도 '다른 기기의 변경'이 아니고
   * - 그 칸은 원래 값으로 되돌려 저장해도 '바뀐 것 없음'이 아니다(서버에는 앞의 값이 들어가 있을 수 있다).
   */
  let tried: { patch: Partial<RowByTable[T]>; version: number }[] = [];
  const storedRow = () => (useData.getState()[table] as RowByTable[T][]).find((r) => r.id === row?.id);
  const latestRow = () => {
    const r = storedRow();
    return r && spread(r);
  };
  const isMine = (k: string, latest: RowByTable[T]) =>
    tried.some(({ patch: p }) => k in p && !(k in changedFields(latest, { [k]: (p as Record<string, unknown>)[k] } as Partial<RowByTable[T]>)));

  function guard(payload: Partial<RowByTable[T]>): EditGuardResult<RowByTable[T]> {
    const b = base;
    if (!b) return { kind: 'save', patch: payload };
    const latest = latestRow();
    // 실패한 뒤로 서버 내용을 다시 읽지 못한 칸: 화면과 같아 보여도 다시 보낸다
    const unsure = tried.filter((t) => t.version === latest?.version);
    const resend = pickKeys(payload, unsure);
    const mine = { ...resend, ...changedFields(b, payload), ...(tried.length && latest ? changedFields(latest, pickKeys(payload, tried)) : {}) };
    if (Object.keys(mine).length === 0) return { kind: 'unchanged' };
    if (!latest || latest.deleted_at) {
      toast('이미 삭제된 항목이라 저장할 수 없어요.', { tone: 'error' });
      return { kind: 'blocked' };
    }
    if (latest.version !== b.version) {
      const theirs = changedFields(b, latest as Partial<RowByTable[T]>);
      // 결과가 같은 값이거나(양쪽이 똑같이 바꿈) 내가 앞서 보낸 값이면 충돌이 아니다
      const still = { ...resend, ...changedFields(latest, mine) };
      if (Object.keys(still).length === 0) return { kind: 'unchanged' };
      const overlap = Object.keys(still).filter((k) => k in theirs && !isMine(k, latest));
      if (overlap.length) {
        const pick: Record<string, unknown> = {};
        for (const k of overlap) pick[k] = (latest as unknown as Record<string, unknown>)[k];
        base = { ...b, ...pick, version: latest.version } as RowByTable[T];
        const labels = Array.from(new Set(overlap.map((k) => FIELD_LABEL[k] ?? k))).join(', ');
        toast(`다른 기기나 창에서 '${labels}'이(가) 먼저 바뀌었어요. 저장을 한 번 더 누르면 지금 입력한 내용으로 바꿔요.`, {
          tone: 'error',
        });
        return { kind: 'blocked' };
      }
    }
    return { kind: 'save', patch: mine };
  }

  async function submit(input: Partial<RowByTable[T]>, update: EditUpdate<RowByTable[T]>): Promise<boolean> {
    const payload = spread(input);
    const g = guard(payload);
    if (g.kind === 'unchanged') return true;
    if (g.kind === 'blocked') return false;
    const editor: EditorSave = { conflict: false };
    if (await send(g.patch, update, editor)) return true;
    if (!editor.conflict) return false;
    await refreshData({ fresh: true });
    if (!alive) return false;
    const again = guard(payload);
    if (again.kind === 'unchanged') return true;
    if (again.kind === 'blocked') return false;
    // 두 번째도 충돌하면(그 사이 또 바뀜) 일반 안내와 새로 읽기로 넘긴다
    return send(again.patch, update);
  }

  async function send(patch: Partial<RowByTable[T]>, update: EditUpdate<RowByTable[T]>, editor: EditorSave = { conflict: false }): Promise<boolean> {
    if (!(await update(gather(patch, storedRow()), editor))) {
      tried.push({ patch, version: latestRow()?.version ?? 0 });
      return false;
    }
    // 저장된 칸만 새 기준으로 올린다. 시트가 계속 열려 있을 때(메모 → 업무 전환 실패) 내 저장을 다른 기기의 변경으로 보지 않게
    if (base) base = { ...base, ...patch };
    tried = [];
    return true;
  }

  /**
   * 이어 쓰기: 그 칸들은 '쓰기 시작했을 때의 값'을 기준으로 삼는다. 그사이 다른 기기가 같은 칸을 바꿨으면
   * 바로 덮어쓰지 않고 평소처럼 먼저 알린다. version 0은 최신 내용과 반드시 견주어 보라는 뜻이다.
   */
  function startFrom(from: Partial<RowByTable[T]>) {
    if (base) base = { ...base, ...spread(from), version: 0 };
  }

  return {
    submit,
    startFrom,
    dispose: () => {
      alive = false;
    },
    revive: () => {
      alive = true;
    },
  };
}

/** 편집기용. 항목 id가 key로 들어가므로(D50) 편집기 하나에 세션 하나 */
export function useEditBase<T extends TableName>(table: T, row: RowByTable[T] | undefined) {
  const session = useRef<ReturnType<typeof createEditSession<T>> | null>(null);
  if (!session.current) session.current = createEditSession(table, row);
  useEffect(() => {
    const s = session.current!;
    s.revive();
    return () => s.dispose();
  }, []);
  return session.current;
}
