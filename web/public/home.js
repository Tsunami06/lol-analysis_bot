import {
  getJson, getChampionCatalog, matchDate, matchDuration, queueLabel, championLabel, kda,
  resultLabel, winnerSide, matchUrl,
} from '/match-format.js';

const elements = Object.fromEntries([
  'hero', 'stage', 'scene', 'map-view-toggle', 'players', 'player-row', 'match-card', 'recent', 'match-list',
  'report-label', 'outcome', 'report-meta', 'mode', 'duration', 'side-text', 'more-players',
  'hero-feature', 'highlights', 'highlights-title', 'highlights-date', 'highlights-list',
  'status-copy', 'open-detail', 'open-history', 'retry', 'match-announcement',
].map(id => [id, document.getElementById(id)]));
const { hero, stage, scene, players, recent, retry } = elements;
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
const finePointer = window.matchMedia('(hover: hover) and (pointer: fine)');
const riftQueues = new Set([400, 420, 430, 440, 480, 490]);
let activePulse;

function playerRow(player, catalog) {
  const row = elements['player-row'].content.firstElementChild.cloneNode(true);
  const champion = championLabel(catalog, player.champion);
  const image = row.querySelector('img');
  const letter = row.querySelector('.portrait-letter');
  row.querySelector('.player-name').textContent = player.nickname;
  row.querySelector('.champion-name').textContent = champion;
  row.querySelector('.kda').textContent = kda(player);
  letter.textContent = catalog[player.champion]?.name?.slice(0, 1) ?? String(player.champion);
  const portrait = catalog[player.champion]?.portrait;
  if (portrait) {
    image.addEventListener('error', () => {
      image.hidden = true;
      letter.hidden = false;
    }, { once: true });
    image.src = portrait;
    image.hidden = false;
    letter.hidden = true;
  }
  return row;
}

function pulseNexus(side) {
  activePulse?.cancel();
  if (!side || reducedMotion.matches) return;
  const pulse = document.getElementById('nexus-' + side).firstElementChild;
  activePulse = pulse.animate(
    [
      { opacity: 0, scale: .66 },
      { opacity: .92, scale: .94, offset: .3 },
      { opacity: 0, scale: 1.44 },
    ],
    { duration: 980, easing: 'ease-out' },
  );
}

function renderMatches(matches, scope, catalog) {
  const shared = scope === 'shared';
  let selected = 0;
  hero.dataset.state = 'ready';
  elements['status-copy'].hidden = true;
  elements['report-meta'].hidden = false;
  elements['open-detail'].hidden = false;
  elements['open-history'].hidden = true;
  players.hidden = false;

  const cards = matches.map((match, index) => {
    const button = elements['match-card'].content.firstElementChild.cloneNode(true);
    button.dataset.outcome = match.win ? 'win' : 'loss';
    button.title = matchDate(match.started_at);
    button.querySelector('.card-result').textContent = resultLabel(match.win);
    button.querySelector('.card-duration').textContent = matchDuration(match.duration);
    button.querySelector('.card-mode').textContent = queueLabel(match.queue);
    button.addEventListener('click', () => {
      if (selected !== index) selectMatch(index, true);
    });
    return button;
  });

  function selectMatch(index, animate) {
    const match = matches[index];
    const winner = winnerSide(match.winner_team);
    const result = resultLabel(match.win);
    const queue = queueLabel(match.queue);
    const duration = matchDuration(match.duration);
    selected = index;
    hero.dataset.outcome = match.win ? 'win' : 'loss';
    stage.dataset.winner = winner && riftQueues.has(match.queue) ? winner.key : '';
    elements['report-label'].textContent = shared
      ? (index === 0 ? '最近一场开黑' : '开黑战报')
      : '个人战报';
    elements.outcome.textContent = result;
    elements.mode.textContent = queue;
    elements.duration.textContent = duration;
    elements['side-text'].textContent = winner?.label ?? '';
    elements['side-text'].dataset.side = winner?.key ?? '';
    elements['side-text'].hidden = !winner;
    players.replaceChildren(...match.players.slice(0, 2).map(player => playerRow(player, catalog)));
    elements['more-players'].hidden = match.players.length <= 2;
    elements['more-players'].textContent = '另有 ' + (match.players.length - 2) + ' 位开黑成员';
    elements['open-detail'].href = matchUrl(match);
    cards.forEach((card, cardIndex) => card.setAttribute('aria-pressed', String(cardIndex === index)));

    if (animate) {
      elements['match-announcement'].textContent = [result, queue, duration, winner?.label].filter(Boolean).join('，');
      pulseNexus(stage.dataset.winner);
    }
  }

  elements['match-list'].replaceChildren(...cards);
  recent.hidden = false;
  selectMatch(0, false);
}

async function loadHighlights() {
  try {
    const { matches, startedAt, lastNight, sample } = await getJson('/api/highlights');
    if (!matches.length) return;
    const title = sample ? '演示精选' : lastNight ? '昨晚精选' : '开黑精选';
    const date = new Intl.DateTimeFormat('zh-CN', {
      timeZone: 'Asia/Shanghai', month: 'long', day: 'numeric',
    }).format(startedAt);
    function highlightCard(match) {
      const card = document.createElement('a');
      card.className = 'match-card highlight-card';
      card.href = matchUrl(match, match.clip);
      const mode = document.createElement('span');
      mode.className = 'card-mode';
      mode.textContent = queueLabel(match.queue) + ' · ' + matchDate(match.started_at);
      const reason = document.createElement('strong');
      reason.textContent = match.reason;
      const link = document.createElement('span');
      link.className = 'highlight-action';
      link.textContent = '看这一波';
      card.append(mode, reason, link);
      return card;
    }
    const [featured, ...remaining] = matches;
    const label = document.createElement('p');
    label.className = 'hero-feature-label';
    label.textContent = title + ' · ' + date;
    elements['hero-feature'].replaceChildren(label, highlightCard(featured));
    elements['hero-feature'].hidden = false;
    elements['highlights-title'].textContent = '更多精选';
    elements['highlights-date'].textContent = date;
    elements['highlights-list'].replaceChildren(...remaining.map(highlightCard));
    elements.highlights.hidden = !remaining.length;
  } catch {
    // The latest match remains available if highlights fail to load.
  }
}

async function loadMatches() {
  void loadHighlights();
  hero.dataset.state = 'loading';
  retry.hidden = true;
  elements['status-copy'].textContent = '正在读取战绩…';
  try {
    const [{ matches, scope }, catalog] = await Promise.all([getJson('/api/recent'), getChampionCatalog()]);
    if (matches.length) {
      renderMatches(matches, scope, catalog);
      return;
    }

    hero.dataset.state = 'empty';
    elements['status-copy'].textContent = '战绩同步后，这里会显示最新对局。';
    elements['open-history'].hidden = false;
  } catch {
    hero.dataset.state = 'error';
    elements['status-copy'].textContent = '暂时无法读取战绩。';
    retry.hidden = false;
  }
}

function resetParallax() {
  scene.style.removeProperty('--drift-x');
  scene.style.removeProperty('--drift-y');
}

const mapViewToggle = elements['map-view-toggle'];
mapViewToggle.addEventListener('click', () => {
  const graybox = stage.dataset.mapView !== 'graybox';
  stage.dataset.mapView = graybox ? 'graybox' : 'artwork';
  mapViewToggle.setAttribute('aria-pressed', String(graybox));
  resetParallax();
});
mapViewToggle.hidden = false;

hero.addEventListener('pointermove', event => {
  if (stage.dataset.mapView === 'graybox' || reducedMotion.matches || !finePointer.matches || event.pointerType !== 'mouse') return;
  const bounds = hero.getBoundingClientRect();
  const x = (event.clientX - bounds.left) / bounds.width - .5;
  const y = (event.clientY - bounds.top) / bounds.height - .5;
  scene.style.setProperty('--drift-x', (x * 14).toFixed(1) + 'px');
  scene.style.setProperty('--drift-y', (y * 9).toFixed(1) + 'px');
});
hero.addEventListener('pointerleave', resetParallax);
reducedMotion.addEventListener('change', () => {
  if (reducedMotion.matches) {
    activePulse?.cancel();
    resetParallax();
  }
});
retry.addEventListener('click', loadMatches);
loadMatches();
