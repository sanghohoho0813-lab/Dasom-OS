# SETUP & GO-LIVE — DASOM OS

> 실제 운영 배포와 외부 서비스 생성은 **대표님 승인 후** 진행한다.
> 아래 단계는 모두 사람이 직접 진행해야 한다(현재 미실행).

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
2. **회원가입을 막는다**: Authentication > Providers > Email에서 `Allow new users to sign up`을 끈다.
3. 사용자를 만든다: Authentication > Users > `Add user`.
   - 실장님 이메일과 비밀번호를 입력하고 `Auto Confirm`을 켠다.
   - DB는 **이메일 인증이 끝난 계정만** 허용한다(`is_allowed`). 인증 전 계정은 로그인해도 데이터에 접근할 수 없다.
4. SQL Editor에서 마이그레이션을 **순서대로** 실행한다.
   1. `supabase/migrations/20261210000001_base_schema.sql`
   2. `supabase/migrations/20261210000002_indexes.sql`
   3. `supabase/migrations/20261210000003_rls.sql`
   4. `supabase/migrations/20261210000004_hardening.sql`
5. 허용 계정을 등록한다.
   - `supabase/allowlist.example.sql`을 참고해 이메일을 소문자로 넣는다.
   - 이메일이 들어간 SQL 파일은 저장소에 커밋하지 않는다.
6. Project Settings > API에서 `Project URL`과 `anon public` 키를 확인한다.
   - `service_role` 키는 앱에 넣지 않는다.

## 3. 환경변수

`.env.local` 파일(커밋 금지) 또는 배포 환경변수에 아래 값을 넣는다.

```
NEXT_PUBLIC_SUPABASE_URL=https://xxxx.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=...
ALLOWED_EMAILS=실장님이메일@example.com
NEXT_PUBLIC_ENABLE_DEMO=false   # 운영에서 DEMO 버튼을 숨기려면 false
```

- `ALLOWED_EMAILS`가 비어 있으면 모든 로그인을 차단한다.
- DB의 `allowed_users`와 함께 이중으로 막는 구조다.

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
- [ ] 휴대폰에서 업무를 추가하면 PC에서도 보인다(새로고침 또는 화면 복귀 시).
- [ ] 두 기기에서 같은 업무를 동시에 수정하면 충돌 안내가 나오고 최신 내용이 다시 불러와진다.
- [ ] 홈 화면 추가(PWA): iPhone은 Safari 공유 > 홈 화면에 추가, Android는 Chrome 메뉴 > 앱 설치.
- [ ] 상단 시계, 왼쪽 메뉴, 설정, 기기 보기 전환과 복귀가 배포 URL에서 동작한다.
- [ ] 설정 > 데이터 내보내기(JSON)로 첫 백업 파일을 저장한다.

## 6. 백업과 복원

- **사용자 백업**: 설정 > 데이터 > `JSON 내보내기`. 모든 업무, 일정, 메모, 사업체를 내려받는다.
- **DB 백업**: 무료 플랜에는 일일 자동 백업이 없을 수 있으므로 정기적으로 JSON 내보내기를 한다.
- **복원(가져오기)**: DEMO(서버 미연결 배포 포함, 이 브라우저 저장)에서만 된다. 설정 > 데이터 > `백업 파일로 복원` → 파일 고르기 → 개수·백업 시각 확인 → `이 내용으로 바꾸기`. 바꾼 직후 토스트의 `되돌리기`로 원래대로 돌릴 수 있다(D38).
  - 지금 보고 있는 체험(기본 체험/예시 데이터)의 기록을 통째로 바꾼다. 합치지 않는다.
  - 파일은 앱의 입력 규칙으로 다시 검사한다. 형식이 틀린 항목·위험한 주소는 빼고, 없는 사업체를 가리키는 업무·일정·메모는 `개인`으로 옮긴다. 5MB·종류별 5,000건까지.
  - 실제 운영(LIVE, Supabase)에는 가져오지 않는다(D39). 이 브라우저 기록을 LIVE로 옮기는 일은 따로 결정한다(BACKLOG B10).
- **마지막 백업**: DEMO 설정 > 데이터에 이 브라우저에서 `전체 백업`을 마지막으로 내려받은 시각이 보인다. 파일이 실제로 어디 저장됐는지는 앱이 알 수 없다.

## 7. 개발 검증 환경

- `npm run test:db`
  - 로컬 PostgreSQL 16에 임시 DB를 만들고 마이그레이션을 두 번 적용한 뒤 RLS 테스트를 실행한다.
  - Supabase auth는 최소 스텁으로 흉내 낸다. 실제 Supabase 동작 검증은 아니다.
