import { describe, expect, it } from 'vitest';
import { anchorRecurrence, nextOccurrence } from '@/lib/dates';
import { changedFields, nextRecurringDue, safeNextPath, safeUrl } from '@/lib/domain';
import { makeBusiness, makeTask } from '@/lib/factory';

describe('safeNextPath — 로그인 후 외부 사이트로 보내지 않음', () => {
  it.each([
    ['/tasks?status=waiting', '/tasks?status=waiting'],
    ['/businesses/abc?tab=notes', '/businesses/abc?tab=notes'],
    ['/tasks?q=%EC%84%B8%EB%AC%B4%20%EC%82%AC', '/tasks?q=%EC%84%B8%EB%AC%B4%20%EC%82%AC'],
  ])('같은 사이트 경로 %s 허용', (input, out) => {
    expect(safeNextPath(input)).toBe(out);
  });
  it.each([
    null,
    '',
    'https://evil.example',
    '//evil.example',
    '/\\evil.example',
    '/%5Cevil.example',
    '/%09/evil.example',
    '/%0A/evil.example',
    '/\t/evil.example',
    '/%2F%2Fevil.example',
    'javascript:alert(1)',
    '/login',
    '/login?next=/x',
  ])('위험한 값 %s → /', (input) => {
    expect(safeNextPath(input as string | null)).toBe('/');
  });
  it('브라우저 해석과 같은 결과: 허용된 값은 항상 같은 출처', () => {
    for (const v of ['/%5Cevil.example', '/%09/evil.example', '/tasks', '/a/../b']) {
      const out = safeNextPath(v);
      expect(new URL(out, 'https://app.example').origin).toBe('https://app.example');
    }
  });
});

describe('safeUrl — 아이디·비밀번호가 든 주소 거부', () => {
  it('자격정보 포함 주소는 null', () => {
    expect(safeUrl('https://admin:S3cret!@ax.example.com/login')).toBeNull();
    expect(safeUrl('https://admin@ax.example.com')).toBeNull();
    expect(safeUrl('admin:pw@ax.example.com')).toBeNull();
  });
  it('일반 주소는 그대로 허용', () => {
    expect(safeUrl('ax.example.com/login')).toBe('https://ax.example.com/login');
    expect(safeUrl('https://ax.example.com/a?b=c@d')).toBe('https://ax.example.com/a?b=c@d');
  });
});

describe('changedFields — 바꾼 칸만 저장', () => {
  it('같은 값은 빼고 바뀐 값만 반환 (객체 키 순서 무관)', () => {
    const t = makeTask({ title: '원래 제목', memo: null, recurrence: { freq: 'weekly', interval: 1 } });
    const out = changedFields(t, { title: '원래 제목', memo: '새 메모', recurrence: { interval: 1, freq: 'weekly' } });
    expect(out).toEqual({ memo: '새 메모' });
  });
  it('undefined와 null은 같게 본다', () => {
    const t = makeTask({ title: 'a', memo: null });
    expect(changedFields(t, { memo: undefined })).toEqual({});
  });
  it('저장할 때 정리되는 차이(앞뒤 공백·줄바꿈 표기·빈 칸)는 바뀐 것이 아니다(7차)', () => {
    const b = makeBusiness({ name: '운영 사업체 A', short_name: null, info: { memo: '확인 필요', address: '' } });
    expect(changedFields(b, { name: ' 운영 사업체 A ', short_name: '', info: { memo: '확인 필요 ' } })).toEqual({});
    expect(changedFields(b, { info: { memo: '확인함' } })).toEqual({ info: { memo: '확인함' } });
    const t = makeTask({ title: 'a', memo: '한 줄\n두 줄' });
    expect(changedFields(t, { memo: '한 줄\r\n두 줄\n' })).toEqual({});
    expect(changedFields(t, { memo: '한 줄 두 줄' })).toEqual({ memo: '한 줄 두 줄' });
  });
});

describe('월간 반복 — 짧은 달 뒤에도 원래 일자로 복귀 (밀림 없음)', () => {
  it('31일 → 2월 28일 → 3월 31일 → 4월 30일', () => {
    let t = makeTask({ title: '월말 정리', due_on: '2027-01-31', recurrence: { freq: 'monthly', interval: 1 } });
    const seen: string[] = [];
    for (let i = 0; i < 3; i++) {
      const next = nextRecurringDue(t, t.due_on!)!;
      seen.push(next);
      t = makeTask({ title: t.title, due_on: next, recurrence: anchorRecurrence(t.recurrence, t.due_on) });
    }
    expect(seen).toEqual(['2027-02-28', '2027-03-31', '2027-04-30']);
  });
  it('연간 2월 29일 → 평년 2월 28일 → 윤년 2월 29일', () => {
    const rule = anchorRecurrence({ freq: 'yearly', interval: 1 }, '2028-02-29')!;
    expect(rule.day).toBe(29);
    expect(nextOccurrence(rule, '2028-02-29', '2028-02-29')).toBe('2029-02-28');
    expect(nextOccurrence(rule, '2031-02-28', '2031-02-28')).toBe('2032-02-29');
  });
  it('주간 반복에는 기준 일자를 붙이지 않음', () => {
    expect(anchorRecurrence({ freq: 'weekly', interval: 1 }, '2027-01-31')).toEqual({ freq: 'weekly', interval: 1 });
  });
});
