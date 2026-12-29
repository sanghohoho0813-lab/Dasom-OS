'use client';
/**
 * AI 결과 패널 — 규칙 기반 분석 결과를 근거와 함께 보여준다.
 * 외부 AI는 연결되어 있지 않으며, 화면에 그 사실(운영 모드)을 항상 표시한다.
 */
import { useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ChevronRight, Info, RefreshCw, Sparkles } from 'lucide-react';
import { AI_ACTIONS, runAIAction, type AIActionId, type AIItem } from '@/lib/ai';
import { useData } from '@/lib/store';
import { ui, useUI } from '@/lib/ui';
import { Overlay } from '../ui/Overlay';
import { Button, cx, Segmented } from '../ui/primitives';

/** AI 기능 3종을 한 패널에서 탭으로 전환 */
const AI_TABS: { value: AIActionId; label: string; testId: string }[] = [
  { value: 'ai.today_briefing', label: '오늘 브리핑', testId: 'ai-tab-briefing' },
  { value: 'ai.priority', label: '우선순위', testId: 'ai-tab-priority' },
  { value: 'ai.followup_check', label: '누락 점검', testId: 'ai-tab-followup' },
];

const TONE_DOT: Record<AIItem['tone'], string> = {
  danger: 'bg-danger',
  warning: 'bg-warning',
  info: 'bg-info',
  default: 'bg-ai',
};

export function AIModeTag({ className }: { className?: string }) {
  return (
    <span
      className={cx('inline-flex min-h-6 items-center gap-1 rounded-full bg-ai-soft px-2.5 text-[0.8125rem] font-semibold text-ai', className)}
      data-testid="ai-mode"
    >
      <Info size={14} aria-hidden="true" />
      규칙 기반 분석 · 외부 AI 미연결
    </span>
  );
}

export function AIPanel() {
  const st = useUI((s) => s.ai);
  const tasks = useData((s) => s.tasks);
  const events = useData((s) => s.events);
  const businesses = useData((s) => s.businesses);
  const milestones = useData((s) => s.milestones);
  const [nonce, setNonce] = useState(0);
  const router = useRouter();
  const after = useRef<(() => void) | null>(null);

  const result = useMemo(
    () => (st.open && st.actionId ? runAIAction(st.actionId, { tasks, events, businesses, milestones }) : null),
    // nonce: '다시 분석' 시 현재 시각 기준으로 재계산
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [st.open, st.actionId, tasks, events, businesses, milestones, nonce],
  );
  const def = st.actionId ? AI_ACTIONS[st.actionId] : null;

  const openTarget = (it: AIItem) => {
    const t = it.target;
    if (!t) return;
    if (t.kind === 'task') after.current = () => ui.editTask(t.id);
    else if (t.kind === 'business') after.current = () => router.push(`/businesses/${t.id}`);
    else if (t.kind === 'calendar') after.current = () => router.push(`/calendar?date=${t.date ?? ''}`);
    ui.closeAI();
  };

  const time = result ? new Date(result.generatedAt).toLocaleTimeString('ko-KR', { timeZone: 'Asia/Seoul', hour: '2-digit', minute: '2-digit', hour12: false }) : '';

  return (
    <Overlay
      open={st.open}
      onClose={ui.closeAI}
      title={
        <span className="flex items-center gap-2">
          <span className="grid h-8 w-8 place-items-center rounded-xl bg-ai-soft text-ai">
            <Sparkles size={18} aria-hidden="true" />
          </span>
          AI 정리
        </span>
      }
      testId="ai-panel"
      size="lg"
      afterCloseRef={after}
    >
      {st.actionId && (
        <div className="mb-5">
          <Segmented<AIActionId>
            label="AI 기능"
            testId="ai-tabs"
            full
            value={st.actionId}
            onChange={(v) => ui.openAI(v)}
            options={AI_TABS}
          />
        </div>
      )}
      {result && (
        <div className="space-y-5" data-testid="ai-result" data-action={result.actionId}>
          <p className="sr-only">{def?.label}</p>
          <div className="flex flex-wrap items-center gap-2">
            <AIModeTag />
            <span className="tnum text-[0.8125rem] text-ink-3">
              {time} 분석 · {result.basis}
            </span>
          </div>

          <p className="text-[1.125rem] font-bold leading-snug text-ink" data-testid="ai-headline">
            {result.headline}
          </p>
          {result.insufficient && (
            <p className="rounded-2xl bg-surface-2 p-4 text-[0.9375rem] text-ink-2" data-testid="ai-insufficient">
              {result.insufficient}
            </p>
          )}

          {result.sections.map((sec) => (
            <section key={sec.title} aria-label={sec.title}>
              <h3 className="mb-2 text-[0.9375rem] font-bold text-ink-2">{sec.title}</h3>
              <ul className="divide-y divide-line overflow-hidden rounded-2xl bg-surface-2/60">
                {sec.items.map((it) => (
                  <li key={it.key}>
                    <button
                      type="button"
                      onClick={() => openTarget(it)}
                      disabled={!it.target}
                      className="tap flex w-full items-start gap-3 px-4 py-3.5 text-left disabled:cursor-default"
                      data-testid="ai-item"
                    >
                      <span className={cx('mt-2 h-2 w-2 shrink-0 rounded-full', TONE_DOT[it.tone])} aria-hidden="true" />
                      <span className="min-w-0 flex-1">
                        <span className="block break-any text-[1rem] font-semibold text-ink">{it.title}</span>
                        {it.meta && <span className="block text-[0.875rem] text-ink-3">{it.meta}</span>}
                        {it.reasons.length > 0 && (
                          <span className="mt-1 block text-[0.875rem] text-ink-2">근거: {it.reasons.join(' · ')}</span>
                        )}
                      </span>
                      {it.target && <ChevronRight size={18} className="mt-1 shrink-0 text-ink-3" aria-hidden="true" />}
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ))}

          <div className="rounded-2xl bg-surface-2 p-4 text-[0.875rem] text-ink-3">
            <p>
              <span className="font-semibold text-ink-2">분석 방법</span> · 정해진 규칙({result.methodVersion})으로 계산해요. 사용한 자료: {def?.inputs}. 같은 데이터면 같은 결과가 나와요.
            </p>
          </div>

          <Button variant="outline" icon={RefreshCw} block onClick={() => setNonce((n) => n + 1)} data-testid="ai-rerun">
            지금 데이터로 다시 분석
          </Button>
        </div>
      )}
    </Overlay>
  );
}
