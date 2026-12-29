# PROJECT SPEC — DASOM OS

## 1. 화면 (메뉴 순서 고정)

| 메뉴 | 경로 | 핵심 내용 |
|---|---|---|
| 홈 | `/` | 아래 표 참고 |
| 업무 | `/tasks` | 아래 표 참고 |
| 일정 | `/calendar` | 아래 표 참고 |
| 사업체 | `/businesses`, `/businesses/[id]` | 아래 표 참고 |
| 메모 | `/notes` | 아래 표 참고 |
| 설정 | `/settings`, `/settings/trash` | 아래 표 참고 |
| 로그인 | `/login` | 이메일과 비밀번호 로그인(허용 계정만). 회원가입 없음. 서버 미설정 시 안내와 DEMO 둘러보기 |

**홈** (2차, D33)
- 시간대별 인사와 오늘 날짜. 예시 데이터 체험이면 맨 위에 `예시 데이터` 안내.
- 요약 3칸(카드 없이 평평하게): 오늘 할 일, 회신 대기, 이번 주 일정. 누르면 해당 목록.
- 마감 지난 업무(있을 때만, 최대 3건 + 모두 보기). 간편 보기에서도 숨기지 않음.
- PC는 2열: 왼쪽 `먼저 할 일 · 회신 대기 · 이번 주 일정`, 오른쪽 `내 사업체`. 모바일은 1열.
- 먼저 할 일: 우선순위 3건 + `나머지 N건 모두 보기`, 같은 카드 맨 아래에 빠른 추가. 비었으면 한 줄 안내.
- AI: `AI 브리핑` 버튼은 항상. AI 한 줄 카드는 결과가 있을 때만(간편 보기에서는 숨김).
- 회신 기다리는 중: 있을 때만. 간편 보기에서는 확인이 필요한 것만.
- 이번 주 일정: 일정마다 가장 가까운 한 번, 최대 4건(7차, D63). 없으면 한 줄 + `일정 추가`. 간편 보기에서는 숨김.
- 내 사업체: 5곳 행(아이콘·이름·다음 할 일 또는 `설립 준비 · 지금 X (d/t)`) + AX 주소가 있으면 `AX ↗`(새 창).
- LIVE에서 사업체가 0곳이면 첫 등록 화면(사업체 5곳 한 번에 등록, D30).

**업무**
- 상태 칩: 진행할 업무 / 할 일 / 진행 중 / 회신 대기 / 완료.
- 구분 칩: 사업체별, 개인, 공통.
- 특수 필터(오늘 / 지난 마감)와 검색. 검색은 300ms 뒤 주소에 반영된다.
- 묶음: 지난 마감, 오늘, 이번 주, 이후, 마감 없음.
- 완료 기록은 날짜별로 묶이고 "더 보기"로 이어 본다.

**일정**
- 월간 달력(월요일 시작)과 선택한 날의 목록.
- 이번 주 보기(간편 보기에서는 항상 주간).
- 업무 마감일도 표시한다.
- 법정 기한을 앱이 만들지 않는다는 안내를 둔다.

**사업체**
- 목록: 전체 / 운영 중 / 설립 준비 / 보관됨, 순서 변경. 행: 아이콘·이름·`다음: 업무` 또는 `지금 단계 · d/4 단계 완료`(4칸 진행 막대), `AX ↗`.
- 상세: AX 시스템 열기(주소가 있을 때), 신설법인 요약(지금 단계, 4칸 진행, 온라인 법인설립시스템 열기, 기록용 안내), 다음 할 일, 탭(개요·업무·일정·메모).
- 개요 탭 구성: 단계(기록용), 기본 정보, 바로가기 링크, 연락처. 빈 섹션은 카드 없이 한 줄 안내.
- 일정 탭: 오늘부터 90일, 일정마다 다음 한 번(반복 일정이 목록을 채우지 않게, 7차 D63).
- 진행 표시는 사용자가 바꾼 단계 상태로만 계산한다(실제 등기·사업자등록과 연결되지 않음).

**메모**
- 빠른 작성(Ctrl+Enter). 작성 중인 내용은 화면을 옮겨도 남아 있다.
- 구분 필터, 검색, 고정, 업무로 전환.

**설정**
- 이름, 체험 데이터(DEMO만: 기본 체험/예시 데이터 전환, 처음 상태로 + 되돌리기), 화면(테마·글자·보기·기기·움직임), AI 기능 목록, 데이터(내보내기·휴지통, DEMO만: 마지막 백업 시각·백업 파일로 복원 + 되돌리기), 설치 안내, 계정, 버전.

## 2. 업무 규칙

- **상태**는 `todo` / `doing` / `waiting` / `done` 4개만 쓴다.
  새 업무를 만들 때는 완료를 뺀 3개 중에서 고른다.
- **회신 대기 "확인 필요"** 판정 (`waitingInfo`): 아래 중 하나라도 맞으면 확인 필요로 본다.
  1. 다음 확인일이 오늘이거나 이미 지났다.
  2. 회신 예정일이 지났다.
  3. 날짜 지정이 없는데 대기한 지 7일 이상 지났다.
- **우선순위 점수** (`scoreTask`)

  | 조건 | 점수 |
  |---|---|
  | 지난 마감 | 120 + 지난 일수 × 2 |
  | 오늘 마감 | +70 |
  | 내일 마감 | +40 |
  | 3일 이내 마감 | +25 |
  | 7일 이내 마감 | +10 |
  | 중요 | +35 |
  | 낮음 | −10 |
  | 진행 중 | +12 |
  | 회신 확인 필요 | +45 |
  | 오래 방치(14일) | +5 |

  모든 결과에는 근거 문구가 함께 붙는다.
- **반복 업무**: 완료하면 다음 회차를 자동 등록한다.
  - 31일, 윤년 같은 경계는 그 달의 말일로 맞춘다.
  - 완료를 되돌리면 자동으로 등록된 다음 회차도 함께 지운다(중복 방지).
- **삭제**는 soft delete다. 되돌리기 토스트를 띄우고, 휴지통에서 복구하거나 완전 삭제할 수 있다.
- **이번 주**는 월요일부터 일요일까지다(KST).
- **쓰던 내용 보호**(7차, D60): 편집 시트를 저장 없이 닫으면 `이어 쓰기`를 안내하고, 다음에 열 때 위에 한 줄로 알린다. 스스로 채워 넣지 않으며, 저장·3일 경과·로그아웃·초기화 때 지운다.
- **두 번 저장 방지**(7차, D59): 저장 버튼을 다시 눌러도 같은 내용이면 같은 번호로 보내 한 건만 남는다.

## 3. 데이터 모델 (`supabase/migrations`)

| 테이블 | 주요 필드 | 비고 |
|---|---|---|
| `allowed_users` | email | 허용 계정. 앱에서는 수정할 수 없다(SQL로만) |
| `profiles` | user_id, display_name, preferences(jsonb, 8KB 미만) | 테마 등 설정을 기기 사이에 동기화 |
| `businesses` | name, short_name, kind(existing/new_corp/other), status(active/preparing/inactive), icon, color, external_ax_url, info(jsonb), sort_order | info: 사용자가 확인한 값만 |
| `milestones` | business_id, title, status(todo/doing/done), sort_order | 신설법인 4단계: 설립 준비 / 법인 등기 / 사업자등록 / 운영 준비 |
| `tasks` | title, scope(business/personal/common), business_id, status, due_on, due_time, priority, memo, recurrence(jsonb), waiting_on, requested_on, expected_reply_on, next_check_on, waiting_since, completed_at | |
| `events` | title, date, all_day, start/end_time, recurrence, reminder_minutes, location, scope, business_id | |
| `notes` | body, scope, business_id, pinned | |
| `contacts` | business_id, name, role, phone, email, memo | |
| `links` | business_id, title, url | http/https만 허용 |

공통 필드:
- `id`, `owner_id`, `created_at`, `updated_at`, `deleted_at`(soft delete), `version`(낙관적 잠금).
- RLS 규칙: `owner_id = auth.uid()` 이면서, 그 이메일이 `allowed_users`에 있어야 한다.

## 4. 모드

| 모드 | 진입 | 저장소 | 비고 |
|---|---|---|---|
| DEMO | 로그인 화면 `가상 데이터로 둘러보기` (쿠키 `dasom_mode=demo`) | localStorage `dasom:demo:v2:basic` / `dasom:demo:v2:sample`, 선택은 `dasom:demo:experience` | 헤더에 `DEMO · 기본 체험` / `DEMO · 예시 데이터` 배지. 예전 `dasom:demo:v1`은 읽기만 함(D28). 초기화·가져오기 백업 `dasom:demo:v2:<체험>:backup`(체험마다 1개), 마지막으로 내려받은 시각 `dasom:demo:v2:<체험>:last-backup` |
| LIVE | 허용 계정 로그인 | Supabase | 헤더에 `실제 운영` 배지. 탭 복귀, 온라인 복귀, 60초마다 새로고침. 서버에 닿지 못하면 배지가 `연결 안 됨`으로 바뀌고 10초마다 다시 확인(그동안 저장되지 않음, D59) |

화면 설정은 모드별로 따로 저장한다(`dasom:prefs:<mode>`). 쓰던 내용의 임시 보관은 `dasom:draft:<live|demo-basic|demo-sample>:…`(D60), 읽지 못한 DEMO 기록의 원본은 `dasom:demo:v2:<체험>:unreadable`(D61).

초기 사업체 5곳의 이름·AX 주소는 서버 환경변수 `DASOM_PRESET_BUSINESSES`로만 받는다(D25, SETUP §3-1). 값이 없으면 `운영 사업체 A/B/C`, `AX 신설법인`, `화장품 신설법인`.
기기 보기(`dasom:device`)는 그 기기에만 저장한다.
