'use client';
/**
 * 실제 운영(LIVE) 첫 사용 — 표시 이름과 관리할 사업체를 직접 등록
 * (실제 사업체명·정보는 코드에 넣지 않고 사용자가 입력한다)
 */
import { useState } from 'react';
import { Building2, Plus } from 'lucide-react';
import { addBusiness, setDisplayName } from '@/lib/actions';
import { useData } from '@/lib/store';
import type { BusinessKind } from '@/lib/types';
import { Button, cx, TextInput } from './ui/primitives';

export function Onboarding() {
  const profileName = useData((s) => s.profile.display_name);
  const [name, setName] = useState(profileName ?? '');
  const [biz, setBiz] = useState('');
  const [kind, setKind] = useState<BusinessKind>('existing');
  const [busy, setBusy] = useState(false);

  return (
    <section className="rounded-[24px] bg-surface p-5 shadow-1 sm:p-6" aria-labelledby="onb-title" data-testid="onboarding">
      <div className="flex items-center gap-2.5">
        <span className="grid h-10 w-10 place-items-center rounded-2xl bg-active text-soft-fg">
          <Building2 size={21} aria-hidden="true" />
        </span>
        <h2 id="onb-title" className="text-[1.125rem] font-bold text-ink">
          처음 시작하기
        </h2>
      </div>
      <p className="mt-2 text-[0.9375rem] text-ink-2">관리할 사업체를 등록하면 업무·일정을 사업체별로 나눠 볼 수 있어요. 이름·아이콘·순서는 나중에 바꿀 수 있어요.</p>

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

      <form
        className="mt-4 space-y-3"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!biz.trim() || busy) return;
          setBusy(true);
          const saved = await addBusiness({ name: biz, kind, status: kind === 'new_corp' ? 'preparing' : 'operating' });
          setBusy(false);
          if (saved) setBiz('');
        }}
      >
        <label htmlFor="onb-biz" className="sr-only">
          사업체 이름
        </label>
        <TextInput id="onb-biz" value={biz} onChange={(e) => setBiz(e.target.value)} placeholder="사업체 이름" maxLength={60} data-testid="onb-biz" />
        <div className="flex gap-2" role="radiogroup" aria-label="사업체 유형">
          {(
            [
              ['existing', '기존 사업체'],
              ['new_corp', '신설법인'],
            ] as const
          ).map(([v, l]) => (
            <button
              key={v}
              type="button"
              role="radio"
              aria-checked={kind === v}
              onClick={() => setKind(v)}
              className={cx(
                'press min-h-11 flex-1 rounded-2xl text-[0.9375rem] font-semibold',
                kind === v ? 'bg-primary text-primary-fg' : 'bg-surface-2 text-ink-2',
              )}
            >
              {l}
            </button>
          ))}
        </div>
        <Button type="submit" icon={Plus} block disabled={!biz.trim() || busy}>
          사업체 등록
        </Button>
      </form>
    </section>
  );
}
