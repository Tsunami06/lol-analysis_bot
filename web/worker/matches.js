const twoTeamQueues = [400, 420, 430, 440, 450, 480, 490, 2400];

// In a two-team mode, players with the same result were on the same side.
const sharedMatchFilter = `WHERE m.queue IN (${twoTeamQueues.join(',')}) AND EXISTS (
  SELECT 1 FROM results AS r
  WHERE r.shard = m.shard AND r.match_id = m.id AND r.win IN (0, 1)
  GROUP BY r.win
  HAVING COUNT(*) >= 2
)`;

const matchPlayers = `
  SELECT m.shard, m.id, m.started_at, m.duration, m.queue, w.team_id AS winner_team,
    r.player, p.nickname, r.champion, r.win, r.kills, r.deaths, r.assists
  FROM selected AS m
  JOIN results AS r ON r.shard = m.shard AND r.match_id = m.id
  JOIN players AS p ON p.shard = r.shard AND p.player = r.player
  LEFT JOIN match_winners AS w ON w.shard = m.shard AND w.match_id = m.id
  ORDER BY m.started_at DESC, m.id DESC, m.shard, r.win DESC, p.nickname, r.player
`;

function groupMatchRows(rows) {
  const matches = new Map();
  for (const row of rows) {
    const { shard, id, started_at, duration, queue, winner_team,
      player, nickname, champion, win, kills, deaths, assists } = row;
    const key = shard + '/' + id;
    if (!matches.has(key)) {
      matches.set(key, { shard, id, started_at, duration, queue, winner_team, players: [] });
    }
    matches.get(key).players.push({ player, nickname, champion, win: win === 1, kills, deaths, assists });
  }
  return [...matches.values()];
}

async function readMatchList(db, shared, limit) {
  const { results } = await db.prepare(`
    WITH selected AS (
      SELECT m.* FROM matches AS m
      ${shared ? sharedMatchFilter : ''}
      ORDER BY m.started_at DESC, m.id DESC, m.shard
      LIMIT ?
    )
    ${matchPlayers}
  `).bind(limit).all();

  return groupMatchRows(results).map(match => {
    let squad = match.players.slice(0, 1);
    if (shared) {
      const winningPlayers = match.players.filter(player => player.win);
      const losingPlayers = match.players.filter(player => !player.win);
      squad = winningPlayers.length >= losingPlayers.length ? winningPlayers : losingPlayers;
    }
    return { ...match, players: squad.map(({ player, ...result }) => result), win: squad[0].win };
  });
}

async function readMatch(db, shard, id) {
  const { results } = await db.prepare(`
    WITH selected AS (
      SELECT m.* FROM matches AS m WHERE m.shard = ? AND m.id = ?
    )
    ${matchPlayers}
  `).bind(shard, id).all();
  return groupMatchRows(results)[0] ?? null;
}
