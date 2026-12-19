// BELM portal service worker — V730 canonical shared Home Dashboard.
// API and login stay network-only. Cache only the common Home shell.
const CACHE_PREFIX = 'belm-portal-';
const CACHE = CACHE_PREFIX + 'v1084-audit';
const HOME = '/portal-v2/index.html';
const SHELL = [
  HOME,
  '/belm-watermark.jpg',
  '/portal-v2/landing.css?v=1024-machine-photo',
  '/portal-v2/landing.js?v=1024-machine-photo'
];

async function clearPortalCaches(keepCurrent = false) {
  const keys = await caches.keys();
  await Promise.all(keys
    .filter(key => key.startsWith(CACHE_PREFIX) && (!keepCurrent || key !== CACHE))
    .map(key => caches.delete(key)));
}

self.addEventListener('install', event => event.waitUntil(
  caches.open(CACHE).then(cache => cache.addAll(SHELL)).then(() => self.skipWaiting())
));
self.addEventListener('activate', event => event.waitUntil(
  clearPortalCaches(true).then(() => self.clients.claim())
));
self.addEventListener('message', event => {
  if (event.data?.type === 'CLEAR_BELM_CACHES') {
    event.waitUntil(clearPortalCaches().then(() => self.clients.claim()));
  }
});

function offlineResponse() {
  return new Response('Connection interrupted. Reconnect and reload BELM Portal.', {
    status: 503,
    headers: {'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store'}
  });
}

self.addEventListener('fetch',event=>{
  if(event.request.method!=='GET')return;
  const url=new URL(event.request.url);
  if(url.pathname.startsWith('/api/'))return;
  const isLoginShell=event.request.mode==='navigate'&&(url.pathname==='/login'||url.pathname==='/login/'||url.pathname==='/customer-app.html'||/^\/app(?:\/|$)/.test(url.pathname));
  const isSharedHome=event.request.mode==='navigate'&&(url.pathname==='/portal-v2'||url.pathname==='/portal-v2/'||url.pathname==='/portal-v2/index.html');
  if(isLoginShell){
    // Credential pages are never served from Cache Storage. In particular, an
    // installed/PWA browser must not keep an older input or autofill handler alive.
    event.respondWith(fetch(event.request,{cache:'no-store'}).catch(()=>new Response(`<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><title>BELM - Connection interrupted</title><body style="margin:0;font-family:Arial,sans-serif;background:#071827;color:#fff;padding:32px"><main style="max-width:520px;margin:12vh auto"><h2>Connection interrupted</h2><p>Reconnect, then reload the sign-in page.</p></main></body>`,{status:503,headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'}})));
    return;
  }
  if(isSharedHome){
    const refresh=fetch(event.request,{cache:'no-store'}).then(async response=>{
      if(response&&response.ok){const copy=response.clone();await caches.open(CACHE).then(cache=>cache.put(HOME,copy)).catch(()=>{});}
      return response;
    }).catch(()=>null);
    event.respondWith(refresh.then(async response=>response||(await caches.match(HOME,{cacheName:CACHE}))||offlineResponse()));
    return;
  }
  if(event.request.mode==='navigate'){
    // Role pages are always network-first and are not persisted in the app shell.
    // This prevents an older dashboard from visually overlapping a newly deployed one.
    event.respondWith(fetch(event.request,{cache:'no-store'}).catch(()=>new Response(`<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><title>BELM - Connection interrupted</title><body style="margin:0;font-family:Arial,sans-serif;background:linear-gradient(180deg,#0d57b3,#03284f);color:#fff;padding:32px"><main style="max-width:520px;margin:12vh auto;background:#041b33;padding:28px;border-radius:18px;border:1px solid #ffc61a"><h2>Connection interrupted</h2><p>Your BELM login has not been removed. Reconnect and retry.</p><button onclick="location.reload()" style="padding:11px 18px;border:0;border-radius:9px;background:#ffc61a;color:#172c47;font-weight:800">Retry</button></main></body>`,{status:503,headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'}})));
    return;
  }
  event.respondWith(fetch(event.request,{cache:'no-store'}).catch(()=>caches.match(event.request,{cacheName:CACHE}).then(response=>response||offlineResponse())));
});
self.addEventListener('notificationclick', event => {
  if (event.notification.tag !== 'belm-maintenance') return;
  event.notification.close();
  event.waitUntil((async () => {
    const url = new URL(event.notification.data?.url || '/portal-v2/', self.location.origin);
    if (url.origin !== self.location.origin) return;
    const windows = await self.clients.matchAll({type: 'window', includeUncontrolled: true});
    const exact = windows.find(client => client.url === url.href);
    if (exact) {
      await exact.focus();
      return;
    }
    await self.clients.openWindow(url.href);
  })());
});
