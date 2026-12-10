'use client';
/**
 * 실제 운영(LIVE) 첫 사용 — 관리할 사업체를 한 번에 등록
 * - 사업체 5곳이 미리 채워져 있고, 고르고 이름만 고쳐서 한 번에 등록한다(5번 반복 입력 없음).
 * - 이미 있는 이름은 건너뛰고, 등록 중 연타해도 한 번만 실행된다.
 * - 업무·일정·메모 같은 예시 데이터는 만들지 않는다.
 * (실제 사업체명은 코드가 아닌 서버 환경변수에서 온다)
 */
import { useState } from 'react';
import { Check, Plus } from 'lucide-react';
import { registerPresetBusinesses, setDisplayName } from '@/lib/actions';
import { usePreset } from '@/lib/boot';
import type { PresetBusiness } from '@/lib/preset';
import { BUSINESS_STATUS_LABEL } from '@/lib/domain';
import { useData } from '@/lib/store';
import { ui } from '@/lib/ui';
import { BizIcon } from './biz/visual';
import { Button, cx, TextInput } from './ui/primitives';

export function Onboarding() {
  const ready = usePreset((s) => s.ready);
  const list = usePreset((s) => s.list);
  if (!ready) {
    return (
      <section className="rounded-[20px] bg-surface p-5 shadow-1 sm:p-6" aria-busy="true" aria-label="사업체 목록을 불러오는 중" data-testid="onboarding-loading">
        <div className="skeleton h-7 w-64" />
        <div className="mt-5 space-y-2">
          {[0, 1, 2, 3, 4].map((i) => (
            <div key={i} className="skeleton h-12" />
          ))}
        </div>
      </section>
    );
  }
  return <OnboardingForm preset={list} />;
}

function OnboardingForm({ preset }: { preset: readonly PresetBusiness[] }) {
  const profileName = useData((s) => s.profile.display_name);
  const [name, setName] = useState(profileName ?? '');
  const [rows, setRows] = useState(() => preset.map((p) => ({ slot: p.slot, name: p.name, selected: true })));
  const [busy, setBusy] = useState(false);
  const picked = rows.filter((r) => r.selected && r.name.trim()).length;

  return (
    <section className="rounded-[20px] bg-surface p-5 shadow-1 sm:p-6" aria-labelledby="onb-title" data-testid="onboarding">
      <h2 id="onb-title" className="text-[1.25rem] font-bold tracking-[-0.01em] text-ink">
        관리할 사업체를 한 번에 등록할게요
      </h2>
      <p className="mt-1.5 text-[0.9375rem] leading-relaxed text-ink-2">
        이름만 확인하고 등록하면 돼요. 대표자·사업자등록번호 같은 정보는 서류로 확인한 뒤 사업체 화면에서 직접 입력해 주세요.
      </p>

      {!profileName && (
        <form
          className="mt-5 flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (name.trim()) void setDisplayName(name);
          }}
        >
          <label htmlFor="onb-name" className="sr-only">
            표시 이름
          </label>
          <TextInput id="onb-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="홈에 표시할 이름 (예: 다솜)" maxLength={30} />
          <Button type="submit" variant="soft" disabled={!name.trim()} className="shrink-0">
            저장
          </Button>
        </form>
      )}

      <ul className="mt-5 space-y-2" data-testid="onb-list">
        {rows.map((r, i) => {
          const p = preset.find((x) => x.slot === r.slot)!;
          return (
            <li key={r.slot} className={cx('flex items-center gap-3 rounded-2xl px-2 py-1.5', r.selected ? 'bg-surface-2' : 'bg-transparent')}>
              <button
                type="button"
                role="checkbox"
                aria-checked={r.selected}
                aria-label={`${r.name || '사업체'} 등록에 포함`}
                onClick={() => setRows((list) => list.map((x, j) => (j === i ? { ...x, selected: !x.selected } : x)))}
                className="press grid h-11 w-11 shrink-0 place-items-center rounded-full"
                data-testid="onb-check"
              >
                <span
                  className={cx(
                    'grid h-6 w-6 place-items-center rounded-full border-2',
                    r.selected ? 'border-primary bg-primary text-primary-fg' : 'border-line-strong bg-surface',
                  )}
                >
                  {r.selected && <Check size={15} strokeWidth={3} aria-hidden="true" />}
                </span>
              </button>
              <BizIcon biz={p} size="sm" />
              <span className="min-w-0 flex-1">
                <label htmlFor={`onb-biz-${r.slot}`} className="sr-only">
                  사업체 이름 {i + 1}
                </label>
                <input
                  id={`onb-biz-${r.slot}`}
                  value={r.name}
                  onChange={(e) => setRows((list) => list.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))}
                  maxLength={60}
                  className="min-h-11 w-full rounded-xl bg-transparent px-1 text-[1rem] font-semibold text-ink outline-none focus:bg-surface focus:ring-2 focus:ring-primary"
                  data-testid="onb-biz"
                />
                <span className="block px-1 text-[0.8125rem] text-ink-3">
                  {p.kind === 'new_corp' ? `신설법인 · ${BUSINESS_STATUS_LABEL[p.status]} · 설립 4단계 함께 생성` : '기존 사업체'}
                </span>
              </span>
            </li>
          );
        })}
      </ul>

      <Button
        block
        className="mt-5"
        disabled={!picked || busy}
        data-testid="onb-register"
        onClick={async () => {
          if (busy) return;
          setBusy(true);
          await registerPresetBusinesses(preset, rows);
          setBusy(false);
        }}
      >
        {busy ? '등록하는 중…' : `사업체 ${picked}곳 등록하기`}
      </Button>
      <button
        type="button"
        onClick={() => ui.newBusiness()}
        className="press mt-2 inline-flex min-h-11 w-full items-center justify-center gap-1 rounded-xl text-[0.9375rem] font-semibold text-ink-2 hover:bg-surface-2"
      >
        <Plus size={17} aria-hidden="true" />
        다른 사업체 직접 추가
      </button>
    </section>
  );
}
