'use client';
/**
 * 로그인 — 허용된 개인 계정만 (공개 회원가입 없음)
 * DEMO 둘러보기는 가상 데이터만 사용하며 실제 데이터와 분리된다.
 */
import { useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { isAuthRetryableFetchError, type AuthError } from '@supabase/supabase-js';
import { Eye, LockKeyhole, RefreshCw } from 'lucide-react';
import { safeNextPath } from '@/lib/domain';
import { hasLiveDraft } from '@/lib/drafts';
import { setDemoCookie } from '@/lib/boot';
import { getSupabase } from '@/lib/supabase/client';
import { isDemoEnabled, isSupabaseConfigured } from '@/lib/supabase/env';
import { LogoMark } from '@/components/shell/parts';
import { Button, TextInput } from '@/components/ui/primitives';

const ERRORS: Record<string, string> = {
  forbidden: '이 계정은 사용 권한이 없어요. 허용된 계정으로 로그인해 주세요.',
  allowlist: '허용 계정 설정(ALLOWED_EMAILS)이 비어 있어 로그인할 수 없어요. 관리자 설정이 필요해요.',
  expired: '로그인이 만료되었어요. 다시 로그인하면 보던 화면으로 돌아가요.',
  offline: '로그인 서버에 잠시 연결하지 못했어요. 로그인은 그대로일 수 있으니 먼저 다시 시도해 주세요.',
};

/** 비밀번호 탓이 아닌 실패를 비밀번호 탓으로 안내하지 않는다 */
function failText(e: AuthError): string {
  if (e.code === 'invalid_credentials') return '이메일 또는 비밀번호가 맞지 않아요.';
  if (e.code === 'email_not_confirmed') return '이메일 인증이 끝나지 않은 계정이에요. 서버에서 계정 설정을 확인해 주세요.';
  if (isAuthRetryableFetchError(e)) return '서버에 연결하지 못했어요. 네트워크를 확인하고 다시 시도해 주세요.';
  if (e.status === 401) return '서버 연결 키가 맞지 않아요. 배포 환경변수를 확인해 주세요.';
  return '로그인하지 못했어요. 잠시 후 다시 시도해 주세요.';
}

export function LoginForm() {
  const sp = useSearchParams();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(() => ERRORS[sp.get('error') ?? ''] ?? null);
  const configured = isSupabaseConfigured();
  const demo = isDemoEnabled();
  const next = sp.get('next');
  const safeNext = safeNextPath(next);
  /** 로그인 확인만 실패한 상태: 다시 로그인하지 않고 보던 화면을 그대로 다시 열어 볼 수 있게 한다 */
  const canRetry = sp.get('error') === 'offline';
  const [draftKept, setDraftKept] = useState(false);
  useEffect(() => setDraftKept(sp.get('error') === 'expired' && hasLiveDraft()), [sp]);

  const submit = async () => {
    if (!email.trim() || !password || busy) return;
    setBusy(true);
    setError(null);
    try {
      const { error: err } = await getSupabase().auth.signInWithPassword({ email: email.trim(), password });
      if (err) {
        setError(failText(err));
        setBusy(false);
        return;
      }
      setDemoCookie(false);
      window.location.replace(safeNext); // 뒤로 가기가 빈 로그인 화면으로 돌아오지 않게
    } catch {
      setError('서버에 연결하지 못했어요. 네트워크를 확인해 주세요.');
      setBusy(false);
    }
  };

  return (
    <main className="flex min-h-dvh items-center justify-center bg-canvas px-5 py-10" data-testid="login-page">
      <div className="w-full max-w-[400px]">
        <div className="mb-8 flex flex-col items-center text-center">
          <LogoMark size={52} />
          <h1 className="mt-4 text-[1.75rem] font-extrabold tracking-[-0.01em] text-ink">DASOM OS</h1>
          <p className="mt-1 text-[1rem] text-ink-2">여러 사업체 업무를 한곳에서</p>
        </div>

        <div className="rounded-[24px] bg-surface p-5 shadow-2 sm:p-6">
          {configured ? (
            <form
              className="space-y-4"
              onSubmit={(e) => {
                e.preventDefault();
                void submit();
              }}
            >
              <div>
                <label htmlFor="email" className="mb-1.5 block text-[0.9375rem] font-semibold text-ink-2">
                  이메일
                </label>
                <TextInput id="email" type="email" autoComplete="email" inputMode="email" value={email} onChange={(e) => setEmail(e.target.value)} required data-testid="login-email" />
              </div>
              <div>
                <label htmlFor="password" className="mb-1.5 block text-[0.9375rem] font-semibold text-ink-2">
                  비밀번호
                </label>
                <TextInput id="password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required data-testid="login-password" />
              </div>
              {error && (
                <p role="alert" className="rounded-xl bg-danger-soft px-3.5 py-2.5 text-[0.9375rem] text-danger" data-testid="login-error">
                  {error}
                  {draftKept && ' 쓰던 내용은 이 기기에 남아 있어 이어서 쓸 수 있어요.'}
                </p>
              )}
              {canRetry && (
                <Button variant="soft" block icon={RefreshCw} onClick={() => window.location.assign(safeNext)} data-testid="login-retry">
                  다시 시도
                </Button>
              )}
              <Button type="submit" block icon={LockKeyhole} disabled={busy || !email.trim() || !password} data-testid="login-submit">
                {busy ? '확인 중…' : '로그인'}
              </Button>
              <p className="text-center text-[0.8125rem] text-ink-3">허용된 개인 계정만 사용할 수 있어요. 회원가입은 제공하지 않아요.</p>
            </form>
          ) : (
            <div className="space-y-2" data-testid="login-not-configured">
              <p className="text-[1rem] font-bold text-ink">서버 연결이 아직 설정되지 않았어요</p>
              <p className="text-[0.9375rem] text-ink-2">
                실제 데이터 저장을 위해 Supabase 연결 정보(환경변수)를 설정해야 해요. 설정 방법은 저장소의 SETUP 문서를 참고해 주세요.
              </p>
              {error && <p className="text-[0.9375rem] text-danger">{error}</p>}
            </div>
          )}
        </div>

        {demo && (
          <div className="mt-4 text-center">
            <Button
              variant="ghost"
              icon={Eye}
              onClick={() => {
                setDemoCookie(true);
                window.location.assign('/');
              }}
              data-testid="demo-enter"
            >
              가상 데이터로 둘러보기 (DEMO)
            </Button>
            <p className="mt-1 text-[0.8125rem] text-ink-3">DEMO 데이터는 이 브라우저에만 저장되고 실제 데이터와 섞이지 않아요.</p>
          </div>
        )}
      </div>
    </main>
  );
}
