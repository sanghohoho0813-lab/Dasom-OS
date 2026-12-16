/** 모바일 키보드가 가리는 높이 계산(시트를 키보드 위로 올림, 5차) */
import { describe, expect, it } from 'vitest';
import { keyboardInset } from '@/components/ui/Overlay';

describe('keyboardInset', () => {
  it('키보드가 열리면 가려진 높이만큼 올리고, 보이는 높이 안에 들어가게', () => {
    expect(keyboardInset(844, { height: 520, offsetTop: 0 })).toEqual({ bottom: 324, maxHeight: 508 });
  });
  it('iOS처럼 보이는 영역이 아래로 밀려 있으면(offsetTop) 그만큼 덜 올린다', () => {
    expect(keyboardInset(844, { height: 520, offsetTop: 100 })).toEqual({ bottom: 224, maxHeight: 508 });
  });
  it('보이는 영역이 많이 밀려도(offsetTop이 커도) 키보드가 열린 것으로 본다', () => {
    // 키보드 300px, 보이는 영역 250px 아래로 이동 → 시트 아래끝은 보이는 영역 아래끝(바닥에서 50px)
    expect(keyboardInset(844, { height: 544, offsetTop: 250 })).toEqual({ bottom: 50, maxHeight: 532 });
    // 끝까지 밀리면 바닥에 붙는다(0), 그래도 키보드 열림
    expect(keyboardInset(844, { height: 544, offsetTop: 300 })).toEqual({ bottom: 0, maxHeight: 532 });
  });
  it('주소창 접힘 같은 작은 변화·키보드 없음·지원 안 함은 null', () => {
    expect(keyboardInset(844, { height: 790, offsetTop: 0 })).toBeNull();
    expect(keyboardInset(844, { height: 844, offsetTop: 0 })).toBeNull();
    expect(keyboardInset(844, { height: 790, offsetTop: 54 })).toBeNull();
    expect(keyboardInset(844, null)).toBeNull();
  });
});
