# PROJECT STATE — DASOM OS

- 갱신일: 2026-12-10
- 단계: **DEMO RC**. 가상 데이터로 모든 기능이 동작하고 로컬 검증을 통과했다.
- 브랜치: `claude/cool-thompson-t3l9j3`

## 1. 완료

- 앱 골격
  - 상단 시계(KST, 초 단위), PC 사이드바, 모바일 하단 메뉴와 왼쪽 전체 메뉴.
  - 빠른 설정과 설정 화면 동등성.
  - 기기 보기 4가지와 복귀.
- 화면: 홈 / 업무 / 일정 / 사업체(목록·상세) / 메모 / 설정 / 휴지통 / 로그인 / 온보딩.
- 데이터
  - DEMO는 localStorage, LIVE는 Supabase 저장소다(같은 인터페이스).
  - soft delete, version 충돌 처리, 탭 복귀·온라인 복귀·60초마다 동기화.
- 보안
  - proxy 인증 게이트, 허용 목록 fail-closed.
  - RLS(소유자와 허용 목록), 서버가 정하는 owner_id·version·시각.
  - 외부 링크는 http/https만 허용.
  - 보안 헤더(CSP, HSTS 등), 서비스 워커는 데이터를 캐시하지 않음.
  - 편집 충돌 보호(바꾼 칸만 저장), 완료 연타 방지, 로그인 후 외부 이동 차단.
- AI 3종(규칙 기반), 모드 표시, 데이터 부족 안내.
- 테마 8종, 글자 크기 3단계, 기본/간편 보기, 움직임 설정.
- PWA: 매니페스트와 아이콘, 운영 빌드에서 서비스 워커.
- 테스트: 단위 70개, DB/RLS(변형 시험 포함), E2E 179개(4개 뷰포트), 시각 캡처.
- 독립 Red Team 검토: High 2, Medium 5, Low 9건 발견 → 15건 수정, 1건은 유지하기로 결정(D24). `docs/QA_REPORT.md` §5
- 문서: CLAUDE.md, docs/*.

## 2. 하지 않은 것 / 확인하지 못한 것 (NOT RUN)

| 항목 | 이유 | 다음 행동 |
|---|---|---|
| Supabase 실서버 연결과 LIVE E2E | 프로젝트와 키가 없음(승인 필요) | SETUP §2–3 |
| 배포(Vercel 등)와 Q24 | 운영 배포 승인 전 | SETUP §4–5 |
| 실제 휴대폰 확인(회전, 키보드, 주소창, PWA 설치) | 실기기 없음 | 배포 후 실장님 휴대폰으로 확인 |
| 2기기 동시 수정 실측 | LIVE가 필요함 | GO-LIVE 점검표 |
| 법인설립시스템(startbiz.go.kr) 실제 접속 | 개발 환경 프록시가 차단함(403) | 배포 후 링크 클릭으로 확인. 주소는 공공 자료 3곳으로 확인함(DECISIONS D14) |
| 푸시 알림 | 범위 결정(D08) | BACKLOG B06 |

## 3. 다음 우선순위

1. 대표님 승인 → Supabase 프로젝트 생성 → 배포 → GO-LIVE 점검(Q24).
2. 저장소 비공개 전환(B02).
3. 실장님이 실제 데이터로 1주 사용한 뒤 기준값(회신 7일, 방치 14일)과 홈 정보량을 조정한다.

## 4. 작업 재개 방법

```bash
npm install
npm run typecheck && npm test && npm run test:db && npm run build
npx next start -p 3100 &
npm run e2e
```

재개 요청 예시: "DASOM OS 다음 단계 고도화해줘"
→ CLAUDE.md §1–2를 지키며 BACKLOG의 우선순위대로 진행한다.
