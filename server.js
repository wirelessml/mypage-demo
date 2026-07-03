import express from 'express';
import { DatabaseSync } from 'node:sqlite';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = process.env.PORT || 3000;
const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 7; // 7日

// ---- DB ----
const db = new DatabaseSync(path.join(__dirname, 'app.db'));
db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    email         TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    salt          TEXT NOT NULL,
    display_name  TEXT NOT NULL,
    bio           TEXT NOT NULL DEFAULT '',
    created_at    TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE TABLE IF NOT EXISTS sessions (
    token      TEXT PRIMARY KEY,
    user_id    INTEGER NOT NULL REFERENCES users(id),
    expires_at INTEGER NOT NULL
  );
`);

// ---- パスワード: scrypt + ランダムソルト ----
function hashPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return { hash, salt };
}
function verifyPassword(password, salt, expectedHash) {
  const { hash } = hashPassword(password, salt);
  return crypto.timingSafeEqual(Buffer.from(hash, 'hex'), Buffer.from(expectedHash, 'hex'));
}

// ---- セッション ----
function createSession(userId) {
  const token = crypto.randomBytes(32).toString('hex');
  db.prepare('INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, ?)')
    .run(token, userId, Date.now() + SESSION_TTL_MS);
  return token;
}
function getSessionUser(req) {
  const token = parseCookies(req).session;
  if (!token) return null;
  const row = db.prepare(`
    SELECT u.id, u.email, u.display_name, u.bio, u.created_at, s.expires_at
    FROM sessions s JOIN users u ON u.id = s.user_id
    WHERE s.token = ?
  `).get(token);
  if (!row) return null;
  if (row.expires_at < Date.now()) {
    db.prepare('DELETE FROM sessions WHERE token = ?').run(token);
    return null;
  }
  return row;
}
function parseCookies(req) {
  return Object.fromEntries(
    (req.headers.cookie || '').split(';').map(c => c.trim().split('=')).filter(p => p.length === 2)
  );
}
function sessionCookie(token, maxAgeSec) {
  return `session=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${maxAgeSec}`;
}

// ---- App ----
const app = express();
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// 会員登録
app.post('/api/signup', (req, res) => {
  const { email, password, displayName } = req.body ?? {};
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return res.status(400).json({ error: 'メールアドレスの形式が正しくありません' });
  }
  if (!password || password.length < 8) {
    return res.status(400).json({ error: 'パスワードは8文字以上にしてください' });
  }
  if (!displayName || !displayName.trim()) {
    return res.status(400).json({ error: '表示名を入力してください' });
  }
  const { hash, salt } = hashPassword(password);
  try {
    const result = db.prepare(
      'INSERT INTO users (email, password_hash, salt, display_name) VALUES (?, ?, ?, ?)'
    ).run(email.toLowerCase(), hash, salt, displayName.trim());
    const token = createSession(result.lastInsertRowid);
    res.setHeader('Set-Cookie', sessionCookie(token, SESSION_TTL_MS / 1000));
    res.status(201).json({ ok: true });
  } catch (e) {
    if (String(e).includes('UNIQUE')) {
      return res.status(409).json({ error: 'このメールアドレスは登録済みです' });
    }
    throw e;
  }
});

// ログイン
app.post('/api/login', (req, res) => {
  const { email, password } = req.body ?? {};
  const user = db.prepare('SELECT * FROM users WHERE email = ?').get((email || '').toLowerCase());
  if (!user || !verifyPassword(password || '', user.salt, user.password_hash)) {
    return res.status(401).json({ error: 'メールアドレスまたはパスワードが違います' });
  }
  const token = createSession(user.id);
  res.setHeader('Set-Cookie', sessionCookie(token, SESSION_TTL_MS / 1000));
  res.json({ ok: true });
});

// ログアウト
app.post('/api/logout', (req, res) => {
  const token = parseCookies(req).session;
  if (token) db.prepare('DELETE FROM sessions WHERE token = ?').run(token);
  res.setHeader('Set-Cookie', sessionCookie('', 0));
  res.json({ ok: true });
});

// マイページ: プロフィール取得
app.get('/api/me', (req, res) => {
  const user = getSessionUser(req);
  if (!user) return res.status(401).json({ error: 'ログインしてください' });
  res.json({
    email: user.email,
    displayName: user.display_name,
    bio: user.bio,
    createdAt: user.created_at,
  });
});

// マイページ: プロフィール更新
app.put('/api/me', (req, res) => {
  const user = getSessionUser(req);
  if (!user) return res.status(401).json({ error: 'ログインしてください' });
  const { displayName, bio } = req.body ?? {};
  if (!displayName || !displayName.trim()) {
    return res.status(400).json({ error: '表示名を入力してください' });
  }
  if (typeof bio === 'string' && bio.length > 500) {
    return res.status(400).json({ error: '自己紹介は500文字以内にしてください' });
  }
  db.prepare('UPDATE users SET display_name = ?, bio = ? WHERE id = ?')
    .run(displayName.trim(), (bio ?? '').trim(), user.id);
  res.json({ ok: true });
});

app.listen(PORT, () => {
  console.log(`mypage-demo: http://localhost:${PORT}`);
});
