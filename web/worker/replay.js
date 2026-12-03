const replayQueues = [400, 430, 440, 480, 490];
const keyObjectives = {
  baron: '大龙', elder: '远古巨龙', herald: '峡谷先锋', grubs: '虚空巢虫', atakhan: '厄塔汗',
  dragon: '小龙', cloud: '风龙', chemtech: '炼金龙', mountain: '土龙',
  infernal: '火龙', hextech: '海克斯龙', ocean: '水龙',
};
const replayKinds = new Set([...Object.keys(keyObjectives), 'monster', 'kill', 'tower', 'nexusTower', 'inhibitor']);
const siegeKinds = new Set(['tower', 'nexusTower', 'inhibitor']);
const teamName = team => team === 100 ? '蓝方' : team === 200 ? '红方' : '一方';
const gameDayMs = 86_400_000;
// Treat games before 06:00 in Shanghai as part of the previous evening.
const morningOffset = 2 * 3600_000;
const gameDay = timestamp => Math.floor((timestamp + morningOffset) / gameDayMs) * gameDayMs - morningOffset;

function replayKey(shard, id) {
  return typeof shard === 'string' && /^[a-z0-9-]{1,32}$/.test(shard) &&
    typeof id === 'string' && /^[1-9][0-9]{0,15}$/.test(id);
}

function validReplay(data) {
  const integer = (n, max) => Number.isInteger(n) && n >= 0 && n <= max;
  const team = n => n === 100 || n === 200;
  const position = p => p && integer(p.x, 15000) && integer(p.y, 15000) && (p.x || p.y);
  if (!replayKey(data?.shard, data?.id) || !Array.isArray(data.participants) ||
      data.participants.length !== 10 || !Array.isArray(data.frames) || data.frames.length > 300 ||
      !Array.isArray(data.events) || !data.events.length || data.events.length > 3000) return false;
  const ids = new Set();
  const members = new Set();
  if (!data.participants.every(p => {
    if (!p || !integer(p.id, 10) || p.id === 0 || ids.has(p.id) || !team(p.team) ||
        !integer(p.champion, 100000) || p.champion === 0) return false;
    ids.add(p.id);
    if (p.member === undefined) return true;
    if (parseRiotId(p.member)?.key !== p.member || members.has(p.member)) return false;
    members.add(p.member);
    return true;
  }) || data.participants.filter(p => p.team === 100).length !== 5) return false;

  const ordered = (rows, allowTies) => rows.every((row, i) => row && integer(row.time, 18_000_000) &&
    (!i || row.time > rows[i - 1].time || (allowTies && row.time === rows[i - 1].time)));
  return ordered(data.frames, false) && data.frames.every(f =>
    Array.isArray(f.positions) && f.positions.length <= 10 &&
    new Set(f.positions.map(p => p?.id)).size === f.positions.length &&
    f.positions.every(p => position(p) && ids.has(p.id)) &&
    (f.gold === null || (Number.isInteger(f.gold) && Math.abs(f.gold) <= 1_000_000)),
  ) && ordered(data.events, true) && data.events.every(e => replayKinds.has(e.kind) &&
    (e.team === null || team(e.team)) && (e.killer === null || ids.has(e.killer)) &&
    (e.victim === null || ids.has(e.victim)) && (e.position === null || position(e.position)) &&
    Array.isArray(e.assists) && e.assists.length <= 9 && e.assists.every(id => ids.has(id)));
}

function eventActors(event) {
  return [event.killer, ...event.assists, event.victim].filter(id => id !== null);
}

function objectiveValue(kind) {
  if (['baron', 'elder'].includes(kind)) return 12;
  if (['herald', 'atakhan'].includes(kind)) return 7;
  return Object.hasOwn(keyObjectives, kind) ? 4 : 0;
}

function clipReason(event, kills, siege, shifted) {
  const side = teamName(event.team);
  if (Object.hasOwn(keyObjectives, event.kind)) {
    const name = keyObjectives[event.kind];
    if (kills.length >= 2 && siege.filter(e => e.kind === 'nexusTower').length >= 2) {
      return side + '拿到' + name + '后连收 ' + kills.length + ' 人，随后拆掉双门牙';
    }
    if (siege.length) return side + '拿到' + name + '后继续推进，拆掉 ' + siege.length + ' 座建筑';
    if (kills.length >= 2) return side + '拿到' + name + '后连收 ' + kills.length + ' 人';
    return side + '拿下' + name + (shifted ? '，下一帧经济反超' : '');
  }
  if (siege.length) return side + '连续击杀 ' + kills.length + ' 人后继续推进';
  return side + '短时间内连续击杀 ' + kills.length + ' 人' + (shifted ? '，下一帧经济反超' : '');
}

export function replayClips({ frames, events }) {
  const candidates = [];
  for (const [index, anchor] of events.entries()) {
    const objective = objectiveValue(anchor.kind);
    if (!objective && (anchor.kind !== 'kill' || !anchor.team)) continue;
    const end = anchor.time + 65_000;
    const plays = [];
    const later = [];
    for (let i = index + 1; i < events.length && events[i].time <= end; i++) {
      const e = events[i];
      if (e.kind === 'kill' && anchor.team && e.team === anchor.team && e.time - anchor.time <= 35_000) {
        plays.push(i);
      } else {
        later.push(i);
      }
    }
    const leadIn = [];
    for (let i = index - 1; i >= 0 && events[i].time >= anchor.time - 22_000; i--) {
      const e = events[i];
      if (e.kind === 'kill' && (e.position && anchor.position
        ? Math.hypot(e.position.x - anchor.position.x, e.position.y - anchor.position.y) <= 4000
        : anchor.team && e.team === anchor.team)) leadIn.unshift(i);
    }
    const kills = objective ? plays : [index, ...plays];
    if (!objective && kills.length < 2) continue;
    const relevant = [...leadIn, index, ...plays].sort((a, b) => a - b);
    const start = events[relevant[0]].time;
    const before = frames.findLast(f => f.time < start && f.positions.length) ??
      frames.findLast(f => f.time < start);
    const after = frames.find(f => f.time > anchor.time && f.time <= end && f.gold !== null);
    const beforeGold = frames.findLast(f => f.time < start && f.gold !== null);
    const direction = anchor.team === 100 ? 1 : anchor.team === 200 ? -1 : 0;
    const shifted = direction && beforeGold && after && beforeGold.gold * direction < 0 && after.gold * direction > 0;
    const siege = later.map(i => events[i]).filter(e => anchor.team && e.team === anchor.team && siegeKinds.has(e.kind));
    const score = objective + kills.length * 3 + siege.length * 3 + (shifted ? 5 : 0) + leadIn.length;
    const participantIds = [...new Set([...relevant, ...later].flatMap(i => eventActors(events[i])))];
    candidates.push({
      id: anchor.time + '-' + index, anchor: index, primary: relevant, followUp: later,
      before: before?.time ?? null, after: after?.time ?? null, score, participantIds,
      reason: clipReason(anchor, kills, siege, shifted),
    });
  }

  const chosen = [];
  candidates.sort((a, b) => b.score - a.score || a.anchor - b.anchor);
  for (const clip of candidates) {
    if (chosen.some(other => Math.abs(events[other.anchor].time - events[clip.anchor].time) < 70_000)) continue;
    chosen.push(clip);
    if (chosen.length === 5) break;
  }
  return chosen;
}

async function uploadReplay(req, env) {
  const role = await activeRole(req, env);
  if (!role) return json({ error: '请先登录战绩簿' }, 401);
  if (role !== 'admin' || !sameOrigin(req)) return json({ error: '请用管理员账户在本站上传' }, 403);
  const { data, error } = await readImportJson(req, 1_000_000);
  if (error) return error;
  if (!validReplay(data)) return json({ error: '时间线数据格式错误' }, 400);
  const { shard, id, participants, frames, events } = data;
  const db = env.DB;
  const { results } = await db.prepare(`
    SELECT m.queue, w.team_id AS winner_team, r.player, r.champion, r.win
    FROM matches m JOIN results r ON r.shard=m.shard AND r.match_id=m.id
    LEFT JOIN match_winners w ON w.shard=m.shard AND w.match_id=m.id
    WHERE m.shard=? AND m.id=?`).bind(shard, id).all();
  if (!results.length || !replayQueues.includes(results[0].queue)) {
    return json({ error: '请先上传这场峡谷对局的战绩' }, 409);
  }
  const matched = participants.filter(p => results.some(r => r.player === p.member && r.champion === p.champion &&
    (!r.winner_team || (r.win ? r.winner_team : 300 - r.winner_team) === p.team)));
  if (matched.length !== participants.filter(p => p.member).length ||
      ![100, 200].some(team => matched.filter(p => p.team === team).length >= 2)) {
    return json({ error: '时间线需要与战绩中的至少两位同队成员匹配' }, 409);
  }
  const payload = JSON.stringify({ participants, frames, events });
  await db.prepare(`INSERT INTO match_replays (shard, match_id, payload) VALUES (?, ?, ?)
    ON CONFLICT(shard, match_id) DO UPDATE SET payload=excluded.payload RETURNING match_id`)
    .bind(shard, id, payload).all();
  return json({ ok: true });
}

function viewerParticipants(replay, playerRows, riot) {
  const members = new Map(playerRows.map(p => [p.player, p.nickname]));
  return replay.participants.map(({ id, champion, team, member }) => ({
    id, champion, team, nickname: members.get(member) ?? null, isViewer: member === riot,
  }));
}

async function readReplay(db, shard, id, playerRows, session) {
  const { results } = await db.prepare('SELECT payload FROM match_replays WHERE shard=? AND match_id=?')
    .bind(shard, id).all();
  if (!results.length) return null;
  const replay = JSON.parse(results[0].payload);
  const clips = replayClips(replay);
  const { results: notes } = await db.prepare('SELECT clip_id, author, note FROM replay_notes WHERE shard=? AND match_id=?')
    .bind(shard, id).all();
  const byClip = new Map(notes.map(({ clip_id, author, note }) => [clip_id, { author, text: note }]));
  return {
    ...replay, participants: viewerParticipants(replay, playerRows, session.riot),
    main: clips[0]?.id ?? null, canAnnotate: session.role === 'admin',
    clips: clips.sort((a, b) => a.anchor - b.anchor).map(({ score, participantIds, ...clip }) => ({
      ...clip, note: byClip.get(clip.id) ?? null,
    })),
  };
}

async function readHighlights(db, riot) {
  const queues = replayQueues.join(',');
  const lastNight = Math.floor((Date.now() + 8 * 3600_000) / gameDayMs) * gameDayMs - gameDayMs - morningOffset;
  const { results: [latest] } = await db.prepare(`
    SELECT m.started_at FROM matches m JOIN match_replays t ON t.shard=m.shard AND t.match_id=m.id
    WHERE m.queue IN (${queues}) ORDER BY
      CASE WHEN m.started_at>=? AND m.started_at<? THEN 0 ELSE 1 END,
      m.started_at DESC LIMIT 1`).bind(lastNight, lastNight + gameDayMs).all();
  if (!latest) return { matches: [] };
  const start = gameDay(latest.started_at);
  const { results } = await db.prepare(`
    SELECT m.shard, m.id, m.started_at, m.queue, t.payload FROM matches m
    JOIN match_replays t ON t.shard=m.shard AND t.match_id=m.id
    WHERE m.started_at>=? AND m.started_at<? AND m.queue IN (${queues})
    ORDER BY m.started_at DESC, m.id DESC, m.shard LIMIT 60`).bind(start, start + gameDayMs).all();
  const matches = results.flatMap(({ payload, ...match }) => {
    const replay = JSON.parse(payload);
    const clips = replayClips(replay);
    if (!clips.length) return [];
    const viewer = replay.participants.find(p => p.member === riot);
    const personal = viewer && clips.find(clip => clip.participantIds.includes(viewer.id));
    const clip = personal || clips[0];
    return [{ ...match, clip: clip.id, reason: clip.reason, score: clip.score,
      relevance: personal ? 2 : viewer ? 1 : 0 }];
  });
  matches.sort((a, b) => b.relevance - a.relevance || b.score - a.score || b.started_at - a.started_at);
  return { startedAt: start, lastNight: start === lastNight,
    matches: matches.slice(0, 3).map(({ relevance, score, ...match }) => match) };
}

async function saveReplayNote(req, env) {
  if (req.method !== 'POST') return json({ error: '仅接受 POST' }, 405);
  const role = await activeRole(req, env);
  if (!role) return json({ error: '请先登录战绩簿' }, 401);
  if (role !== 'admin' || !sameOrigin(req)) return json({ error: '请用管理员账户在本站保存' }, 403);
  const data = await smallJson(req);
  const { shard, id, clip } = data ?? {};
  const author = typeof data?.author === 'string' ? data.author.trim() : '';
  const text = typeof data?.text === 'string' ? data.text.trim() : '';
  if (!replayKey(shard, id) || typeof clip !== 'string' || !/^\d{1,8}-\d{1,4}$/.test(clip) ||
      author.length > 60 || text.length > 400 || Boolean(author) !== Boolean(text)) {
    return json({ error: '请输入队友署名和 400 字以内的说明，或同时清空以删除' }, 400);
  }
  const db = env.DB;
  const { results } = await db.prepare('SELECT payload FROM match_replays WHERE shard=? AND match_id=?')
    .bind(shard, id).all();
  if (!results.length || !replayClips(JSON.parse(results[0].payload)).some(c => c.id === clip)) {
    return json({ error: '未找到这段回顾' }, 404);
  }
  if (text) {
    await db.prepare(`INSERT INTO replay_notes (shard, match_id, clip_id, author, note) VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(shard, match_id, clip_id) DO UPDATE SET author=excluded.author, note=excluded.note RETURNING clip_id`)
      .bind(shard, id, clip, author, text).all();
  } else {
    await db.prepare('DELETE FROM replay_notes WHERE shard=? AND match_id=? AND clip_id=? RETURNING clip_id')
      .bind(shard, id, clip).all();
  }
  return json({ note: text ? { author, text } : null });
}
