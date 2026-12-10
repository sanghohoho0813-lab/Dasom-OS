/* DASOM OS 서비스 워커 — 앱 화면(정적 파일)만 캐시. 데이터(API·Supabase) 응답은 절대 캐시하지 않는다. */
const CACHE = 'dasom-static-v1';
// 배포가 바뀌면 옛 해시 파일이 쌓이므로 개수를 제한한다(오래된 것부터 삭제)
const MAX_ENTRIES = 250;

async function trim(cache) {
  const keys = await cache.keys();
  const extra = keys.length - MAX_ENTRIES;
  for (let i = 0; i < extra; i++) await cache.delete(keys[i]);
}

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // Supabase 등 외부 요청은 건드리지 않음
  // 빌드 산출물(해시 파일명)·아이콘·폰트만 캐시 우선
  if (url.pathname.startsWith('/_next/static/') || url.pathname.startsWith('/icons/')) {
    event.respondWith(
      caches.open(CACHE).then(async (cache) => {
        const hit = await cache.match(req);
        if (hit) return hit;
        const res = await fetch(req);
        if (res.ok) {
          await cache.put(req, res.clone());
          event.waitUntil(trim(cache));
        }
        return res;
      }),
    );
  }
  // 그 외(페이지 HTML 등)는 네트워크 그대로 — 로그인 확인을 항상 거치게 함
});
