# QA REPORT — DASOM OS

- 기준일: 2026-12-10
- 단계: **DEMO RC**
- 환경: 로컬 운영 빌드(`next build` → `next start -p 3100`), Linux, Playwright Chromium, PostgreSQL 16(RLS 테스트).
- Supabase 실서버, 배포, 실제 휴대폰에서는 실행하지 않았다(**NOT RUN**).
- 판정 기준
  - PASS: 마지막 코드에서 실제로 실행해 통과했다.
  - N/A: 이 앱에 해당하지 않는다(사유를 적는다).
  - NOT RUN: 실행 환경이 없어 실행하지 못했다(재현 방법을 적는다).

## 1. 실행 결과 요약

| 검사 | 명령 | 결과 |
|---|---|---|
| 타입 | `npm run typecheck` | PASS |
| 단위 | `npm test` | PASS: 4개 파일, 46개 테스트 |
| DB/RLS | `npm run test:db` | PASS: 마이그레이션 2회 적용(멱등) + RLS 검증 전부 통과. RLS를 끄면 실패하는 것도 확인(실험) |
| 빌드 | `npm run build` | PASS |
| E2E | `npm run e2e` | 마지막 결과는 §3 참고. 4개 프로젝트: mobile-360/390/430(isMobile, hasTouch), desktop-1440 |
| 시각 | 캡처 스크립트(§4) | 8개 폭 × 6개 화면, 테마 8종, 오버레이, 간편 보기, 동시 보기. 가로 넘침 0, 콘솔·페이지 오류 0 |

## 2. Q01–Q24

| Q | 항목 | 판정 | 근거 / 사유 |
|---|---|---|---|
| Q01 | typecheck / build / 시작 / 스모크 | PASS | 위 명령. lint는 별도 설정 없음(타입 검사로 대신함) |
| Q02 | 순수 계산 | PASS | `tests/unit/dates,domain` — KST, 월요일 시작 주, 달력, 반복 경계(31일, 윤년, 평일, 격주), 회신 규칙, 점수 순서 |
| Q03 | 서버 권한 | PASS (DB) / NOT RUN (실서버) | `tests/db/rls_test.sql`: 다른 사용자 행 읽기·쓰기 차단, 허용 목록에 없는 계정 차단, owner_id 위조 차단. 프록시 미인증 리다이렉트는 E2E로 확인. 실제 Supabase Auth와의 조합은 NOT RUN |
| Q04 | 동시성·연타·되돌리기 | PASS (DEMO) / NOT RUN (2기기 LIVE) | 저장 연타 시 1건만 등록(E2E), 삭제·완료 되돌리기(E2E). version 낙관적 잠금 코드와 충돌 안내는 구현함. 2기기 실측은 Supabase가 있어야 함 |
| Q05 | 빈 DB·마이그레이션·DEMO 격리 | PASS | 빈 DB에 2회 적용. DEMO는 localStorage만, LIVE는 Supabase만 사용. DEMO 초기화(E2E) |
| Q06 | 핵심 흐름 | PASS | 업무 추가 → 상태 변경 → 회신 대기 → 완료 → 기록. 새로고침, 뒤로가기, 직접 URL(`?status=` 등) 포함 |
| Q07 | 클릭 전수·빈 화면·오류 | PASS (주요 버튼) | E2E와 캡처 스크립트에서 콘솔·페이지 오류 0. 빈 데이터 화면(AI 부족 안내) 확인 |
| Q08 | route × viewport × 테마 | PASS | 6개 화면 × 8개 폭 캡처를 직접 확인, 테마 8종 전환 E2E, 대비 단위 테스트 |
| Q09 | PC / 모바일 / 동시 | PASS | 같은 데이터, 프레임 경로 동기화, 새로고침 유지(E2E) |
| Q10 | 정직한 지표 | PASS | 홈 숫자 = 목록 실제 개수(E2E), AI 숫자 = domain 계산(단위). 효과 수치(개선율 등)는 표시하지 않음 |
| Q11 | 실제 업무 리허설 | NOT RUN | 실장님이 실제 데이터로 하루 동안 쓰는 리허설이 필요함(SETUP §5) |
| Q12 | 외부 서비스 실패 | PASS (미설정) / NOT RUN (오프라인 LIVE) | Supabase 미설정 시 안내 화면(E2E). LIVE 네트워크 오류 토스트는 코드로만 구현 |
| Q13 | 글꼴 | PASS | Noto Sans KR Variable 실제 로딩, 본문·입력칸 적용(E2E). 모바일 본문 16px 이상(E2E) |
| Q14 | 기본 / 간편 보기 | PASS | 간편 보기에서 핵심만 보이고, 입력 중인 내용과 설정이 유지됨(E2E) |
| Q15 | 한쪽 강조 테두리 | PASS | 소스 검사 `border-l/r/s/e` 0건. 일정 색 막대는 점으로 교체(D19) |
| Q16 | AI 실작동·안전 | PASS | actionId 3종 단위·E2E. 데이터 부족 안내, 모드 표시, 네트워크·과금 호출 0(외부 호출 코드 없음) |
| Q17 | 문서·자율 고도화 | PASS | CLAUDE.md 및 docs 일체. 다음 우선순위는 BACKLOG |
| Q18 | 모바일 동등성 | PASS | `docs/MOBILE_PARITY_MATRIX.md`. 모바일에만 빠진 기능 0 |
| Q19 | 기기 전환 복귀 | PASS (Chromium) / NOT RUN (실기기 회전) | PC→모바일→종료, 동시 보기→실제 기기, 모바일→PC→프레임 안 `실제 기기` 선택으로 복귀, 재귀 0(E2E) |
| Q20 | 상단 시계 | PASS | 형식, 1초 갱신, KST, 자정 넘김(가짜 시계로 23:59:58 → 00:00), PC·모바일 표시(E2E) |
| Q21 | 왼쪽 메뉴 | PASS | 햄버거와 `전체`가 같은 왼쪽 서랍을 열고, PC와 같은 순서. 바깥 클릭·뒤로가기로 닫힘(E2E) |
| Q22 | 설정 | PASS | 빠른 설정 = 설정 화면 항목, 테마·글자·보기·기기·움직임, 새로고침 후 유지(E2E) |
| Q23 | 시각·터치 | PASS (에뮬레이션) / NOT RUN (실기기 키보드·주소창) | 360–1920px 가로 넘침 0, 터치 영역 44px 이상, 글자 16px 이상(E2E) |
| Q24 | 배포 동등성 | NOT RUN | 배포 승인 전. SETUP §4–5 절차 후 URL과 commit 기록 필요 |

## 3. E2E 상세 (마지막 실행)

(아래 §5에 최종 회귀 결과를 기록한다)

E2E 중에 발견해 고친 결함:
1. 검색어를 입력하고 300ms 안에 필터를 바꾸면, 늦게 반영된 검색어가 필터를 덮어썼음 → 항상 현재 주소를 기준으로 합치도록 수정.
2. 기존 AX 주소 입력칸(`type=url`)에 `ax.example.com`을 입력하면 브라우저가 영어 오류를 띄우고 저장을 막았음 → text + inputMode=url로 변경. 주소 정규화는 앱이 직접 한다.
3. 모바일 사업체 목록에서 상태 필터가 `순서 변경` 버튼과 겹쳤음 → 버튼을 제목 영역으로 옮기고, 필터는 넘치면 가로로 스크롤되게 함.
4. 시트가 열린 직후, 사용자가 이미 누른 입력칸에서 자동 포커스가 첫 칸으로 옮겨 갔음 → 패널 안에 이미 포커스가 있으면 옮기지 않음.
5. 테스트용 ID `nav-drawer` 중복 → 목록 쪽 ID를 `nav-list-*`로 변경.

## 4. 재현 방법

```bash
npm run typecheck && npm test && npm run test:db && npm run build
npx next start -p 3100 &      # 다른 터미널
npm run e2e
```

- 시각 캡처: Playwright로 DEMO 쿠키를 넣은 뒤 각 폭과 화면을 캡처한다.
  - 저장 위치: `qa-artifacts/screens/` (git 제외).
  - 폭: 360, 390, 430, 768, 1024, 1280, 1440, 1920px.

## 5. 최종 회귀 (Red Team 수정 이후)

(작성 예정)
