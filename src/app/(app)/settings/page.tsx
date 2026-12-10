'use client';
import Link from 'next/link';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { ChevronRight, Database, Download, FileSpreadsheet, LogOut, RotateCcw, Smartphone, Sparkles, Trash2, UserRound } from 'lucide-react';
import { setDisplayName } from '@/lib/actions';
import { APP_VERSION } from '@/lib/version';
import { AI_ACTIONS } from '@/lib/ai';
import { setDemoCookie } from '@/lib/boot';
import { relativeTime, todayKst } from '@/lib/dates';
import { alive, STATUS_LABEL } from '@/lib/domain';
import { useData, resetDemo, snapshotForExport } from '@/lib/store';
import { getSupabase } from '@/lib/supabase/client';
import { isSupabaseConfigured } from '@/lib/supabase/env';
import { toast } from '@/lib/toast';
import { ScreenSettings } from '@/components/shell/ScreenSettings';
import { ConfirmButton } from '@/components/ui/ConfirmButton';
import { Button, Card, PageTitle, TextInput } from '@/components/ui/primitives';


function Section({ id, title, icon: Icon, children, desc }: { id: string; title: string; icon: typeof UserRound; children: React.ReactNode; desc?: string }) {
  return (
    <section aria-labelledby={id} className="scroll-mt-24">
      <div className="mb-2.5 flex items-center gap-2 px-1">
        <Icon size={19} className="text-soft-fg" aria-hidden="true" />
        <h2 id={id} className="text-[1.125rem] font-bold text-ink">
          {title}
        </h2>
      </div>
      {desc && <p className="-mt-1 mb-2.5 px-1 text-[0.875rem] text-ink-3">{desc}</p>}
      <Card className="p-4 sm:p-5">{children}</Card>
    </section>
  );
}

function download(filename: string, content: string, type: string) {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function csvCell(v: unknown) {
  let s = String(v ?? '');
  // 스프레드시트 수식 주입 방지
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
}

export default function SettingsPage() {
  const router = useRouter();
  const mode = useData((s) => s.mode);
  const profileName = useData((s) => s.profile.display_name);
  const lastSyncedAt = useData((s) => s.lastSyncedAt);
  const businesses = useData((s) => s.businesses);
  const [name, setName] = useState(profileName ?? '');

  const exportJson = () => {
    const snap = snapshotForExport();
    download(`dasom-os-backup-${snap.mode}-${todayKst()}.json`, JSON.stringify({ app: 'DASOM OS', version: APP_VERSION, exported_at: new Date().toISOString(), ...snap }, null, 2), 'application/json');
    toast('백업 파일을 내려받았어요.');
  };

  const exportCsv = () => {
    const snap = snapshotForExport();
    const bizName = new Map(snap.businesses.map((b) => [b.id, b.name] as const));
    const head = ['제목', '구분', '상태', '중요도', '마감일', '마감 시각', '회신 대상', '요청일', '회신 예정일', '다음 확인일', '완료 시각', '메모', '등록 시각'];
    const rows = alive(snap.tasks).map((t) =>
      [
        t.title,
        t.business_id ? (bizName.get(t.business_id) ?? '') : t.scope === 'common' ? '공통' : '개인',
        STATUS_LABEL[t.status],
        t.priority === 'high' ? '중요' : t.priority === 'low' ? '낮음' : '보통',
        t.due_on,
        t.due_time,
        t.waiting_on,
        t.requested_on,
        t.expected_reply_on,
        t.next_check_on,
        t.completed_at,
        t.memo,
        t.created_at,
      ]
        .map(csvCell)
        .join(','),
    );
    download(`dasom-os-tasks-${todayKst()}.csv`, `﻿${[head.map(csvCell).join(','), ...rows].join('\r\n')}`, 'text/csv;charset=utf-8');
    toast('업무 목록을 내려받았어요.');
  };

  const signOut = async () => {
    if (mode === 'demo') {
      setDemoCookie(false);
      window.location.assign('/login');
      return;
    }
    try {
      if (isSupabaseConfigured()) await getSupabase().auth.signOut();
    } finally {
      window.location.assign('/login');
    }
  };

  return (
    <div className="space-y-7" data-testid="settings-page">
      <PageTitle title="설정" />

      <Section id="s-profile" title="프로필" icon={UserRound}>
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void setDisplayName(name);
          }}
        >
          <div className="min-w-0 flex-1">
            <label htmlFor="display-name" className="mb-1.5 block text-[0.9375rem] font-semibold text-ink-2">
              홈 인사에 표시할 이름
            </label>
            <TextInput id="display-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="예: 다솜" maxLength={30} data-testid="display-name" />
          </div>
          <Button type="submit" variant="soft" className="mt-auto shrink-0" disabled={name.trim() === (profileName ?? '').trim()}>
            저장
          </Button>
        </form>
      </Section>

      <Section id="s-screen" title="화면" icon={Smartphone} desc="PC와 모바일 모두 같은 설정을 사용해요. 기기 보기는 이 기기에만 저장돼요.">
        <ScreenSettings />
      </Section>

      <Section id="s-ai" title="AI 기능 및 연결 상태" icon={Sparkles} desc="현재 모든 AI 기능은 등록된 데이터를 정해진 규칙으로 계산해요. 외부 AI 서비스는 연결되어 있지 않고 비용이 발생하지 않아요.">
        <ul className="divide-y divide-line" data-testid="ai-registry">
          {Object.values(AI_ACTIONS).map((a) => (
            <li key={a.actionId} className="py-3 first:pt-0 last:pb-0">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-[1rem] font-bold text-ink">{a.label}</p>
                <span className="inline-flex min-h-6 items-center rounded-full bg-ai-soft px-2.5 text-[0.8125rem] font-semibold text-ai">{a.status}</span>
              </div>
              <p className="mt-1 text-[0.9375rem] text-ink-2">{a.purpose}</p>
              <p className="mt-1 text-[0.8125rem] text-ink-3">
                위치: {a.route} · 사용 데이터: {a.inputs} · 방식: 규칙 기반({a.methodVersion}) · 향후: {a.future}
              </p>
            </li>
          ))}
        </ul>
      </Section>

      <Section id="s-data" title="데이터" icon={Database}>
        <div className="space-y-4">
          <div className="rounded-2xl bg-surface-2 p-4" data-testid="data-mode">
            {mode === 'demo' ? (
              <>
                <p className="text-[1rem] font-bold text-warning">DEMO · 가상 데이터</p>
                <p className="mt-1 text-[0.9375rem] text-ink-2">이 브라우저에만 저장되는 둘러보기용 데이터예요. 실제 운영 데이터와 섞이지 않아요.</p>
              </>
            ) : (
              <>
                <p className="text-[1rem] font-bold text-success">실제 운영 데이터 · 서버 저장</p>
                <p className="mt-1 text-[0.9375rem] text-ink-2">
                  로그인한 계정에만 보이며 PC·모바일에서 함께 사용돼요.
                  {lastSyncedAt && ` 마지막 동기화 ${relativeTime(lastSyncedAt)}.`}
                </p>
              </>
            )}
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            <Button variant="outline" icon={Download} onClick={exportJson} data-testid="export-json">
              전체 백업 (JSON)
            </Button>
            <Button variant="outline" icon={FileSpreadsheet} onClick={exportCsv} data-testid="export-csv">
              업무 목록 (CSV)
            </Button>
          </div>
          <Link href="/settings/trash" className="press flex min-h-14 items-center gap-3 rounded-2xl px-1 hover:bg-surface-2" data-testid="trash-link">
            <Trash2 size={20} className="text-ink-2" aria-hidden="true" />
            <span className="flex-1 text-[1rem] font-semibold text-ink">휴지통 · 삭제한 항목 복구</span>
            <ChevronRight size={18} className="text-ink-3" aria-hidden="true" />
          </Link>
          {mode === 'demo' && (
            <ConfirmButton
              label="데모 데이터 처음 상태로"
              confirmLabel="한 번 더 누르면 초기화돼요"
              icon={RotateCcw}
              variant="outline"
              block
              testId="demo-reset"
              onConfirm={async () => {
                await resetDemo();
                toast('데모 데이터를 처음 상태로 되돌렸어요.');
                router.push('/');
              }}
            />
          )}
          <p className="text-[0.8125rem] text-ink-3">
            사업체 {alive(businesses).length}곳 · 계좌·인증서 비밀번호 같은 인증정보는 저장하지 마세요.
          </p>
        </div>
      </Section>

      <Section id="s-install" title="휴대폰 홈 화면에 추가" icon={Smartphone}>
        <ul className="space-y-2 text-[0.9375rem] text-ink-2">
          <li>
            <span className="font-semibold text-ink">iPhone</span> · Safari에서 열고 공유 버튼 → &lsquo;홈 화면에 추가&rsquo;
          </li>
          <li>
            <span className="font-semibold text-ink">Android</span> · Chrome 메뉴(⋮) → &lsquo;홈 화면에 추가&rsquo; 또는 &lsquo;앱 설치&rsquo;
          </li>
          <li className="text-[0.875rem] text-ink-3">데이터 저장·조회에는 인터넷 연결이 필요해요. 오프라인 사용과 푸시 알림은 지원하지 않아요.</li>
        </ul>
      </Section>

      <Section id="s-account" title="계정" icon={LogOut}>
        <Button variant="outline" icon={LogOut} block onClick={() => void signOut()} data-testid="sign-out">
          {mode === 'demo' ? '데모 종료하고 로그인 화면으로' : '로그아웃'}
        </Button>
      </Section>

      <p className="pb-4 text-center text-[0.8125rem] text-ink-3">DASOM OS {APP_VERSION} · 개발 미래AI랩</p>
    </div>
  );
}
