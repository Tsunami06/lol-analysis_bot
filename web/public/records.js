import { renderReplay } from '/replay.js';
import {
  getJson, getChampionCatalog, matchDate, matchDuration, queueLabel, championLabel, kda,
  resultLabel, winnerSide, matchUrl,
} from '/match-format.js';

const heading = document.getElementById('records-title');
const status = document.getElementById('status');
const container = document.getElementById('record-results');
const party = location.pathname === '/party';
heading.textContent = party ? '开黑统计' : '对局详情';
document.title = heading.textContent + ' · Rift Ledger';

function renderTable(columns, rows) {
  const table = document.createElement('table');
  const titleRow = table.createTHead().insertRow();
  for (const title of columns) {
    const cell = document.createElement('th');
    cell.scope = 'col';
    cell.textContent = title;
    titleRow.append(cell);
  }
  const tbody = table.createTBody();
  for (const row of rows) {
    const tr = tbody.insertRow();
    for (const value of row) {
      const cell = tr.insertCell();
      if (value instanceof Node) cell.append(value);
      else cell.textContent = value;
    }
  }
  container.replaceChildren(table);
}

function resultBadge(win) {
  const badge = document.createElement('span');
  badge.className = win ? 'win-text' : 'loss-text';
  badge.textContent = resultLabel(win);
  return badge;
}

async function showDetails() {
  const [match, catalog] = await Promise.all([
    getJson('/api/match' + location.search), getChampionCatalog(),
  ]);
  const winner = winnerSide(match.winner_team);
  status.textContent = [matchDate(match.started_at), queueLabel(match.queue),
    matchDuration(match.duration), winner?.label].filter(Boolean).join(' · ');
  renderTable(['已同步成员', '英雄', '结果', 'KDA'], match.players.map(player => [
    player.nickname, championLabel(catalog, player.champion), resultBadge(player.win), kda(player),
  ]));
  renderReplay(match, catalog);
}

async function showParty() {
  document.getElementById('party-link').setAttribute('aria-current', 'page');
  const { matches } = await getJson('/api/party');
  if (!matches.length) {
    status.textContent = '暂无已同步的共同对局。';
    return;
  }
  const wins = matches.filter(match => match.win).length;
  const losses = matches.length - wins;
  const rate = (100 * wins / matches.length).toFixed(1);
  status.textContent = '最近 ' + matches.length + ' 场共同对局 · ' + wins + ' 胜 ' + losses + ' 负 · 胜率 ' + rate + '%';
  renderTable(['开局时间与详情', '队列', '开黑成员', '结果', '时长'], matches.map(match => {
    const link = document.createElement('a');
    link.href = matchUrl(match);
    link.textContent = matchDate(match.started_at);
    return [link, queueLabel(match.queue), match.players.map(player => player.nickname).join('、'),
      resultBadge(match.win), matchDuration(match.duration)];
  }));
}

try {
  if (party) await showParty();
  else await showDetails();
} catch (error) {
  status.textContent = error.message;
}
