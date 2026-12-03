import { createServer } from 'node:http';
import { pathToFileURL } from 'node:url';

const origin = '__RIFT_PUBLIC_ORIGIN__';
const host = '127.0.0.1';
const port = 17184;
const count = 20;

function summonerKey(id) {
  return typeof id === 'string' ? id.split('#').map(part => part.trim()).join('#').toLowerCase() : '';
}

export async function collectSnapshot(lcu, config, roster, shard, progress, cancelled) {
  const { get } = await lcu.connect({
    lockfile: config.lockfile, port: config.lcuPort, token: config.lcuToken, deep: config.deepScan,
  });
  const details = new Map();
  const players = [];

  for (const [index, member] of roster.entries()) {
    if (cancelled()) return null;
    const summoner = member.summoner.split('#').map(part => part.trim()).join('#');
    const player = { nickname: member.nickname, summoner, status: 'ok', skipped: 0, matches: [] };
    progress({ type: 'player', index: index + 1, total: roster.length, name: member.nickname });
    let issue = '';
    try {
      const profile = await lcu.findSummoner(get, summoner);
      const riotId = profile?.gameName && profile?.tagLine ? profile.gameName + '#' + profile.tagLine : profile?.displayName;
      if (!profile?.puuid || summonerKey(riotId) !== summonerKey(summoner)) {
        issue = '客户端未找到完全匹配的游戏 ID。';
        throw new Error(issue);
      }
      const history = await lcu.fetchMatches(get, profile.puuid, count);
      const seen = new Set();
      for (const summary of history.slice(0, count)) {
        if (cancelled()) return null;
        if (summary.gameType === 'CUSTOM_GAME' || summary.queueId === 0 || seen.has(summary.gameId)) continue;
        seen.add(summary.gameId);
        try {
          if (!Number.isSafeInteger(summary.gameId) || summary.gameId <= 0) throw new Error();
          if (!details.has(summary.gameId)) {
            details.set(summary.gameId, await lcu.fetchGame(get, summary.gameId));
          }
          const game = details.get(summary.gameId);
          if (game.gameId !== summary.gameId) throw new Error();
          if (game.gameType === 'CUSTOM_GAME' || game.queueId === 0) continue;
          const identity = game.participantIdentities?.find(row => row.player?.puuid === profile.puuid);
          const participant = game.participants?.find(row =>
            row.puuid === profile.puuid || (identity && row.participantId === identity.participantId),
          );
          const stats = participant?.stats;
          if (typeof stats?.win !== 'boolean' ||
              ![game.gameCreation, game.gameDuration, game.queueId, participant.championId,
                stats.kills, stats.deaths, stats.assists].every(value => Number.isSafeInteger(value) && value >= 0) ||
              !game.gameCreation || !game.queueId) throw new Error();
          player.matches.push({
            id: String(game.gameId), startedAt: game.gameCreation, duration: game.gameDuration,
            queue: game.queueId, champion: participant.championId, teamId: participant.teamId,
            win: stats.win, kills: stats.kills, deaths: stats.deaths, assists: stats.assists,
          });
        } catch {
          player.skipped++;
        }
      }
      if (player.skipped) {
        player.status = 'partial';
        issue = '部分对局详情读取失败。';
      }
    } catch {
      player.status = 'error';
      player.matches = [];
      issue ||= '读取战绩失败，请检查客户端登录和所在大区。';
    }
    players.push(player);
    progress({ type: 'result', name: member.nickname, count: player.matches.length, skipped: player.skipped, issue });
  }

  return { shard, players };
}

export function serveSync(collect) {
  let busy = false;
  return createServer(async (req, res) => {
    if (req.url !== '/snapshot' || req.headers.host !== host + ':' + port || req.headers.origin !== origin) {
      res.writeHead(403).end();
      return;
    }
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Cache-Control', 'no-store');

    if (req.method === 'OPTIONS') {
      res.writeHead(204, {
        'Access-Control-Allow-Methods': 'POST',
        'Access-Control-Allow-Headers': 'X-Rift-Sync',
      }).end();
      return;
    }
    if (req.method !== 'POST' || req.headers['x-rift-sync'] !== '1' ||
        req.headers['transfer-encoding'] || Number(req.headers['content-length'] ?? 0) !== 0) {
      res.writeHead(405).end();
      return;
    }
    if (busy) {
      res.writeHead(409).end();
      return;
    }

    busy = true;
    res.writeHead(200, { 'Content-Type': 'application/x-ndjson; charset=utf-8' });
    res.flushHeaders();
    const send = value => {
      if (!res.destroyed) res.write(JSON.stringify(value) + '\n');
    };
    try {
      const snapshot = await collect(send, () => res.destroyed);
      if (snapshot) send({ type: 'snapshot', snapshot });
    } catch {
      send({ type: 'error', message: '无法读取本机客户端。请确认游戏已登录，再在本地项目运行 npm run probe 检查配置。' });
    } finally {
      busy = false;
      res.end();
    }
  });
}

async function start() {
  const shard = process.argv[2] || 'cn-zaun';
  if (!/^[a-z0-9-]{1,32}$/.test(shard)) throw new Error('大区编号格式不正确。');
  const [lcu, { loadConfig, loadPlayers }] = await Promise.all([
    import('./src/lcu.mjs'), import('./src/config.mjs'),
  ]);
  const config = loadConfig();
  const roster = loadPlayers(config.playersFile);
  const keys = roster.map(member => summonerKey(member.summoner));
  if (!roster.length || roster.length > 50 || new Set(keys).size !== roster.length ||
      keys.some(key => !/^[^#]{1,40}#[^#]{1,20}$/.test(key)) ||
      roster.some(member => typeof member.nickname !== 'string' || member.nickname.length > 60)) {
    throw new Error('请在 players.json 配置 1 至 50 个不重复的完整游戏 ID 和昵称。');
  }
  const service = serveSync((send, cancelled) => collectSnapshot(lcu, config, roster, shard, send, cancelled));
  service.on('error', () => {
    console.error('启动同步助手失败。请检查是否已打开另一个同步助手窗口。');
    process.exitCode = 1;
  });
  service.listen(port, host, () => {
    console.log('同步助手已启动，大区 ' + shard + '，每人读取最多 ' + count + ' 局。');
    console.log('保持该窗口开启，在 Rift Ledger 的「战绩同步」页点「开始上传」。');
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  start().catch(error => {
    console.error(error.code === 'ERR_MODULE_NOT_FOUND'
      ? '请把 rift-sync.mjs 放到 lol-analysis_bot 项目根目录，再运行 node .\\rift-sync.mjs。'
      : error.message);
    process.exitCode = 1;
  });
}
