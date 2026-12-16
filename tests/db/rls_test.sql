-- DASOM OS RLS / 트리거 검증 (tests/db/auth_stub.sql + migrations 적용 후 실행)
\set ON_ERROR_STOP 1

-- 사용자 A(허용), B(허용, 다른 계정), C(인증되었지만 미허용), D(허용 이메일이지만 이메일 미인증)
insert into auth.users values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'dasom@example.com', now()),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'other@example.com', now()),
  ('cccccccc-cccc-4ccc-8ccc-cccccccccccc', 'intruder@example.com', now()),
  ('dddddddd-dddd-4ddd-8ddd-dddddddddddd', 'pending@example.com', null);
insert into public.allowed_users (email) values ('dasom@example.com'), ('other@example.com'), ('pending@example.com');

-- ───────── A: 정상 CRUD, 소유자/버전 위조 차단 ─────────
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', true),
       set_config('request.jwt.claims', '{"sub":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","email":"dasom@example.com"}', true);

insert into public.profiles (display_name) values ('다솜');
insert into public.businesses (id, name, owner_id, version, created_at)
  values ('11111111-1111-4111-8111-111111111111', '테스트 사업체', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 99, '2000-01-01');
insert into public.milestones (business_id, title) values ('11111111-1111-4111-8111-111111111111', '법인 등기');
insert into public.tasks (id, title, business_id) values ('22222222-2222-4222-8222-222222222222', '업무 A', '11111111-1111-4111-8111-111111111111');
insert into public.tasks (title, scope) values ('개인 업무', 'personal');
insert into public.events (title, date) values ('일정', '2026-12-10');
insert into public.notes (id, body) values ('33333333-3333-4333-8333-333333333333', '메모');

do $$
declare n int;
begin
  assert (select owner_id from public.businesses where id = '11111111-1111-4111-8111-111111111111') = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'owner_id must be forced to auth.uid()';
  assert (select version from public.businesses where id = '11111111-1111-4111-8111-111111111111') = 1, 'version must start at 1';
  assert (select created_at from public.businesses where id = '11111111-1111-4111-8111-111111111111') > '2020-01-01', 'created_at must be server time';
  assert (select count(*) from public.tasks) = 2, 'A sees own 2 tasks';

  -- 버전 기반 수정
  update public.tasks set title = '업무 A 수정', version = 500 where id = '22222222-2222-4222-8222-222222222222' and version = 1;
  get diagnostics n = row_count;
  assert n = 1, 'update with correct version succeeds';
  assert (select version from public.tasks where id = '22222222-2222-4222-8222-222222222222') = 2, 'version auto-increments (client value ignored)';

  -- 오래된 버전으로 수정 → 0건 (동시 수정 감지)
  update public.tasks set title = '덮어쓰기' where id = '22222222-2222-4222-8222-222222222222' and version = 1;
  get diagnostics n = row_count;
  assert n = 0, 'stale version update must affect 0 rows';

  -- 본인 항목끼리의 연결은 허용(반복 업무 완료 = 다음 회차 연결, 메모→업무 전환) — 5차에서 찾은 정책 오류의 회귀 검사
  insert into public.tasks (id, title) values ('44444444-4444-4444-8444-444444444444', '다음 회차');
  update public.tasks set spawned_task_id = '44444444-4444-4444-8444-444444444444' where id = '22222222-2222-4222-8222-222222222222';
  get diagnostics n = row_count;
  assert n = 1, 'own spawned_task_id link must be allowed';
  insert into public.tasks (title, source_note_id, spawned_task_id)
    values ('메모에서 만든 업무', '33333333-3333-4333-8333-333333333333', '44444444-4444-4444-8444-444444444444');
  update public.notes set converted_task_id = '44444444-4444-4444-8444-444444444444' where id = '33333333-3333-4333-8333-333333333333';
  get diagnostics n = row_count;
  assert n = 1, 'own converted_task_id link must be allowed';

  -- 소유자 변경 시도 무시
  update public.tasks set owner_id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb' where id = '22222222-2222-4222-8222-222222222222';
  assert (select owner_id from public.tasks where id = '22222222-2222-4222-8222-222222222222') = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'owner_id immutable';

  -- 완료 상태 일관성
  begin
    insert into public.tasks (title, status) values ('완료 시각 없음', 'done');
    raise exception 'done without completed_at must fail';
  exception when check_violation then null;
  end;

  -- 위험한 링크 차단
  begin
    insert into public.links (business_id, title, url) values ('11111111-1111-4111-8111-111111111111', 'x', 'javascript:alert(1)');
    raise exception 'javascript url must fail';
  exception when check_violation then null;
  end;

  -- 허용 계정 목록은 읽을 수 없음
  begin
    perform count(*) from public.allowed_users;
    raise exception 'allowed_users must not be readable';
  exception when insufficient_privilege then null;
  end;
end $$;
commit;

-- ───────── B: 다른 계정 데이터 격리 ─────────
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', true),
       set_config('request.jwt.claims', '{"sub":"bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb","email":"other@example.com"}', true);
do $$
declare n int;
begin
  assert (select count(*) from public.tasks) = 0, 'B must not see A tasks';
  assert (select count(*) from public.businesses) = 0, 'B must not see A businesses';
  assert (select count(*) from public.profiles) = 0, 'B must not see A profile';

  update public.tasks set title = '침입' where id = '22222222-2222-4222-8222-222222222222';
  get diagnostics n = row_count;
  assert n = 0, 'B cannot update A task';

  delete from public.tasks where id = '22222222-2222-4222-8222-222222222222';
  get diagnostics n = row_count;
  assert n = 0, 'B cannot delete A task';

  -- A의 사업체 id로 업무/진행단계 연결 시도 → 차단
  begin
    insert into public.tasks (title, business_id) values ('침입 업무', '11111111-1111-4111-8111-111111111111');
    raise exception 'B must not attach task to A business';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.milestones (business_id, title) values ('11111111-1111-4111-8111-111111111111', '침입 단계');
    raise exception 'B must not attach milestone to A business';
  exception when insufficient_privilege then null;
  end;
  -- A의 메모·업무 id를 참조하는 업무/메모 → 차단
  begin
    insert into public.tasks (title, source_note_id) values ('침입 참조', '33333333-3333-4333-8333-333333333333');
    raise exception 'B must not reference A note';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.tasks (title, spawned_task_id) values ('침입 참조2', '22222222-2222-4222-8222-222222222222');
    raise exception 'B must not reference A task';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.notes (body, converted_task_id) values ('침입 메모', '22222222-2222-4222-8222-222222222222');
    raise exception 'B must not reference A task from note';
  exception when insufficient_privilege then null;
  end;
  -- 주소에 아이디·비밀번호 포함 → 차단
  begin
    insert into public.businesses (name, external_ax_url) values ('B 사업체', 'https://admin:pw@ax.example.com');
    raise exception 'credential url must fail';
  exception when check_violation then null;
  end;
end $$;
commit;

-- ───────── C: 인증되었지만 허용 목록에 없는 계정 ─────────
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', true),
       set_config('request.jwt.claims', '{"sub":"cccccccc-cccc-4ccc-8ccc-cccccccccccc","email":"intruder@example.com"}', true);
do $$
begin
  assert (select count(*) from public.tasks) = 0, 'C sees nothing';
  begin
    insert into public.businesses (name) values ('미허용 사업체');
    raise exception 'non-allowlisted user must not insert';
  exception when insufficient_privilege then null;
  end;
end $$;
commit;

-- ───────── C': 토큰의 이메일만 허용 계정으로 위조 → 차단 (auth.users 기준) ─────────
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', true),
       set_config('request.jwt.claims', '{"sub":"cccccccc-cccc-4ccc-8ccc-cccccccccccc","email":"dasom@example.com"}', true);
do $$
begin
  assert (select count(*) from public.tasks) = 0, 'forged email claim sees nothing';
  begin
    insert into public.notes (body) values ('위조');
    raise exception 'forged email claim must not insert';
  exception when insufficient_privilege then null;
  end;
end $$;
commit;

-- ───────── D: 허용 이메일이지만 이메일 인증 전 → 차단 ─────────
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'dddddddd-dddd-4ddd-8ddd-dddddddddddd', true),
       set_config('request.jwt.claims', '{"sub":"dddddddd-dddd-4ddd-8ddd-dddddddddddd","email":"pending@example.com"}', true);
do $$
begin
  begin
    insert into public.notes (body) values ('미인증');
    raise exception 'unconfirmed email must not insert';
  exception when insufficient_privilege then null;
  end;
end $$;
commit;

-- ───────── 익명: 전부 거부 ─────────
begin;
set local role anon;
do $$
begin
  begin
    perform count(*) from public.tasks;
    raise exception 'anon must not read tasks';
  exception when insufficient_privilege then null;
  end;
end $$;
commit;

-- ───────── A: 사업체 영구 삭제 시 업무는 남고 분류만 해제 ─────────
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', true),
       set_config('request.jwt.claims', '{"sub":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","email":"dasom@example.com"}', true);
delete from public.businesses where id = '11111111-1111-4111-8111-111111111111';
do $$
begin
  assert (select business_id from public.tasks where id = '22222222-2222-4222-8222-222222222222') is null, 'task kept, business unlinked';
  assert (select count(*) from public.milestones) = 0, 'milestones cascade-deleted';
end $$;
commit;

select 'ALL RLS ASSERTIONS PASSED' as result;
