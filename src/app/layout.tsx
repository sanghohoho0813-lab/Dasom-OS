import type { Metadata, Viewport } from 'next';
import '@fontsource-variable/noto-sans-kr';
import './globals.css';
import { buildThemeCss } from '@/lib/themes';
import { PREFS_BOOT_SCRIPT } from '@/lib/bootScript';
import { SwRegister } from '@/components/SwRegister';

export const metadata: Metadata = {
  title: { default: 'DASOM OS', template: '%s · DASOM OS' },
  description: '여러 사업체의 업무·일정·회신 대기를 한곳에서 관리하는 개인 업무 OS',
  applicationName: 'DASOM OS',
  robots: { index: false, follow: false },
  appleWebApp: { capable: true, title: 'DASOM OS', statusBarStyle: 'default' },
  icons: {
    icon: [{ url: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' }],
    apple: [{ url: '/icons/apple-touch-icon.png', sizes: '180x180' }],
  },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: '#F7F6F3',
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="ko" data-theme="lavender" data-font="md" data-density="standard" data-motion="system" suppressHydrationWarning>
      <head>
        <style id="dasom-themes" dangerouslySetInnerHTML={{ __html: buildThemeCss() }} />
        <script dangerouslySetInnerHTML={{ __html: PREFS_BOOT_SCRIPT }} />
      </head>
      <body>
        {children}
        <SwRegister />
      </body>
    </html>
  );
}
