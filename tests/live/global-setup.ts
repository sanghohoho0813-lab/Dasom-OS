import { execFileSync } from 'node:child_process';
import { LIVE } from './env';

const LOCAL = ['127.0.0.1', 'localhost'];

/** 주소가 이 컴퓨터를 가리키는지. 접속 대상을 바꿀 수 있는 추가 조건(?host= 등)이 붙은 주소는 거절 */
function assertLocal(label: string, raw: string) {
  const url = new URL(raw);
  if (!LOCAL.includes(url.hostname)) throw new Error(`LIVE E2E는 이 컴퓨터에서만 실행합니다(${label}: ${url.hostname})`);
  if (url.search) throw new Error(`LIVE E2E ${label} 주소에 추가 조건(?...)을 붙일 수 없습니다`);
}

/**
 * 시험 계정의 기록을 비운다(사업체 0곳 → 첫 사용 화면부터 시작).
 * 안전장치
 * - DB·Supabase·앱 주소가 모두 이 컴퓨터(127.0.0.1/localhost)이고 추가 조건이 없을 때만 실행한다.
 * - 시험 계정이 .test 주소일 때만 실행한다.
 * - DB 안의 모든 계정이 .test 주소일 때만 지운다(주소를 잘못 연결해도 실제 계정이 있는 DB는 건드리지 않음).
 */
export default function globalSetup() {
  assertLocal('DB', LIVE.dbUrl);
  assertLocal('Supabase', LIVE.apiUrl);
  assertLocal('앱', process.env.LIVE_URL ?? 'http://localhost:3300');
  if (!LIVE.email.endsWith('.test')) throw new Error('LIVE E2E 계정은 .test 주소여야 합니다');
  const sql = `
    do $$
    declare uid uuid := (select id from auth.users where email = '${LIVE.email.replace(/'/g, "''")}');
    begin
      if exists (select 1 from auth.users where email is null or email not like '%.test') then
        raise exception 'LIVE E2E: .test가 아닌 계정이 있는 DB라 지우지 않습니다';
      end if;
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
