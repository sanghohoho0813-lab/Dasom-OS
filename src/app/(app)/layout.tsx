import { AppShell } from '@/components/shell/AppShell';

/**
 * 앱 화면은 정적으로 둔다(쿠키·요청 정보를 읽지 않음).
 * - 요청마다 서버에서 그리면 메뉴를 누를 때마다 서버 왕복이 생겨 화면 전환이 느려진다.
 * - 비공개 값인 사업체 프리셋은 앱 시작 때 /api/preset 에서 한 번만 받는다(lib/boot.ts).
 */
export default function AppLayout({ children }: { children: React.ReactNode }) {
  return <AppShell>{children}</AppShell>;
}
