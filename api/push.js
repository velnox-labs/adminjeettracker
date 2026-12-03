const webpush = require('web-push');

const ADMIN_EMAILS = ['jeettracker@gmail.com'];
const FIREBASE_PROJECT = process.env.FIREBASE_PROJECT_ID || 'jee-tracker-27722';
const FIREBASE_API_KEY = process.env.FIREBASE_API_KEY || 'AIzaSyDeqgWmnjwLzgBtUxJEQ2nm4-RFjr5CVx4';

async function verifyToken(idToken) {
  if (!idToken) return null;
  const res = await fetch(
    'https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=' + encodeURIComponent(FIREBASE_API_KEY),
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ idToken })
    }
  );
  if (!res.ok) return null;
  const data = await res.json();
  return (data && data.users && data.users[0]) || null;
}

function isAdminUser(user) {
  return !!(user && user.email && ADMIN_EMAILS.includes(user.email.toLowerCase()));
}

async function fetchAdminSubs(idToken) {
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(FIREBASE_PROJECT)}/databases/(default)/documents/adminPush?pageSize=50`;
  const r = await fetch(url, { headers: { Authorization: 'Bearer ' + idToken } });
  if (!r.ok) return [];
  const data = await r.json();
  const docs = (data && data.documents) || [];
  const subs = [];
  for (const doc of docs) {
    const f = doc.fields || {};
    const ep = f.endpoint && f.endpoint.stringValue;
    const p256dh = f.p256dh && f.p256dh.stringValue;
    const auth = f.auth && f.auth.stringValue;
    if (ep && p256dh && auth) {
      subs.push({ endpoint: ep, keys: { p256dh, auth } });
    }
  }
  return subs;
}

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const pub = process.env.VAPID_PUBLIC_KEY;
  const priv = process.env.VAPID_PRIVATE_KEY;
  if (!pub || !priv) {
    return res.status(500).json({ error: 'VAPID_PUBLIC_KEY or VAPID_PRIVATE_KEY not configured in Vercel Env' });
  }

  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  const user = await verifyToken(token).catch(() => null);
  if (!user) {
    return res.status(403).json({ error: 'Forbidden: valid login token required' });
  }

  const rawBody = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
  const { target, subscriptions, title, body, url } = rawBody;

  let subs = [];
  let defaultUrl = '/app.html';
  if (target === 'admin') {
    subs = await fetchAdminSubs(token).catch(() => []);
    defaultUrl = '/admin.html';
  } else {
    if (!isAdminUser(user)) {
      return res.status(403).json({ error: 'Forbidden: admin token required' });
    }
    subs = Array.isArray(subscriptions) ? subscriptions : [];
  }

  if (!subs.length) {
    return res.status(200).json({ sent: 0, failed: 0, expired: [] });
  }

  webpush.setVapidDetails('mailto:jeettracker@gmail.com', pub, priv);
  const payload = JSON.stringify({
    title: String(title || 'JEE Tracker').slice(0, 100),
    body: String(body || '').slice(0, 300),
    url: url || defaultUrl
  });

  let sent = 0, failed = 0;
  const expired = [];
  await Promise.all(
    subscriptions ? subs.map(async (sub) => {
      if (!sub || !sub.endpoint) return;
      try {
        await webpush.sendNotification(sub, payload);
        sent++;
      } catch (err) {
        failed++;
        if (err && (err.statusCode === 404 || err.statusCode === 410)) {
          expired.push(sub.endpoint);
        }
      }
    }) : subs.map(async (sub) => {
      if (!sub || !sub.endpoint) return;
      try {
        await webpush.sendNotification(sub, payload);
        sent++;
      } catch (err) {
        failed++;
        if (err && (err.statusCode === 404 || err.statusCode === 410)) {
          expired.push(sub.endpoint);
        }
      }
    })
  );

  return res.status(200).json({ sent, failed, expired });
};
