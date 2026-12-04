import { championLabel, matchDuration } from '/match-format.js';
import { artworkSrc, mapRegion, replayMap } from '/replay-map.js';
import { portraitIds, portraitColumns, portraitRows } from '/replay-portraits.js';

const names = {
  baron: '大龙', elder: '远古巨龙', herald: '峡谷先锋', grubs: '虚空巢虫', atakhan: '厄塔汗',
  dragon: '小龙', cloud: '风龙', chemtech: '炼金龙', mountain: '土龙',
  infernal: '火龙', hextech: '海克斯龙', ocean: '水龙', monster: '史诗野怪',
  kill: '击杀', tower: '防御塔', nexusTower: '门牙塔', inhibitor: '召唤水晶',
};
const portraitIndex = new Map(portraitIds.map((id, index) => [id, index]));
const calibMode = new URLSearchParams(location.search).has('calib');
const calibKinds = new Set([
  'tower', 'nexusTower', 'inhibitor', 'baron', 'elder', 'herald', 'grubs', 'atakhan',
  'dragon', 'cloud', 'chemtech', 'mountain', 'infernal', 'hextech', 'ocean',
]);
const structures = new Set(['tower', 'nexusTower', 'inhibitor']);
const clock = time => matchDuration(Math.floor(time / 1000));
const sideName = team => team === 100 ? '蓝方' : team === 200 ? '红方' : '';
const goldText = difference => difference === 0 ? '双方经济持平' :
  sideName(difference > 0 ? 100 : 200) + '领先 ' + Math.abs(difference).toLocaleString('zh-CN');
const element = id => document.getElementById(id);

function node(tag, text, className) {
  const result = document.createElement(tag);
  if (text !== undefined) result.textContent = text;
  if (className) result.className = className;
  return result;
}

function action(text, handler, className) {
  const button = node('button', text, className);
  button.type = 'button';
  button.addEventListener('click', handler);
  return button;
}

function eventTitle(event) {
  const side = sideName(event.team);
  if (event.kind === 'kill') return side ? side + '完成击杀' : '英雄阵亡';
  if (structures.has(event.kind)) return side ? side + '拆掉' + names[event.kind] : names[event.kind] + '被拆';
  return side ? side + '拿下' + names[event.kind] : names[event.kind] + '被击杀';
}

export function renderReplay(match, catalog) {
  const replay = match.replay;
  const root = element('replay');
  root.hidden = false;
  if (!replay?.clips.length) {
    const message = element('replay-empty');
    message.textContent = replay ? '这局暂无适合回顾的关键片段' : '这局暂无可回顾的时间线';
    message.hidden = false;
    element('replay-workspace').hidden = true;
    element('replay-steps').hidden = true;
    return;
  }
  const { clips, participants, events, frames } = replay;
  const byId = new Map(participants.map(player => [player.id, player]));
  const byTime = new Map(frames.map(frame => [frame.time, frame]));
  const viewer = participants.find(player => player.isViewer);
  const highlighted = new Set((viewer ? [viewer] : participants.filter(player => player.nickname)).map(p => p.id));
  const label = player => [player.nickname, championLabel(catalog, player.champion)].filter(Boolean).join(' · ');
  const viewerLabel = element('replay-viewer');
  viewerLabel.textContent = viewer ? '你的英雄 · ' + sideName(viewer.team) : '高亮本局开黑成员';
  const tabs = element('replay-events');
  const meta = element('replay-summary-meta');
  const title = element('replay-summary-title');
  const summary = element('replay-summary-content');
  const playerPanel = element('replay-player');
  const noteEditor = element('replay-note-edit');
  const noteForm = element('replay-note-form');
  const noteStatus = element('replay-note-status');
  const quote = element('replay-quote');
  const requested = new URLSearchParams(location.search).get('clip');
  const viewport = element('map-viewport');
  const drawMap = replayMap({
    viewport, world: element('map-world'), markers: element('map-markers'),
    choose: choosePlayers, chooseEvent: index => selectStep('event', index), portrait, playerLabel: label,
  });
  element('map-world').querySelector('img').src = artworkSrc;

  let clip;
  let local = true;
  let eventIndex;
  let currentStep;
  let notePending = false;
  const calibration = calibMode
    ? events.filter(e => e.position && calibKinds.has(e.kind)).map(e => ({
      position: e.position,
      label: clock(e.time) + ' · ' + names[e.kind] + (e.team ? ' (' + sideName(e.team) + ')' : ''),
    }))
    : [];

  function portrait(player) {
    const fallback = catalog[player.champion]?.name?.slice(0, 1) ?? String(player.champion);
    const face = node('span', fallback, 'replay-portrait');
    face.setAttribute('aria-hidden', 'true');
    const index = portraitIndex.get(player.champion);
    if (index !== undefined) {
      const sprite = node('span', undefined, 'replay-portrait-sprite');
      const x = (index % portraitColumns) / (portraitColumns - 1);
      const y = Math.floor(index / portraitColumns) / (portraitRows - 1);
      sprite.style.backgroundPosition = (100 * x) + '% ' + (100 * y) + '%';
      sprite.style.backgroundSize = (100 * portraitColumns) + '% ' + (100 * portraitRows) + '%';
      face.append(sprite);
    } else if (catalog[player.champion]?.portrait) {
      const image = node('img');
      image.alt = '';
      image.src = catalog[player.champion].portrait;
      image.addEventListener('error', () => { image.hidden = true; }, { once: true });
      face.append(image);
    }
    return face;
  }

  function playerButton(id, select = choosePlayers) {
    const player = byId.get(id);
    const button = action('', () => select([id]), 'replay-person');
    button.dataset.team = player.team;
    button.dataset.focused = highlighted.has(id);
    button.append(portrait(player), node('span', label(player) + ' · ' + sideName(player.team)));
    return button;
  }

  function choosePlayers(ids) {
    playerPanel.hidden = false;
    if (ids.length === 1) {
      showPlayer(ids[0]);
    } else {
      playerPanel.replaceChildren(node('h4', '同一区域的站位'), ...ids.map(id => playerButton(id)));
    }
    playerPanel.scrollIntoView({ block: 'nearest' });
    playerPanel.querySelector('h4').tabIndex = -1;
    playerPanel.querySelector('h4').focus({ preventScroll: true });
  }

  function showPlayer(id) {
    const player = byId.get(id);
    const heading = node('h4', label(player) + ' · ' + sideName(player.team));
    const items = [...clip.primary, ...clip.followUp].sort((a, b) => a - b).flatMap(index => {
      const e = events[index];
      const role = e.killer === id ? (structures.has(e.kind) ? '拆除' : '击杀') :
        e.victim === id ? '阵亡' : e.assists.includes(id) ? '助攻' : '';
      if (!role) return [];
      const button = action(clock(e.time) + ' · ' + role + ' · ' + names[e.kind], () => selectStep('event', index));
      return [button];
    });
    playerPanel.replaceChildren(heading, ...(items.length ? items : [node('p', '这段没有记录到该英雄的参与事件。')]));
  }

  function appendActors(event) {
    for (const [caption, ids] of [
      [structures.has(event.kind) ? '拆除者' : '击杀者', event.killer === null ? [] : [event.killer]],
      ['被击杀', event.victim === null ? [] : [event.victim]],
      ['助攻', event.assists],
    ]) {
      if (!ids.length) continue;
      const row = node('div', undefined, 'event-actors');
      row.append(node('p', caption), ...ids.map(id => playerButton(id)));
      summary.append(row);
    }
    if (event.killer === null && !event.assists.length && event.victim === null) {
      summary.append(node('p', '未记录英雄参与者。'));
    }
  }

  function showFollowUp() {
    const frame = byTime.get(clip.after);
    const rows = clip.followUp.map(index => ({
      time: events[index].time,
      item: action(clock(events[index].time) + ' · ' + eventTitle(events[index]),
        () => selectStep('event', index), 'replay-event-row'),
    }));
    if (frame) rows.push({ time: frame.time, item: node('p',
      clock(frame.time) + ' 经济快照 · ' + goldText(frame.gold), 'replay-gold') });
    rows.sort((a, b) => a.time - b.time);
    summary.replaceChildren(...(rows.length ? rows.map(row => row.item) : [node('p', '这段之后暂无可展示的事件或经济快照。')]));
  }

  function buildMarkers() {
    const order = clip.primary;
    let items = [];
    if (currentStep === 'event') {
      const k = order.indexOf(eventIndex);
      if (k !== -1) {
        items = order.slice(0, k + 1).map((index, n) => ({
          index, order: n + 1, state: index === eventIndex ? 'current' : 'past',
        }));
      } else {
        items = [
          ...order.map((index, n) => ({ index, order: n + 1, state: 'past' })),
          { index: eventIndex, order: null, state: 'current' },
        ];
      }
    } else if (currentStep === 'after') {
      items = [
        ...order.map((index, n) => ({ index, order: n + 1, state: 'past' })),
        ...clip.followUp.map(index => ({ index, order: null, state: 'after' })),
      ];
    }
    return items.flatMap(item => {
      const e = events[item.index];
      if (!e?.position) return [];
      return [{
        ...item,
        event: e,
        label: clock(e.time) + ' ' + eventTitle(e),
        victim: e.victim !== null ? byId.get(e.victim) : null,
      }];
    });
  }

  function buildFocusPoints() {
    const indices = [...clip.primary];
    if (currentStep === 'after') indices.push(...clip.followUp);
    else if (currentStep === 'event' && !clip.primary.includes(eventIndex)) indices.push(eventIndex);
    return indices.map(i => events[i]?.position).filter(Boolean);
  }

  function updateMap() {
    const event = currentStep === 'event' ? events[eventIndex] : null;
    const frame = currentStep === 'before' ? byTime.get(clip.before) :
      event ? frames.findLast(f => f.time < event.time && f.positions.length) : null;
    const positions = frame?.positions ?? [];
    element('replay-snapshot').textContent = (positions.length
      ? clock(frame.time) + ' 站位快照 · ' + positions.length + ' 人 · 片区为近似位置'
      : currentStep === 'after' ? '后续按事件发生时间和经济采样时间排列' : '这段时间暂无站位快照') +
      ' · 底图为标准基础峡谷，未还原当局元素地形与实时野怪状态';
    element('replay-local').setAttribute('aria-pressed', String(local));
    element('replay-full').setAttribute('aria-pressed', String(!local));
    drawMap({
      positions,
      event,
      local,
      active: byId,
      focused: highlighted,
      eventLabel: event ? clock(event.time) + ' ' + eventTitle(event) : '',
      markers: buildMarkers(),
      focusPoints: buildFocusPoints(),
      stale: currentStep !== 'before',
      calibration,
    });
  }

  function selectStep(step, index, focusTab = false) {
    currentStep = step;
    eventIndex = index;
    if (step === 'before') local = false;
    if (step === 'event') local = events[index].position !== null;
    playerPanel.hidden = true;
    playerPanel.replaceChildren();
    summary.replaceChildren();
    if (step === 'event') {
      const event = events[index];
      meta.textContent = clock(event.time) + ' · ' + mapRegion(event.position, event.kind);
      title.textContent = eventTitle(event);
      appendActors(event);
    } else if (step === 'before') {
      const frame = byTime.get(clip.before);
      meta.textContent = frame ? clock(frame.time) + ' 站位快照' : '事件前';
      title.textContent = '双方站位';
      if (!frame?.positions.length) summary.append(node('p', '这段时间暂无站位记录。'));
      if (frame?.gold != null) summary.append(node('p', goldText(frame.gold), 'replay-gold'));
      if (frame?.positions.length) {
        for (const team of [100, 200]) {
          const players = frame.positions.filter(p => byId.get(p.id).team === team);
          if (!players.length) continue;
          const group = node('details', undefined, 'event-actors');
          group.append(node('summary', sideName(team) + ' · ' + players.length + ' 人'), ...players.map(p => playerButton(p.id)));
          summary.append(group);
        }
      }
    } else {
      meta.textContent = '后续';
      title.textContent = '资源、推进与经济';
      showFollowUp();
    }
    for (const button of tabs.children) {
      const visibleStep = step === 'event' ? (clip.followUp.includes(index) ? 'after' : String(index)) : step;
      const selected = button.dataset.step === visibleStep;
      button.setAttribute('aria-pressed', String(selected));
      if (selected && focusTab) button.focus({ preventScroll: true });
    }
    updateMap(true);
    element('replay-announcement').textContent = meta.textContent + '，' + title.textContent;
  }

  function updateNote(resetForm) {
    quote.replaceChildren();
    if (clip.note) {
      quote.append(node('p', '队友视角 · ' + clip.note.author, 'replay-summary-meta'),
        node('blockquote', clip.note.text));
    }
    element('replay-annotation').hidden = !clip.note && !replay.canAnnotate;
    if (resetForm) {
      noteForm.elements.author.value = clip.note?.author ?? '';
      noteForm.elements.text.value = clip.note?.text ?? '';
      noteStatus.textContent = '';
    }
  }

  async function saveNote(clear = false) {
    if (notePending) return;
    const edited = clip;
    const author = clear ? '' : noteForm.elements.author.value.trim();
    const text = clear ? '' : noteForm.elements.text.value.trim();
    if (!clear && (!author || !text)) {
      noteStatus.textContent = '请输入队友署名和说明。';
      return;
    }
    notePending = true;
    noteForm.querySelectorAll('button').forEach(button => { button.disabled = true; });
    try {
      const response = await fetch('/api/replay/note', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ shard: match.shard, id: match.id, clip: edited.id, author, text }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? '保存失败。');
      edited.note = result.note;
      if (clip === edited) {
        updateNote(true);
        noteStatus.textContent = clear ? '视角已删除。' : '视角已保存。';
      }
    } catch (error) {
      if (clip === edited) noteStatus.textContent = error.message;
    } finally {
      notePending = false;
      noteForm.querySelectorAll('button').forEach(button => { button.disabled = false; });
    }
  }

  function timelineButton(text, step, event) {
    const button = action(text, () => selectStep(step, event), 'replay-tick');
    button.dataset.step = step === 'event' ? String(event) : step;
    return button;
  }

  const clipButtons = clips.map(item => {
    const button = action('', () => selectClip(item), 'replay-clip');
    button.append(node('strong', clock(events[item.anchor].time)), node('span', item.reason));
    return button;
  });

  function selectClip(item, updateUrl = true) {
    clip = item;
    const index = clips.indexOf(clip);
    element('replay-reason').textContent = clip.reason;
    element('replay-previous').disabled = index <= 0;
    element('replay-next').disabled = index >= clips.length - 1;
    clipButtons.forEach((button, i) => button.setAttribute('aria-pressed', String(i === index)));
    tabs.replaceChildren(timelineButton('事件前', 'before'), ...clip.primary.map(i =>
      timelineButton(clock(events[i].time) + ' ' + names[events[i].kind], 'event', i)),
    timelineButton('后续', 'after'));
    noteEditor.open = false;
    updateNote(true);
    selectStep('event', clip.anchor);
    if (updateUrl) {
      const url = new URL(location.href);
      url.searchParams.set('clip', clip.id);
      history.replaceState(null, '', url);
      for (const link of document.querySelectorAll('a[data-demo-view]')) {
        const target = new URL(link.href);
        target.searchParams.set('clip', clip.id);
        link.href = target;
      }
    }
  }

  element('replay-clips').replaceChildren(...clipButtons);
  element('replay-previous').addEventListener('click', () => selectClip(clips[clips.indexOf(clip) - 1]));
  element('replay-next').addEventListener('click', () => selectClip(clips[clips.indexOf(clip) + 1]));
  element('replay-local').addEventListener('click', () => { local = true; updateMap(true); });
  element('replay-full').addEventListener('click', () => { local = false; updateMap(true); });
  noteEditor.hidden = !replay.canAnnotate;
  noteForm.addEventListener('submit', event => { event.preventDefault(); void saveNote(); });
  element('replay-note-clear').addEventListener('click', () => saveNote(true));
  selectClip(clips.find(item => item.id === requested) ?? clips.find(item => item.id === replay.main) ?? clips[0], false);
}
