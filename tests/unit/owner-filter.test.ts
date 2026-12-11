import { describe, expect, it } from 'vitest';
import { matchesOwner, ownerPresetFor, readOwnerFilter } from '@/lib/domain';

/** 4차: 업무·일정·메모 공통 구분 필터 (D43) */
describe('구분 필터', () => {
  const biz = { business_id: 'b1', scope: null };
  const personal = { business_id: null, scope: 'personal' as const };
  const common = { business_id: null, scope: 'common' as const };
  const legacy = { business_id: null, scope: null }; // 예전 기록: 구분 없음 = 개인

  it('주소 값 읽기: 모르는 값·이상한 값은 전체', () => {
    expect(readOwnerFilter(null)).toBe('all');
    expect(readOwnerFilter('self')).toBe('self');
    expect(readOwnerFilter('personal')).toBe('personal');
    expect(readOwnerFilter('b1')).toBe('b1');
    expect(readOwnerFilter('<script>')).toBe('all');
    expect(readOwnerFilter('x'.repeat(65))).toBe('all');
  });

  it('개인·공통은 사업체 없는 기록을 모두 보여 주고, 분류는 바꾸지 않는다', () => {
    const rows = [biz, personal, common, legacy];
    expect(rows.filter((r) => matchesOwner(r, 'all'))).toHaveLength(4);
    expect(rows.filter((r) => matchesOwner(r, 'self'))).toEqual([personal, common, legacy]);
    expect(rows.filter((r) => matchesOwner(r, 'personal'))).toEqual([personal, legacy]);
    expect(rows.filter((r) => matchesOwner(r, 'common'))).toEqual([common]);
    expect(rows.filter((r) => matchesOwner(r, 'b1'))).toEqual([biz]);
    expect(rows.filter((r) => matchesOwner(r, 'b2'))).toEqual([]);
    expect(common.scope).toBe('common');
  });

  it('필터를 켠 채 새로 만들 때 기본 구분', () => {
    expect(ownerPresetFor('all')).toEqual({});
    expect(ownerPresetFor('self')).toEqual({});
    expect(ownerPresetFor('common')).toEqual({ scope: 'common' });
    expect(ownerPresetFor('b1')).toEqual({ business_id: 'b1' });
  });
});
