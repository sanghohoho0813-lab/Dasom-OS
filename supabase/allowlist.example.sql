-- 접근을 허용할 계정 등록 (Supabase SQL Editor에서 실행)
-- 이메일은 소문자로 입력합니다. 실제 이메일이 들어간 파일은 저장소에 커밋하지 마세요.
insert into public.allowed_users (email) values ('you@example.com')
on conflict (email) do nothing;

-- 접근 해제
-- delete from public.allowed_users where email = 'you@example.com';
