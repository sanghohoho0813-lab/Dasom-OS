# ROUTE INVENTORY — DASOM OS

모든 앱 경로는 `src/app/(app)/` 아래에 있고 AppShell로 감싼다.
AppShell 구성: 상단 시계, 사이드바 또는 하단 메뉴, 전체 메뉴, 빠른 설정, 편집 시트, 토스트.

| 경로 | 화면 | PC 진입 | 모바일 진입 | 주요 testid | 주소 조건 | E2E |
|---|---|---|---|---|---|---|
| `/login` | 로그인 / 서버 미설정 안내 / DEMO 진입 | 직접 접속, 미인증 시 이동 | 같음 | `login-page`, `login-not-configured`, `demo-enter` | `?next=`(같은 사이트 경로만), `?error=forbidden\|allowlist\|expired` | shell |
| `/` | 홈 | 사이드바 `홈`, 로고 | 하단 `홈`, 전체 메뉴, 로고 | `home`, `overdue-section`, `home-summary`, `quick-add`, `priority-section`, `waiting-check-section`, `week-section`, `ai-card`, `biz-section` | — | tasks, device-ai, settings |
| `/tasks` | 업무 | 사이드바 `업무` | 하단 `업무` | `tasks-page`, `task-search`, `status-chips`, `biz-chips`, `group-*`, `done-history`, `ai-priority-open` | `?status=`, `?filter=today\|overdue`, `?biz=<id>\|personal\|common`, `?q=` | tasks |
| `/calendar` | 일정 | 사이드바 `일정` | 하단 `일정` | `calendar-page`, `month-grid`, `week-strip`, `day-*`, `day-panel`, `fab-event` | `?date=YYYY-MM-DD`, `?view=week` | features |
| `/businesses` | 사업체 목록 | 사이드바 `사업체` | 하단 `사업체` | `businesses-page`, `biz-filter`, `biz-reorder`, `biz-row`, `biz-add`, `personal-row` | — | features |
| `/businesses/[id]` | 사업체 상세 | 사이드바 `사업체 바로가기`, 홈 사업체 현황 | 전체 메뉴 `사업체 바로가기`, 홈 | `business-detail`, `biz-edit`, `ax-link`, `biz-tab-*`, `milestones`, `links`, `contacts`, `basic-info` | `?tab=overview\|tasks\|events\|notes` | features |
| `/notes` | 메모 | 사이드바 `메모` | 전체 메뉴 `메모` | `notes-page`, `note-quick`, `note-list`, `fab-note` | — | features |
| `/settings` | 설정 | 사이드바 `설정`, 빠른 설정 `전체 설정 열기` | 전체 메뉴 `설정`, 빠른 설정 | `settings-page`, `screen-settings`, `ai-registry`, `export-json`, `export-csv`, `trash-link`, `demo-reset`, `sign-out` | — | settings |
| `/settings/trash` | 휴지통 | 설정 > 데이터 | 같음 | `trash-page`, `trash-item`, `trash-restore`, `trash-purge` | — | tasks |
| `/manifest.webmanifest` | PWA 매니페스트 | — | — | — | — | — |
| `/sw.js` | 서비스 워커 (운영 빌드, 미리보기 프레임 밖) | — | — | — | — | — |

## 오버레이 (주소 없음, 뒤로가기로 닫힘)

| 오버레이 | 여는 곳 | testid |
|---|---|---|
| 업무 편집 | FAB, 헤더 `업무 추가`, 업무 행, 빠른 추가 `자세히`, AI 항목 | `task-editor` |
| 일정 편집 | 일정 FAB / `일정 추가`, 일정 행 | `event-editor` |
| 메모 편집 | 메모 행 | `note-editor` |
| 사업체 편집 | `추가`, 상세 `수정` | `business-editor` |
| AI 결과 | 홈 AI 카드, 업무 `AI 우선순위` | `ai-panel` |
| 전체 메뉴 (왼쪽) | 햄버거, 하단 `전체` | `nav-drawer` |
| 빠른 설정 | 헤더 톱니 | `settings-sheet` |
| 기기 미리보기 | 헤더 `기기 보기`, 설정의 기기 보기 | `preview-stage`, `preview-toolbar`, `preview-exit` |

## 접근 제어 (`src/proxy.ts`)

- `/login`은 항상 공개된다.
- DEMO 쿠키가 있고 `NEXT_PUBLIC_ENABLE_DEMO`가 false가 아니면 통과한다. 이때 데이터는 localStorage만 쓴다.
- Supabase가 설정되지 않았으면 `/login`으로 보낸다(설정 안내 화면).
- 로그인하지 않았으면 `/login?next=<경로>`로 보낸다.
- `ALLOWED_EMAILS`가 비어 있으면 `/login?error=allowlist`로 보낸다(fail-closed).
- 허용 목록에 없는 이메일은 로그아웃시킨 뒤 `/login?error=forbidden`으로 보낸다.
- 정적 파일, 아이콘, 매니페스트, `sw.js`는 검사하지 않는다.
