import { describe, expect, it } from 'vitest';
import { THEMES, buildThemeCss, DEFAULT_THEME, shellLabelOf } from '@/lib/themes';

function lum(hex: string) {
  const n = hex.replace('#', '');
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(n.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
const contrast = (a: string, b: string) => {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};

describe('테마 시스템', () => {
  it('기본 Premium Lavender + MD 기준 7종 = 8개', () => {
    expect(DEFAULT_THEME).toBe('lavender');
    expect(THEMES.map((t) => t.id)).toEqual(['lavender', 'deep-navy-blue', 'navy-gold', 'emerald-gold', 'forest-sage', 'deep-teal', 'onyx-gold', 'pure-white']);
  });
  it('MD Canonical 원값 유지 (예: Deep Navy Blue)', () => {
    const t = THEMES.find((x) => x.id === 'deep-navy-blue')!;
    expect(t.tokens).toEqual({ shell: '#0B1830', primary: '#2457D6', secondary: '#1687A7', accent: '#17A889', highlight: '#E7C873', soft: '#DCE8F7' });
  });
  it('CSS에 모든 테마 선택자 포함', () => {
    const css = buildThemeCss();
    for (const t of THEMES) expect(css).toContain(`html[data-theme="${t.id}"]`);
  });
  it.each(THEMES.map((t) => [t.id, t] as const))('%s: 글자 대비 4.5:1 이상', (_id, t) => {
    expect(contrast(t.tokens.primary, '#FFFFFF')).toBeGreaterThanOrEqual(4.5); // 기본 버튼
    expect(contrast(t.softFg, t.activeBg)).toBeGreaterThanOrEqual(4.5); // 선택 상태
    expect(contrast(t.softFg, '#FFFFFF')).toBeGreaterThanOrEqual(4.5); // 링크·강조 글자
    expect(contrast('#1E1C23', t.canvas)).toBeGreaterThanOrEqual(4.5); // 본문
    expect(contrast(shellLabelOf(t), t.tokens.shell)).toBeGreaterThanOrEqual(4.5); // 메뉴의 작은 제목
  });
});
