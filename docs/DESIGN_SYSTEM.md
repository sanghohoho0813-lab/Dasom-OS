# DESIGN SYSTEM — DASOM OS

원칙: 고급스럽고 단순하게, 모바일을 먼저 생각한다. 관리 프로그램이나 ERP처럼 보이지 않게 한다.

## 1. 색

- **테마 토큰** (`src/lib/themes.ts`, 8종)
  - 기본 6토큰: shell / primary / secondary / accent / highlight / soft.
  - 파생 토큰: canvas, softFg, activeBg.
  - 테마 목록:
    - Premium Lavender: 기본. primary `#7B5299`, secondary `#A987C9`, soft `#EDE4F5`, canvas `#F7F5FA`.
    - Canonical 7종: Deep Navy Blue, Navy Gold, Emerald Gold, Forest Sage, Deep Teal, Onyx Gold, Pure White.
- **중립 색**(테마와 관계없이 고정)
  - surface `#FFF`, surface-2와 surface-3, text / text-2 / text-3, border / border-strong.
- **의미색**(고정)
  - success, warning, danger, info, ai(보라 그라데이션).
  - AI 카드와 AI 버튼은 테마를 바꿔도 같은 AI 색을 쓴다.
- **사업체 색** 7종 (`BIZ_COLORS`)
  - 칩 배경과 글자 쌍으로만 쓴다.
- **대비 기준**(단위 테스트로 확인): 아래 조합은 모두 4.5:1 이상이다.
  - primary 위의 흰 글자
  - soft 위의 softFg
  - canvas 위의 text

## 2. 글꼴 인벤토리 (FONT_INVENTORY)

| 용도 | 글꼴 | 크기 | 굵기 |
|---|---|---|---|
| 전체(본문, 입력칸, 버튼) | Noto Sans KR Variable (`@fontsource-variable/noto-sans-kr`, 자체 호스팅) | root 16px(모바일) / 17px(PC) | 400 |
| 페이지 제목 | 같은 글꼴 | 1.625rem(모바일) / 1.875rem(PC) | 700 |
| 섹션 제목 | 같은 글꼴 | 1.0625–1.125rem | 700 |
| 목록 제목 | 같은 글꼴 | 1rem | 600 |
| 보조 문구 | 같은 글꼴 | 0.875rem 이상 | 400–500 |
| 숫자(시계, 요약) | 같은 글꼴, `tnum`(고정폭 숫자) | — | 600–800 |

- 글자 크기 설정: 작게(15/16px), 보통(16/17px), 크게(18/19px). 앞은 모바일, 뒤는 PC 값이다.
- 폴백 글꼴: 'Noto Sans KR', sans-serif.
- E2E에서 실제로 로딩되는지 확인한다. 입력칸에도 같은 글꼴이 적용된다.

## 3. 형태와 간격

- 모서리: 카드 22px, 버튼·입력칸 16px, 칩 999px, 바텀시트 위쪽 28px, PC 대화상자 24px.
- 그림자: `--elev-1/2/3`. 카드는 1, 떠 있는 버튼(FAB)·시트·메뉴는 3.
- 터치 영역은 최소 44px. 주요 버튼은 48px다.
- 모바일 하단 메뉴 높이 68px에 안전 영역(safe-area)을 더한다. 본문 아래 여백은 `--bottom-nav-h`로 확보한다.

## 4. 컴포넌트 규칙

- **카드 안에 카드를 넣지 않는다.** 목록은 카드 하나 안에서 구분선으로 나눈다.
- **한쪽 강조 테두리 금지.** 한쪽에만 두는 `border-l` 등은 소스 검사 결과 0건이다. 일정의 사업체 색은 점으로 표시한다.
- **배지**는 의미가 있을 때만 쓴다.
  - 쓰는 경우: DEMO 표시, 중요, 상태(진행 중/회신 대기), 사업체 칩, 운영 중/설립 준비.
- **오버레이**
  - 모바일: 아래에서 올라오는 시트. 전체 메뉴는 왼쪽에서 열리는 서랍.
  - PC: 가운데 대화상자.
  - 공통: 뒤로가기, Esc, 바깥 클릭으로 닫힌다. 포커스는 안에 갇히고, 닫으면 원래 자리로 돌아간다.
- **빈 화면**: 아이콘, 한 줄 설명, 다음 행동 버튼으로 구성한다.
- **토스트**: 결과를 한 줄로 알리고, 필요하면 `되돌리기`를 붙인다.
- **보기 방식**
  - 기본 보기: 파란 계열 + 목록 아이콘.
  - 간편하게 보기: 민트 계열 + 큰 글씨 아이콘.
  - 색만으로 구분하지 않는다. 체크 표시와 설명 문구를 함께 둔다.
- **움직임**: 기기 설정 / 켜기 / 줄이기. 기본값은 기기 설정(`prefers-reduced-motion`)을 따른다.

## 5. 시각 검증

- 캡처 경로: `qa-artifacts/screens/` (git 제외).
  - 360, 390, 430, 768, 1024, 1280, 1440, 1920px.
  - 테마 8종, 간편 보기, 업무 시트, 전체 메뉴, AI 패널, PC+모바일 동시 보기.
- 다시 만들기: `docs/QA_REPORT.md`의 "재현 방법"을 참고한다.
