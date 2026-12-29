/**
 * DASOM OS 테마 라이브러리 (단일 원본, SSOT)
 *
 * - 기본 테마: Premium Lavender (승인된 디자인 시안 색감)
 * - MD 기준서 Canonical 7종: Deep Navy Blue, Navy Gold, Emerald Gold,
 *   Forest Sage, Deep Teal, Onyx Gold, Pure White (각 6토큰 원값 그대로)
 *
 * 테마는 6개 토큰(shell/primary/secondary/accent/highlight/soft)과
 * 그로부터 파생된 셸·캔버스·히어로 토큰만 바꾼다.
 * 본문·카드·표·테두리·의미색(성공/경고/오류/AI)은 테마에 물들지 않는다.
 */

export type ThemeId =
  | 'lavender'
  | 'deep-navy-blue'
  | 'navy-gold'
  | 'emerald-gold'
  | 'forest-sage'
  | 'deep-teal'
  | 'onyx-gold'
  | 'pure-white';

export interface ThemeTokens {
  shell: string;
  primary: string;
  secondary: string;
  accent: string;
  highlight: string;
  soft: string;
}

export interface ThemeDef {
  id: ThemeId;
  name: string;
  group: 'default' | 'canonical';
  tokens: ThemeTokens;
  /** 셸(사이드바·전체 메뉴) 배경이 어두운지 */
  shellDark: boolean;
  /** 페이지 배경 (거의 중립) */
  canvas: string;
  /** soft 배경 위 글자/아이콘 색 (대비 4.5:1 이상) */
  softFg: string;
  /** 선택 상태 배경 (soft가 너무 옅은 테마 보정) */
  activeBg: string;
  /**
   * 테두리 없는 칩·검색칸의 가장자리 색. 페이지 배경과 칸 배경이 같은 흰색인 테마에서만 쓴다
   * (그 외 테마는 배경 차이로 구분되므로 투명, 4차 Red Team)
   */
  ctlEdge?: string;
}

/** 메뉴의 작은 제목('사업체 바로가기' 등) 색. 작은 글자이므로 배경과 4.5:1 이상(7차: 밝은 셸 3.6 → 5.4) */
export const shellLabelOf = (t: Pick<ThemeDef, 'shellDark'>): string => (t.shellDark ? '#AEB7C3' : '#6B6871');

export const THEMES: ThemeDef[] = [
  {
    id: 'lavender',
    name: 'Premium Lavender',
    group: 'default',
    tokens: {
      shell: '#FFFFFF',
      primary: '#7B5299',
      secondary: '#A987C9',
      accent: '#B47AAE',
      highlight: '#F2D6E6',
      soft: '#EDE4F5',
    },
    shellDark: false,
    // 라벤더는 포인트 색으로만, 바탕은 아이보리 계열 중립색
    canvas: '#F7F6F3',
    softFg: '#6A4487',
    activeBg: '#EDE4F5',
  },
  {
    id: 'deep-navy-blue',
    name: 'Deep Navy Blue',
    group: 'canonical',
    tokens: {
      shell: '#0B1830',
      primary: '#2457D6',
      secondary: '#1687A7',
      accent: '#17A889',
      highlight: '#E7C873',
      soft: '#DCE8F7',
    },
    shellDark: true,
    canvas: '#F5F7FB',
    softFg: '#1D49B5',
    activeBg: '#DCE8F7',
  },
  {
    id: 'navy-gold',
    name: 'Navy Gold',
    group: 'canonical',
    tokens: {
      shell: '#111A2D',
      primary: '#2847A7',
      secondary: '#A37A28',
      accent: '#D0A84B',
      highlight: '#F0D995',
      soft: '#EFE8D7',
    },
    shellDark: true,
    canvas: '#F7F6F2',
    softFg: '#233E92',
    activeBg: '#EFE8D7',
  },
  {
    id: 'emerald-gold',
    name: 'Emerald Gold',
    group: 'canonical',
    tokens: {
      shell: '#11332B',
      primary: '#0E7663',
      secondary: '#2C9277',
      accent: '#B4862A',
      highlight: '#E8CE88',
      soft: '#E2F0EA',
    },
    shellDark: true,
    canvas: '#F4F7F5',
    softFg: '#0B6454',
    activeBg: '#E2F0EA',
  },
  {
    id: 'forest-sage',
    name: 'Forest Sage',
    group: 'canonical',
    tokens: {
      shell: '#17352C',
      primary: '#356E58',
      secondary: '#73977E',
      accent: '#A58E4D',
      highlight: '#D9D2AA',
      soft: '#E5ECE5',
    },
    shellDark: true,
    canvas: '#F5F7F4',
    softFg: '#2C5E4A',
    activeBg: '#E5ECE5',
  },
  {
    id: 'deep-teal',
    name: 'Deep Teal',
    group: 'canonical',
    tokens: {
      shell: '#08323A',
      primary: '#087A83',
      secondary: '#1597A3',
      accent: '#D2704C',
      highlight: '#E9B59B',
      soft: '#DDEDEF',
    },
    shellDark: true,
    canvas: '#F3F7F8',
    softFg: '#05656D',
    activeBg: '#DDEDEF',
  },
  {
    id: 'onyx-gold',
    name: 'Onyx Gold',
    group: 'canonical',
    tokens: {
      shell: '#15171C',
      primary: '#343942',
      secondary: '#6A717C',
      accent: '#B89032',
      highlight: '#E0C76F',
      soft: '#E6E8EC',
    },
    shellDark: true,
    canvas: '#F5F5F6',
    softFg: '#2B2F37',
    activeBg: '#E6E8EC',
  },
  {
    id: 'pure-white',
    name: 'Pure White',
    group: 'canonical',
    tokens: {
      shell: '#FFFFFF',
      primary: '#171B20',
      secondary: '#343B44',
      accent: '#6B7680',
      highlight: '#D47A4A',
      soft: '#FAFAF8',
    },
    shellDark: false,
    canvas: '#FFFFFF',
    softFg: '#171B20',
    activeBg: '#EEF0F2',
    ctlEdge: '#D9DCE1',
  },
];

export const DEFAULT_THEME: ThemeId = 'lavender';

export function isThemeId(v: unknown): v is ThemeId {
  return typeof v === 'string' && THEMES.some((t) => t.id === v);
}

export function getTheme(id: ThemeId): ThemeDef {
  return THEMES.find((t) => t.id === id) ?? THEMES[0];
}

function themeVars(t: ThemeDef): string {
  const k = t.tokens;
  const shellFg = t.shellDark ? '#FFFFFF' : '#2A2732';
  const shellMuted = t.shellDark ? '#E5E7EB' : '#5F5A69';
  const shellLabel = shellLabelOf(t);
  const shellActiveBg = t.shellDark ? 'rgba(255,255,255,0.14)' : t.activeBg;
  const shellActiveFg = t.shellDark ? '#FFFFFF' : t.softFg;
  const shellBorder = t.shellDark ? 'rgba(255,255,255,0.10)' : '#ECEAE6';
  const shellIconActive = t.shellDark ? k.highlight : k.primary;
  return [
    `--t-shell:${k.shell}`,
    `--t-shell-fg:${shellFg}`,
    `--t-shell-muted:${shellMuted}`,
    `--t-shell-label:${shellLabel}`,
    `--t-shell-active-bg:${shellActiveBg}`,
    `--t-shell-active-fg:${shellActiveFg}`,
    `--t-shell-icon-active:${shellIconActive}`,
    `--t-shell-border:${shellBorder}`,
    `--t-primary:${k.primary}`,
    `--t-primary-fg:#FFFFFF`,
    `--t-secondary:${k.secondary}`,
    `--t-accent:${k.accent}`,
    `--t-highlight:${k.highlight}`,
    `--t-soft:${k.soft}`,
    `--t-soft-fg:${t.softFg}`,
    `--t-active-bg:${t.activeBg}`,
    `--t-canvas:${t.canvas}`,
    `--t-ctl-edge:${t.ctlEdge ?? 'transparent'}`,
  ].join(';');
}

/** 레이아웃 <style>에 삽입되는 테마 CSS (data-theme 속성 기준) */
export function buildThemeCss(): string {
  const base = `:root{${themeVars(getTheme(DEFAULT_THEME))}}`;
  const each = THEMES.map((t) => `html[data-theme="${t.id}"]{${themeVars(t)}}`).join('');
  return base + each;
}
