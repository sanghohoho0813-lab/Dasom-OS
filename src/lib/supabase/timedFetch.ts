/**
 * 시간 제한이 있는 fetch (7차, D59)
 * 브라우저의 fetch는 응답이 오지 않으면 끝없이 기다린다. 그러면 저장 버튼이 계속 잠기고 동기화도 멈춘다.
 * - 본문까지 다 받은 뒤에 돌려준다(응답이 중간에 끊겨도 시간 제한이 걸리게).
 * - 시간이 지나면 요청을 취소한다. 취소된 요청이 서버에는 도착했을 수 있으므로, 다시 보내도 되는지는 저장소(repo/supabase.ts)가 판단한다.
 */
export const READ_TIMEOUT_MS = 20_000;
export const WRITE_TIMEOUT_MS = 10_000;

/** 본문을 가질 수 없는 응답 상태(Response 생성 규칙) */
const NO_BODY = new Set([101, 204, 205, 304]);

export function createTimedFetch(
  base: typeof fetch = (...args) => fetch(...args),
  limits: { read: number; write: number } = { read: READ_TIMEOUT_MS, write: WRITE_TIMEOUT_MS },
): typeof fetch {
  return async (input, init) => {
    const method = (init?.method ?? (typeof input === 'object' && 'method' in input ? input.method : 'GET')).toUpperCase();
    const ctl = new AbortController();
    const outer = init?.signal;
    const abort = () => ctl.abort();
    if (outer?.aborted) abort();
    else outer?.addEventListener('abort', abort, { once: true });
    const timer = setTimeout(abort, method === 'GET' || method === 'HEAD' ? limits.read : limits.write);
    try {
      const res = await base(input, { ...init, signal: ctl.signal });
      const body = NO_BODY.has(res.status) ? null : await res.arrayBuffer();
      // 540: 무료 서버가 오래 쓰지 않아 쉬는 중(Supabase). '연결 안 됨'으로 다룬다. 그대로 두면 로그인이 풀린 것으로 처리된다
      if (res.status === 540) return new Response(body, { status: 503, headers: res.headers });
      return new Response(body, { status: res.status, statusText: res.statusText, headers: res.headers });
    } finally {
      clearTimeout(timer);
      outer?.removeEventListener('abort', abort);
    }
  };
}
