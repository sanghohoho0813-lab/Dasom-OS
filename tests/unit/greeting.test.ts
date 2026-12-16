/** 홈 인사말(D58) — 희망적인 문장 여러 개, 새로 고침마다 직전과 다른 문장 */
import { describe, expect, it } from 'vitest';
import { GREETINGS, pickGreeting } from '@/lib/greeting';

describe('인사말 목록', () => {
  it('10개 이상, 서로 다르고, 모바일 제목 두 줄 안에 들어가는 길이', () => {
    expect(GREETINGS.length).toBeGreaterThanOrEqual(10);
    expect(new Set(GREETINGS).size).toBe(GREETINGS.length);
    for (const g of GREETINGS) {
      expect(g.trim()).toBe(g);
      expect(g.length).toBeGreaterThan(0);
      expect(g.length).toBeLessThanOrEqual(18);
      expect(g).not.toMatch(/[.!?]$/); // 끝 문장부호 없이 통일
    }
  });
  it('시간대에 묶인 문장은 넣지 않는다(밤에 아침 인사가 나오지 않게)', () => {
    for (const g of GREETINGS) expect(g).not.toMatch(/아침|점심|저녁|밤|새벽|늦은 시간/);
  });
});

describe('pickGreeting', () => {
  const steps = Array.from({ length: 50 }, (_, i) => i / 50).concat([0, 0.999999, 1]);

  it('직전 문장은 다시 고르지 않는다(어떤 난수든)', () => {
    for (let last = 0; last < GREETINGS.length; last++) {
      for (const r of steps) {
        const i = pickGreeting(last, () => r);
        expect(i).not.toBe(last);
        expect(i).toBeGreaterThanOrEqual(0);
        expect(i).toBeLessThan(GREETINGS.length);
      }
    }
  });

  it('직전을 뺀 모든 문장이 나올 수 있다', () => {
    const last = 3;
    const seen = new Set(steps.map((r) => pickGreeting(last, () => r)));
    expect(seen.size).toBe(GREETINGS.length - 1);
  });

  it('처음이거나 저장된 값이 잘못되면 아무 문장이나(범위 안)', () => {
    for (const last of [null, -1, 99, 1.5, Number.NaN]) {
      for (const r of steps) {
        const i = pickGreeting(last as number | null, () => r);
        expect(i).toBeGreaterThanOrEqual(0);
        expect(i).toBeLessThan(GREETINGS.length);
      }
    }
    const all = new Set(steps.map((r) => pickGreeting(null, () => r)));
    expect(all.size).toBe(GREETINGS.length);
  });
});
