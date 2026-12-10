-- DASOM OS 보강 (Red Team 검토 반영)
-- 재실행 안전: 제약을 지우고 다시 만든다.

-- 1) 메모 → 전환된 업무 참조에 외래키 추가 (없는 업무 id 저장 방지)
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'notes_converted_task_fk') then
    alter table public.notes
      add constraint notes_converted_task_fk foreign key (converted_task_id)
      references public.tasks(id) on delete set null;
  end if;
end $$;

-- 2) 주소에 아이디·비밀번호(https://user:pass@...)를 넣어 저장하지 못하게 (민감정보 저장 금지)
alter table public.businesses drop constraint if exists businesses_ax_url_no_credentials;
alter table public.businesses add constraint businesses_ax_url_no_credentials
  check (external_ax_url is null or external_ax_url !~ '^[a-zA-Z][a-zA-Z0-9+.-]*://[^/?#]*@');

alter table public.links drop constraint if exists links_url_no_credentials;
alter table public.links add constraint links_url_no_credentials
  check (url !~ '^[a-zA-Z][a-zA-Z0-9+.-]*://[^/?#]*@');
