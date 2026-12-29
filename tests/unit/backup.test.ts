/**
 * 백업 파일 복원(B03) — 형식 읽기·검사와 DEMO 저장소 바꾸기·되돌리기
 * 테스트 데이터는 모두 가상 값이다(실제 사업체·개인정보 아님).
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { BACKUP_FORMAT, BACKUP_MAX_ROWS, buildBackup, parseBackup } from '@/lib/backup';
import { buildBasicSeed, buildSampleSeed } from '@/lib/repo/demoSeed';
import { createDemoRepo, demoBackupKey, demoKey, demoPristineKey } from '@/lib/repo/demo';
import { makeBusiness, makeEvent, makeNote, makeTask } from '@/lib/factory';
import type { DataSnapshot } from '@/lib/types';

class MemStorage {
  private m = new Map<string, string>();
  failOn: ((k: string) => boolean) | null = null;
  getItem(k: string) {
    return this.m.has(k) ? this.m.get(k)! : null;
  }
  setItem(k: string, v: string) {
    if (this.failOn?.(k)) throw new DOMException('quota', 'QuotaExceededError');
    this.m.set(k, String(v));
  }
  removeItem(k: string) {
    this.m.delete(k);
  }
  clear() {
    this.m.clear();
    this.failOn = null;
  }
}
const mem = new MemStorage();
(globalThis as unknown as { localStorage: MemStorage }).localStorage = mem;
beforeEach(() => mem.clear());

const NOW = new Date('2026-12-10T03:00:00.000Z');
const backupOf = (snap: DataSnapshot, mode: 'demo' | 'live' = 'demo') => buildBackup(snap, { mode, experience: mode === 'demo' ? 'sample' : null, appVersion: 'test', now: NOW });
const ok = (text: string) => {
  const r = parseBackup(text, { now: NOW });
  if (!r.ok) throw new Error(`예상 밖 거절: ${r.error}`);
  return r.backup;
};
const raw = (extra: Record<string, unknown>) => JSON.stringify({ app: 'DASOM OS', format: 1, ...extra });

describe('백업 파일 읽기: 정상 파일', () => {
  it('내보낸 파일을 그대로 다시 읽으면 같은 기록(예시 데이터 전체)', () => {
    const snap = buildSampleSeed(undefined, NOW);
    const b = ok(backupOf(snap));
    for (const t of ['businesses', 'milestones', 'contacts', 'links', 'tasks', 'events', 'notes'] as const) {
      expect(b.tables[t], t).toEqual(snap[t]);
    }
    expect(b.skipped).toBe(0);
    expect(b.sourceMode).toBe('demo');
    expect(b.exportedAt).toBe(NOW.toISOString());
    expect(b.counts.businesses).toBe(snap.businesses.filter((x) => !x.deleted_at).length);
  });

  it('형식 번호가 없는 예전(이번 버전 이전) 백업도 읽는다', () => {
    const snap = buildBasicSeed();
    const old = JSON.stringify({ app: 'DASOM OS', version: '1.0.0', exported_at: NOW.toISOString(), mode: 'demo', ...snap });
    expect(ok(old).tables.businesses).toHaveLength(5);
  });

  it('파일 앞의 BOM은 무시', () => {
    expect(ok('﻿' + backupOf(buildBasicSeed())).tables.businesses).toHaveLength(5);
  });
});

describe('백업 파일 읽기: 거절', () => {
  const cases: [string, string, RegExp][] = [
    ['JSON 아님', 'hello', /백업 파일이 아니에요/],
    ['다른 앱', JSON.stringify({ app: 'OTHER', tasks: [] }), /백업 파일이 아니에요/],
    ['배열', '[]', /백업 파일이 아니에요/],
    ['표가 배열이 아님', raw({ tasks: { a: 1 } }), /백업 파일이 아니에요/],
    ['더 새 형식', raw({ format: BACKUP_FORMAT + 1, businesses: [] }), /더 새 버전/],
    ['형식 번호가 이상함', raw({ format: 'x' }), /백업 파일이 아니에요/],
    ['기록 없음', raw({ businesses: [], tasks: [] }), /가져올 기록이 없는/],
    ['모두 잘못된 항목', raw({ tasks: [{ id: 'a' }, 5, null] }), /가져올 기록이 없는/],
  ];
  for (const [name, text, re] of cases) {
    it(name, () => {
      const r = parseBackup(text, { now: NOW });
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.error).toMatch(re);
    });
  }
  it('너무 큰 파일, 너무 많은 항목', () => {
    expect(parseBackup('x'.repeat(5 * 1024 * 1024 + 1)).ok).toBe(false);
    const many = Array.from({ length: BACKUP_MAX_ROWS + 1 }, (_, i) => ({ id: `n${i}`, body: 'x' }));
    const r = parseBackup(raw({ notes: many }));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(/너무 많아/);
  });
});

describe('백업 파일 읽기: 앱 입력 규칙으로 다시 검사', () => {
  const biz = { id: 'b1', name: '가상 사업체', created_at: NOW.toISOString(), updated_at: NOW.toISOString(), deleted_at: null, version: 3 };

  it('위험한 주소는 저장하지 않는다(javascript:, 아이디·비밀번호 포함)', () => {
    const b = ok(
      raw({
        businesses: [{ ...biz, external_ax_url: 'javascript:alert(1)' }, { ...biz, id: 'b2', external_ax_url: 'https://user:pw@ax.example.com' }],
        links: [
          { id: 'l1', business_id: 'b1', title: '나쁜 링크', url: 'javascript:alert(1)' },
          { id: 'l2', business_id: 'b1', title: '좋은 링크', url: 'ax.example.com/path' },
          { id: 'l3', business_id: 'b1', title: '데이터 주소', url: 'data:text/html,<script>1</script>' },
        ],
      }),
    );
    expect(b.tables.businesses.map((x) => x.external_ax_url)).toEqual([null, null]);
    expect(b.tables.links.map((l) => l.url)).toEqual(['https://ax.example.com/path']);
    expect(b.skipped).toBe(2);
  });

  it('알 수 없는 칸(비밀번호 등)은 버리고, __proto__로 객체를 오염시키지 않는다', () => {
    const text = `{"app":"DASOM OS","businesses":[{"id":"b1","name":"가상","password":"secret","info":{"ceo":"홍길동","bank_pw":"1234","__proto__":{"polluted":true}},"__proto__":{"polluted":true}}]}`;
    const b = ok(text);
    const row = b.tables.businesses[0] as unknown as Record<string, unknown>;
    expect(row.password).toBeUndefined();
    expect(b.tables.businesses[0].info).toEqual({ ceo: '홍길동' });
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    expect(Object.getPrototypeOf(row)).toBe(Object.prototype);
  });

  it('글자 수 제한, 잘못된 선택값은 기본값, 객체를 글자로 넣지 않음', () => {
    const b = ok(
      raw({
        tasks: [
          { id: 't1', title: 'x'.repeat(500), status: 'blocked', priority: 'urgent', memo: { a: 1 }, waiting_on: ['a'] },
        ],
      }),
    );
    const t = b.tables.tasks[0];
    expect(t.title).toHaveLength(200);
    expect(t.status).toBe('todo'); // 업무 상태는 4개만
    expect(t.priority).toBe('normal');
    expect(t.memo).toBeNull();
    expect(t.waiting_on).toBeNull();
    expect(t.scope).toBe('personal');
  });

  it('날짜·시각 형식 검사: 없는 날짜는 비우고, 날짜 없는 일정은 뺀다', () => {
    const b = ok(
      raw({
        tasks: [{ id: 't1', title: '가', due_on: '2026-02-30', due_time: '25:00', requested_on: '2026-12-01' }],
        events: [
          { id: 'e1', title: '날짜 없음' },
          { id: 'e2', title: '하루 종일', date: '2026-12-11', all_day: true, start_time: '10:00', reminder_minutes: 10 },
          { id: 'e3', title: '시간', date: '2026-12-11', start_time: '10:00', end_time: '09:00', reminder_minutes: 7 },
        ],
      }),
    );
    expect(b.tables.tasks[0]).toMatchObject({ due_on: null, due_time: null, requested_on: '2026-12-01' });
    expect(b.tables.events.map((e) => e.id)).toEqual(['e2', 'e3']);
    expect(b.tables.events[0]).toMatchObject({ all_day: true, start_time: null, reminder_minutes: null });
    expect(b.tables.events[1]).toMatchObject({ all_day: false, start_time: '10:00', end_time: null, reminder_minutes: null });
    expect(b.skipped).toBe(1);
  });

  it('상태와 맞지 않는 시각은 앱 규칙대로(완료가 아니면 완료 시각 없음, 회신 대기면 대기 시작 시각)', () => {
    const at = '2026-12-01T00:00:00.000Z';
    const b = ok(
      raw({
        tasks: [
          { id: 't1', title: '완료', status: 'done', updated_at: at },
          { id: 't2', title: '할 일', status: 'todo', completed_at: at, waiting_since: at },
          { id: 't3', title: '대기', status: 'waiting', updated_at: at },
          { id: 't4', title: '회신 받고 완료', status: 'done', updated_at: at, waiting_since: '2026-11-20T00:00:00.000Z' },
        ],
      }),
    );
    const [t1, t2, t3, t4] = b.tables.tasks;
    expect(t1.completed_at).toBe(at);
    expect(t2).toMatchObject({ completed_at: null, waiting_since: null });
    expect(t3.waiting_since).toBe(at);
    expect(t1.waiting_since).toBeNull();
    expect(t4.waiting_since).toBe('2026-11-20T00:00:00.000Z'); // 완료를 풀면 회신 대기로 돌아가게 남긴다
  });

  it('없는 사업체를 가리키면: 하위 항목은 빼고, 업무·일정·메모는 개인으로', () => {
    const b = ok(
      raw({
        businesses: [biz],
        milestones: [
          { id: 'm1', business_id: 'b1', title: '단계', status: 'done', done_on: '2026-12-01' },
          { id: 'm2', business_id: 'zz', title: '고아 단계' },
        ],
        contacts: [{ id: 'c1', business_id: 'zz', name: '가상 담당자' }],
        tasks: [{ id: 't1', title: '업무', business_id: 'zz', scope: null }],
        notes: [{ id: 'n1', body: '메모', business_id: 'b1', scope: 'common' }],
      }),
    );
    expect(b.tables.milestones.map((m) => m.id)).toEqual(['m1']);
    expect(b.tables.contacts).toHaveLength(0);
    expect(b.tables.tasks[0]).toMatchObject({ business_id: null, scope: 'personal' });
    expect(b.tables.notes[0]).toMatchObject({ business_id: 'b1', scope: null });
    expect(b.skipped).toBe(2);
  });

  it('id 형식이 이상하거나 겹치면 뺀다(주소에 쓰이는 값), 가리키는 항목이 없으면 연결만 푼다', () => {
    const b = ok(
      raw({
        tasks: [
          { id: '../etc', title: '경로' },
          { id: 't1', title: '첫째', spawned_task_id: 'nope', source_note_id: 'n1' },
          { id: 't1', title: '중복' },
        ],
        notes: [{ id: 'n1', body: '메모', converted_task_id: 'gone' }],
      }),
    );
    expect(b.tables.tasks.map((t) => t.title)).toEqual(['첫째']);
    expect(b.tables.tasks[0]).toMatchObject({ spawned_task_id: null, source_note_id: 'n1' });
    expect(b.tables.notes[0].converted_task_id).toBeNull();
    expect(b.skipped).toBe(2);
  });

  it('삭제된(휴지통) 항목도 그대로 가져오되 미리보기 개수에는 넣지 않는다', () => {
    const del = makeTask({ title: '지운 업무' });
    del.deleted_at = NOW.toISOString();
    const b = ok(raw({ tasks: [del, makeTask({ title: '남은 업무' })] }));
    expect(b.tables.tasks).toHaveLength(2);
    expect(b.counts.tasks).toBe(1);
  });

  it('실제 운영(LIVE)에서 내보낸 파일도 읽되 계정 id(owner_id)는 버린다', () => {
    const t = { ...makeTask({ title: '운영 업무' }), owner_id: 'u-123' };
    const b = ok(backupOf({ ...buildBasicSeed(), tasks: [t] }, 'live'));
    expect(b.sourceMode).toBe('live');
    expect((b.tables.tasks[0] as { owner_id?: unknown }).owner_id).toBeUndefined();
  });
});

describe('DEMO 저장소: 백업 파일로 바꾸기와 되돌리기', () => {
  const imported = () => ({ ...buildBasicSeed(), notes: [makeNote({ body: '가져온 메모' })] });

  it('사용자가 바꾼 기록이 있으면 백업 후 바꾸고, 표가 맞을 때만 되돌린다', async () => {
    const repo = createDemoRepo({ experience: 'basic' });
    await repo.load();
    await repo.insert('tasks', makeTask({ title: '내가 쓴 업무' }));
    const token = await repo.replaceAll!(imported());
    expect(token).toMatch(/^basic:/);
    let s = await repo.load();
    expect(s.tasks.map((t) => t.title)).not.toContain('내가 쓴 업무');
    expect(s.notes.map((n) => n.body)).toContain('가져온 메모');
    expect(await repo.restoreReset!('basic:0')).toBe(false);
    expect(await repo.restoreReset!(token)).toBe(true);
    s = await repo.load();
    expect(s.tasks.map((t) => t.title)).toContain('내가 쓴 업무');
    expect(s.notes.map((n) => n.body)).not.toContain('가져온 메모');
  });

  it('처음 상태(바꾼 것 없음)면 되돌릴 표가 없고, 예전 초기화 백업도 건드리지 않는다', async () => {
    const repo = createDemoRepo({ experience: 'basic' });
    await repo.load();
    await repo.insert('tasks', makeTask({ title: '초기화 전 기록' }));
    await repo.reset!(); // 사용자 기록 백업 + 처음 상태
    const before = mem.getItem(demoBackupKey('basic'));
    expect(mem.getItem(demoPristineKey('basic'))).toBe('1');
    expect(await repo.replaceAll!(imported())).toBeNull();
    expect(mem.getItem(demoBackupKey('basic'))).toBe(before);
    expect(mem.getItem(demoPristineKey('basic'))).toBeNull(); // 가져온 기록은 사용자 기록
  });

  it('저장 공간이 모자라면 아무것도 바꾸지 않는다(백업 실패·저장 실패 모두)', async () => {
    const repo = createDemoRepo({ experience: 'basic' });
    await repo.load();
    await repo.insert('events', makeEvent({ title: '내 일정', date: '2026-12-11' }));
    const cur = mem.getItem(demoKey('basic'));

    mem.failOn = (k) => k === demoBackupKey('basic');
    await expect(repo.replaceAll!(imported())).rejects.toThrow(/백업하지 못했어요/);
    expect(mem.getItem(demoKey('basic'))).toBe(cur);
    expect(mem.getItem(demoBackupKey('basic'))).toBeNull();

    mem.failOn = (k) => k === demoKey('basic');
    await expect(repo.replaceAll!(imported())).rejects.toThrow(/저장하지 못했어요/);
    mem.failOn = null;
    expect(mem.getItem(demoKey('basic'))).toBe(cur);
    expect(mem.getItem(demoBackupKey('basic'))).toBeNull(); // 실패한 가져오기의 백업은 남기지 않음
  });

  it('다른 체험의 기록은 건드리지 않는다', async () => {
    const sample = createDemoRepo({ experience: 'sample' });
    await sample.load();
    const sampleRaw = mem.getItem(demoKey('sample'));
    const basic = createDemoRepo({ experience: 'basic' });
    await basic.load();
    await basic.insert('businesses', makeBusiness({ name: '가상 추가 사업체' }));
    await basic.replaceAll!(imported());
    expect(mem.getItem(demoKey('sample'))).toBe(sampleRaw);
  });
});
