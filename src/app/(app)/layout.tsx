import { cookies } from 'next/headers';
import { AppShell } from '@/components/shell/AppShell';
import { presetForRequest } from '@/lib/preset';

/**
 * 사업체 프리셋은 서버 환경변수(DASOM_PRESET_BUSINESSES)에서 요청 때마다 읽는다.
 * - 공개 저장소·빌드 결과물에 실제 사업체명을 남기지 않기 위함.
 * - 이 화면은 proxy가 허용한 요청(로그인한 허용 계정 또는 DEMO)에만 그려진다.
 * - DEMO는 로그인 없이 열리므로, DASOM_PRESET_DEMO=true 일 때만 실제 이름을 보여 준다(기본은 숨김, fail-closed).
 * - DEMO 판정은 proxy·클라이언트와 같은 기준(데모 허용 + 쿠키)으로 한다.
 */
export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const jar = await cookies();
  const preset = presetForRequest({
    raw: process.env.DASOM_PRESET_BUSINESSES,
    demoCookie: jar.get('dasom_mode')?.value === 'demo',
    demoEnabled: (process.env.NEXT_PUBLIC_ENABLE_DEMO ?? 'true') !== 'false',
    presetDemo: process.env.DASOM_PRESET_DEMO,
  });
  return (
    <AppShell preset={preset.list} presetCustom={preset.custom}>
      {children}
    </AppShell>
  );
}
