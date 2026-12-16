-- DASOM OS GO-LIVE 확인 (읽기 전용 — 아무것도 바꾸지 않는다)
-- 마이그레이션 4개와 허용 계정 등록을 마친 뒤 Supabase SQL Editor에 붙여 넣고 실행한다.
-- 모든 줄의 ok가 true면 앱을 연결해도 된다. false인 줄은 detail을 보고 docs/SETUP.md §2를 다시 확인한다.

with expected(t) as (
  values ('allowed_users'), ('profiles'), ('businesses'), ('milestones'), ('contacts'), ('links'), ('notes'), ('tasks'), ('events')
),
tbl as (
  select e.t, c.oid is not null as present, coalesce(c.relrowsecurity, false) as rls
  from expected e
  left join pg_class c on c.relname = e.t and c.relnamespace = 'public'::regnamespace and c.relkind = 'r'
)
select '1. 테이블 9개' as check, bool_and(present) as ok,
       coalesce(string_agg(t, ', ') filter (where not present), '모두 있음') as detail
from tbl
union all
select '2. 모든 테이블 RLS 켜짐', bool_and(rls),
       coalesce(string_agg(t, ', ') filter (where not rls), '모두 켜짐')
from tbl
union all
select '3. 정책 수(업무 테이블 7개 × 4 + 프로필 3)', count(*) >= 31, count(*)::text || '개'
from pg_policies where schemaname = 'public'
union all
select '4. 로그인하지 않은 접근(anon) 차단', not exists (
         select 1 from information_schema.role_table_grants
         where grantee = 'anon' and table_schema = 'public'),
       '익명 권한이 남은 표가 없어야 함'
union all
select '5. 허용 계정 1개 이상', count(*) > 0, count(*)::text || '개 (이메일은 표시하지 않음)'
from public.allowed_users
union all
select '6. 허용 계정과 같은 이메일의 사용자, 이메일 인증 완료',
       exists (
         select 1 from auth.users u join public.allowed_users a on lower(a.email) = lower(u.email)
         where u.email_confirmed_at is not null),
       'Authentication > Users 에서 Auto Confirm으로 만들었는지 확인'
union all
select '7. 예시 데이터 없음(첫 로그인 전)', (select count(*) from public.tasks) + (select count(*) from public.events) + (select count(*) from public.notes) = 0,
       '첫 로그인 전에는 0이어야 함. 사용을 시작한 뒤에는 false가 정상';
