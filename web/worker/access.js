import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const derivePassword = promisify(scrypt);
let pendingPasswordChecks = 0;

export async function hashPassword(password) {
  const salt = randomBytes(16).toString('hex');
  const key = await derivePassword(password, salt, 32);
  return salt + ':' + key.toString('hex');
}

async function validPassword(password, hash) {
  if (!hash || typeof password !== 'string' || !password.length || password.length > 256) return false;
  const [salt, expected] = hash.split(':');
  if (!/^[a-f0-9]{32}$/.test(salt) || !/^[a-f0-9]{64}$/.test(expected)) return false;
  const key = await derivePassword(password, salt, 32);
  return timingSafeEqual(key, Buffer.from(expected, 'hex'));
}

const sessionCookieName = '__Host-rift-session';
const sessionSeconds = 12 * 60 * 60;
const adminPages = new Set(['/access', '/sync', '/rift-sync.mjs']);
const privatePages = new Set(['/', '/history', '/match', '/party', ...adminPages]);

export function parseRiotId(value) {
  if (typeof value !== 'string' || value.length > 80) return null;
  const parts = value.replaceAll('＃', '#').split('#').map(part => part.trim());
  if (parts.length !== 2 || !/^[^#\p{C}]{1,40}$/u.test(parts[0]) ||
      !/^[^#\s\p{C}]{1,20}$/u.test(parts[1])) return null;
  const display = parts.join('#');
  return { display, key: display.toLowerCase() };
}

function base64Url(bytes) {
  return btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

function decodeBase64Url(value) {
  return Uint8Array.from(atob(value.replaceAll('-', '+').replaceAll('_', '/')), char => char.charCodeAt(0));
}

function signingKey(secret) {
  return crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' },
    false, ['sign', 'verify']);
}

function sessionCookie(value, age) {
  return sessionCookieName + '=' + value + '; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=' + age;
}

async function newSession(secret, riotKey, role, binding) {
  const body = base64Url(encoder.encode(JSON.stringify({
    riot: riotKey, role, binding, exp: Math.floor(Date.now() / 1000) + sessionSeconds,
  })));
  const signature = await crypto.subtle.sign('HMAC', await signingKey(secret), encoder.encode(body));
  return body + '.' + base64Url(new Uint8Array(signature));
}

async function activeSession(req, env) {
  if (!env.RIFT_SESSION_KEY) return null;
  const cookie = (req.headers.get('cookie') ?? '').split(';')
    .map(value => value.trim()).find(value => value.startsWith(sessionCookieName + '='));
  const token = cookie?.slice(sessionCookieName.length + 1);
  const segments = token?.match(/^([A-Za-z0-9_-]{1,1024})\.([A-Za-z0-9_-]{43})$/);
  if (!segments) return null;
  const [, body, signature] = segments;
  let session;
  try {
    const valid = await crypto.subtle.verify('HMAC', await signingKey(env.RIFT_SESSION_KEY),
      decodeBase64Url(signature), encoder.encode(body));
    if (!valid) return null;
    session = JSON.parse(new TextDecoder().decode(decodeBase64Url(body)));
  } catch {
    return null;
  }
  if (typeof session?.riot !== 'string' ||
      !Number.isSafeInteger(session.exp) || session.exp <= Math.floor(Date.now() / 1000)) return null;
  if (session.role === 'admin' && session.riot === parseRiotId(env.RIFT_ADMIN_RIOT_ID)?.key) return { role: 'admin', riot: session.riot };
  if (session.role !== 'viewer') return null;
  const { results } = await env.DB.prepare('SELECT password_hash FROM access_visitors WHERE riot_key = ?')
    .bind(session.riot).all();
  return results[0]?.password_hash.split(':')[0] === session.binding ? { role: 'viewer', riot: session.riot } : null;
}

async function activeRole(req, env) {
  return (await activeSession(req, env))?.role ?? null;
}

function sameOrigin(req) {
  return req.headers.get('origin') === new URL(req.url).origin;
}

function returnPath(raw) {
  if (typeof raw !== 'string' || !raw.startsWith('/') || raw.startsWith('//') || raw.includes('\\')) return '/';
  const url = new URL(raw, 'https://rift.invalid');
  if (url.origin !== 'https://rift.invalid' || !privatePages.has(url.pathname)) return '/';
  return url.pathname + url.search;
}

function redirectTo(path, cookie) {
  const outgoing = { ...headers, Location: path };
  if (cookie) outgoing['Set-Cookie'] = cookie;
  return new Response(null, { status: 303, headers: outgoing });
}

async function smallJson(req) {
  if (req.headers.get('content-type')?.split(';')[0].trim() !== 'application/json' || !req.body) return null;
  const chunks = [];
  let size = 0;
  for await (const chunk of req.body) {
    size += chunk.byteLength;
    if (size > 4096) return null;
    chunks.push(chunk);
  }
  try { return await new Response(new Blob(chunks)).json(); }
  catch { return null; }
}

async function startSession(req, env) {
  if (req.method !== 'POST') return json({ error: '仅接受 POST' }, 405);
  if (!sameOrigin(req)) return json({ error: '请从本站登录页提交' }, 403);
  if (!env.RIFT_SESSION_KEY || !env.ADMIN_HASH) return json({ error: '登录服务暂未配置' }, 503);
  const data = await smallJson(req);
  const riot = parseRiotId(data?.riotId);
  if (!riot || typeof data.password !== 'string' || !data.password || data.password.length > 256) {
    return json({ error: '请输入完整游戏 ID 和密码' }, 400);
  }
  if (pendingPasswordChecks >= 4) return json({ error: '登录请求过多，请稍后重试' }, 429);
  pendingPasswordChecks++;
  let session;
  try {
    const isAdmin = riot.key === parseRiotId(env.RIFT_ADMIN_RIOT_ID)?.key;
    let hash = env.ADMIN_HASH;
    if (!isAdmin) {
      const { results } = await env.DB.prepare('SELECT password_hash FROM access_visitors WHERE riot_key = ?')
        .bind(riot.key).all();
      hash = results[0]?.password_hash ?? '';
    }
    const valid = await validPassword(data.password, hash || env.ADMIN_HASH);
    if (!hash || !valid) return json({ error: '游戏 ID 或密码不正确' }, 403);
    session = await newSession(env.RIFT_SESSION_KEY, riot.key, isAdmin ? 'admin' : 'viewer', hash.split(':')[0]);
  } finally {
    pendingPasswordChecks--;
  }
  return Response.json({ next: returnPath(data.next) }, {
    headers: { ...headers, 'Set-Cookie': sessionCookie(session, sessionSeconds) },
  });
}

function endSession(req) {
  if (req.method !== 'POST') return json({ error: '仅接受 POST' }, 405);
  if (!sameOrigin(req)) return json({ error: '请从本站退出' }, 403);
  return redirectTo('/login', sessionCookie('', 0));
}

async function visitorAccess(req, env) {
  const role = await activeRole(req, env);
  if (role !== 'admin') return json({ error: '仅超级管理员可以管理访客' }, role ? 403 : 401);
  if (req.method === 'GET') {
    const { results } = await env.DB.prepare(
      'SELECT riot_id AS "riotId" FROM access_visitors ORDER BY created_at, riot_key',
    ).all();
    return json({ visitors: results });
  }
  if (!['POST', 'DELETE'].includes(req.method)) return json({ error: '请求方法无效' }, 405);
  if (!sameOrigin(req)) return json({ error: '请从本站访问管理提交' }, 403);
  const data = await smallJson(req);
  const riot = parseRiotId(data?.riotId);
  if (!riot) return json({ error: '请填写完整游戏 ID' }, 400);

  if (req.method === 'DELETE') {
    const { results } = await env.DB.prepare(
      'DELETE FROM access_visitors WHERE riot_key = ? RETURNING riot_id',
    ).bind(riot.key).all();
    return results.length ? json({ ok: true }) : json({ error: '这条访客绑定已变更' }, 404);
  }
  if (riot.key === parseRiotId(env.RIFT_ADMIN_RIOT_ID)?.key) {
    return json({ error: '这个游戏 ID 是超级管理员' }, 409);
  }
  const password = randomBytes(18).toString('base64url');
  const { results } = await env.DB.prepare(
    'INSERT INTO access_visitors (riot_key, riot_id, password_hash, created_at) ' +
    'VALUES (?, ?, ?, ?) ON CONFLICT DO NOTHING RETURNING riot_id',
  ).bind(riot.key, riot.display, await hashPassword(password), new Date().toISOString()).all();
  return results.length ? json({ ok: true, password }, 201) : json({ error: '该游戏 ID 已经在名单中' }, 409);
}

function accountMenu(role) {
  const management = role === 'admin' ? '<a href="/sync">战绩同步</a><a href="/access">访问管理</a>' : '';
  return '<details class="account-menu"><summary>账户</summary><div class="account-links">' +
    management + '<form method="post" action="/logout"><button type="submit">退出登录</button></form></div></details>';
}
