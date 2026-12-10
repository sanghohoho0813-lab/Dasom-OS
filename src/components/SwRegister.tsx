'use client';
import { useEffect } from 'react';

/** PWA 서비스 워커 등록 (운영 빌드에서만). 데이터 응답은 캐시하지 않는다. */
export function SwRegister() {
  useEffect(() => {
    if (process.env.NODE_ENV !== 'production') return;
    if (!('serviceWorker' in navigator)) return;
    if (window.self !== window.top) return; // 미리보기 프레임에서는 등록하지 않음
    navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(() => undefined);
  }, []);
  return null;
}
