const webpush = require('web-push');

const ADMIN_EMAILS = ['jeettracker@gmail.com'];
const FIREBASE_API_KEY = process.env.FIREBASE_API_KEY || 'AIzaSyDeqgWmnjwLzgBtUxJEQ2nm4-RFjr5CVx4';

async function verifyAdminToken(idToken) {
  if (!idToken) return false;
  const res = await fetch(
    'https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=' + encodeURIComponent(FIREBASE_API_KEY),
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ idToken })
    }
  );
  if (!res.ok) return false;
  const data = await res.json();
  const user = data && data.users && data.users[0];
  return !!(user && user.email && ADMIN_EMAILS.includes(user.email.toLowerCase()));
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
  const isAdmin = await verifyAdminToken(token).catch(() => false);
  if (!isAdmin) {
    return res.status(403).json({ error: 'Forbidden: admin token required' });
  }

  const rawBody = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
  const { subscriptions, title, body, url } = rawBody;
  if (!Array.isArray(subscriptions) || !subscriptions.length) {
    return res.status(200).json({ sent: 0, failed: 0, expired: [] });
  }

  webpush.setVapidDetails('mailto:jeettracker@gmail.com', pub, priv);
  const payload = JSON.stringify({
    title: String(title || 'JEE Tracker').slice(0, 100),
    body: String(body || '').slice(0, 300),
    url: url || '/app.html'
  });

  let sent = 0, failed = 0;
  const expired = [];
  await Promise.all(
    subscriptions.map(async (sub) => {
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
