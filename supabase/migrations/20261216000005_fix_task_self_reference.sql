-- DASOM OS — 업무 정책의 '다음 반복 회차' 참조 오류 수정 (5차, D57)
--
-- 문제: 20261210000003_rls.sql의 업무 정책 안에서
--   exists (select 1 from public.tasks x where x.id = spawned_task_id ...)
-- 의 spawned_task_id가 안쪽 표(x)의 칸으로 해석되었다(업무 표가 자기 자신을 가리키는 칸이라 이름이 겹침).
-- 그래서 본인 업무끼리의 연결도 거절되어, LIVE에서 반복 업무를 완료하면(다음 회차를 연결) 저장이 실패했다.
-- 고침: 저장하려는 행의 칸임을 표 이름으로 밝힌다(tasks.spawned_task_id).
-- 다른 계정 업무를 가리키는 연결은 여전히 막는다(tests/db/rls_test.sql B 구역).
-- 여러 번 실행해도 결과가 같다(정책을 지우고 다시 만듦).

do $$
declare
  chk text := 'owner_id = auth.uid() and public.is_allowed()'
    || ' and (business_id is null or exists (select 1 from public.businesses b where b.id = tasks.business_id and b.owner_id = auth.uid()))'
    || ' and (source_note_id is null or exists (select 1 from public.notes n where n.id = tasks.source_note_id and n.owner_id = auth.uid()))'
    || ' and (spawned_task_id is null or exists (select 1 from public.tasks x where x.id = tasks.spawned_task_id and x.owner_id = auth.uid()))';
begin
  execute 'drop policy if exists tasks_insert on public.tasks';
  execute 'drop policy if exists tasks_update on public.tasks';
  execute format('create policy tasks_insert on public.tasks for insert to authenticated with check (%s)', chk);
  execute format(
    'create policy tasks_update on public.tasks for update to authenticated using (owner_id = auth.uid() and public.is_allowed()) with check (%s)',
    chk);
end $$;
