/**
 * 홈 인사말 — 희망적인 짧은 문장 중 하나를 고른다(6차, D58).
 * - 새로 고침(페이지를 새로 열 때)마다 바뀌고, 바로 앞에 본 문장은 다시 고르지 않는다.
 * - 메뉴를 오가는 동안에는 같은 문장을 유지한다(화면이 깜빡이듯 바뀌지 않게).
 * - 시간대와 상관없는 문장만 둔다(밤에 '좋은 아침'이 나오지 않게). 사실을 지어내는 문장(예: '업무가 줄었어요')은 넣지 않는다.
 * - 이름이 있으면 '○○님, ' 뒤에 붙고, 없으면 문장만 보인다. 두 경우 모두 자연스러워야 한다.
 */
import { useSyncExternalStore } from 'react';

export const GREETINGS = [
  '오늘도 차근차근 해봐요',
  '오늘도 화이팅입니다',
  '좋은 하루 되세요',
  '한 걸음씩이면 충분해요',
  '오늘 하루도 응원할게요',
  '작은 일부터 하나씩 해봐요',
  '오늘도 잘 해내실 거예요',
  '천천히, 꾸준히 가요',
  '지금처럼만 하면 충분해요',
  '오늘도 기분 좋은 하루 보내세요',
  '하나씩 끝내면 금방이에요',
  '오늘도 힘내세요',
] as const;

const KEY = 'dasom:greeting:last';

/** 직전 번호(last)와 다른 번호를 고른다. last가 없거나 잘못된 값이면 아무거나 */
export function pickGreeting(last: number | null, rand: () => number = Math.random): number {
  const n = GREETINGS.length;
  const r = Math.min(Math.max(rand(), 0), 0.999999);
  if (last === null || !Number.isInteger(last) || last < 0 || last >= n) return Math.floor(r * n);
  const k = Math.floor(r * (n - 1));
  return k >= last ? k + 1 : k;
}

/** 이 페이지를 연 동안 고른 번호(메뉴 이동으로는 바뀌지 않고, 새로 고침하면 다시 고름) */
let current: number | null = null;

function snapshot(): number {
  if (current !== null) return current;
  let last: number | null = null;
  try {
    const v = window.localStorage.getItem(KEY);
    last = v === null ? null : Number(v);
  } catch {
    /* 저장소를 못 쓰면 그냥 무작위 */
  }
  current = pickGreeting(last);
  try {
    window.localStorage.setItem(KEY, String(current));
  } catch {
    /* noop */
  }
  return current;
}

const subscribe = () => () => undefined;

/** 화면에 보일 인사말. 서버에서 그린 첫 화면(하이드레이션)에서는 null → 바로 브라우저에서 고른 문장으로 바뀐다 */
export function useGreeting(): string | null {
  const i = useSyncExternalStore(subscribe, snapshot, () => null);
  return i === null ? null : GREETINGS[i];
}
