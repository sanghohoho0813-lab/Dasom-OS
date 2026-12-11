import { beforeEach, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parsePreset, PRESET_FALLBACK, presetForRequest } from '@/lib/preset';
import { buildBasicSeed, buildDemoSeed, buildSampleSeed } from '@/lib/repo/demoSeed';
import {
  adoptPresetNames,
  createDemoRepo,
  DEMO_V1_KEY,
  demoBackupKey,
  demoKey,
  EXPERIENCE_KEY,
  migrateV1,
  readExperience,
  V1_MIGRATED_KEY,
  V1_NOTICE_KEY,
} from '@/lib/repo/demo';
import { planPresetRegistration } from '@/lib/onboard';
import { makeBusiness } from '@/lib/factory';

/** 테스트용 메모리 localStorage */
class MemStorage {
  private m = new Map<string, string>();
  getItem(k: string) {
    return this.m.has(k) ? this.m.get(k)! : null;
  }
  setItem(k: string, v: string) {
    this.m.set(k, String(v));
  }
  removeItem(k: string) {
    this.m.delete(k);
  }
  clear() {
    this.m.clear();
  }
  keys() {
    return [...this.m.keys()];
  }
}
const mem = new MemStorage();
(globalThis as unknown as { localStorage: MemStorage }).localStorage = mem;

/** 테스트 전용 가상 프리셋(실제 이름 아님) */
const TEST_PRESET = parsePreset(
  JSON.stringify([{ name: '시험 사업체 일', ax_url: 'https://ax.example.com' }, { name: '시험 사업체 이' }, { name: '시험 사업체 삼' }, null, null]),
).list;

beforeEach(() => mem.clear());

describe('프리셋(비공개 환경변수)', () => {
  it('값이 없거나 잘못되면 자리표시 이름 5곳', () => {
    for (const raw of [undefined, '', 'not json', '{"a":1}']) {
      const r = parsePreset(raw);
      expect(r.custom).toBe(false);
      expect(r.list.map((p) => p.name)).toEqual(PRESET_FALLBACK.map((p) => p.name));
    }
  });
  it('자리 순서대로 이름·AX 주소만 받고 나머지는 기본값', () => {
    const r = parsePreset(JSON.stringify([{ name: '  시험 A  ', ax_url: 'ax.example.com' }, null, { name: '' }]));
    expect(r.custom).toBe(true);
    expect(r.list).toHaveLength(5);
    expect(r.list[0].name).toBe('시험 A');
    expect(r.list[0].ax_url).toBe('https://ax.example.com/');
    expect(r.list[1].name).toBe(PRESET_FALLBACK[1].name);
    expect(r.list[2].name).toBe(PRESET_FALLBACK[2].name);
    expect(r.list[3].kind).toBe('new_corp');
  });
  it('위험한 주소는 버린다 (javascript:, 아이디·비밀번호 포함)', () => {
    const r = parsePreset(JSON.stringify([{ name: 'a', ax_url: 'javascript:alert(1)' }, { name: 'b', ax_url: 'https://u:p@ax.example.com' }]));
    expect(r.list[0].ax_url).toBeNull();
    expect(r.list[1].ax_url).toBeNull();
  });
  it('프리셋에는 대표자·사업자번호·설립일 같은 기업 정보 필드가 없다', () => {
    const r = parsePreset(JSON.stringify([{ name: 'a', ceo: '홍길동', reg_no: '000-00-00000', founded_on: '2020-01-01' }]));
    const keys = Object.keys(r.list[0]);
    for (const k of ['ceo', 'reg_no', 'founded_on', 'info']) expect(keys).not.toContain(k);
    const seed = buildBasicSeed(r.list);
    for (const b of seed.businesses) expect(b.info).toEqual({});
  });
});

describe('DEMO 체험 분리', () => {
  it('기본 체험: 사업체 5곳, 업무·일정·메모·연락처 0건', () => {
    const s = buildBasicSeed(TEST_PRESET);
    expect(s.businesses).toHaveLength(5);
    expect(s.tasks).toHaveLength(0);
    expect(s.events).toHaveLength(0);
    expect(s.notes).toHaveLength(0);
    expect(s.contacts).toHaveLength(0);
    expect(s.businesses[0].external_ax_url).toBe('https://ax.example.com/');
    // 신설법인만 4단계 + 법인설립 바로가기, 기존 사업체에는 진행 단계를 만들지 않는다
    const newCorps = s.businesses.filter((b) => b.kind === 'new_corp');
    expect(newCorps).toHaveLength(2);
    expect(s.milestones).toHaveLength(8);
    expect(s.milestones.every((m) => newCorps.some((b) => b.id === m.business_id))).toBe(true);
    expect(s.milestones.every((m) => m.status === 'todo')).toBe(true);
    expect(s.links).toHaveLength(2);
  });
  it('예시 데이터 체험: 같은 5곳 + 적당한 예시, 기존 사업체의 등기·세무 상태는 만들지 않는다', () => {
    const s = buildSampleSeed(TEST_PRESET);
    expect(s.businesses.map((b) => b.name)).toEqual(buildBasicSeed(TEST_PRESET).businesses.map((b) => b.name));
    expect(s.tasks.length).toBeGreaterThan(0);
    expect(s.tasks.length).toBeLessThanOrEqual(12);
    expect(s.events.length).toBeLessThanOrEqual(6);
    expect(s.contacts).toHaveLength(0);
    const existingIds = s.businesses.filter((b) => b.kind === 'existing').map((b) => b.id);
    expect(s.milestones.some((m) => existingIds.includes(m.business_id))).toBe(false);
  });
  it('체험별로 다른 키에 저장하고, 전환해도 상대 기록은 그대로', async () => {
    const basic = createDemoRepo({ experience: 'basic', preset: TEST_PRESET });
    const sample = createDemoRepo({ experience: 'sample', preset: TEST_PRESET });
    const b = await basic.load();
    const t = buildSampleSeed(TEST_PRESET).tasks[0];
    await basic.insert('tasks', { ...t, business_id: b.businesses[0].id, title: '기본 체험에만' });
    const s = await sample.load();
    expect(s.tasks.some((x) => x.title === '기본 체험에만')).toBe(false);
    const again = await createDemoRepo({ experience: 'basic', preset: TEST_PRESET }).load();
    expect(again.tasks.map((x) => x.title)).toEqual(['기본 체험에만']);
  });
  it('초기화는 지금 체험만, 직전 기록은 백업해 두고 되돌릴 수 있다', async () => {
    const basic = createDemoRepo({ experience: 'basic', preset: TEST_PRESET });
    const sample = createDemoRepo({ experience: 'sample', preset: TEST_PRESET });
    const b = await basic.load();
    await sample.load();
    const sampleBefore = mem.getItem(demoKey('sample'));
    await basic.update('businesses', b.businesses[0].id, { name: '바꾼 이름' }, b.businesses[0].version);
    await basic.reset!();
    expect((await basic.load()).businesses[0].name).toBe('시험 사업체 일');
    expect(mem.getItem(demoBackupKey('basic'))).toContain('바꾼 이름');
    expect(mem.getItem(demoKey('sample'))).toBe(sampleBefore);
    expect(await basic.restoreReset!()).toBe(true);
    expect((await basic.load()).businesses[0].name).toBe('바꾼 이름');
  });
});

describe('예전 체험 기록(v1) 보존·이전', () => {
  it('v1은 지우거나 덮어쓰지 않고, 바꾸지 않은 가상 이름만 새 이름으로 옮긴다', async () => {
    const v1 = buildDemoSeed();
    // 예전 가상 이름으로 되돌린 v1 모양
    const legacy = ['가온테크', '다온플레이스', '다온컴퍼니', 'AX 신설법인', '뷰티 신설법인'];
    v1.businesses.forEach((b, i) => (b.name = legacy[i]));
    v1.businesses[1].name = '사용자가 바꾼 이름';
    v1.businesses[1].version = 3;
    v1.contacts.push({ ...v1.contacts[0], id: 'c1', business_id: v1.businesses[2].id, name: '김세무 (가상)', role: '담당 세무사', phone: null, email: null, memo: null, version: 1, created_at: '', updated_at: '', deleted_at: null });
    v1.milestones.push({ ...v1.milestones[0], id: 'm1', business_id: v1.businesses[2].id, title: '세무사 선임', status: 'doing', version: 1 });
    const raw = JSON.stringify(v1);
    mem.setItem(DEMO_V1_KEY, raw);

    expect(readExperience()).toBe('sample'); // 예전 기록이 보이도록
    const s = await createDemoRepo({ experience: 'sample', preset: TEST_PRESET }).load();
    expect(mem.getItem(DEMO_V1_KEY)).toBe(raw); // 원본 그대로
    expect(mem.getItem(V1_NOTICE_KEY)).toBe('1');
    const names = s.businesses.map((b) => b.name);
    expect(names[0]).toBe('시험 사업체 일');
    expect(names[1]).toBe('사용자가 바꾼 이름'); // 사용자 수정은 유지
    expect(names[2]).toBe('시험 사업체 삼');
    expect(names[4]).toBe('화장품 신설법인');
    expect(s.businesses[0].external_ax_url).toBe('https://ax.example.com/');
    // 실제 이름에 붙으면 사실처럼 보일 가상 기록은 복사본에서 뺀다
    expect(s.contacts.some((c) => c.name.includes('(가상)'))).toBe(false);
    expect(s.milestones.some((m) => m.business_id === s.businesses[2].id)).toBe(false);
    // 예전 가상 업무·일정·메모 중 '기존 사업체(아직 예전 이름)'에 붙은 손대지 않은 것만 뺀다
    const legacyIds = new Set([v1.businesses[0].id, v1.businesses[2].id]); // [1]은 사용자가 이름을 바꿈
    const seedTitles = ['세무사 회신 확인', '현장 진행 상황 업데이트', '사업자등록 서류 보완', '거래처 견적 회신 대기', '법인 관련 서류 확인 대기', '세무사 미팅', '주간 현장 회의', '사업장 계약 검토'];
    const dropped = v1.tasks.filter((t) => t.business_id && legacyIds.has(t.business_id) && t.version <= 1 && seedTitles.includes(t.title));
    expect(dropped.length).toBeGreaterThan(0);
    expect(s.tasks.length).toBe(v1.tasks.length - dropped.length);
    expect(s.tasks.some((t) => t.business_id === v1.businesses[3].id)).toBe(true); // 신설법인 예시는 그대로
  });

  it('v1 정리: 사용자가 고쳤거나 직접 만든 기록은 기존 사업체에 붙어 있어도 옮긴다', async () => {
    const v1 = buildDemoSeed();
    const legacy = ['가온테크', '다온플레이스', '다온컴퍼니', 'AX 신설법인', '뷰티 신설법인'];
    v1.businesses.forEach((b, i) => (b.name = legacy[i]));
    const edited = v1.tasks.find((t) => t.title === '현장 진행 상황 업데이트')!;
    edited.version = 2;
    v1.tasks.push({ ...edited, id: 'mine', title: '내가 만든 현장 업무', version: 1 });
    v1.events.push({ ...v1.events[0], id: 'ev-mine', business_id: v1.businesses[0].id, title: '세무사 미팅', version: 2 });
    mem.setItem(DEMO_V1_KEY, JSON.stringify(v1));
    const s = await createDemoRepo({ experience: 'sample', preset: TEST_PRESET }).load();
    expect(s.tasks.some((t) => t.id === edited.id)).toBe(true);
    expect(s.tasks.some((t) => t.id === 'mine')).toBe(true);
    expect(s.events.some((e) => e.id === 'ev-mine')).toBe(true);
  });

  it('v1 복사 저장이 실패하면 옮김 표시를 남기지 않고 다음에 다시 시도한다', async () => {
    mem.setItem(DEMO_V1_KEY, JSON.stringify(buildDemoSeed()));
    const orig = mem.setItem.bind(mem);
    let fail = true;
    mem.setItem = (k: string, v: string) => {
      if (fail && k === demoKey('sample') && v.length > 2000) {
        fail = false;
        throw new Error('QuotaExceededError');
      }
      orig(k, v);
    };
    try {
      expect(migrateV1(TEST_PRESET)).toBe(false);
      expect(mem.getItem(V1_MIGRATED_KEY)).toBeNull();
      expect(migrateV1(TEST_PRESET)).toBe(true);
      expect(mem.getItem(V1_MIGRATED_KEY)).not.toBeNull();
      expect(migrateV1(TEST_PRESET)).toBe(false); // 한 번만
    } finally {
      mem.setItem = orig;
    }
  });

  it('이름을 옮길 때 사용자가 고른 색·아이콘은 각각 유지한다', () => {
    const v1 = buildDemoSeed();
    v1.businesses[0].name = '가온테크';
    v1.businesses[0].icon = 'building'; // 예전 기본 아이콘 그대로
    v1.businesses[0].color = 'emerald' as typeof v1.businesses[0]['color']; // 사용자가 바꾼 색
    adoptPresetNames(v1, TEST_PRESET);
    expect(v1.businesses[0].name).toBe('시험 사업체 일');
    expect(v1.businesses[0].icon).toBe(TEST_PRESET[0].icon);
    expect(v1.businesses[0].color).toBe('emerald');
  });
  it('이미 v2 기록이 있으면 v1로 덮어쓰지 않고, 초기화해도 v1을 다시 복사하지 않는다', async () => {
    mem.setItem(DEMO_V1_KEY, JSON.stringify(buildDemoSeed()));
    const repo = createDemoRepo({ experience: 'sample', preset: TEST_PRESET });
    await repo.load();
    await repo.reset!();
    const after = await repo.load();
    expect(after.tasks.length).toBe(buildSampleSeed(TEST_PRESET).tasks.length);
    expect(after.businesses[0].name).toBe('시험 사업체 일');
  });
  it('처음 방문(예전 기록 없음)은 기본 체험', () => {
    expect(readExperience()).toBe('basic');
    expect(mem.getItem(EXPERIENCE_KEY)).toBe('basic');
  });
  it('자리표시 이름으로 저장된 기본 체험도 나중에 설정한 프리셋 이름으로 바뀐다(중복이면 그대로)', () => {
    const s = buildBasicSeed(PRESET_FALLBACK);
    expect(adoptPresetNames(s, TEST_PRESET)).toBe(true);
    expect(s.businesses[0].name).toBe('시험 사업체 일');
    const dup = buildBasicSeed(PRESET_FALLBACK);
    dup.businesses.push(makeBusiness({ name: '시험 사업체 이' }));
    adoptPresetNames(dup, TEST_PRESET);
    expect(dup.businesses[1].name).toBe(PRESET_FALLBACK[1].name);
  });
  it('자리표시 이름으로 먼저 열린 DEMO에 프리셋이 늦게 도착하면 아이콘·색도 기본값일 때만 따라간다', () => {
    const custom = parsePreset(JSON.stringify([{ name: '시험 사업체 일', icon: 'building', color: 'indigo' }, { name: '시험 사업체 이', icon: 'building', color: 'indigo' }])).list;
    const s = buildBasicSeed(PRESET_FALLBACK);
    s.businesses[1].color = 'green'; // 사용자가 바꾼 색
    adoptPresetNames(s, custom);
    expect(s.businesses[0]).toMatchObject({ name: '시험 사업체 일', icon: 'building', color: 'indigo' });
    expect(s.businesses[1]).toMatchObject({ name: '시험 사업체 이', icon: 'building', color: 'green' });
  });
});

describe('실제 운영 첫 등록(LIVE)', () => {
  const all = TEST_PRESET.map((p) => ({ slot: p.slot, name: p.name, selected: true }));
  it('선택한 5곳을 한 번에, 예시 업무·일정·메모 없이', () => {
    const plan = planPresetRegistration(TEST_PRESET, all, []);
    expect(plan.businesses).toHaveLength(5);
    expect(Object.keys(plan).sort()).toEqual(['businesses', 'links', 'milestones', 'skipped']);
    expect(plan.milestones).toHaveLength(8);
    expect(plan.skipped).toEqual([]);
  });
  it('이미 있는 이름·목록 안 중복은 건너뛴다', () => {
    const existing = [makeBusiness({ name: ' 시험 사업체 일 ', sort_order: 0 })];
    const choices = [...all, { slot: 1, name: '시험 사업체 이', selected: true }];
    const plan = planPresetRegistration(TEST_PRESET, choices, existing);
    expect(plan.businesses.map((b) => b.name)).toEqual(['시험 사업체 이', '시험 사업체 삼', 'AX 신설법인', '화장품 신설법인']);
    expect(plan.skipped).toEqual(['시험 사업체 일', '시험 사업체 이']);
    expect(plan.businesses[0].sort_order).toBe(1);
  });
  it('선택 해제·빈 이름은 만들지 않고, 고친 이름을 쓴다', () => {
    const choices = all.map((c, i) => ({ ...c, selected: i !== 1, name: i === 0 ? '고친 이름' : i === 2 ? '  ' : c.name }));
    const plan = planPresetRegistration(TEST_PRESET, choices, []);
    expect(plan.businesses.map((b) => b.name)).toEqual(['고친 이름', 'AX 신설법인', '화장품 신설법인']);
  });
});

describe('예시 데이터는 LIVE로 가지 않는다 (구조 검사)', () => {
  // LIVE 경로(Supabase 저장소·화면 조작·첫 등록 화면)는 DEMO 시드 생성기를 import하지 않는다.
  // 예시 업무·일정·메모는 demo.ts(localStorage) 안에서만 만들어진다.
  const read = (p: string) => readFileSync(join(process.cwd(), p), 'utf8');
  const liveFiles = ['src/lib/repo/supabase.ts', 'src/lib/actions.ts', 'src/components/Onboarding.tsx', 'src/lib/onboard.ts'];
  it.each(liveFiles)('%s는 시드 생성기를 쓰지 않음', (f) => {
    const src = read(f);
    expect(src).not.toMatch(/buildSampleSeed|buildDemoSeed|buildSeed\b|buildBasicSeed/);
  });
  it('시드 생성기를 쓰는 곳은 DEMO 저장소뿐', () => {
    expect(read('src/lib/repo/demo.ts')).toMatch(/buildSeed/);
  });
});

describe('요청별 프리셋 선택 (DEMO에서 실제 이름 숨김이 기본)', () => {
  const raw = JSON.stringify([{ name: '시험 사업체 일' }]);
  it('DEMO는 DASOM_PRESET_DEMO=true일 때만 실제 이름', () => {
    expect(presetForRequest({ raw, demoCookie: true, demoEnabled: true, presetDemo: undefined }).list[0].name).toBe(PRESET_FALLBACK[0].name);
    expect(presetForRequest({ raw, demoCookie: true, demoEnabled: true, presetDemo: 'false' }).list[0].name).toBe(PRESET_FALLBACK[0].name);
    expect(presetForRequest({ raw, demoCookie: true, demoEnabled: true, presetDemo: 'TRUE ' }).list[0].name).toBe(PRESET_FALLBACK[0].name);
    expect(presetForRequest({ raw, demoCookie: true, demoEnabled: true, presetDemo: 'true' }).list[0].name).toBe('시험 사업체 일');
  });
  it('LIVE(쿠키 없음)와, 데모가 꺼진 상태에서 남은 데모 쿠키는 LIVE로 보고 실제 이름을 쓴다(proxy와 같은 기준)', () => {
    expect(presetForRequest({ raw, demoCookie: false, demoEnabled: true, presetDemo: undefined }).list[0].name).toBe('시험 사업체 일');
    expect(presetForRequest({ raw, demoCookie: true, demoEnabled: false, presetDemo: 'false' }).list[0].name).toBe('시험 사업체 일');
  });
});

describe('체험 초기화 백업 보호', () => {
  it('처음 상태에서 다시 초기화해도 사용자 기록 백업을 덮어쓰지 않는다', async () => {
    const repo = createDemoRepo({ experience: 'basic', preset: TEST_PRESET });
    const s = await repo.load();
    await repo.insert('tasks', { ...buildSampleSeed(TEST_PRESET).tasks[0], business_id: s.businesses[0].id, title: '내 기록' });
    const t1 = await repo.reset!();
    expect(t1).toBeTruthy();
    const t2 = await repo.reset!(); // 바꾼 것 없이 한 번 더
    expect(t2).toBe(t1); // 같은 백업 유지
    expect(await repo.restoreReset!(t2 as string)).toBe(true);
    expect((await repo.load()).tasks.some((t) => t.title === '내 기록')).toBe(true);
  });
  it('되돌리기 표가 다르거나 없으면 복구하지 않는다', async () => {
    const repo = createDemoRepo({ experience: 'basic', preset: TEST_PRESET });
    await repo.load();
    await repo.insert('tasks', { ...buildSampleSeed(TEST_PRESET).tasks[0], business_id: null, title: '내 기록' });
    const token = await repo.reset!();
    expect(await repo.restoreReset!('basic:0')).toBe(false);
    expect(await repo.restoreReset!(null)).toBe(false);
    expect((await repo.load()).tasks.length).toBe(0);
    expect(await repo.restoreReset!(token as string)).toBe(true);
    expect(await repo.restoreReset!(token as string)).toBe(false); // 한 번만
  });
  it('바꾼 것이 없는 처음 상태를 초기화하면 되돌릴 백업이 없다', async () => {
    const repo = createDemoRepo({ experience: 'sample', preset: TEST_PRESET });
    await repo.load();
    expect(await repo.reset!()).toBeNull();
  });
});

describe('4차: 확정 이름 유지 · AX 주소 보완 분리 (D41)', () => {
  const NAMED = parsePreset(JSON.stringify([{ name: '시험 사업체 일', ax_url: 'https://ax.example.com' }, { name: '시험 사업체 이' }, { name: '시험 사업체 삼' }, null, null])).list;
  const AX = NAMED[0].ax_url;

  it('사용자가 직접 바꾼 이름은 프리셋(자리표시·실제 이름 모두)이 덮지 않는다', async () => {
    const repo = createDemoRepo({ experience: 'basic', preset: PRESET_FALLBACK });
    const s = await repo.load();
    await repo.update('businesses', s.businesses[0].id, { name: '내가 정한 이름' }, s.businesses[0].version);
    for (const p of [PRESET_FALLBACK, NAMED]) {
      const again = await createDemoRepo({ experience: 'basic', preset: p }).load();
      expect(again.businesses[0].name).toBe('내가 정한 이름');
    }
  });

  it('실제 이름이 한 번 반영된 뒤 자리표시 프리셋으로 열어도(옵트인 해제·프리셋 도착 전) 자리표시 이름으로 되돌아가지 않는다', async () => {
    await createDemoRepo({ experience: 'basic', preset: NAMED }).load();
    const s = await createDemoRepo({ experience: 'basic', preset: PRESET_FALLBACK }).load();
    expect(s.businesses.slice(0, 3).map((b) => b.name)).toEqual(['시험 사업체 일', '시험 사업체 이', '시험 사업체 삼']);
    expect(s.businesses[0].external_ax_url).toBe(AX);
  });

  it('같은 이름이 이미 있어도(사용자가 직접 입력) AX 주소는 비어 있을 때 한 번 채운다', async () => {
    const repo = createDemoRepo({ experience: 'basic', preset: PRESET_FALLBACK });
    const s = await repo.load();
    await repo.update('businesses', s.businesses[0].id, { name: '시험 사업체 일' }, s.businesses[0].version);
    const after = await createDemoRepo({ experience: 'basic', preset: NAMED }).load();
    expect(after.businesses[0]).toMatchObject({ name: '시험 사업체 일', external_ax_url: AX });
  });

  it('사용자가 지운 AX 주소는 새로고침·재접속해도 다시 채우지 않고, 직접 넣은 주소는 바꾸지 않는다', async () => {
    const repo = createDemoRepo({ experience: 'basic', preset: NAMED });
    const s = await repo.load();
    const b0 = s.businesses[0];
    expect(b0.external_ax_url).toBe(AX);
    await repo.update('businesses', b0.id, { external_ax_url: null }, b0.version);
    for (let i = 0; i < 2; i++) {
      const again = await createDemoRepo({ experience: 'basic', preset: NAMED }).load();
      expect(again.businesses[0].external_ax_url).toBeNull();
    }
    const r2 = createDemoRepo({ experience: 'basic', preset: NAMED });
    const cur = (await r2.load()).businesses[0];
    await r2.update('businesses', cur.id, { external_ax_url: 'https://my.example.com' }, cur.version);
    expect((await createDemoRepo({ experience: 'basic', preset: NAMED }).load()).businesses[0].external_ax_url).toBe('https://my.example.com');
  });

  it('지운 AX 주소는 초기화·복원 후 되돌리기로 돌아온 사업체에도 다시 채우지 않는다(Red Team)', async () => {
    const repo = createDemoRepo({ experience: 'basic', preset: NAMED });
    const s = await repo.load();
    const b0 = s.businesses[0];
    await repo.update('businesses', b0.id, { external_ax_url: null }, b0.version);
    // 초기화 → 새로 연 화면(새 사업체 id) → 되돌리기
    const token = (await repo.reset!()) || null;
    expect((await repo.load()).businesses[0].external_ax_url).toBe(AX); // 초기화한 새 기록은 처음 상태
    expect(await repo.restoreReset!(token)).toBe(true);
    const back = await createDemoRepo({ experience: 'basic', preset: NAMED }).load();
    expect(back.businesses[0].id).toBe(b0.id);
    expect(back.businesses[0].external_ax_url).toBeNull();
    // 백업 파일로 바꾸기 → 새로 연 화면 → 되돌리기
    const cur = await repo.load();
    const t2 = await repo.replaceAll!({ ...cur, businesses: cur.businesses.map((b) => ({ ...b, id: `${b.id}x` })) });
    await createDemoRepo({ experience: 'basic', preset: NAMED }).load();
    expect(await repo.restoreReset!(t2)).toBe(true);
    expect((await createDemoRepo({ experience: 'basic', preset: NAMED }).load()).businesses[0].external_ax_url).toBeNull();
  });

  it('관리자가 프리셋 주소를 바꾸면, 주소가 비어 있을 때만 새 주소를 한 번 채운다', async () => {
    const repo = createDemoRepo({ experience: 'basic', preset: NAMED });
    const s = await repo.load();
    await repo.update('businesses', s.businesses[0].id, { external_ax_url: null }, s.businesses[0].version);
    const moved = parsePreset(JSON.stringify([{ name: '시험 사업체 일', ax_url: 'https://ax2.example.com' }])).list;
    expect((await createDemoRepo({ experience: 'basic', preset: moved }).load()).businesses[0].external_ax_url).toBe(moved[0].ax_url);
    expect(moved[0].ax_url).not.toBe(AX);
  });

  it('초기화·체험 전환 뒤에도 실제 이름과 AX 주소가 유지된다(프리셋 기준)', async () => {
    const repo = createDemoRepo({ experience: 'basic', preset: NAMED });
    await repo.load();
    await repo.insert('tasks', { ...buildSampleSeed(NAMED).tasks[0], business_id: null, title: '내 기록' });
    await repo.reset!();
    const s = await repo.load();
    expect(s.businesses.map((b) => b.name).slice(0, 3)).toEqual(['시험 사업체 일', '시험 사업체 이', '시험 사업체 삼']);
    expect(s.businesses[0].external_ax_url).toBe(AX);
    const sample = await createDemoRepo({ experience: 'sample', preset: NAMED }).load();
    expect(sample.businesses[0].name).toBe('시험 사업체 일');
    expect((await createDemoRepo({ experience: 'basic', preset: NAMED }).load()).businesses[0].name).toBe('시험 사업체 일');
  });

  it('자리표시 이름이 든 백업을 복원해도, 실제 이름 프리셋이 있으면 다시 실제 이름으로 보인다(사용자 이름은 그대로)', async () => {
    const repo = createDemoRepo({ experience: 'basic', preset: NAMED });
    await repo.load();
    const file = buildBasicSeed(PRESET_FALLBACK);
    file.businesses[2].name = '사용자 이름';
    await repo.replaceAll!(file);
    const s = await repo.load();
    expect(s.businesses.map((b) => b.name).slice(0, 3)).toEqual(['시험 사업체 일', '시험 사업체 이', '사용자 이름']);
  });

  it('LIVE 첫 등록은 프리셋 이름·AX 주소 그대로 만든다', () => {
    const plan = planPresetRegistration(NAMED, NAMED.map((p) => ({ slot: p.slot, name: p.name, selected: true })), []);
    expect(plan.businesses[0]).toMatchObject({ name: '시험 사업체 일', external_ax_url: AX });
  });
});

describe('4차: 법인명 미정 표시 (D42)', () => {
  it('신설법인이 자리표시·가칭 이름이면 true, 정식 이름이나 기존 사업체면 false', async () => {
    const { isCorpNamePending } = await import('@/lib/domain');
    expect(isCorpNamePending({ kind: 'new_corp', name: 'AX 신설법인' })).toBe(true);
    expect(isCorpNamePending({ kind: 'new_corp', name: '화장품 신설법인' })).toBe(true);
    expect(isCorpNamePending({ kind: 'new_corp', name: '시험법인(가칭)' })).toBe(true);
    expect(isCorpNamePending({ kind: 'new_corp', name: '주식회사 시험법인' })).toBe(false);
    expect(isCorpNamePending({ kind: 'existing', name: '운영 사업체 A' })).toBe(false);
  });
});
