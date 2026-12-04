export const artworkSrc = '/media/canyon-tactical.webp';

// Image calibration for the near-top-down tactical canyon map (1200x896).
// The two pit floors and the mid-lane ford have their own grid anchors.
const gridX = [0, 5007, 7500, 9866, 15000];
const gridY = [0, 4414, 7500, 10471, 15000];
const anchors = [
  [[72, 830], [450, 820], [675, 815], [845, 815], [1135, 825]],
  [[72, 608], [465, 565], [645, 585], [795, 608], [1135, 608]],
  [[72, 445], [455, 445], [595, 455], [755, 415], [1175, 445]],
  [[72, 285], [405, 238], [595, 290], [755, 290], [1155, 285]],
  [[72, 68], [405, 50], [540, 48], [780, 62], [1128, 68]],
];
const width = 1200;
const height = 896;
const clamp = (n, low, high) => Math.max(low, Math.min(high, n));
const lerp = (a, b, fraction) => a + (b - a) * fraction;

export function project(position) {
  const col = gridX.findIndex((limit, i) => i > 0 && position.x <= limit) - 1;
  const row = gridY.findIndex((limit, i) => i > 0 && position.y <= limit) - 1;
  const horizontal = (position.x - gridX[col]) / (gridX[col + 1] - gridX[col]);
  const vertical = (position.y - gridY[row]) / (gridY[row + 1] - gridY[row]);
  return anchors[row][col].map((coordinate, axis) => lerp(
    lerp(coordinate, anchors[row][col + 1][axis], horizontal),
    lerp(anchors[row + 1][col][axis], anchors[row + 1][col + 1][axis], horizontal),
    vertical,
  ) / (axis ? height : width));
}

export function mapRegion(position, kind) {
  if (['baron', 'herald', 'grubs'].includes(kind)) return '大龙坑';
  if (!position) return '位置未记录';
  if (['dragon', 'elder', 'cloud', 'chemtech', 'mountain', 'infernal', 'hextech', 'ocean'].includes(kind)) {
    return '小龙坑';
  }
  const { x, y } = position;
  if (Math.hypot(x - 1400, y - 1400) < 2850) return '蓝方高地';
  if (Math.hypot(x - 13700, y - 13700) < 2850) return '红方高地';
  if (Math.hypot(x - 5007, y - 10471) < 1650) return '大龙坑';
  if (Math.hypot(x - 9866, y - 4414) < 1650) return '小龙坑';
  if (Math.abs(x - y) <= 1700) return '中路';
  if (Math.abs(x + y - 15000) < 1850 && x > 3000 && x < 12000) return '河道';
  if (x < 2350 || y > 12650) return '上路';
  if (y < 2350 || x > 12650) return '下路';
  if (x + y < 15000) return y > x ? '蓝方上半野区（蓝区）' : '蓝方下半野区（红区）';
  return y > x ? '红方上半野区（红区）' : '红方下半野区（蓝区）';
}

function groupsOf(positions, pixelsPerX) {
  const groups = [];
  for (const point of positions) {
    const group = groups.find(points => points.every(other =>
      Math.hypot((point.xy[0] - other.xy[0]) * pixelsPerX,
        (point.xy[1] - other.xy[1]) * pixelsPerX * height / width) < 43,
    ));
    if (group) group.push(point);
    else groups.push([point]);
  }
  return groups;
}

function place(element, [x, y]) {
  element.style.setProperty('--map-x', (x * 100).toFixed(3) + '%');
  element.style.setProperty('--map-y', (y * 100).toFixed(3) + '%');
  return element;
}

const objectiveText = {
  baron: '大龙', elder: '远古', herald: '先锋', grubs: '虚空', atakhan: '厄塔',
  dragon: '小龙', cloud: '小龙', chemtech: '小龙', mountain: '小龙',
  infernal: '小龙', hextech: '小龙', ocean: '小龙', monster: '野怪',
};
const nudgeX = 0.012;
const nudgeY = nudgeX * width / height;

export function replayMap({ viewport, world, markers, choose, chooseEvent, portrait, playerLabel }) {
  const spotlight = document.createElement('div');
  spotlight.className = 'map-spotlight';
  spotlight.setAttribute('aria-hidden', 'true');
  world.insertBefore(spotlight, markers);

  let view;
  function draw() {
    if (!view || viewport.hidden) return;
    const {
      positions, event, local, active, focused,
      markers: eventMarkers = [], focusPoints = [], stale = false, calibration = [],
    } = view;
    const focusCoords = focusPoints.map(project);
    let center = event?.position ? project(event.position) : [.61, .44];
    let bw = 0.05;
    let bh = 0.05;
    if (focusCoords.length) {
      const xs = focusCoords.map(p => p[0]);
      const ys = focusCoords.map(p => p[1]);
      const minX = Math.min(...xs);
      const maxX = Math.max(...xs);
      const minY = Math.min(...ys);
      const maxY = Math.max(...ys);
      center = [(minX + maxX) / 2, (minY + maxY) / 2];
      bw = Math.max(maxX - minX, 0.05);
      bh = Math.max(maxY - minY, 0.05);
    }
    const scale = local ? clamp(Math.min(0.55 / bw, 0.55 / bh), 1.35, 2.35) : 1;
    const x = local ? clamp(0.5 - center[0] * scale, 1 - scale, 0) : 0;
    const y = local ? clamp(0.5 - center[1] * scale, 1 - scale, 0) : 0;
    world.style.setProperty('--zoom', scale);
    world.style.setProperty('--pan-x', x * 100 + '%');
    world.style.setProperty('--pan-y', y * 100 + '%');

    spotlight.dataset.active = String(focusPoints.length > 0);
    if (focusPoints.length) {
      const viewW = viewport.clientWidth || 800;
      const viewH = viewport.clientHeight || (viewW * height / width);
      const spotR = Math.max(bw * viewW, bh * viewH) * 0.7 + 80;
      spotlight.style.setProperty('--spot-x', (center[0] * 100).toFixed(3) + '%');
      spotlight.style.setProperty('--spot-y', (center[1] * 100).toFixed(3) + '%');
      spotlight.style.setProperty('--spot-r', spotR.toFixed(1) + 'px');
    }

    const isOffscreen = ([nx, ny]) => {
      const sx = nx * scale + x;
      const sy = ny * scale + y;
      return sx < .025 || sx > .975 || sy < .045 || sy > .955;
    };

    const points = positions.map(({ id, x, y }) => ({ id, xy: project({ x, y }) }));
    const groups = groupsOf(points, viewport.clientWidth * scale);
    const nodes = groups.map(group => {
      const ids = group.map(p => p.id);
      const sides = new Set(ids.map(id => active.get(id).team));
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'map-piece';
      button.dataset.ids = ids.join(',');
      button.dataset.team = sides.size > 1 ? 'mixed' : sides.values().next().value;
      button.dataset.focused = ids.some(id => focused.has(id));
      button.dataset.stale = String(Boolean(stale));
      if (group.length === 1) {
        button.append(portrait(active.get(ids[0])));
        button.setAttribute('aria-label', playerLabel(active.get(ids[0])));
        button.title = playerLabel(active.get(ids[0]));
      } else {
        button.textContent = ids.length + ' 人';
        button.setAttribute('aria-label', '展开 ' + ids.length + ' 人的站位');
      }
      button.addEventListener('click', () => choose(ids));
      const xy = [0, 1].map(axis => group.reduce((sum, point) => sum + point.xy[axis], 0) / group.length);
      button.hidden = isOffscreen(xy);
      return place(button, xy);
    });

    const placed = [];
    for (const marker of eventMarkers) {
      const raw = project(marker.event.position);
      const hits = placed.filter(([ox, oy]) => Math.abs(raw[0] - ox) < nudgeX && Math.abs(raw[1] - oy) < nudgeY).length;
      const xy = hits ? [clamp(raw[0] + nudgeX * hits, 0.02, 0.98), clamp(raw[1] - nudgeY * hits, 0.02, 0.98)] : raw;
      placed.push(raw);

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'map-event';
      const kind = marker.event.kind === 'kill' ? 'kill' :
        ['tower', 'nexusTower', 'inhibitor'].includes(marker.event.kind) ? 'building' : 'objective';
      btn.dataset.kind = kind;
      btn.dataset.state = marker.state;
      btn.dataset.event = String(marker.index);
      btn.title = marker.label;
      btn.setAttribute('aria-label', marker.label);
      btn.addEventListener('click', () => chooseEvent?.(marker.index));

      if (kind === 'kill') {
        if (marker.victim) btn.append(portrait(marker.victim));
        else {
          const fallback = document.createElement('span');
          fallback.className = 'map-event-glyph';
          fallback.textContent = '✕';
          btn.append(fallback);
        }
        const badgeX = document.createElement('span');
        badgeX.className = 'map-event-x';
        badgeX.setAttribute('aria-hidden', 'true');
        badgeX.textContent = '✕';
        btn.append(badgeX);
      } else {
        const glyph = document.createElement('span');
        glyph.className = 'map-event-glyph';
        glyph.setAttribute('aria-hidden', 'true');
        glyph.textContent = kind === 'objective' ? (objectiveText[marker.event.kind] ?? '◆') : '▥';
        btn.append(glyph);
      }

      if (marker.order !== null && marker.order !== undefined) {
        const ord = document.createElement('span');
        ord.className = 'map-order';
        ord.setAttribute('aria-hidden', 'true');
        ord.textContent = String(marker.order);
        btn.append(ord);
      }

      if (marker.state === 'current') {
        const tag = document.createElement('span');
        tag.className = 'map-tag';
        tag.setAttribute('aria-hidden', 'true');
        tag.textContent = marker.label;
        btn.append(tag);
      }

      btn.hidden = isOffscreen(xy);
      nodes.push(place(btn, xy));
    }

    for (const item of calibration) {
      const dot = document.createElement('span');
      dot.className = 'map-calib';
      dot.title = item.label;
      nodes.push(place(dot, project(item.position)));
    }

    const focusedIds = document.activeElement?.dataset.ids;
    const focusedEvent = document.activeElement?.dataset.event;
    markers.replaceChildren(...nodes);
    if (focusedIds) nodes.find(node => node.dataset.ids === focusedIds)?.focus({ preventScroll: true });
    else if (focusedEvent) nodes.find(node => node.dataset.event === focusedEvent)?.focus({ preventScroll: true });
  }

  const observe = new ResizeObserver(draw);
  observe.observe(viewport);
  return next => {
    view = next;
    draw();
  };
}
