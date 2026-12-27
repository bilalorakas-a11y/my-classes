/* Opens the locked files for a signed-in browser. Without the key every file on the server is unreadable. */
const S = self.registration.scope; let mem = null;
const idb = () => new Promise((ok, no) => { const r = indexedDB.open('my-classes', 1); r.onupgradeneeded = () => r.result.createObjectStore('k'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
// longer = 3 more hours for this same sign-in; without it, the expired key goes away
const touch = async (id, longer) => { const d = await idb(), t = d.transaction('k', 'readwrite'), o = t.objectStore('k'), q = o.get('key'); q.onsuccess = () => { const s = q.result; if (s?.id === id) longer ? o.put({ ...s, until: Date.now() + 180 * 6e4 }, 'key') : o.delete('key'); }; t.oncomplete = () => d.close(); };
const get = async () => { const d = await idb(); return new Promise(ok => { const q = d.transaction('k').objectStore('k').get('key'); q.onsuccess = () => { d.close(); ok(q.result); }; q.onerror = () => { d.close(); ok(null); }; }); };
const open = async (key, buf) => new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: buf.slice(0, 12) }, key, buf.slice(12)));
async function state() { const s = await get(); if (!s || !(s.until > Date.now())) { mem = null; if (s) touch(s.id); return null; } if (!s.own && s.until - Date.now() < 170 * 6e4) touch(s.id, true); if (!mem || mem.key !== s.id || Date.now() - mem.at > 6e4) { const h = await fetch(S + 'key.json?' + Date.now(), { cache: 'no-store' }).then(r => r.ok ? r.json() : 0).catch(() => 0); if (h && h.id !== s.id && h.id !== s.old) { mem = null; return null; } /* password changed elsewhere */ const r = await fetch(S + 'x/list?' + Date.now()); mem = { key: s.id, at: Date.now(), k: s.key, map: JSON.parse(new TextDecoder().decode(await open(s.key, await r.arrayBuffer()))) }; } return mem; }
self.addEventListener('install', () => self.skipWaiting()); self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('message', e => { if (e.data === 'reset') { mem = null; e.ports[0]?.postMessage(1); } });
self.addEventListener('fetch', e => { const u = new URL(e.request.url); if (e.request.method !== 'GET' || !u.href.startsWith(S)) return; let p = decodeURIComponent(u.href.slice(S.length).split(/[?#]/)[0]); if (p.startsWith('x/') || p.startsWith('new/') || p === 'sw.js' || p === 'key.json') return; if (!p) p = 'index.html'; e.respondWith(serve(p, e.request)); });
async function serve(p, req) {
  let s = null; try { s = await state(); } catch (x) { mem = null; if (x?.name === 'OperationError') s = null; else return new Response('No connection. Check the internet and reload.', { status: 503 }); }
  if (!s) return req.mode === 'navigate' ? p === 'index.html' ? fetch(S + 'index.html', { cache: 'no-store' }) : Response.redirect(S) : new Response('Locked', { status: 403 });
  const f = s.map[p]; if (!f) return req.mode === 'navigate' && req.destination === 'document' ? Response.redirect(S) : new Response('Not found', { status: 404 });
  const r = await fetch(S + 'x/' + f.i); if (!r.ok) return new Response('Not found', { status: 404 }); const b = await open(s.k, await r.arrayBuffer()), h = { 'content-type': f.t, 'cache-control': 'no-store', 'accept-ranges': 'bytes' }, g = /^bytes=(\d+)-(\d*)$/.exec(req.headers.get('range') || '');
  if (g) { const a = +g[1], z = Math.min(g[2] ? +g[2] : b.length - 1, b.length - 1); return new Response(b.slice(a, z + 1), { status: 206, headers: { ...h, 'content-range': `bytes ${a}-${z}/${b.length}` } }); }
  return new Response(b, { headers: h });
}
