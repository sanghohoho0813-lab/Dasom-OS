/**
 * 저장하려는 내용과 이미 저장된 내용을 견준다(7차, D59).
 * DEMO와 LIVE가 같은 규칙을 쓴다: 이미 있는 번호는 '내가 보낸 그대로'일 때만 고치고, 아니면 덮어쓰지 않는다.
 */
import { SERVER_FIELDS, TakenError } from './types';
import type { Id, RowByTable, TableName } from '../types';

export type Body = Record<string, unknown>;

/** 서버가 정하는 칸을 뺀, 실제로 보내는 내용 */
export function strip(row: object): Body {
  const out = { ...row } as Body;
  for (const f of SERVER_FIELDS) delete out[f];
  return out;
}

const ISO_TIME = /^\d{4}-\d{2}-\d{2}T/;
/** 서버를 거치면 시각 표기('Z' ↔ '+00:00')와 JSON 키 순서가 달라질 수 있어 뜻으로 비교한다 */
export function sameValue(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (a == null || b == null) return a == null && b == null;
  if (typeof a === 'string' && typeof b === 'string') return ISO_TIME.test(a) && ISO_TIME.test(b) && Date.parse(a) === Date.parse(b);
  if (typeof a === 'object' && typeof b === 'object') {
    const x = a as Body;
    const y = b as Body;
    const keys = new Set([...Object.keys(x), ...Object.keys(y)]);
    return [...keys].every((k) => sameValue(x[k], y[k]));
  }
  return false;
}

/** 앱이 '지금 시각'을 적는 칸. 다시 누를 때마다 값이 달라지므로, 둘 다 적혀 있으면 같은 것으로 본다 */
const CLOCK_FIELDS = new Set(['completed_at', 'deleted_at', 'waiting_since']);

/** want 중에서 이미 저장된 값(have)과 다른 칸만 */
export function differing(want: Body, have: object): Body {
  const h = have as Body;
  return Object.fromEntries(Object.entries(want).filter(([k, v]) => !(sameValue(v, h[k]) || (CLOCK_FIELDS.has(k) && !!v && !!h[k]))));
}

const isEmpty = (o: object) => Object.keys(o).length === 0;

/** 이 화면이 보낸 새 항목들. 이미 있는 항목이 '내가 보낸 그대로'인지(다른 창·기기가 손대지 않았는지) 알아낸다 */
export function createSentLog() {
  const log = new Map<Id, Body[]>();
  return {
    has: (id: Id) => log.has(id),
    add: (id: Id, body: Body) => void log.set(id, [...(log.get(id) ?? []), body]),
    /**
     * 같은 번호가 이미 있을 때 할 일. 돌려준 칸만 고치면 된다(비어 있으면 이미 저장된 것).
     * 내가 보낸 그대로가 아니면 TakenError — 다른 창·기기가 만들었거나 그 뒤에 고친 것이라 덮어쓰지 않는다.
     */
    settle<T extends TableName>(body: Body, have: RowByTable[T], mine: boolean): Body {
      const diff = differing(body, have);
      if (isEmpty(diff)) return diff;
      if ((log.get(have.id) ?? []).some((b) => isEmpty(differing(b, have)))) return diff;
      throw new TakenError(have, mine);
    },
  };
}
