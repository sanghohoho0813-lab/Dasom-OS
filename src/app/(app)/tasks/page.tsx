'use client';
/**
 * 업무 — 상태 4가지(할 일/진행 중/회신 대기/완료)만 사용. 칸반·프로젝트 관리 없음.
 * 주소 조건: ?status=todo|doing|waiting|done  ?filter=today|overdue  ?biz=<id>|personal|common  ?q=
 */
import { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { ClipboardCheck, ListOrdered, Search, X } from 'lucide-react';
import { todayKst, formatKDate } from '@/lib/dates';
import { STATUS_LABEL, TASK_GROUP_LABEL, alive, groupOpenTasks, sortBusinesses, waitingInfo } from '@/lib/domain';
import { useToday } from '@/lib/hooks';
import { useData } from '@/lib/store';
import { ui } from '@/lib/ui';
import type { Task, TaskStatus } from '@/lib/types';
import { TaskRow } from '@/components/items';
import { Fab } from '@/components/ui/Fab';
import { Button, Card, Chip, EmptyState, PageTitle } from '@/components/ui/primitives';

type StatusFilter = 'open' | TaskStatus;
const STATUS_TABS: { value: StatusFilter; label: string }[] = [
  { value: 'open', label: '진행할 업무' },
  { value: 'todo', label: STATUS_LABEL.todo },
  { value: 'doing', label: STATUS_LABEL.doing },
  { value: 'waiting', label: STATUS_LABEL.waiting },
  { value: 'done', label: STATUS_LABEL.done },
];
const DONE_PAGE = 30;

function TasksInner() {
  const sp = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const today = useToday();
  const tasks = useData((s) => s.tasks);
  const businesses = useData((s) => s.businesses);
  const [doneLimit, setDoneLimit] = useState(DONE_PAGE);

  const statusParam = sp.get('status');
  const status: StatusFilter = (STATUS_TABS.some((t) => t.value === statusParam) ? statusParam : 'open') as StatusFilter;
  const special = sp.get('filter'); // today | overdue
  const biz = sp.get('biz');
  const urlQ = sp.get('q') ?? '';
  // 검색어는 입력 즉시 반영하고, 주소(뒤로가기·새로고침 유지)는 잠시 뒤 갱신
  const [q, setQ] = useState(urlQ);
  const lastUrlQ = useRef(urlQ);
  if (urlQ !== lastUrlQ.current) {
    lastUrlQ.current = urlQ;
    if (urlQ !== q) setQ(urlQ);
  }

  const setParam = (patch: Record<string, string | null>) => {
    // 지연 갱신(검색어)이 그 사이 바뀐 필터를 덮어쓰지 않도록 항상 현재 주소 기준으로 합친다
    const next = new URLSearchParams(window.location.search);
    for (const [k, v] of Object.entries(patch)) {
      if (v === null || v === '') next.delete(k);
      else next.set(k, v);
    }
    const s = next.toString();
    router.replace(s ? `${pathname}?${s}` : pathname, { scroll: false });
  };

  useEffect(() => {
    if (q === (sp.get('q') ?? '')) return;
    const t = window.setTimeout(() => setParam({ q }), 300);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);

  // 휴지통으로 보낸 사업체라도 남아 있는 열린 업무가 있으면 필터로 찾을 수 있게 둔다
  const bizList = useMemo(() => {
    const openBizIds = new Set(tasks.filter((t) => !t.deleted_at && t.status !== 'done' && t.business_id).map((t) => t.business_id));
    return sortBusinesses(
      businesses.filter((b) =>
        b.deleted_at ? b.id === biz || openBizIds.has(b.id) : b.status !== 'inactive' || b.id === biz,
      ),
    );
  }, [businesses, tasks, biz]);

  const base = useMemo(() => {
    let list = alive(tasks);
    if (biz === 'personal' || biz === 'common') list = list.filter((t) => !t.business_id && (t.scope ?? 'personal') === biz);
    else if (biz) list = list.filter((t) => t.business_id === biz);
    const needle = q.trim().toLowerCase();
    if (needle) list = list.filter((t) => t.title.toLowerCase().includes(needle) || (t.memo ?? '').toLowerCase().includes(needle) || (t.waiting_on ?? '').toLowerCase().includes(needle));
    return list;
  }, [tasks, biz, q]);

  const counts = useMemo(() => {
    const c: Record<StatusFilter, number> = { open: 0, todo: 0, doing: 0, waiting: 0, done: 0 };
    for (const t of base) {
      c[t.status] += 1;
      if (t.status !== 'done') c.open += 1;
    }
    return c;
  }, [base]);

  const visible = useMemo(() => {
    let list = base.filter((t) => (status === 'open' ? t.status !== 'done' : t.status === status));
    if (special === 'today') list = list.filter((t) => (t.status === 'todo' || t.status === 'doing') && !!t.due_on && t.due_on <= today);
    if (special === 'overdue') list = list.filter((t) => t.status !== 'done' && t.status !== 'waiting' && !!t.due_on && t.due_on < today);
    return list;
  }, [base, status, special, today]);

  const presetForNew: Partial<Task> = {
    ...(biz && biz !== 'personal' && biz !== 'common' ? { business_id: biz } : {}),
    ...(biz === 'personal' || biz === 'common' ? { scope: biz } : {}),
    ...(status === 'waiting' || status === 'doing' ? { status } : {}),
    ...(special === 'today' ? { due_on: today } : {}),
  };

  const specialLabel = special === 'today' ? '오늘까지 할 일만' : special === 'overdue' ? '마감 지난 업무만' : null;

  let body: React.ReactNode;
  if (visible.length === 0) {
    body = (
      <Card className="px-4">
        <EmptyState
          icon={ClipboardCheck}
          title={q ? `'${q}' 검색 결과가 없어요` : status === 'done' ? '완료한 업무가 아직 없어요' : status === 'waiting' ? '회신을 기다리는 업무가 없어요' : '할 업무가 없어요'}
          description={q ? '다른 단어로 찾아보세요.' : status === 'done' ? undefined : '새 업무를 등록해 보세요. 제목만 입력해도 돼요.'}
          action={
            !q && status !== 'done' ? (
              <Button variant="soft" onClick={() => ui.newTask(presetForNew)}>
                업무 등록
              </Button>
            ) : undefined
          }
        />
      </Card>
    );
  } else if (status === 'done') {
    const sorted = [...visible].sort((a, b) => (b.completed_at ?? '').localeCompare(a.completed_at ?? ''));
    const shown = sorted.slice(0, doneLimit);
    const groups: { day: string; items: Task[] }[] = [];
    for (const t of shown) {
      const day = t.completed_at ? todayKst(new Date(t.completed_at)) : '';
      const g = groups[groups.length - 1];
      if (g && g.day === day) g.items.push(t);
      else groups.push({ day, items: [t] });
    }
    body = (
      <div className="space-y-5" data-testid="done-history">
        {groups.map((g) => (
          <section key={g.day} aria-label={g.day ? formatKDate(g.day) : '완료일 없음'}>
            <h2 className="mb-1.5 px-1 text-[0.9375rem] font-bold text-ink-2">{g.day ? (g.day === today ? '오늘 완료' : formatKDate(g.day, g.day.slice(0, 4) !== today.slice(0, 4))) : '완료일 없음'}</h2>
            <Card className="px-4 sm:px-5">
              <ul className="divide-y divide-line">
                {g.items.map((t) => (
                  <li key={t.id}>
                    <TaskRow task={t} showBiz={!biz} />
                  </li>
                ))}
              </ul>
            </Card>
          </section>
        ))}
        {sorted.length > doneLimit && (
          <Button variant="outline" block onClick={() => setDoneLimit((n) => n + DONE_PAGE)}>
            이전 완료 기록 더 보기 ({sorted.length - doneLimit}건)
          </Button>
        )}
      </div>
    );
  } else if (status === 'waiting') {
    const sorted = [...visible]
      .map((t) => ({ t, w: waitingInfo(t, today) }))
      .sort((a, b) => Number(b.w.needsCheck) - Number(a.w.needsCheck) || (b.w.days ?? 0) - (a.w.days ?? 0));
    body = (
      <Card className="px-4 sm:px-5">
        <ul className="divide-y divide-line">
          {sorted.map(({ t }) => (
            <li key={t.id}>
              <TaskRow task={t} showBiz={!biz} />
            </li>
          ))}
        </ul>
      </Card>
    );
  } else {
    const groups = groupOpenTasks(visible, today);
    body = (
      <div className="space-y-5">
        {groups.map((g) => (
          <section key={g.key} aria-label={TASK_GROUP_LABEL[g.key]} data-testid={`group-${g.key}`}>
            <h2 className={`mb-1.5 px-1 text-[0.9375rem] font-bold ${g.key === 'overdue' ? 'text-danger' : 'text-ink-2'}`}>
              {TASK_GROUP_LABEL[g.key]} <span className="tnum font-semibold text-ink-3">{g.tasks.length}</span>
            </h2>
            <Card className="px-4 sm:px-5">
              <ul className="divide-y divide-line">
                {g.tasks.map((t) => (
                  <li key={t.id}>
                    <TaskRow task={t} showBiz={!biz} />
                  </li>
                ))}
              </ul>
            </Card>
          </section>
        ))}
      </div>
    );
  }

  return (
    <div data-testid="tasks-page">
      <PageTitle
        title="업무"
        actions={
          <>
            <Button size="sm" variant="ai" icon={ListOrdered} onClick={() => ui.openAI('ai.priority')} data-testid="ai-priority-open">
              AI 우선순위
            </Button>
          </>
        }
      />

      <div className="space-y-3">
        <div className="relative">
          <Search size={19} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-ink-3" aria-hidden="true" />
          <label htmlFor="task-search" className="sr-only">
            업무 검색
          </label>
          <input
            id="task-search"
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="제목·메모·회신 대상 검색"
            className="min-h-12 w-full rounded-2xl bg-surface pl-11 pr-4 text-[1rem] text-ink shadow-1 outline-none ring-1 ring-line focus:ring-2 focus:ring-primary"
            data-testid="task-search"
          />
        </div>

        <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:px-0" role="group" aria-label="상태" data-testid="status-chips">
          {STATUS_TABS.map((t) => (
            <Chip
              key={t.value}
              selected={status === t.value}
              count={counts[t.value]}
              onClick={() => {
                setDoneLimit(DONE_PAGE);
                setParam({ status: t.value === 'open' ? null : t.value });
              }}
              data-testid={`status-chip-${t.value}`}
            >
              {t.label}
            </Chip>
          ))}
        </div>

        <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:px-0" role="group" aria-label="구분" data-testid="biz-chips">
          <Chip selected={!biz} onClick={() => setParam({ biz: null })} className="min-h-9 px-3 text-[0.875rem]">
            전체 구분
          </Chip>
          {bizList.map((b) => (
            <Chip key={b.id} selected={biz === b.id} onClick={() => setParam({ biz: b.id })} className="min-h-9 px-3 text-[0.875rem]">
              {b.short_name || b.name}
              {b.deleted_at ? ' (휴지통)' : ''}
            </Chip>
          ))}
          <Chip selected={biz === 'personal'} onClick={() => setParam({ biz: 'personal' })} className="min-h-9 px-3 text-[0.875rem]">
            개인
          </Chip>
          <Chip selected={biz === 'common'} onClick={() => setParam({ biz: 'common' })} className="min-h-9 px-3 text-[0.875rem]">
            공통
          </Chip>
        </div>

        {specialLabel && (
          <button
            type="button"
            onClick={() => setParam({ filter: null })}
            className="press inline-flex min-h-10 items-center gap-1.5 rounded-full bg-active px-3.5 text-[0.875rem] font-semibold text-soft-fg"
            data-testid="special-filter"
          >
            {specialLabel}
            <X size={16} aria-label="조건 해제" />
          </button>
        )}
      </div>

      <div className="mt-5">{body}</div>

      <div className="mt-6 hidden lg:block">
        <Button variant="soft" onClick={() => ui.newTask(presetForNew)}>
          업무 추가
        </Button>
      </div>
      <Fab label="업무 추가" onClick={() => ui.newTask(presetForNew)} />
    </div>
  );
}

export default function TasksPage() {
  return (
    <Suspense fallback={null}>
      <TasksInner />
    </Suspense>
  );
}
