import { describe, expect, it } from 'vitest';
import { AI_ACTIONS, AI_MODE_LABEL, runFollowupCheck, runPriority, runTodayBriefing } from '@/lib/ai';
import { overdueTasks, waitingNeedingCheck } from '@/lib/domain';
import { makeBusiness, makeEvent, makeMilestone, makeTask } from '@/lib/factory';
import { buildDemoSeed } from '@/lib/repo/demoSeed';

const NOW = new Date('2026-12-10T01:00:00Z'); // KST 10:00
const TODAY = '2026-12-10';

describe('AI 공통 원칙', () => {
  it('모든 기능이 규칙 기반이며 운영 모드를 표시', () => {
    for (const def of Object.values(AI_ACTIONS)) expect(def.method).toBe('RULE');
    expect(runTodayBriefing({ tasks: [], events: [], businesses: [], milestones: [], now: NOW }).mode).toBe(AI_MODE_LABEL);
  });
  it('데이터가 없으면 부족하다고 말한다 (지어내지 않음)', () => {
    const empty = { tasks: [], events: [], businesses: [], milestones: [], now: NOW };
    expect(runTodayBriefing(empty).insufficient).toBeTruthy();
    expect(runTodayBriefing(empty).sections).toHaveLength(0);
    expect(runPriority(empty).insufficient).toBeTruthy();
  });
  it('같은 입력 → 같은 결과 (결정적)', () => {
    const seed = buildDemoSeed(NOW);
    const input = { ...seed, now: NOW };
    const a = runPriority(input);
    const b = runPriority(input);
    expect(a.sections).toEqual(b.sections);
  });
});

describe('AI 결과가 실제 데이터와 일치', () => {
  const seed = buildDemoSeed(NOW);
  const input = { tasks: seed.tasks, events: seed.events, businesses: seed.businesses, milestones: seed.milestones, now: NOW };

  it('브리핑의 지난 마감·회신 확인 수 = 도메인 계산', () => {
    const r = runTodayBriefing(input);
    const overdue = overdueTasks(seed.tasks, TODAY).length;
    const checks = waitingNeedingCheck(seed.tasks, TODAY).length;
    if (overdue) expect(r.headline).toContain(`지난 마감 ${overdue}건`);
    if (checks) expect(r.headline).toContain(`회신 확인 ${checks}건`);
    for (const sec of r.sections) for (const it of sec.items) if (it.target?.kind === 'task') expect(seed.tasks.some((t) => t.id === it.target!.id)).toBe(true);
  });

  it('누락 점검: 오래 방치된 업무·회신 대기를 찾는다', () => {
    const biz = makeBusiness({ name: '테스트', kind: 'new_corp', status: 'preparing' });
    const stale = makeTask({ title: '방치', created_at: '2026-11-01T00:00:00Z' });
    const w = makeTask({ title: '대기', status: 'waiting', requested_on: '2026-11-20' });
    const ms = makeMilestone({ business_id: biz.id, title: '법인 등기', status: 'doing' });
    const r = runFollowupCheck({ tasks: [stale, w], events: [makeEvent({ title: 'e', date: TODAY })], businesses: [biz], milestones: [ms], now: NOW });
    const titles = r.sections.flatMap((s) => s.items.map((i) => i.title)).join('|');
    expect(titles).toContain('대기');
    expect(titles).toContain('방치');
    expect(titles).toContain('테스트');
  });
});
