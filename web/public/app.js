import {
  getJson, getChampionCatalog, matchDate, matchDuration, queueLabel, championLabel, kda,
  resultLabel, matchUrl,
} from '/match-format.js';

const player = document.querySelector('#player');
const status = document.querySelector('#status');
const table = document.querySelector('table');
const body = document.querySelector('tbody');
const navigation = document.querySelector('#history-pagination');
const previous = document.querySelector('#previous');
const next = document.querySelector('#next');
const states = { ok: '同步成功', partial: '部分对局拉取失败', error: '同步失败，保留历史记录' };
let players = [];
let catalog = {};
let page = 1;
let request = 0;

async function render() {
  const selected = players[Number(player.value)];
  const version = ++request;
  const currentPage = page;
  status.textContent = '正在读取战绩…';
  table.hidden = navigation.hidden = true;

  try {
    const params = new URLSearchParams({ shard: selected.shard, player: selected.player, page: currentPage });
    const { matches, hasMore } = await getJson('/api/history?' + params);
    if (version !== request) return;
    const summary = states[selected.status] + ' · ' + matchDate(Date.parse(selected.updated_at)) + '（北京时间）';
    status.textContent = matches.length ? summary : summary + ' · 暂无已保存对局';
    body.replaceChildren();
    for (const match of matches) {
      const row = body.insertRow();
      const link = document.createElement('a');
      link.href = matchUrl({ shard: selected.shard, id: match.id });
      link.textContent = matchDate(match.started_at);
      row.insertCell().append(link);
      for (const value of [queueLabel(match.queue), championLabel(catalog, match.champion),
        resultLabel(match.win), kda(match), matchDuration(match.duration)]) {
        row.insertCell().textContent = value;
      }
      row.cells[3].className = match.win ? 'win-text' : 'loss-text';
    }

    table.hidden = !matches.length;
    navigation.hidden = currentPage === 1 && !hasMore;
    previous.disabled = currentPage === 1;
    next.disabled = !hasMore;
    document.querySelector('#page').textContent = '第 ' + currentPage + ' 页';
  } catch (error) {
    if (version === request) status.textContent = error.message;
  }
}

player.addEventListener('change', () => { page = 1; render(); });
previous.addEventListener('click', () => { if (page > 1) { page--; render(); } });
next.addEventListener('click', () => { page++; render(); });

try {
  [players, catalog] = await Promise.all([getJson('/api/players'), getChampionCatalog()]);
  players.forEach((p, i) => player.add(new Option(p.nickname + ' · ' + p.summoner + ' · ' + p.shard, i)));
  player.disabled = !players.length;
  if (players.length) await render();
  else status.textContent = '尚未同步玩家。首次同步后，战绩会显示在这里。';
} catch (error) {
  status.textContent = error.message;
}
