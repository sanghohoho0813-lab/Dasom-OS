-- DASOM OS 접근 권한 (RLS) — 기본 거부, 본인 행 + 허용 계정만 허용
-- 재실행 안전: 정책을 지우고 다시 만든다.

-- 익명 사용자는 어떤 테이블에도 접근할 수 없다
revoke all on all tables in schema public from anon;
revoke all on function public.is_allowed() from public, anon;
grant execute on function public.is_allowed() to authenticated;

-- 허용 계정 테이블은 클라이언트에서 완전히 차단 (정책 없음 = 전부 거부)
alter table public.allowed_users enable row level security;
revoke all on public.allowed_users from authenticated;

-- 프로필
alter table public.profiles enable row level security;
grant select, insert, update on public.profiles to authenticated;
drop policy if exists profiles_select on public.profiles;
drop policy if exists profiles_insert on public.profiles;
drop policy if exists profiles_update on public.profiles;
create policy profiles_select on public.profiles for select to authenticated
  using (user_id = auth.uid() and public.is_allowed());
create policy profiles_insert on public.profiles for insert to authenticated
  with check (user_id = auth.uid() and public.is_allowed());
create policy profiles_update on public.profiles for update to authenticated
  using (user_id = auth.uid() and public.is_allowed())
  with check (user_id = auth.uid() and public.is_allowed());

do $$
declare
  t text;
  biz_check text;
  ref_check text;
begin
  foreach t in array array['businesses', 'milestones', 'contacts', 'links', 'tasks', 'events', 'notes'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);

    -- 하위 항목은 '본인 사업체'에만 연결 가능 (다른 계정의 사업체 id 참조 차단)
    if t in ('milestones', 'contacts', 'links') then
      biz_check := ' and exists (select 1 from public.businesses b where b.id = business_id and b.owner_id = auth.uid())';
    elsif t in ('tasks', 'events', 'notes') then
      biz_check := ' and (business_id is null or exists (select 1 from public.businesses b where b.id = business_id and b.owner_id = auth.uid()))';
    else
      biz_check := '';
    end if;

    -- 다른 계정의 업무·메모를 참조하지 못하게 (원본 메모, 다음 반복 회차, 전환된 업무)
    if t = 'tasks' then
      ref_check := ' and (source_note_id is null or exists (select 1 from public.notes n where n.id = source_note_id and n.owner_id = auth.uid()))'
                || ' and (spawned_task_id is null or exists (select 1 from public.tasks x where x.id = spawned_task_id and x.owner_id = auth.uid()))';
    elsif t = 'notes' then
      ref_check := ' and (converted_task_id is null or exists (select 1 from public.tasks x where x.id = converted_task_id and x.owner_id = auth.uid()))';
    else
      ref_check := '';
    end if;
    biz_check := biz_check || ref_check;

    execute format('drop policy if exists %I on public.%I', t || '_select', t);
    execute format('drop policy if exists %I on public.%I', t || '_insert', t);
    execute format('drop policy if exists %I on public.%I', t || '_update', t);
    execute format('drop policy if exists %I on public.%I', t || '_delete', t);

    execute format(
      'create policy %I on public.%I for select to authenticated using (owner_id = auth.uid() and public.is_allowed())',
      t || '_select', t);
    execute format(
      'create policy %I on public.%I for insert to authenticated with check (owner_id = auth.uid() and public.is_allowed()%s)',
      t || '_insert', t, biz_check);
    execute format(
      'create policy %I on public.%I for update to authenticated using (owner_id = auth.uid() and public.is_allowed()) with check (owner_id = auth.uid() and public.is_allowed()%s)',
      t || '_update', t, biz_check);
    execute format(
      'create policy %I on public.%I for delete to authenticated using (owner_id = auth.uid() and public.is_allowed())',
      t || '_delete', t);
  end loop;
end $$;
