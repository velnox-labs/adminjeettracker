const V='jt-admin-v2';
self.addEventListener('install',e=>{self.skipWaiting()});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x!==V).map(x=>caches.delete(x)))).then(()=>self.clients.claim()))});
self.addEventListener('fetch',e=>{
 const r=e.request,u=new URL(r.url);
 if(r.method!=='GET'||u.origin!==location.origin||u.pathname.startsWith('/api/'))return;
 e.respondWith(fetch(new Request(r,{cache:'no-cache'})).catch(()=>caches.match(r)));
});
self.addEventListener('push',e=>{
 let d={title:'JEE Tracker Admin',body:'New student activity.',url:'/admin.html'};
 try{if(e.data)d=Object.assign(d,e.data.json())}catch(err){if(e.data)d.body=e.data.text()}
 e.waitUntil(self.registration.showNotification(d.title,{
  body:d.body,icon:'admin-icon.svg',badge:'admin-icon.svg',
  data:{url:d.url||'/admin.html'},vibrate:[180,80,180],tag:'jt-adm-push-'+Date.now()
 }));
});
self.addEventListener('notificationclick',e=>{
 e.notification.close();
 const target=(e.notification.data&&e.notification.data.url)||'/admin.html';
 e.waitUntil(clients.matchAll({type:'window',includeUncontrolled:true}).then(list=>{
  for(const c of list){if((c.url.includes('admin.html')||c.url.endsWith('/'))&&'focus' in c)return c.focus()}
  return clients.openWindow(target);
 }));
});
