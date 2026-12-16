/**
 * DEMO → LIVE 옮기기 계획(D53) — 예시 제외, 사업체 연결, 구분 유지, 중복·재실행 방지, 덮어쓰기 없음.
 * 모든 이름·내용은 가상 값이다.
 */
import { describe, expect, it } from 'vitest';
import { buildBackup, parseBackup, type ParsedBackup } from '@/lib/backup';
import { makeBusiness, makeEvent, makeNote, makeTask } from '@/lib/factory';
import { buildBasicSeed, buildSampleSeed } from '@/lib/repo/demoSeed';
import { planTransfer, type LiveSnapshot } from '@/lib/transfer';
import type { DataSnapshot } from '@/lib/types';

const NOW = new Date('2026-12-16T03:00:00.000Z');

function parsed(snap: DataSnapshot, meta: { mode: 'demo' | 'live' | null; experience: 'basic' | 'sample' | null }): ParsedBackup {
  const r = parseBackup(buildBackup(snap, { ...meta, appVersion: 'test', now: NOW }), { now: NOW });
  if (!r.ok) throw new Error(r.error);
  return r.backup;
}

/** LIVE: 첫 등록을 마친 상태(시험 이름 3곳 + 신설법인 2곳), 업무 없음 */
function liveAfterOnboarding(): LiveSnapshot & { byName: (n: string) => string } {
  const names = ['시험 현장', '시험 공간', '시험 회사', 'AX 신설법인', '화장품 신설법인'];
  const businesses = names.map((name, i) => makeBusiness({ name, sort_order: i, kind: i >= 3 ? 'new_corp' : 'existing' }));
  return { businesses, tasks: [], events: [], notes: [], byName: (n) => businesses.find((b) => b.name === n)!.id };
}

/** DEMO 기본 체험에 사용자가 적은 기록(사업체 이름 하나는 LIVE와 같게 바꿈) */
function basicWithUserRecords() {
  const snap = buildBasicSeed();
  snap.businesses[0].name = '시험 현장'; // 사용자가 DEMO에서 바꾼 이름 = LIVE 이름
  const [a, b, , ax] = snap.businesses;
  snap.tasks.push(
    makeTask({ title: '개인 업무 하나', scope: 'personal' }),
    makeTask({ title: '공통 업무 하나', scope: 'common', due_on: '2026-12-20' }),
    makeTask({ title: '현장 견적 확인', business_id: a.id, due_on: '2026-12-18' }),
    makeTask({ title: '공간 계약 확인', business_id: b.id }),
    makeTask({ title: '신설 서류 준비', business_id: ax.id }),
    { ...makeTask({ title: '지운 업무', scope: 'personal' }), deleted_at: NOW.toISOString() },
  );
  snap.events.push(makeEvent({ title: '공통 일정', scope: 'common', date: '2026-12-19', start_time: '10:00' }));
  snap.notes.push(makeNote({ body: '현장 메모 한 줄', business_id: a.id }));
  return snap;
}

describe('planTransfer — 원본 확인', () => {
  it('LIVE에서 내보낸 파일과 출처를 알 수 없는 파일은 거절', () => {
    const snap = basicWithUserRecords();
    const live = liveAfterOnboarding();
    const fromLive = planTransfer(parsed(snap, { mode: 'live', experience: null }), live);
    expect(fromLive.ok).toBe(false);
    if (!fromLive.ok) expect(fromLive.error).toContain('실제 운영');
    const unknown = planTransfer(parsed(snap, { mode: null, experience: null }), live);
    expect(unknown.ok).toBe(false);
  });
});

describe('planTransfer — 기본 체험', () => {
  const snap = basicWithUserRecords();
  const live = liveAfterOnboarding();
  const plan = planTransfer(parsed(snap, { mode: 'demo', experience: 'basic' }), live, { now: NOW });
  if (!plan.ok) throw new Error('plan');

  it('개인·공통은 그대로, 이름이 같은 사업체는 자동 연결, 휴지통 항목은 제외', () => {
    const titles = plan.items.map((i) => i.label);
    expect(titles).toEqual(expect.arrayContaining(['개인 업무 하나', '공통 업무 하나', '현장 견적 확인', '공통 일정', '현장 메모 한 줄']));
    const t = (title: string) => plan.items.find((i) => i.label === title)!.row as { business_id: string | null; scope: string | null };
    expect(t('개인 업무 하나')).toMatchObject({ business_id: null, scope: 'personal' });
    expect(t('공통 업무 하나')).toMatchObject({ business_id: null, scope: 'common' });
    expect(t('공통 일정')).toMatchObject({ business_id: null, scope: 'common' });
    expect(t('현장 견적 확인')).toMatchObject({ business_id: live.byName('시험 현장'), scope: null });
    expect(t('현장 메모 한 줄')).toMatchObject({ business_id: live.byName('시험 현장') });
    expect(plan.skipped.find((s) => s.label === '지운 업무')?.reason).toBe('deleted');
  });

  it('이름이 다른 사업체는 몰래 개인으로 바꾸지 않고 선택을 기다림(기본 표시명이면 같은 자리를 제안만)', () => {
    expect(plan.needsChoice).toBe(true);
    expect(plan.skipped.find((s) => s.label === '공간 계약 확인')?.reason).toBe('needs-business');
    expect(plan.items.some((i) => (i.row as { scope: string | null }).scope === 'personal' && i.label === '공간 계약 확인')).toBe(false);
    const placeB = plan.businesses.find((b) => b.sourceName === '운영 사업체 B')!;
    expect(placeB.target).toBeNull();
    expect(placeB.suggestion).toBe(live.byName('시험 공간'));
    // 신설법인은 이름이 같아 자동 연결
    const ax = plan.businesses.find((b) => b.sourceName === 'AX 신설법인')!;
    expect(ax).toMatchObject({ target: live.byName('AX 신설법인'), how: 'same-name' });
  });

  it('사용자가 고르면 그대로 연결: 사업체 / 개인 / 옮기지 않음', () => {
    const src = parsed(snap, { mode: 'demo', experience: 'basic' });
    const b = src.tables.businesses.find((x) => x.name === '운영 사업체 B')!;
    const toBiz = planTransfer(src, live, { choices: { [b.id]: live.byName('시험 공간') } });
    if (!toBiz.ok) throw new Error('plan');
    expect(toBiz.needsChoice).toBe(false);
    expect((toBiz.items.find((i) => i.label === '공간 계약 확인')!.row as { business_id: string }).business_id).toBe(live.byName('시험 공간'));
    const toPersonal = planTransfer(src, live, { choices: { [b.id]: 'personal' } });
    if (!toPersonal.ok) throw new Error('plan');
    expect(toPersonal.items.find((i) => i.label === '공간 계약 확인')!.row).toMatchObject({ business_id: null, scope: 'personal' });
    const skip = planTransfer(src, live, { choices: { [b.id]: 'skip' } });
    if (!skip.ok) throw new Error('plan');
    expect(skip.skipped.find((s) => s.label === '공간 계약 확인')?.reason).toBe('business-skipped');
    // 없는 LIVE 사업체 id를 고르면 무시(선택을 기다림)
    const bogus = planTransfer(src, live, { choices: { [b.id]: 'no-such-business' } });
    if (!bogus.ok) throw new Error('plan');
    expect(bogus.needsChoice).toBe(true);
  });

  it('새 id로 넣고(LIVE 덮어쓰기 없음) 서버가 정할 칸은 비움, 항목 사이 연결은 끊음', () => {
    const srcIds = new Set([...snap.tasks, ...snap.events, ...snap.notes].map((r) => r.id));
    for (const i of plan.items) {
      expect(srcIds.has(i.row.id)).toBe(false);
      expect(i.row.version).toBe(1);
      expect(i.row.deleted_at).toBeNull();
      expect('owner_id' in i.row).toBe(false);
    }
    const task = plan.items.find((i) => i.kind === 'task')!.row as { spawned_task_id: unknown; source_note_id: unknown };
    expect(task.spawned_task_id).toBeNull();
    expect(task.source_note_id).toBeNull();
  });

  it('선택에서 뺀 항목은 옮기지 않음', () => {
    const src = parsed(snap, { mode: 'demo', experience: 'basic' });
    const id = src.tables.tasks.find((t) => t.title === '개인 업무 하나')!.id;
    const p = planTransfer(src, live, { exclude: new Set([id]) });
    if (!p.ok) throw new Error('plan');
    expect(p.skipped.find((s) => s.sourceId === id)?.reason).toBe('excluded');
  });

  it('LIVE에 이미 같은 항목이 있으면(휴지통 포함) 건너뜀 → 같은 파일로 다시 실행해도 중복 없음', () => {
    const after: LiveSnapshot = {
      ...live,
      tasks: plan.items.filter((i) => i.kind === 'task').map((i) => i.row as never),
      events: plan.items.filter((i) => i.kind === 'event').map((i) => i.row as never),
      notes: plan.items.filter((i) => i.kind === 'note').map((i) => ({ ...(i.row as object), deleted_at: NOW.toISOString() }) as never),
    };
    const again = planTransfer(parsed(snap, { mode: 'demo', experience: 'basic' }), after);
    if (!again.ok) throw new Error('plan');
    expect(again.items).toHaveLength(0);
    expect(again.skipped.filter((s) => s.reason === 'duplicate').length).toBe(plan.items.length);
  });

  it('같은 제목이라도 날짜나 구분이 다르면 다른 항목', () => {
    const s2 = buildBasicSeed();
    s2.tasks.push(makeTask({ title: '같은 제목', scope: 'personal' }), makeTask({ title: '같은 제목', scope: 'common' }), makeTask({ title: '같은 제목', scope: 'personal', due_on: '2026-12-31' }), makeTask({ title: '같은  제목 ', scope: 'personal' }));
    const p = planTransfer(parsed(s2, { mode: 'demo', experience: 'basic' }), liveAfterOnboarding());
    if (!p.ok) throw new Error('plan');
    expect(p.counts.task).toBe(3); // 공백만 다른 마지막 항목은 첫 항목과 같은 것으로 봄
  });
});

describe('planTransfer — 예시 데이터 체험', () => {
  it('예시로 만들어진 업무·일정·메모는 옮기지 않고, 사용자가 추가한 것만 옮김', () => {
    const snap = buildSampleSeed();
    snap.tasks.push(makeTask({ title: '내가 직접 적은 업무', scope: 'personal' }));
    const plan = planTransfer(parsed(snap, { mode: 'demo', experience: 'sample' }), liveAfterOnboarding());
    if (!plan.ok) throw new Error('plan');
    expect(plan.items.map((i) => i.label)).toEqual(['내가 직접 적은 업무']);
    const sampleCount = buildSampleSeed().tasks.length + buildSampleSeed().events.length + buildSampleSeed().notes.length;
    expect(plan.skipped.filter((s) => s.reason === 'sample').length).toBe(sampleCount);
  });

  it('체험을 알 수 없는 DEMO 파일도 예시는 빼고 계산', () => {
    const snap = buildSampleSeed();
    const plan = planTransfer(parsed(snap, { mode: 'demo', experience: null }), liveAfterOnboarding());
    if (!plan.ok) throw new Error('plan');
    expect(plan.items).toHaveLength(0);
  });
});
