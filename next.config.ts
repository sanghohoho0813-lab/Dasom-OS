import type { NextConfig } from 'next';
import { execSync } from 'node:child_process';

/**
 * 빌드 식별자(4차, D45): 설정 > 앱 정보에서 '지금 보는 화면이 어느 커밋인지' 확인용.
 * Vercel은 배포 커밋을 VERCEL_GIT_COMMIT_SHA로 넘겨준다. 그 밖(로컬 빌드)은 git 커밋 뒤에 -local을 붙인다.
 */
const buildSha = (() => {
  const v = process.env.VERCEL_GIT_COMMIT_SHA;
  if (v && /^[0-9a-f]{7,40}$/i.test(v)) return v.slice(0, 7);
  try {
    const sha = execSync('git rev-parse --short=7 HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
    return /^[0-9a-f]{7}$/.test(sha) ? `${sha}-local` : 'local';
  } catch {
    return 'local';
  }
})();

/** Supabase 주소(빌드 시 환경변수)만 데이터 통신 허용 */
const supabaseOrigin = (() => {
  try {
    return new URL(process.env.NEXT_PUBLIC_SUPABASE_URL ?? '').origin;
  } catch {
    return '';
  }
})();
const isDev = process.env.NODE_ENV !== 'production';

const csp = [
  "default-src 'self'",
  // Next.js 인라인 부트 스크립트·화면 설정 부트 스크립트 때문에 inline 허용 (외부 스크립트는 차단)
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ''}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  `connect-src 'self'${supabaseOrigin ? ` ${supabaseOrigin} ${supabaseOrigin.replace(/^https:/, 'wss:')}` : ''}`,
  "worker-src 'self'",
  "manifest-src 'self'",
  "frame-src 'self'",
  // 기기 보기(PC/모바일 미리보기)는 같은 출처 iframe만 허용
  "frame-ancestors 'self'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'self'",
].join('; ');

const securityHeaders = [
  { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
  { key: 'Content-Security-Policy', value: csp },
  { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
];

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  env: {
    NEXT_PUBLIC_BUILD_SHA: buildSha,
    NEXT_PUBLIC_BUILD_TIME: new Date().toISOString(),
  },
  async headers() {
    return [
      { source: '/:path*', headers: securityHeaders },
      {
        source: '/sw.js',
        headers: [
          { key: 'Content-Type', value: 'application/javascript; charset=utf-8' },
          { key: 'Cache-Control', value: 'no-cache, no-store, must-revalidate' },
        ],
      },
    ];
  },
};

export default nextConfig;
