'use client';
/**
 * DEMO 체험 안내 — 예시 데이터 체험일 때 항상 '예시'임을 알리고,
 * 예전 체험 기록(v1)을 옮겨 온 경우 한 번만 안내한다.
 */
import Link from 'next/link';
import { useState } from 'react';
import { Info, X } from 'lucide-react';
import { V1_NOTICE_KEY } from '@/lib/repo/demo';
import { useData } from '@/lib/store';

function readFlag() {
  try {
    return localStorage.getItem(V1_NOTICE_KEY) === '1';
  } catch {
    return false;
  }
}

export function DemoNotice() {
  const mode = useData((s) => s.mode);
  const exp = useData((s) => s.experience);
  const [moved, setMoved] = useState(readFlag);
  if (mode !== 'demo' || exp !== 'sample') return null;
  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2.5 rounded-2xl bg-warning-soft px-4 py-2.5 text-[0.9375rem] text-ink" data-testid="sample-banner" role="note">
        <Info size={18} className="shrink-0 text-warning" aria-hidden="true" />
        <p className="min-w-0 flex-1 leading-snug">
          <span className="font-bold text-warning">예시 데이터</span>로 둘러보는 중이에요. 실제 진행 현황이 아니에요.
        </p>
        <Link href="/settings#s-demo" className="press inline-flex min-h-11 shrink-0 items-center rounded-xl px-2 text-[0.875rem] font-semibold text-ink-2 underline-offset-2 hover:underline">
          바꾸기
        </Link>
      </div>
      {moved && (
        <div className="anim-in flex items-start gap-2.5 rounded-2xl bg-surface px-4 py-3 text-[0.9375rem] shadow-1" data-testid="v1-notice" role="status">
          <p className="min-w-0 flex-1 leading-relaxed text-ink-2">
            이전에 쓰던 체험 기록을 이곳으로 옮겼어요. 직접 바꾸지 않은 가상 사업체 이름만 새 이름으로 바꿨고, 원본은 이 브라우저에 그대로 남아 있어요.
          </p>
          <button
            type="button"
            aria-label="안내 닫기"
            onClick={() => {
              try {
                localStorage.removeItem(V1_NOTICE_KEY);
              } catch {
                /* noop */
              }
              setMoved(false);
            }}
            className="press -mr-2 -mt-1 grid h-11 w-11 shrink-0 place-items-center rounded-full text-ink-3 hover:bg-surface-2"
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>
      )}
    </div>
  );
}
