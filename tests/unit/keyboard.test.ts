/** 모바일 키보드가 가리는 높이 계산(시트를 키보드 위로 올림, 5차) */
import { describe, expect, it } from 'vitest';
import { keyboardInset } from '@/components/ui/Overlay';

describe('keyboardInset', () => {
  it('키보드가 열리면 가려진 높이만큼', () => {
    expect(keyboardInset(844, { height: 520, offsetTop: 0 })).toBe(324);
  });
  it('iOS처럼 보이는 영역이 아래로 밀려 있으면(offsetTop) 그만큼 뺀다', () => {
    expect(keyboardInset(844, { height: 520, offsetTop: 100 })).toBe(224);
  });
  it('주소창 접힘 같은 작은 변화·키보드 없음·지원 안 함은 0', () => {
    expect(keyboardInset(844, { height: 790, offsetTop: 0 })).toBe(0);
    expect(keyboardInset(844, { height: 844, offsetTop: 0 })).toBe(0);
    expect(keyboardInset(844, null)).toBe(0);
  });
});
