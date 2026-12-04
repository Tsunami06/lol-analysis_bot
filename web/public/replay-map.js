export const artworkSrc = '/media/canyon-night-v2.webp';

// Approximate image calibration for the bases, lanes and river.
// The two pit floors and the mid-lane ford have their own grid anchors.
const gridX = [0, 5007, 7500, 9866, 15000];
const gridY = [0, 4414, 7500, 10471, 15000];
const anchors = [
  [[455, 665], [785, 695], [1050, 665], [1270, 646], [1510, 595]],
  [[519, 495], [748, 574], [1030, 555], [1332, 443], [1540, 492]],
  [[544, 376], [786, 489], [1015, 438], [1235, 364], [1590, 367]],
  [[598, 270], [842, 326], [1000, 302], [1224, 315], [1555, 265]],
  [[645, 192], [885, 149], [1085, 128], [1280, 136], [1595, 120]],
];
const width = 1672;
const height = 941;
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
  return x + y < 15000 ? '蓝方野区入口' : '红方野区入口';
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

export function replayMap({ viewport, world, markers, choose, portrait, playerLabel }) {
  let view;
  function draw() {
    if (!view || viewport.hidden) return;
    const { positions, event, local, active, focused, eventLabel } = view;
    const center = event?.position ? project(event.position) : [.61, .44];
    const scale = local ? 1.82 : 1.03;
    const alignX = local ? .50 : .56;
    const x = clamp(alignX - center[0] * scale, 1 - scale, 0);
    const y = clamp(.5 - center[1] * scale, 1 - scale, 0);
    world.style.setProperty('--zoom', scale);
    world.style.setProperty('--pan-x', x * 100 + '%');
    world.style.setProperty('--pan-y', y * 100 + '%');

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
      const [screenX, screenY] = [xy[0] * scale + x, xy[1] * scale + y];
      button.hidden = screenX < .025 || screenX > .975 || screenY < .045 || screenY > .955;
      return place(button, xy);
    });
    if (event?.position) {
      const pin = document.createElement('span');
      pin.className = 'map-event';
      pin.dataset.kind = event.kind === 'kill' ? 'kill' :
        ['tower', 'nexusTower', 'inhibitor'].includes(event.kind) ? 'building' : 'objective';
      pin.textContent = { kill: '✕', building: '▥', objective: '◆' }[pin.dataset.kind];
      pin.title = eventLabel;
      pin.setAttribute('role', 'img');
      pin.setAttribute('aria-label', eventLabel);
      nodes.push(place(pin, project(event.position)));
    }
    const focusedIds = document.activeElement?.dataset.ids;
    markers.replaceChildren(...nodes);
    if (focusedIds) nodes.find(node => node.dataset.ids === focusedIds)?.focus({ preventScroll: true });
  }

  const observe = new ResizeObserver(draw);
  observe.observe(viewport);
  return next => {
    view = next;
    draw();
  };
}
