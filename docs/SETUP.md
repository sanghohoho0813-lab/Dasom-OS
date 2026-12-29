# SETUP & GO-LIVE — DASOM OS

> 실제 운영 배포와 외부 서비스 생성은 **대표님 승인 후** 진행한다.
> 아래 2–5번은 사람이 직접 진행한다(실제 Supabase·Vercel 설정은 아직 미실행).
> 같은 절차를 이 저장소의 마이그레이션 그대로 **로컬 Supabase(실제 GoTrue·PostgREST·RLS)** 에서 끝까지 확인했다(5차, §7-2).

**한눈에 보는 순서 (약 20분)**

1. Supabase 프로젝트 만들기 → 회원가입 끄기 → 실장님 계정 만들기(§2-1~3)
2. SQL 5개 실행 → 허용 계정 1줄 → 확인 SQL 실행(§2-4~6)
3. Vercel 환경변수 6개 입력 → Redeploy(§3, §4)
4. 휴대폰으로 로그인 → 첫 화면에서 사업체 이름 확인 후 `5곳 등록`(§5)

## 1. 로컬 실행 (DEMO)

```bash
npm install
npm run dev
```

1. 브라우저에서 http://localhost:3000 을 연다.
2. Supabase 환경변수가 없으면 로그인 화면 없이 DEMO(기본 체험) 홈이 바로 열린다(D36).
   - 배포 주소도 같다: Supabase를 연결하기 전에는 주소를 열면 바로 DEMO로 들어가고, 기록은 그 브라우저에만 저장된다.
   - Supabase를 연결해 다시 배포하면 로그인 화면이 나오고, 허용 계정으로 로그인하면 실제 운영 데이터(LIVE)를 쓴다.

## 2. Supabase 준비 (LIVE)

1. Supabase에서 새 프로젝트를 만든다.
   - 지역은 Northeast Asia(Seoul)를 권장한다.
   - 무료 플랜으로 시작할 수 있다. 유료 전환은 별도 승인을 받는다.
2. **회원가입을 막는다**: Authentication > Sign In / Providers에서 `Allow new users to sign up`을 끈다(대시보드 버전에 따라 메뉴 이름이 `Providers`일 수 있다).
   - 끄지 않아도 앱과 DB는 허용 목록으로 막는다. 이 설정은 한 겹 더 막는 것이다.
3. 사용자를 만든다: Authentication > Users > `Add user`.
   - 실장님 이메일과 비밀번호를 입력하고 `Auto Confirm`을 켠다.
   - DB는 **이메일 인증이 끝난 계정만** 허용한다(`is_allowed`). 인증 전 계정은 로그인해도 데이터에 접근할 수 없다.
4. SQL Editor에서 마이그레이션을 **순서대로** 실행한다(각 파일 전체를 붙여 넣고 Run).
   1. `supabase/migrations/20261210000001_base_schema.sql`
   2. `supabase/migrations/20261210000002_indexes.sql`
   3. `supabase/migrations/20261210000003_rls.sql`
   4. `supabase/migrations/20261210000004_hardening.sql`
   5. `supabase/migrations/20261216000005_fix_task_self_reference.sql` — 반복 업무 완료가 서버에서 거절되던 정책 오류 수정(5차, D57).
      **1–4번을 이미 적용한 서버라면 이 파일 하나만 더 실행**하면 된다(여러 번 실행해도 같음).
   - Supabase CLI를 쓰면 `supabase link` 후 `supabase db push`로 같은 5개가 적용된다.
5. 허용 계정을 등록한다.
   - `supabase/allowlist.example.sql`을 참고해 이메일을 소문자로 넣는다(SQL Editor에서 이메일만 바꿔 실행).
   - 이메일이 들어간 SQL 파일은 저장소에 커밋하지 않는다.
6. **확인 SQL**: `supabase/verify_golive.sql`을 SQL Editor에서 실행한다(읽기 전용).
   - 모든 줄이 `true`면 된다. 테이블·RLS·정책 31개·정책마다 로그인/본인 확인/허용 목록·반복 업무 정책 수정(5번)·익명 차단·허용 계정·이메일 인증·예시 데이터 0건을 본다.
   - `3-2`가 false면 5번 마이그레이션을 적용하지 않은 것이다. `3`·`3-1`이 false면 detail에 나온 정책을 확인한다(직접 추가한 정책이 있으면 31개를 넘는다).
   - `6`이 false면 3번에서 `Auto Confirm`을 켜지 않았거나 허용 계정 이메일과 철자가 다르다.
7. `Project URL`과 **`Publishable key`**(`sb_publishable_`로 시작)를 확인한다: 프로젝트 화면 위쪽 `Connect`, 또는 Settings > API Keys.
   - 예전 형식인 `anon` 키(`eyJ`로 시작)도 지금은 되지만, Supabase가 **2027년 초 폐지를 예고**했다(날짜는 안내마다 달라 확정하지 못함). 처음부터 `Publishable key`를 넣는다.
   - 두 형식 모두 이 앱에서 시험했다(로컬 Supabase, 새 형식으로 LIVE E2E 20건 통과).
   - `Secret key`(`sb_secret_`)와 `service_role` 키는 앱에 넣지 않는다.
8. (권장) Authentication > URL Configuration의 `Site URL`을 배포 주소로 바꾼다. 비밀번호 로그인만 쓰므로 필수는 아니다.

## 3. 환경변수

배포 환경변수(Vercel > Project > Settings > Environment Variables, Production)에 넣는다.
`.env.local` 파일은 만들지 않는다(로컬 E2E 서버가 읽어 버려 시험 결과가 달라짐, CLAUDE.md §2-3).

| 이름 | 값 | 비고 |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | `https://xxxx.supabase.co` | §2-7 |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | `Publishable key`(`sb_publishable_…`) | 변수 이름은 그대로 쓴다. `Secret key`·`service_role` 금지 |
| `ALLOWED_EMAILS` | 실장님 이메일(쉼표로 여러 개) | 비어 있으면 모두 차단 |
| `NEXT_PUBLIC_ENABLE_DEMO` | `false` | 운영 주소에서 DEMO 버튼 숨김 |
| `DASOM_PRESET_BUSINESSES` | §3-1 | 실제 이름·AX 주소(비공개) |
| `DASOM_PRESET_DEMO` | 비움 | DEMO에 실제 이름을 숨김(기본) |

- `ALLOWED_EMAILS`가 비어 있으면 모든 로그인을 차단한다.
- DB의 `allowed_users`와 함께 이중으로 막는 구조다. 두 곳의 이메일이 같아야 한다.
- `NEXT_PUBLIC_*` 값은 빌드할 때 들어가므로 바꾼 뒤 반드시 Redeploy한다.

### 3-1. 초기 사업체 5곳 (비공개 설정, D25)

실제 사업체 이름과 AX 주소는 **코드에 넣지 않고** 배포 환경변수에만 넣는다(저장소가 공개 상태이기 때문).

```
DASOM_PRESET_BUSINESSES=[{"name":"기존 사업체 이름","ax_url":"https://...vercel.app"},{"name":"두 번째 이름"},{"name":"세 번째 이름"},{"name":"AX 신설법인"},{"name":"화장품 신설법인"}]
DASOM_PRESET_DEMO=        # 비워 두면 DEMO 화면에는 실제 이름을 숨김(기본). 실장님만 쓰는 DEMO에서 보려면 true
```

- 한 줄 JSON 배열, 순서 = 슬롯 1~5(슬롯 1–3 기존 사업체, 4–5 신설법인).
- 받는 칸: `name`(필수), `short_name`, `kind`(`existing`/`new_corp`), `status`(`operating`/`preparing`), `icon`, `color`, `ax_url`.
  - 대표자·사업자등록번호·설립일 같은 칸은 넣어도 무시한다. 그런 정보는 서류로 확인한 뒤 앱의 `기본 정보`에 직접 입력한다.
  - `ax_url`은 http/https만 받는다.
- 값이 없거나 JSON이 잘못되면 `운영 사업체 A/B/C`, `AX 신설법인`, `화장품 신설법인`을 쓴다.
- 이 값은 앱이 시작될 때 `/api/preset`에서 한 번 받는다(화면 자체는 정적이라 화면 전환이 빠름, D37). 응답은 캐시하지 않는다. DEMO는 로그인 없이 열리므로 **기본적으로 DEMO에는 실제 이름을 보여 주지 않는다**(`운영 사업체 A/B/C` 등). DEMO에서도 실제 이름을 보려면 `DASOM_PRESET_DEMO=true` — 이때는 DEMO 주소를 여는 누구나 이름을 볼 수 있다. 운영에서 DEMO 자체를 숨기려면 `NEXT_PUBLIC_ENABLE_DEMO=false`.
- LIVE(허용 계정 로그인)에서는 항상 실제 이름을 쓴다. `/api/preset`은 로그인·허용 계정을 한 번 더 확인하고, 아니면 401을 돌려준다.
- `.env.local`에 넣으면 로컬 E2E 서버도 이 값을 읽는다. 로컬 확인은 명령 앞에 한 번만 붙여 실행한다:
  `DASOM_PRESET_DEMO=true DASOM_PRESET_BUSINESSES='[...]' npx next start -p 3200`
- LIVE 첫 로그인 화면에서 이 5곳을 한 번에 등록한다(이름 수정·선택 해제 가능, 같은 이름은 건너뜀). 예시 업무는 LIVE에 들어가지 않는다.
  - **LIVE에서 프리셋이 쓰이는 때는 이 첫 등록 한 번뿐이다.** 등록한 뒤에는 서버 값을 바꿔도 저장된 이름·AX 주소를 바꾸지 않는다(이름 확정 유지).
  - 그래서 이 값은 **첫 로그인 전에** 넣고 Redeploy한다. 첫 화면 입력칸에 `운영 사업체 A`가 보이면 값이 빠진 것이다 — 그 자리에서 이름을 직접 고쳐 등록하거나, 등록하지 말고 값을 넣어 다시 배포한다.
  - 신설법인 2곳은 `AX 신설법인`·`화장품 신설법인` 그대로 등록하면 이름 아래 `법인명 미정`이 보인다. 법인명이 정해지면 사업체 수정에서 바꾼다.
- 자리를 비워 두려면 그 칸에 `null`을 넣는다(기본 표시명·약칭 그대로). 예: `[{"name":"첫째 이름","ax_url":"https://..."},{"name":"둘째 이름"},{"name":"셋째 이름"},null,null]`
- 이름이 바뀌지 않는 경우(4차, D41)
  - 사용자가 앱에서 이미 바꾼 이름은 서버 값으로 덮지 않는다. 화면에 원하는 이름이 안 보이면 그 브라우저에서 이름을 직접 바꾸거나, 체험 초기화 후 다시 연다(초기화는 되돌리기 가능).
  - AX 주소는 비어 있는 사업체에만 한 번 채운다. 사용자가 지운 주소는 다시 넣지 않는다. 서버 값의 주소를 바꾸면 비어 있는 경우에 한 번 더 채운다.
- 값을 바꾼 뒤에는 Vercel에서 **다시 배포(Redeploy)** 해야 서버가 새 값을 읽는다. 설정 맨 아래 `빌드 <커밋>`으로 배포가 바뀌었는지 확인한다(D46).

## 4. 배포 (Vercel 예시, 승인 후)

1. 이 저장소를 Vercel에 연결하고 위 환경변수 4개와 3-1의 2개를 설정한다.
2. 배포가 끝나면 GO-LIVE 점검(아래 5번)을 진행하고 `docs/QA_REPORT.md`의 Q24에 기록한다.
   - 기록 항목: 배포 URL, 배포한 commit, 점검 결과.
3. 저장소를 **비공개(private)로 전환**하는 것을 권장한다.
   - 지금은 공개 상태다. 코드에는 실제 데이터가 없다.
   - 이 개발 환경에서는 저장소 설정 변경이 막혀 있어 직접 전환하지 못했다. GitHub 저장소 > Settings > General > Danger Zone > Change visibility에서 바꾼다.

## 5. GO-LIVE 점검표

- [ ] 허용하지 않은 이메일로 로그인하면 `허용되지 않은 계정` 안내가 나오고 차단된다.
- [ ] 회원가입 경로가 없다(Supabase 설정 포함).
- [ ] 실장님 계정 로그인 → 첫 화면에서 사업체 5곳 등록(환경변수 3-1의 이름) → 다시 눌러도 중복 생성되지 않음.
  - 대표자·등록번호 등은 서류로 확인한 정보만 나중에 직접 입력한다.
- [ ] 기존 사업체의 `AX ↗` 버튼이 AX 시스템을 새 창으로 연다(AX 앱의 운영 배포 주소, 초기 설정 전 상태일 수 있음).
- [ ] 휴대폰에서 업무를 추가하면 PC에서도 보인다(새로고침, 화면 복귀, 또는 1분 안에).
- [ ] 두 기기에서 같은 업무의 **같은 칸**을 고치면 나중에 저장한 쪽에 `'제목'이(가) 먼저 바뀌었어요` 안내가 나오고 입력은 남는다. 저장을 한 번 더 누르면 반영된다. **다른 칸**이면 둘 다 남는다(5차 D52).
- [ ] 홈 화면 추가(PWA): iPhone은 Safari 공유 > 홈 화면에 추가, Android는 Chrome 메뉴 > 앱 설치.
- [ ] 상단 시계, 왼쪽 메뉴, 설정, 기기 보기 전환과 복귀가 배포 URL에서 동작한다.
- [ ] 설정 > 데이터 내보내기(JSON)로 첫 백업 파일을 저장한다.

### 5-1. 로그인이 안 될 때

| 화면 안내 | 뜻 | 할 일 |
|---|---|---|
| `이메일 또는 비밀번호가 맞지 않아요` | 계정이 없거나 비밀번호가 다름 | §2-3의 사용자 확인 |
| `이메일 인증이 끝나지 않은 계정이에요` | `Auto Confirm`을 켜지 않고 만듦 | Authentication > Users에서 다시 만든다 |
| `서버 연결 키가 맞지 않아요` | 키를 잘못 넣었거나 예전 키를 끔 | §3의 키를 고치고 **Redeploy** |
| `서버에 연결하지 못했어요` | 인터넷 끊김, 주소 오타, 또는 서버가 쉬는 중 | 인터넷 → `NEXT_PUBLIC_SUPABASE_URL` → 아래 내용 순서로 확인 |
| `이 계정은 사용 권한이 없어요` | `ALLOWED_EMAILS`에 없음 | 환경변수 확인 후 Redeploy |
| (로그인 뒤) `이 데이터에 접근할 권한이 없어요` | DB의 `allowed_users`에 이메일이 없음 | §2-5 실행 |
| (로그인 뒤) `서버에 표가 아직 없어요` | 마이그레이션 SQL을 실행하지 않음 | §2-4 실행 |

**무료 플랜은 7일쯤 거의 쓰지 않으면 서버가 쉬는 상태(paused)가 된다.** 기록은 지워지지 않는다. 앱에는 `연결 안 됨`이 계속 보인다.
Supabase 대시보드에서 그 프로젝트를 열어 `Resume`(또는 `Restore`)을 누르면 다시 쓸 수 있다. 매일 쓰면 생기지 않는다.
오래 쉬게 둘 일이 있으면 그전에 `전체 백업`을 내려받는다(다시 켤 수 있는 기간에 제한이 있다). 유료 플랜은 쉬지 않지만 비용이 들어 별도 승인을 받는다.

### 5-2. 휴대폰을 잃어버렸을 때

앱의 `로그아웃`은 누른 기기만 푼다(D69). 잃어버린 기기를 끊으려면 Supabase 대시보드 > SQL Editor에서 아래를 실행한다(이메일은 실제 계정으로 바꾼다).

```sql
delete from auth.sessions where user_id = (select id from auth.users where email = 'me@example.com');
```

- 모든 기기가 로그아웃된다. 다음에 앱을 열거나 새로 고치면 로그인 화면이 나온다. 내 기기에서는 다시 로그인하면 된다.
- 이미 열려 있던 화면은 로그인 토큰이 끝날 때까지(기본 1시간) 더 쓸 수 있다. 바로 막아야 하면 `allowed_users`에서 이메일을 잠시 지운다(그동안 내 기기에도 기록이 보이지 않는다). 1시간 뒤 다시 넣으면 기록은 그대로다.
- 비밀번호도 새로 정한다(Authentication > Users).
- 로컬 Supabase에서 확인했다. 실제 운영 서버에서는 아직 해 보지 않았다.

## 6. 백업과 복원

- **사용자 백업**: 설정 > 데이터 > `JSON 내보내기`. 모든 업무, 일정, 메모, 사업체를 내려받는다.
- **DB 백업**: 무료 플랜에는 일일 자동 백업이 없을 수 있으므로 정기적으로 JSON 내보내기를 한다.
- **복원(가져오기)**: DEMO(서버 미연결 배포 포함, 이 브라우저 저장)에서만 된다. 설정 > 데이터 > `백업 파일로 복원` → 파일 고르기 → 개수·백업 시각 확인 → `이 내용으로 바꾸기`. 바꾼 직후 토스트의 `되돌리기`로 원래대로 돌릴 수 있다(D38).
  - 지금 보고 있는 체험(기본 체험/예시 데이터)의 기록을 통째로 바꾼다. 합치지 않는다.
  - 파일은 앱의 입력 규칙으로 다시 검사한다. 형식이 틀린 항목·위험한 주소는 빼고, 없는 사업체를 가리키는 업무·일정·메모는 `개인`으로 옮긴다. 5MB·종류별 5,000건까지.
  - 실제 운영(LIVE, Supabase)에는 가져오지 않는다(D39). 이 브라우저 기록을 LIVE로 옮기는 일은 따로 결정한다(BACKLOG B10).
- **읽지 못한 기록 꺼내기**(DEMO, 7차 D61): `저장된 기록을 읽지 못해…` 안내가 나왔다면 원본은 지워지지 않고 그 브라우저의 localStorage에 `dasom:demo:v2:basic:unreadable`(예시 데이터 체험은 `…:sample:unreadable`)로 남아 있다. 최근 `전체 백업`이 있으면 그 파일로 복원하는 것이 가장 빠르다. 없으면 PC 브라우저 개발자 도구 > Application > Local Storage에서 이 값을 복사해 두고 고쳐 본다. 또 깨지면 처음 원본은 그대로 두고 옆자리(`…:unreadable-2`)에 가장 최근 것을 남긴다.
- **마지막 백업**: DEMO 설정 > 데이터에 이 브라우저에서 `전체 백업`을 마지막으로 내려받은 시각이 보인다. 파일이 실제로 어디 저장됐는지는 앱이 알 수 없다.

## 7. 개발 검증 환경

- `npm run test:db`
  - 로컬 PostgreSQL 16에 임시 DB를 만들고 마이그레이션을 두 번 적용한 뒤 RLS 테스트를 실행한다.
  - Supabase auth는 최소 스텁으로 흉내 낸다. 실제 Supabase 동작 검증은 아니다(그건 §7-2).

### 7-2. LIVE E2E (로컬 Supabase, 5차)

실제 Supabase와 같은 서버 구성(Postgres·GoTrue 로그인·PostgREST·RLS)을 도커로 띄워, 운영 빌드로 로그인부터 동기화까지 확인한다.
**실제 운영 Supabase에는 돌리지 않는다**(시작할 때 시험 계정 기록을 지우므로, DB 주소가 localhost이고 계정이 `.test`일 때만 실행됨).

1. 도커와 Supabase CLI를 준비하고, 빈 폴더에서 `supabase init` 후 이 저장소의 `supabase/migrations/*.sql`을 그 폴더의 `supabase/migrations/`에 복사한다.
2. `supabase start -x realtime,storage-api,imgproxy,studio,edge-runtime,logflare,vector,supavisor,postgres-meta,mailpit`
   - 마이그레이션 5개가 실제 Supabase 이미지에 적용된다. `supabase status`에 API 주소와 anon 키가 나온다(로컬 전용 공개 값).
3. 시험 계정 2개를 만든다(관리 API, `email_confirm: true`): `owner@example.test`(허용), `outsider@example.test`(허용 안 함). 비밀번호는 `test-pass-1234`.
   그리고 `insert into public.allowed_users (email) values ('owner@example.test');`
4. 저장소 복사본에서 아래 값으로 `npm run build` 후 `npx next start -p 3300` (값은 명령 앞에 붙이거나 셸에서 export, `.env.local` 금지):
   ```
   NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321
   NEXT_PUBLIC_SUPABASE_ANON_KEY=<supabase status의 anon key>
   ALLOWED_EMAILS=owner@example.test
   NEXT_PUBLIC_ENABLE_DEMO=false
   DASOM_PRESET_BUSINESSES='[{"name":"시험 현장 사업체","ax_url":"https://ax.example.com"},{"name":"시험 공간 사업체"},{"name":"시험 회사 사업체"},null,null]'
   ```
5. `LIVE_ANON_KEY=<anon key> npm run e2e:live`
   - 허용 안 된 계정 차단 → 첫 등록(5곳·법인명 미정·AX 새 창·예시 0건) → 업무(개인·사업체·수정·회신 대기·완료/되돌리기) → 일정 → 이름·설립 단계 변경 유지 → PC↔모바일 동기화 → 같은 칸/다른 칸 동시 수정 → RLS(남의 기록 읽기·쓰기 거부).
   - 기본값: `LIVE_URL=http://localhost:3300`, `LIVE_DB_URL=postgresql://postgres:postgres@127.0.0.1:54322/postgres` (`tests/live/env.ts`).
6. `supabase/verify_golive.sql`도 이 DB에서 실행해 볼 수 있다.
7. 연결 끊김 시험(`tests/live/network.spec.ts`, 7차): 끊김 중 화면·입력 유지와 자동 복귀, 응답만 사라졌을 때 한 건만 저장, 로그인 만료 뒤 이어 쓰기, 인증 서버에 닿지 못할 때의 안내를 확인한다. 위 5번 명령에 함께 포함된다. 오래 걸리면 `.test` 계정을 하나 더 만들어(`allowed_users`·`ALLOWED_EMAILS`에도 추가) `LIVE_EMAIL=owner2@example.test`로 파일을 나눠 동시에 돌릴 수 있다. 계정마다 기록이 따로라 섞이지 않는다.
