# ROUTE INVENTORY — DASOM OS

모든 앱 경로는 `src/app/(app)/` 아래에 있고 AppShell로 감싼다.
앱 화면은 모두 정적(○, 사업체 상세는 ●)이다. 요청 정보(cookies·headers)를 읽지 않는다(D37, 단위 테스트로 검사).
AppShell 구성: 상단 시계, 사이드바 또는 하단 메뉴, 전체 메뉴, 빠른 설정, 편집 시트, 토스트.

| 경로 | 화면 | PC 진입 | 모바일 진입 | 주요 testid | 주소 조건 | E2E |
|---|---|---|---|---|---|---|
| `/login` | 로그인 (서버 연결 배포) / 서버 미설정 안내(DEMO가 꺼진 배포만) | 직접 접속, 미인증 시 이동. **서버 미연결 + DEMO 허용이면 홈으로 이동**(D36) | 같음 | `login-page`, `login-not-configured`, `demo-enter` | `?next=`(같은 사이트 경로만), `?error=forbidden\|allowlist\|expired\|offline` | shell(첫 방문은 바로 홈) |
| `/` | 홈 | 사이드바 `홈`, 로고 | 하단 `홈`, 전체 메뉴, 로고 | `home`, `sample-banner`, `v1-notice`, `onboarding`(LIVE·사업체 0곳, 프리셋 받기 전 `onboarding-loading`), `home-summary`(`stat-today/-waiting/-week`, LIVE 첫 등록 전·기록 0이면 숨김), `overdue-section`, `priority-section`, `today-empty`, `quick-add`, `ai-briefing-open`, `ai-card`(결과 있을 때만), `priority-more`, `waiting-section`(있을 때만), `week-section`/`week-empty`(간편 보기는 오늘 일정이 있을 때만 `today-events`), `biz-section`, `home-biz-row`, `home-biz-ax`, `corp-name-pending`, `quick-add-owner`(빠른 추가 구분 → `quick-owner-sheet`) | — | tasks, device-ai, settings, experience |
| `/tasks` | 업무 | 사이드바 `업무` | 하단 `업무` | `tasks-page`, `task-search`, `status-chips`, `owner-filter`(`owner-filter-all`, `owner-filter-self`, `owner-filter-biz`(PC), `owner-filter-more` → `owner-sheet`·`owner-option`), `group-*`, `done-history`, `search-elsewhere`(다른 상태·다른 구분에 검색 결과가 있을 때), `ai-priority-open`(열린 업무가 있을 때만) | `?status=`, `?filter=today\|overdue`, `?biz=<id>\|self\|personal\|common`, `?q=` | tasks, owner-filter |
| `/calendar` | 일정 | 사이드바 `일정` | 하단 `일정` | `calendar-page`, `owner-filter`(업무와 같음), `month-grid`, `week-strip`, `day-*`, `day-panel`, `fab-event` | `?date=YYYY-MM-DD`, `?view=week`, `?biz=`(업무와 같음) | features, owner-filter |
| `/businesses` | 사업체 목록 | 사이드바 `사업체` | 하단 `사업체` | `businesses-page`, `biz-filter`, `biz-reorder`, `biz-row`, `biz-ax`(AX 주소 있을 때), `biz-add`, `personal-row`, `corp-name-pending` | — | features, experience, owner-filter |
| `/businesses/[id]` | 사업체 상세 | 사이드바 `사업체 바로가기`, 홈 사업체 현황 | 전체 메뉴 `사업체 바로가기`, 홈 | `business-detail`, `biz-title`, `corp-name-pending`, `biz-sample-note`(예시 데이터 체험), `biz-edit`, `ax-link`, `newcorp-summary`(`newcorp-progress`, `newcorp-current`, `startbiz-link`), `biz-next-add`, `biz-tab-*`, `milestones`, `links`, `contacts`, `basic-info` | `?tab=overview\|tasks\|events\|notes` | features, experience |
| `/notes` | 메모 | 사이드바 `메모` | 전체 메뉴 `메모` | `notes-page`, `owner-filter`(업무와 같음), `note-quick`, `note-list`, `search-elsewhere`(다른 구분에 있을 때), `fab-note` | `?biz=`(업무와 같음) | features, owner-filter |
| `/settings` | 설정 | 사이드바 `설정`, 빠른 설정 `전체 설정 열기` | 전체 메뉴 `설정`, 빠른 설정 | `settings-page`, `screen-settings`, `demo-experience-section`(`demo-exp-basic`, `demo-exp-sample`, `demo-exp-desc`, `demo-reset`, `#s-demo`), `ai-registry`, `export-json`, `export-csv`, `last-backup`(DEMO), `import-json`·`import-file`(DEMO: 백업 파일로 복원), `import-preview`(`import-summary`, `import-skipped`, `import-replace-note`, `import-apply`, `import-cancel`), `import-error`, `app-info`·`build-id`, `trash-link`, `data-mode`, `sign-out`(서버 연결 시), `account-local-only`(서버 미연결 시) | — | settings, experience, backup, version |
| `/settings/trash` | 휴지통 | 설정 > 데이터 | 같음 | `trash-page`, `trash-item`, `trash-restore`, `trash-purge` | — | tasks |
| `/manifest.webmanifest` | PWA 매니페스트 | — | — | — | — | — |
| `/sw.js` | 서비스 워커 (운영 빌드, 미리보기 프레임 밖) | — | — | — | — | — |
| `/api/preset` | (화면 없음) 사업체 프리셋 JSON. 앱 시작 때 한 번 호출 | — | — | — | DEMO: 기본 자리표시 이름(`DASOM_PRESET_DEMO=true`면 실제 이름). LIVE: 로그인·허용 계정만, 아니면 401. `Cache-Control: no-store` | 단위(access.test) |

## 오버레이 (주소 없음, 뒤로가기로 닫힘)

| 오버레이 | 여는 곳 | testid |
|---|---|---|
| 업무 편집 | FAB, 헤더 `업무 추가`, 업무 행, 빠른 추가 `자세히`, AI 항목 | `task-editor`(`task-title`, `owner-picker`, `task-due`, `task-priority`, `task-more`, `task-save`) |
| 일정 편집 | 일정 FAB / `일정 추가`, 일정 행 | `event-editor` |
| 메모 편집 | 메모 행 | `note-editor` |
| 사업체 편집 | `추가`, 상세 연필(이름부터), 상세 `기본 정보`의 `수정`(기본 정보부터) | `business-editor` |
| AI 정리 (탭 3개: 브리핑·우선순위·회신 점검) | 홈 `AI 브리핑`, 홈 AI 한 줄, 업무 `AI 우선순위` | `ai-panel`, `ai-tabs`, `ai-tab-briefing/-priority/-followup` |
| 전체 메뉴 (왼쪽) | 햄버거, 하단 `전체` | `nav-drawer` |
| 빠른 설정 | 헤더 톱니 | `settings-sheet` |
| 기기 미리보기 | 헤더 `기기 보기`, 설정의 기기 보기 | `preview-stage`, `preview-toolbar`, `preview-exit` |
| 구분 고르기(업무·일정·메모 필터) | `owner-filter-more` | `owner-sheet`(`owner-option`) |
| 빠른 추가 구분 | 홈 빠른 추가 `개인 ⌄` | `quick-owner-sheet` |
| 저장 위치 안내 | 상단 `DEMO · …`/`실제 운영` 표시(`mode-badge`) | `mode-info`(`mode-info-backup` → `/settings#s-data`) |

## 접근 제어 (`src/proxy.ts`)

- `/login`은 항상 공개된다.
- DEMO 쿠키가 있고 `NEXT_PUBLIC_ENABLE_DEMO`가 false가 아니면 통과한다. 이때 데이터는 localStorage만 쓴다.
- Supabase가 설정되지 않았고 DEMO가 허용되면 DEMO 쿠키를 심고 그대로 통과한다. `/login`은 홈으로 보낸다(D36).
- Supabase가 설정되지 않았고 DEMO도 꺼져 있으면 `/login`으로 보낸다(설정 안내 화면).
- 로그인하지 않았으면 `/login?next=<경로>`로 보낸다.
- `ALLOWED_EMAILS`가 비어 있으면 `/login?error=allowlist`로 보낸다(fail-closed).
- 허용 목록에 없는 이메일은 로그아웃시킨 뒤 `/login?error=forbidden`으로 보낸다.
- 정적 파일, 아이콘, 매니페스트, `sw.js`는 검사하지 않는다.

## 5차 추가 (2026-12-16)

- 새 화면·경로 없음.
- 편집 시트(`task-editor`·`event-editor`·`note-editor`·`business-editor`): 모바일 키보드가 열려 시트를 올린 동안 `data-keyboard="open"`(D54).
- 서버(LIVE) E2E: `tests/live/live.spec.ts` — `/login`(`login-*`), 홈 첫 등록(`onboarding`·`onb-biz`·`onb-register`), `/tasks`, `/calendar`, `/businesses`·상세, 두 기기 동기화·충돌, RLS(REST). 실행은 SETUP §7-2.
- 첫날 흐름 E2E: `tests/e2e/first-day.spec.ts`.
- 6차: 홈 `home-greeting`은 희망 문장 12개 중 하나(새로 고침마다 직전과 다른 문장, D58). E2E `tests/e2e/greeting.spec.ts`.
- LIVE E2E(로컬 Supabase): `tests/live/live.spec.ts` 10개 — 반복 업무 완료(`fab` → `task-more` → `task-recurrence` `매주` → `task-check`)가 서버에 남는지 포함(D57). 경로 변경 없음.

## 7차 추가 (2026-12-29)

- 새 화면·메뉴·경로 없음.
- `/login`: `?error=expired`(로그인이 풀림, `next`로 보던 화면 복귀), `?error=offline`(인증 서버에 닿지 못함, `login-retry`로 다시 시도). 쓰던 내용이 남아 있으면 함께 알린다.
- 편집 시트 4종: `draft-notice`(`draft-resume`, `draft-discard`). 닫힘 안내는 토스트 `toast-action`(`이어 쓰기`).
- 상단 `mode-badge`: 서버에 닿지 못하면 `data-offline`(`연결 안 됨`), `mode-info`에 이유와 저장되지 않는다는 안내.
- `/notes`: 60건씩, `note-more`(더 보기). 전체 메뉴 `drawer-greeting`.
- E2E: `tests/e2e/drafts.spec.ts`, 서버: `tests/live/network.spec.ts`. 사업체·찾기: `business.spec.ts`, 한 주 사용: `week.spec.ts`, 태블릿·눕힌 폰: `sizes.spec.ts`.
