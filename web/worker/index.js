const headers = {
  'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff',
  'Content-Security-Policy': "default-src 'self'; base-uri 'none'; form-action 'self'",
};
const json = (body, status = 200) => Response.json(body, { status, headers });
const encoder = new TextEncoder();

async function upload(req, env) {
  const auth = req.headers.get('authorization') ?? '';
  const hash = async value => new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(value)));
  if (!env.MATCH_SYNC_TOKEN || !auth.startsWith('Bearer ')) return json({ error: '未授权同步' }, 401);
  const [provided, expected] = await Promise.all([hash(auth.slice(7)), hash(env.MATCH_SYNC_TOKEN)]);
  let difference = 0;
  for (let i = 0; i < expected.length; i++) difference |= provided[i] ^ expected[i];
  if (difference) return json({ error: '未授权同步' }, 401);
  return importSnapshot(req, env);
}

async function importFromAdmin(req, env) {
  if (req.method !== 'POST') return json({ error: '仅接受 POST' }, 405);
  const role = await activeRole(req, env);
  if (!role) return json({ error: '请先登录战绩簿' }, 401);
  if (role !== 'admin') return json({ error: '仅超级管理员可以同步战绩' }, 403);
  if (!sameOrigin(req)) return json({ error: '请在本站同步页上传' }, 403);
  return importSnapshot(req, env);
}

async function readImportJson(req, limit) {
  if (req.method !== 'POST') return { error: json({ error: '仅接受 POST' }, 405) };
  if (req.headers.get('content-type')?.split(';')[0] !== 'application/json') return { error: json({ error: '需要 JSON' }, 415) };
  if (!req.body) return { error: json({ error: '缺少请求体' }, 400) };
  const chunks = [];
  let size = 0;
  for await (const chunk of req.body) {
    size += chunk.byteLength;
    if (size > limit) return { error: json({ error: '请求体过大' }, 413) };
    chunks.push(chunk);
  }
  let data;
  try { data = await new Response(new Blob(chunks)).json(); }
  catch { return { error: json({ error: 'JSON 格式错误' }, 400) }; }
  return { data };
}

async function importSnapshot(req, env) {
  const { data, error } = await readImportJson(req, 2_000_000);
  if (error) return error;
  if (!validateSnapshot(data)) return json({ error: '战绩数据格式错误' }, 400);
  const { shard, players } = data;
  const db = env.DB;
  const timestamp = new Date().toISOString();
  for (const p of players) {
    const key = p.summoner.toLowerCase();
    const batch = [db.prepare(`INSERT INTO players VALUES (?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(shard, player) DO UPDATE SET summoner=excluded.summoner, nickname=excluded.nickname,
      status=excluded.status, skipped=excluded.skipped, updated_at=excluded.updated_at`)
      .bind(shard, key, p.summoner, p.nickname, p.status, p.skipped, timestamp)];
    for (const m of p.matches) {
      batch.push(db.prepare(`INSERT INTO matches VALUES (?, ?, ?, ?, ?)
        ON CONFLICT(shard, id) DO UPDATE SET started_at=excluded.started_at,
        duration=excluded.duration, queue=excluded.queue`).bind(shard, m.id, m.startedAt, m.duration, m.queue),
      db.prepare(`INSERT INTO results VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(shard, player, match_id) DO UPDATE SET champion=excluded.champion, win=excluded.win,
        kills=excluded.kills, deaths=excluded.deaths, assists=excluded.assists`)
        .bind(shard, key, m.id, m.champion, Number(m.win), m.kills, m.deaths, m.assists));
      if (twoTeamQueues.includes(m.queue) && (m.teamId === 100 || m.teamId === 200)) {
        const winner = m.win ? m.teamId : 300 - m.teamId;
        batch.push(db.prepare(`INSERT INTO match_winners (shard, match_id, team_id) VALUES (?, ?, ?)
          ON CONFLICT(shard, match_id) DO UPDATE SET team_id=excluded.team_id`)
          .bind(shard, m.id, winner));
      }
    }
    await db.batch(batch);
  }
  return json({ ok: true });
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    const { pathname, searchParams } = url;
    try {
      if (pathname.startsWith('/demo/')) return demoResponse(req, env, url);
      if (pathname === '/api/sync') return await upload(req, env);
      if (pathname === '/api/import') return await importFromAdmin(req, env);
      if (pathname === '/api/import/replay') return await uploadReplay(req, env);
      if (pathname === '/api/replay/note') return await saveReplayNote(req, env);
      if (pathname === '/api/session') return await startSession(req, env);
      if (pathname === '/logout') return endSession(req);
      if (pathname === '/api/visitors') return await visitorAccess(req, env);
      if (req.method !== 'GET') return json({ error: '仅接受 GET' }, 405);

      const protectedPage = privatePages.has(pathname);
      let session;
      if (protectedPage || pathname.startsWith('/api/')) {
        session = await activeSession(req, env);
        if (!session) {
          if (protectedPage) {
            const next = returnPath(pathname + new URL(req.url).search);
            return redirectTo('/login?' + new URLSearchParams({ next }));
          }
          return json({ error: '请先输入游戏 ID 登录' }, 401);
        }
        if (adminPages.has(pathname) && session.role !== 'admin') {
          return json({ error: '仅超级管理员可以访问该页面' }, 403);
        }
      }
      if (pathname === '/api/players') {
        const { results } = await env.DB.prepare('SELECT * FROM players ORDER BY shard, nickname, player').all();
        return json(results);
      }
      if (pathname === '/api/history') {
        const shard = searchParams.get('shard'), player = searchParams.get('player');
        const page = Number(searchParams.get('page') ?? 1);
        if (!shard || !player || !Number.isInteger(page) || page < 1 || page > 10000) {
          return json({ error: '查询参数无效' }, 400);
        }
        const { results } = await env.DB.prepare(`SELECT m.id, m.started_at, m.duration, m.queue,
          r.champion, r.win, r.kills, r.deaths, r.assists FROM results r
          JOIN matches m ON m.shard=r.shard AND m.id=r.match_id
          WHERE r.shard=? AND r.player=? ORDER BY m.started_at DESC, m.id DESC LIMIT 51 OFFSET ?`)
          .bind(shard, player, (page - 1) * 50).all();
        return json({ matches: results.slice(0, 50), hasMore: results.length > 50 });
      }
      if (pathname === '/api/recent') {
        const shared = await readMatchList(env.DB, true, 3);
        if (shared.length) return json({ scope: 'shared', matches: shared });
        return json({ scope: 'personal', matches: await readMatchList(env.DB, false, 3) });
      }
      if (pathname === '/api/highlights') return json(await readHighlights(env.DB, session.riot));
      if (pathname === '/api/party') {
        return json({ matches: await readMatchList(env.DB, true, 25) });
      }
      if (pathname === '/api/match') {
        const shard = searchParams.get('shard') ?? '';
        const id = searchParams.get('id') ?? '';
        if (!/^[a-z0-9-]{1,32}$/.test(shard) || !/^[1-9][0-9]{0,15}$/.test(id)) {
          return json({ error: '对局参数无效' }, 400);
        }
        const match = await readMatch(env.DB, shard, id);
        if (!match) return json({ error: '未找到这场对局' }, 404);
        const replay = await readReplay(env.DB, shard, id, match.players, session);
        return json({
          ...match, players: match.players.map(({ player, ...result }) => result), replay,
        });
      }
      if (Object.hasOwn(assets, pathname)) {
        const [body, mime] = assets[pathname];
        if (mime === 'image/webp') {
          const binary = atob(body);
          const bytes = new Uint8Array(binary.length);
          for (let index = 0; index < binary.length; index++) bytes[index] = binary.charCodeAt(index);
          return new Response(bytes, {
            headers: { ...headers, 'Cache-Control': 'private, max-age=86400', 'Content-Type': mime },
          });
        }
        let content = body;
        if (protectedPage) content = content.replace('<!-- account-menu -->', accountMenu(session.role));
        if (pathname === '/rift-sync.mjs') {
          const helper = body.replace("'__RIFT_PUBLIC_ORIGIN__'", JSON.stringify(env.PUBLIC_ORIGIN));
          return new Response(helper, {
            headers: { ...headers, 'Content-Type': mime, 'Content-Disposition': 'attachment; filename="rift-sync.mjs"' },
          });
        }
        const pageHeaders = { ...headers };
        if (adminPages.has(pathname)) pageHeaders['X-Frame-Options'] = 'DENY';
        if (pathname === '/sync') {
          pageHeaders['Content-Security-Policy'] += "; connect-src 'self' http://127.0.0.1:17184";
        }
        return new Response(content, { headers: { ...pageHeaders, 'Content-Type': mime + '; charset=utf-8' } });
      }
      return json({ error: '页面不存在' }, 404);
    } catch (error) {
      console.error(error.message);
      return json({ error: '服务出错' }, 500);
    }
  },
};
