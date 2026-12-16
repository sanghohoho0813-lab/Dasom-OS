import { execFileSync } from 'node:child_process';
import { LIVE } from './env';

/**
 * 시험 계정의 기록을 비운다(사업체 0곳 → 첫 사용 화면부터 시작).
 * 안전장치: DB 주소가 이 컴퓨터(127.0.0.1/localhost)이고 계정이 .test 주소일 때만 실행한다.
 */
export default function globalSetup() {
  const url = new URL(LIVE.dbUrl);
  if (!['127.0.0.1', 'localhost'].includes(url.hostname)) throw new Error(`LIVE E2E는 로컬 DB에서만 실행합니다: ${url.hostname}`);
  if (!LIVE.email.endsWith('.test')) throw new Error('LIVE E2E 계정은 .test 주소여야 합니다');
  const sql = `
    do $$
    declare uid uuid := (select id from auth.users where email = '${LIVE.email.replace(/'/g, "''")}');
    begin
      if uid is null then raise exception 'LIVE 시험 계정이 없습니다'; end if;
      delete from public.tasks where owner_id = uid;
      delete from public.events where owner_id = uid;
      delete from public.notes where owner_id = uid;
      delete from public.milestones where owner_id = uid;
      delete from public.links where owner_id = uid;
      delete from public.contacts where owner_id = uid;
      delete from public.businesses where owner_id = uid;
      delete from public.profiles where user_id = uid;
    end $$;`;
  execFileSync('psql', [LIVE.dbUrl, '-v', 'ON_ERROR_STOP=1', '-q', '-c', sql], { stdio: 'inherit' });
}
