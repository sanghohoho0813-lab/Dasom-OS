export const APP_VERSION = '1.1.0';

/** 빌드 식별자: 배포 커밋 7자리(Vercel) 또는 'xxxxxxx-local'(로컬 빌드). next.config.ts에서 빌드 때 넣는다. */
export const BUILD_SHA = process.env.NEXT_PUBLIC_BUILD_SHA || 'dev';
/** 빌드 시각(ISO). 없으면 빈 문자열 */
export const BUILD_TIME = process.env.NEXT_PUBLIC_BUILD_TIME || '';
