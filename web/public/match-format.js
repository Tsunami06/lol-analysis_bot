const queues = {
  400: '自选模式', 420: '单双排', 430: '匹配模式', 440: '灵活组排',
  450: '极地大乱斗', 480: '快速模式', 490: '快速匹配', 2400: '海克斯大乱斗',
};
const date = new Intl.DateTimeFormat('zh-CN', {
  timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});

const demoRoot = /^\/demo\/[A-Za-z0-9_-]{43}(?=\/|$)/.exec(location.pathname)?.[0] ?? '';
const awayView = demoRoot && new URLSearchParams(location.search).get('viewer') === 'absent';

export async function getJson(url) {
  if (demoRoot && url.startsWith('/api/')) {
    const target = new URL(demoRoot + url, location.origin);
    if (awayView) target.searchParams.set('viewer', 'absent');
    url = target.pathname + target.search;
  }
  const response = await fetch(url);
  if (!response.ok) {
    const error = await response.json().catch(() => ({}));
    throw new Error(error.error ?? '请求失败（HTTP ' + response.status + '）');
  }
  return response.json();
}

export function getChampionCatalog() {
  return getJson('/champions.json').catch(() => ({}));
}

export function matchDate(timestamp) {
  return date.format(timestamp);
}

export function matchDuration(seconds) {
  return Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
}

export function queueLabel(queue) {
  return queues[queue] ?? '队列 ' + queue;
}

export function championLabel(catalog, id) {
  return catalog[id]?.name ?? '英雄 ' + id;
}

export function kda(player) {
  return [player.kills, player.deaths, player.assists].join(' / ');
}

export function resultLabel(win) {
  return win ? '胜利' : '失败';
}

export function winnerSide(team) {
  if (team === 100) return { key: 'blue', label: '蓝方获胜' };
  if (team === 200) return { key: 'red', label: '红方获胜' };
  return null;
}

export function matchUrl({ shard, id }, clip) {
  const params = new URLSearchParams({ shard, id });
  if (clip) params.set('clip', clip);
  if (awayView) params.set('viewer', 'absent');
  return demoRoot + '/match?' + params;
}
