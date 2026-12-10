# CLAUDE.md — DASOM OS 작업 계약

> 이 저장소에서 작업하는 모든 AI·개발자는 이 문서를 먼저 읽는다.
> "다음 단계 고도화해줘" 요청도 아래 정체성과 금지사항을 지키는 범위에서만 진행한다.

## 1. 정체성 (변경 금지)

- **DASOM OS**는 실장님 한 사람을 위한 **개인용 멀티 사업체 업무 OS**다.
- 목적은 하나다. 여러 사업체와 개인·공통 업무를 한곳에서 빠르게 확인하고 기록하는 것.
- 사용성 목표:
  - 오늘 핵심 업무를 10초 안에 확인한다.
  - 업무 하나를 5초 안에 추가한다(제목만 입력해도 저장).
  - 어느 사업체든 한 번 터치로 들어간다.
- ERP·CRM·재고·예약·쇼핑몰·결제·직원관리·복잡한 권한 시스템이 **아니다**.
- 고도화로 인정하는 것: 기능 줄이기, 단계 줄이기, 가독성 개선, 데이터 안전성 개선.
  기능을 늘리는 것은 고도화가 아니다.

## 2. 영구 금지사항

1. 확인되지 않은 실제 기업 정보를 만들어 넣지 않는다.
   - 대상: 사업자등록번호, 설립일, 대표자, 세무사 계약 여부 등.
   - 사용자가 서류로 확인해 직접 입력한 값만 저장한다.
2. 계좌·인증서 비밀번호 등 민감한 인증정보를 저장하는 기능은 만들지 않는다.
3. 실제 개인정보, 실제 사업체명, 원본 기준서(MD)는 저장소에 커밋하지 않는다.
   - **저장소는 공개 상태다.**
   - 코드·테스트·시드에는 기본 표시명(운영 사업체 A/B/C·AX 신설법인·화장품 신설법인)만 쓴다.
   - 실제 사업체 이름·AX 주소는 서버 환경변수 `DASOM_PRESET_BUSINESSES`로만 받는다(`docs/SETUP.md` §3-1).
     `.env.local`도 만들지 않는다(로컬 E2E 서버가 읽어 버림). 커밋 전 diff에서 실제 이름을 검색한다.
   - DEMO는 로그인 없이 열리므로 실제 이름은 `DASOM_PRESET_DEMO=true`일 때만 DEMO에 보인다(기본 숨김). 이 기본값을 바꾸지 않는다.
4. 공개 회원가입이나 다중 사용자 협업 기능은 추가하지 않는다.
   - 접근은 `allowed_users` 테이블과 `ALLOWED_EMAILS` 환경변수 허용 목록만으로 관리한다.
5. 다음 작업은 승인을 받은 범위 안에서만 한다.
   - 유료 외부 서비스, 실제 운영 배포, 도메인 변경.
   - 외부 AI API 유료 호출.
6. 법정 신고나 세무 기한을 앱이 임의로 확정하거나 미리 넣어두지 않는다.
7. 앱에서 단계 상태를 바꿔도 실제 등기나 사업자등록이 진행된 것처럼 표시하지 않는다.
   - "기록용" 안내를 유지한다.
8. 규칙 기반 기능을 실제 AI 모델처럼 설명하지 않는다.
   - 모든 AI 결과에 `규칙 기반 분석 · 외부 AI 미연결` 표시를 유지한다.
   - 데이터가 부족하면 결과를 지어내지 말고 "부족하다"고 안내한다.
9. 다음 UI는 쓰지 않는다.
   - 칸반, 업무 상태 5개 이상(할 일/진행 중/회신 대기/완료 4개 고정).
   - 중첩 카드, 카드 한쪽에만 두는 강조 테두리, 의미 없는 배지.
10. 모바일 글자를 PC보다 작게 줄이지 않는다.
    - 본문 16px 이상, 터치 영역 44px 이상을 지킨다.

## 3. 반드시 유지할 구조 (v5.2 우선 계약)

- **상단 시계**: PC·모바일 모든 화면 헤더에 표시한다.
  - 형식은 `YYYY.MM.DD (요일) HH:mm:ss`이고, 1초마다 갱신되며 한국 시간 기준이다.
- **왼쪽 메뉴**
  - 모바일: 햄버거 버튼과 하단 `전체` 버튼이 모두 **왼쪽**에서 같은 메뉴를 연다.
  - PC: 같은 순서의 사이드바를 쓴다.
- **메뉴 순서**: 홈 / 업무 / 일정 / 사업체 / 메모 / 설정.
  - 모바일 하단 메뉴는 홈 / 업무 / 일정 / 사업체 / 전체.
- **기기 보기**: 실제 기기 / PC / 모바일 / PC+모바일.
  - 미리보기 안에서도 도구막대와 `미리보기 종료`가 항상 보여야 한다. 복귀 경로를 없애지 않는다.
  - 미리보기 안에서 미리보기를 다시 띄우지 않는다(재귀 금지).
- **설정 동등성**: 상단 톱니(빠른 설정)와 설정 화면, PC와 모바일이 같은 항목을 제공한다.
  - 항목: 테마 8종, 글자 크기, 기본/간편 보기, 기기 보기, 움직임.
- **DEMO와 LIVE 분리**
  - DEMO는 브라우저 localStorage에 저장한다.
  - LIVE는 Supabase(RLS)에 저장한다.
  - 두 데이터는 절대 섞지 않는다. 예시 업무·일정·메모는 LIVE에 넣지 않는다(LIVE 경로는 시드 생성기를 쓰지 않음, 단위 테스트로 검사).
  - Supabase가 연결되지 않은 배포(+DEMO 허용)는 로그인 화면 없이 DEMO로 바로 연다(D36). 서버가 연결되면 로그인 화면이 나온다.
- **DEMO 체험 2가지** (2차)
  - `기본 체험`(사업체 5곳만)과 `예시 데이터`를 따로 저장한다: `dasom:demo:v2:basic`, `dasom:demo:v2:sample`, 선택은 `dasom:demo:experience`.
  - 예전 기록 `dasom:demo:v1`은 읽기만 한다. 고치거나 지우지 않는다(한 번만 예시 데이터로 복사).
  - 초기화는 백업 후 되돌리기를 제공한다.
  - `백업 파일로 복원`은 DEMO에서만 둔다(LIVE에 가져오기 금지, D39). 파일은 앱 입력 규칙으로 다시 검사하고 되돌리기를 제공한다(D38).
- **홈 정보 구조** (2차): 먼저 할 일 3건 + 모두 보기, 회신 대기는 있을 때만, 빈 섹션은 한 줄, 데이터 없는 AI 카드 금지(`AI 브리핑` 진입은 유지), 마감 지남은 간편 보기에서도 숨기지 않음.
- **사업체 이름 = 내부 상세, `AX ↗` = 외부 새 창.** AX 기능을 이 앱에 다시 만들지 않는다.

## 4. 기술 구조 요약

| 영역 | 내용 |
|---|---|
| 프레임워크 | Next.js 16 (App Router, Turbopack), React 19, TypeScript |
| 스타일 | Tailwind v4 (`@theme inline`, base는 `@layer base`, 커스텀 유틸은 `@utility`) |
| 상태 | Zustand (`src/lib/store.ts`), 화면 조작은 `src/lib/actions.ts` 한 곳에서 |
| 데이터 | `src/lib/repo/` — `demo.ts`(localStorage), `supabase.ts`(LIVE, version 낙관적 잠금, soft delete) |
| 인증 | `src/proxy.ts` (Next 16의 middleware 대체), 허용 목록이 비어 있으면 모두 차단(fail-closed) |
| DB | `supabase/migrations/*.sql` — RLS: owner_id + allowed_users |
| AI | `src/lib/ai.ts` — 규칙 기반 3종만 (`docs/AI_ACTION_REGISTRY.md`) |
| 테마 | `src/lib/themes.ts` 단일 원본 → `<style id="dasom-themes">` |

주의할 점(실제로 겪은 문제):

- page.tsx에서는 임의의 named export를 할 수 없다.
- 'use client' 모듈의 상수를 서버 컴포넌트에서 import하면 안 된다(`lib/bootScript.ts` 분리 이유).
- `@layer` 밖에 둔 CSS는 Tailwind 유틸리티를 덮어쓴다.
- `(app)` 레이아웃·화면에서 `cookies()`·`headers()`를 읽지 않는다. 읽으면 모든 화면이 서버 렌더링이 되어
  메뉴를 누를 때마다 서버 왕복이 생긴다(2차에서 실제로 0.5초 이상 멈춤, D37). 비공개 값은 `/api/preset`처럼 별도 경로로 받는다.
  단위 테스트(`tests/unit/access.test.ts`)와 E2E(서버 2초 지연에도 1초 안에 화면 전환)로 검사한다.

## 5. 명령

```bash
npm run dev          # 개발 서버 (3000)
npm run typecheck    # 타입 검사
npm test             # 단위 테스트 (Vitest)
npm run test:db      # DB/RLS 테스트 (로컬 PostgreSQL 16 필요)
npm run build        # 운영 빌드
npx next start -p 3100 &   # E2E용 서버 (playwright.config.ts의 기본 포트)
npm run e2e          # Playwright E2E (모바일 360/390/430 + PC 1440)
```

## 6. 작업 완료 조건 (매 고도화 공통)

1. 다음 검사가 모두 통과해야 한다.
   - `typecheck`, `test`, `test:db`, `build`
   - 전체 `e2e`
2. 변경한 화면은 360px와 1440px에서 직접 캡처해 확인한다.
3. Q18–Q24를 다시 검증한다.
   - 대상: 모바일 동등성, 기기 전환 복귀, 상단 시계, 왼쪽 메뉴, 설정, 시각·터치, 배포.
4. 실행하지 못한 검사는 `NOT RUN`으로 적는다. 거짓으로 PASS를 적지 않는다.
5. 다음 문서를 갱신한다.
   - `docs/PROJECT_STATE.md`, `docs/QA_REPORT.md`, `docs/DECISIONS.md`
   - 변경이 있으면 `docs/ROUTE_INVENTORY.md`

## 7. 문서 지도

- `docs/PROJECT_MASTER_PLAN.md`: 목적, 범위, 단계, 성공 기준
- `docs/PROJECT_SPEC.md`: 화면별 기능 명세와 데이터 모델
- `docs/PROJECT_STATE.md`: 현재 상태, 미완료 항목, 다음 우선순위, 재개 방법
- `docs/DECISIONS.md`: 결정 기록과 기준서에서 벗어난 부분
- `docs/DESIGN_SYSTEM.md`: 토큰, 테마, 글꼴 인벤토리, 컴포넌트 규칙
- `docs/ROUTE_INVENTORY.md`: 경로, 진입 방법, 테스트 ID
- `docs/MOBILE_PARITY_MATRIX.md`: PC와 모바일 동등성, 기기 보기 상태표
- `docs/AI_ACTION_REGISTRY.md`: AI 기능 3종의 입력, 규칙, 표시
- `docs/QA_REPORT.md`: Q01–Q24 결과
- `docs/SETUP.md`: Supabase, 환경변수, 배포(GO-LIVE) 절차
- `docs/BACKLOG.md`: 나중에 할 일과 하지 않기로 한 일
