'use client';
import Link from 'next/link';
import { useState } from 'react';
import { ChevronRight, Database, Download, FileSpreadsheet, FlaskConical, LogOut, RotateCcw, Smartphone, Sparkles, Trash2, UserRound } from 'lucide-react';
import { setDisplayName } from '@/lib/actions';
import { APP_VERSION, BUILD_SHA, BUILD_TIME } from '@/lib/version';
import { AI_ACTIONS } from '@/lib/ai';
import { setDemoCookie } from '@/lib/boot';
import { nowTimeKst, relativeTime, todayKst } from '@/lib/dates';
import { alive, STATUS_LABEL } from '@/lib/domain';
import { clearDrafts } from '@/lib/drafts';
import { useData, resetDemo, snapshotForExport, switchDemoExperience, undoDemoReset } from '@/lib/store';
import { markDemoBackup, readDemoLastBackup, writeExperience } from '@/lib/repo/demo';
import { buildBackup } from '@/lib/backup';
import { BackupRestore } from '@/components/BackupRestore';
import type { DemoExperience } from '@/lib/repo/demoSeed';
import { getSupabase } from '@/lib/supabase/client';
import { isSupabaseConfigured, shouldAutoDemo } from '@/lib/supabase/env';
import { toast } from '@/lib/toast';
import { ScreenSettings } from '@/components/shell/ScreenSettings';
import { ConfirmButton } from '@/components/ui/ConfirmButton';
import { Button, Card, PageTitle, Segmented, TextInput } from '@/components/ui/primitives';

const EXP_LABEL: Record<DemoExperience, string> = { basic: '기본 체험', sample: '예시 데이터' };
/** 받침에 맞는 조사 (기본 체험으로/을, 예시 데이터로/를) */
const EXP_RO: Record<DemoExperience, string> = { basic: '기본 체험으로', sample: '예시 데이터로' };
const EXP_EUL: Record<DemoExperience, string> = { basic: '기본 체험을', sample: '예시 데이터를' };
const EXP_DESC: Record<DemoExperience, string> = {
  basic: '사업체 5곳만 있는 깨끗한 상태예요. 업무·일정·메모를 직접 넣어 보며 써 보세요.',
  sample: '세무사 미팅·법인 설립·OEM 미팅 같은 예시 업무가 들어 있어요. 실제 진행 현황이 아니에요.',
};

function DemoExperienceSection() {
  const exp = useData((s) => s.experience) ?? 'basic';
  const [busy, setBusy] = useState(false);
  return (
    <section aria-labelledby="s-demo" className="scroll-mt-24" id="s-demo-wrap" data-testid="demo-experience-section">
      <div className="mb-2.5 flex items-center gap-2 px-1">
        <FlaskConical size={19} className="text-soft-fg" aria-hidden="true" />
        <h2 id="s-demo" className="scroll-mt-28 text-[1.125rem] font-bold text-ink">
          체험 데이터
        </h2>
      </div>
      <p className="-mt-1 mb-2.5 px-1 text-[0.875rem] text-ink-3">이 브라우저에만 저장되고 실제 운영 데이터와 섞이지 않아요.</p>
      <Card className="space-y-4 p-4 sm:p-5">
        <Segmented<DemoExperience>
          label="체험 데이터 선택"
          testId="demo-experience"
          full
          value={exp}
          onChange={async (v) => {
            if (v === exp || busy) return;
            setBusy(true);
            await switchDemoExperience(() => writeExperience(v));
            setBusy(false);
            toast(`${EXP_RO[v]} 바꿨어요. ${EXP_LABEL[exp]} 기록은 그대로 남아 있어요.`);
          }}
          options={[
            { value: 'basic', label: EXP_LABEL.basic, testId: 'demo-exp-basic' },
            { value: 'sample', label: EXP_LABEL.sample, testId: 'demo-exp-sample' },
          ]}
        />
        <p className="text-[0.9375rem] leading-relaxed text-ink-2" data-testid="demo-exp-desc">
          {EXP_DESC[exp]}
        </p>
        <p className="text-[0.875rem] text-ink-3">두 체험의 기록은 따로 저장돼요. 바꿔도 서로 지워지지 않아요.</p>
        <ConfirmButton
          label={`${EXP_LABEL[exp]} 처음 상태로`}
          confirmLabel="한 번 더 누르면 초기화돼요"
          icon={RotateCcw}
          variant="outline"
          block
          testId="demo-reset"
          onConfirm={async () => {
            const ticket = await resetDemo();
            if (!ticket) return;
            toast(`${EXP_EUL[ticket.experience]} 처음 상태로 되돌렸어요.`, {
              duration: 8000,
              // 되돌릴 백업이 있을 때만 되돌리기 버튼을 보여 준다
              ...(ticket.token
                ? {
                    action: {
                      label: '되돌리기',
                      onClick: () => {
                        void undoDemoReset(ticket).then((ok) =>
                          toast(ok ? '초기화 전으로 되돌렸어요.' : '지금은 되돌릴 수 없어요. 체험을 바꿨거나 이미 되돌렸어요.', ok ? undefined : { tone: 'error' }),
                        );
                      },
                    },
                  }
                : {}),
            });
          }}
        />
        <p className="text-[0.8125rem] text-ink-3">
          지금 체험만 처음 상태({exp === 'basic' ? '사업체 5곳, 업무 0건' : '사업체 5곳 + 예시'})로 돌아가요. 다른 체험과 실제 데이터는 그대로이고, 직전 기록은 백업해 두어 바로 되돌릴 수 있어요.
        </p>
      </Card>
    </section>
  );
}


/** 이 브라우저에서 이 체험의 전체 백업을 마지막으로 내려받은 때 (안내용) */
function LastBackupLine({ exp }: { exp: DemoExperience }) {
  const at = readDemoLastBackup(exp);
  return (
    <p className="px-1 text-[0.9375rem] text-ink-2" data-testid="last-backup">
      {at ? `마지막 백업 ${relativeTime(at)} · 이 브라우저에서 내려받은 기준` : '아직 이 브라우저에서 백업 파일을 내려받은 적 없어요.'}
    </p>
  );
}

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

/** 표에서 읽는 시각은 앱 화면과 같은 한국 시간으로 */
const kstTime = (iso: string | null) => (iso ? `${todayKst(new Date(iso))} ${nowTimeKst(new Date(iso))}` : '');

function csvCell(v: unknown) {
  let s = String(v ?? '');
  // 스프레드시트 수식 주입 방지
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
}

export default function SettingsPage() {
  const mode = useData((s) => s.mode);
  const experience = useData((s) => s.experience);
  const profileName = useData((s) => s.profile.display_name);
  const lastSyncedAt = useData((s) => s.lastSyncedAt);
  const [, setBackupTick] = useState(0); // 백업을 내려받으면 '마지막 백업' 줄을 다시 그린다
  const businesses = useData((s) => s.businesses);
  /** 고치는 중인 이름. 고치지 않았으면 저장된 이름을 그대로 보인다(초기화·복원 뒤에도 맞게) */
  const [typed, setName] = useState<string | null>(null);
  const name = typed ?? profileName ?? '';

  const exportJson = () => {
    const { mode: m, ...snap } = snapshotForExport();
    const exp = m === 'demo' ? (experience ?? 'basic') : null;
    download(`dasom-os-backup-${m}-${todayKst()}.json`, buildBackup(snap, { mode: m, experience: exp, appVersion: APP_VERSION }), 'application/json');
    if (exp) {
      markDemoBackup(exp);
      setBackupTick((n) => n + 1);
    }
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
        kstTime(t.completed_at),
        t.memo,
        kstTime(t.created_at),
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
      if (isSupabaseConfigured()) {
        const { error } = await getSupabase().auth.signOut();
        // 서버에 닿지 못하면 위 요청은 이 기기의 로그인을 지우지 않는다 → 이 기기만이라도 확실히 로그아웃한다
        if (error) await getSupabase().auth.signOut({ scope: 'local' });
      }
    } finally {
      clearDrafts('live'); // 로그아웃한 기기에 쓰던 실제 기록을 남기지 않는다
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
            void setDisplayName(name).then((ok) => ok && setName((v) => (v === name ? null : v)));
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

      {mode === 'demo' && <DemoExperienceSection />}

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
                <p className="text-[1rem] font-bold text-warning">DEMO · {EXP_LABEL[experience ?? 'basic']}</p>
                <p className="mt-1 text-[0.9375rem] text-ink-2">이 브라우저에만 저장되는 체험용 데이터예요. 실제 운영 데이터와 섞이지 않아요.</p>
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
          {mode === 'demo' && (
            <>
              <LastBackupLine exp={experience ?? 'basic'} />
              <BackupRestore experienceLabel={EXP_LABEL[experience ?? 'basic']} />
            </>
          )}
          <Link href="/settings/trash" className="press flex min-h-14 items-center gap-3 rounded-2xl px-1 hover:bg-surface-2" data-testid="trash-link">
            <Trash2 size={20} className="text-ink-2" aria-hidden="true" />
            <span className="flex-1 text-[1rem] font-semibold text-ink">휴지통 · 삭제한 항목 복구</span>
            <ChevronRight size={18} className="text-ink-3" aria-hidden="true" />
          </Link>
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
        {shouldAutoDemo() ? (
          // 서버 미연결: 로그인할 곳이 없으므로 '데모 종료' 대신 현재 저장 위치를 그대로 알린다
          <p className="text-[0.9375rem] leading-relaxed text-ink-2" data-testid="account-local-only">
            아직 서버(Supabase)가 연결되지 않아 기록은 <span className="font-semibold text-ink">이 브라우저에만</span> 저장돼요. 브라우저 기록을
            지우거나 오래 열지 않으면 브라우저가 지울 수 있으니, 가끔 데이터의 &lsquo;전체 백업&rsquo;을 내려받아 두세요. 서버를 연결하면 로그인해서 여러
            기기에서 같은 기록을 쓸 수 있어요.
          </p>
        ) : (
          <Button variant="outline" icon={LogOut} block onClick={() => void signOut()} data-testid="sign-out">
            {mode === 'demo' ? '데모 종료하고 로그인 화면으로' : '로그아웃'}
          </Button>
        )}
      </Section>

      <div className="pb-4 text-center text-[0.8125rem] text-ink-3" data-testid="app-info">
        <p>DASOM OS {APP_VERSION} · 개발 미래AI랩</p>
        <p className="mt-0.5 tabular-nums" data-testid="build-id" title={BUILD_TIME ? `빌드 ${BUILD_TIME}` : undefined}>
          빌드 {BUILD_SHA}
          {BUILD_TIME && ` · ${buildTimeKst(BUILD_TIME)}`}
        </p>
      </div>
    </div>
  );
}

/** 빌드 시각을 한국 시간 'YYYY.MM.DD HH:mm'으로 */
function buildTimeKst(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const k = new Date(d.getTime() + 9 * 3600_000);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${k.getUTCFullYear()}.${p(k.getUTCMonth() + 1)}.${p(k.getUTCDate())} ${p(k.getUTCHours())}:${p(k.getUTCMinutes())}`;
}
