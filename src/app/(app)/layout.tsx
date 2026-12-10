import { cookies } from 'next/headers';
import { AppShell } from '@/components/shell/AppShell';
import { parsePreset, PRESET_FALLBACK } from '@/lib/preset';

/**
 * 사업체 프리셋은 서버 환경변수(DASOM_PRESET_BUSINESSES)에서 요청 때마다 읽는다.
 * - 공개 저장소·빌드 결과물에 실제 사업체명을 남기지 않기 위함.
 * - 이 화면은 proxy가 허용한 요청(로그인한 허용 계정 또는 DEMO)에만 그려진다.
 * - DASOM_PRESET_DEMO=false 이면 DEMO에서는 자리표시 이름만 보여준다(공개 DEMO 주소용).
 */
export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const jar = await cookies();
  const demo = jar.get('dasom_mode')?.value === 'demo';
  const hideInDemo = demo && process.env.DASOM_PRESET_DEMO === 'false';
  const preset = hideInDemo ? { list: PRESET_FALLBACK.map((p) => ({ ...p })), custom: false } : parsePreset(process.env.DASOM_PRESET_BUSINESSES);
  return (
    <AppShell preset={preset.list} presetCustom={preset.custom}>
      {children}
    </AppShell>
  );
}
