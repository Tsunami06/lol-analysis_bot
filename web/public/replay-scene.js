import * as THREE from '/vendor/three.module.min.js';
import { terrain, worldPosition } from '/replay-terrain.js';

const clamp = THREE.MathUtils.clamp;
const lerp = THREE.MathUtils.lerp;
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const minScale = .84;
const maxScale = 6;
const cameraOffset = new THREE.Vector3(72, 171, 186);
const corners = [-75, 75].flatMap(x => [-75, 75].flatMap(z =>
  [-7, 6].map(y => new THREE.Vector3(x, y, z))));
const kinds = {
  baron: '大龙坑', kill: '击杀落点', tower: '防御塔', nexusTower: '门牙塔',
  inhibitor: '召唤水晶', dragon: '小龙坑',
};

function create(tag, className, text) {
  const node = document.createElement(tag);
  node.className = className;
  if (text) node.textContent = text;
  return node;
}

export function createReplayScene({ viewport, events, choose, portrait, playerLabel, onFallback }) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'low-power' });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.04;
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.6));
  renderer.domElement.setAttribute('aria-hidden', 'true');
  const scene = terrain(events);
  const camera = new THREE.OrthographicCamera(-90, 90, 90, -90, 1, 620);
  const surface = create('div', 'replay-scene');
  surface.dataset.map = 'interactive';
  surface.tabIndex = 0;
  surface.setAttribute('aria-label', '三维战术地图，支持拖拽、滚轮和方向键');
  const overlay = create('div', 'scene-overlay');
  const locations = create('div', 'scene-landmarks');
  const heroes = create('div', 'scene-heroes');
  const pin = create('div', 'scene-pin');
  const pinIcon = create('span', 'scene-pin-icon');
  const pinText = create('span', 'scene-pin-text');
  pin.append(pinIcon, pinText);
  pin.hidden = true;
  overlay.append(locations, heroes, pin);
  surface.append(renderer.domElement, overlay);

  const heading = create('div', 'scene-compass');
  heading.append(create('span', 'scene-compass-cross', '✦'), create('span', '', '北'));
  heading.setAttribute('aria-hidden', 'true');
  const controls = create('div', 'scene-controls');
  const scaleReadout = create('output', 'scene-scale', '1×');
  scaleReadout.setAttribute('aria-label', '缩放倍率');
  function control(text, label, handler) {
    const button = create('button', 'scene-control', text);
    button.type = 'button';
    button.setAttribute('aria-label', label);
    button.title = label;
    button.addEventListener('click', handler);
    return button;
  }
  const minus = control('−', '缩小地图', () => animate(state.x, state.z, state.scale / 1.3));
  const plus = control('+', '放大地图', () => animate(state.x, state.z, state.scale * 1.3));
  const reset = control('全图', '重置到全图', () => animate(0, 0, 1));
  controls.append(minus, scaleReadout, plus, reset);
  surface.append(heading, controls);
  viewport.append(surface);
  viewport.classList.add('map-3d-active');

  const labels = [
    ['蓝方基地', {x: 1120, y: 1520}, 'blue'],
    ['红方基地', {x: 13820, y: 13980}, 'red'],
    ['大龙坑', {x: 4610, y: 11480}, 'objective'],
    ['小龙坑', {x: 10280, y: 3540}, 'objective'],
  ].map(([text, position, role]) => {
    const node = create('span', 'scene-landmark', text);
    node.dataset.side = role;
    locations.append(node);
    return { node, point: worldPosition(position, 1.25) };
  });

  const state = { x: 0, z: 0, scale: 1 };
  let viewportWidth = 0;
  let viewportHeight = 0;
  let fitZoom = 1;
  let frame = 0;
  let flight;
  let disposed = false;
  let view;
  let snapshot = [];
  let eventPoint;
  let previousGroups = '';
  let lastEvent;
  let localView;
  let buttons = [];
  let dragging = false;
  let ignoreTapUntil = 0;
  const pointers = new Map();
  const temp = new THREE.Vector3();
  const projection = new THREE.Vector3();
  const worldRay = new THREE.Raycaster();
  const ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const focusTarget = new THREE.Vector3();
  const focusRing = new THREE.Mesh(new THREE.RingGeometry(1.5, 1.82, 40),
    new THREE.MeshBasicMaterial({ color: 0xffc078, transparent: true, opacity: .88,
      side: THREE.DoubleSide, depthWrite: false, depthTest: false }));
  focusRing.rotation.x = -Math.PI / 2;
  focusRing.renderOrder = 3;
  focusRing.visible = false;
  scene.add(focusRing);

  function setCamera(x, z, zoom) {
    focusTarget.set(x, 0, z);
    camera.position.copy(focusTarget).add(cameraOffset);
    camera.zoom = zoom;
    camera.lookAt(focusTarget);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
  }

  function syncCamera() {
    setCamera(state.x, state.z, fitZoom * state.scale);
  }

  function resize() {
    const width = viewport.clientWidth;
    const height = viewport.clientHeight;
    if (!(width > 0 && height > 0) || (width === viewportWidth && height === viewportHeight)) return;
    viewportWidth = width;
    viewportHeight = height;
    const aspect = width / height;
    camera.left = -90 * aspect;
    camera.right = 90 * aspect;
    setCamera(0, 0, 1);
    let horizontal = 0;
    let vertical = 0;
    for (const point of corners) {
      temp.copy(point).project(camera);
      horizontal = Math.max(horizontal, Math.abs(temp.x));
      vertical = Math.max(vertical, Math.abs(temp.y));
    }
    fitZoom = Math.min(.89 / horizontal, .88 / vertical);
    renderer.setSize(width, height);
    invalidate();
  }

  function bound(x, z, scale) {
    const limit = 76 + Math.max(0, scale - 1) * 2.4;
    state.x = clamp(x, -limit, limit);
    state.z = clamp(z, -limit, limit);
    state.scale = clamp(scale, minScale, maxScale);
  }

  function onPlane(point) {
    const rect = surface.getBoundingClientRect();
    const ndc = { x: (point.x - rect.left) * 2 / rect.width - 1,
      y: 1 - (point.y - rect.top) * 2 / rect.height };
    worldRay.setFromCamera(ndc, camera);
    return worldRay.ray.intersectPlane(ground, new THREE.Vector3());
  }

  function changeAt(scale, from, to = from) {
    stop();
    syncCamera();
    const before = onPlane(from);
    bound(state.x, state.z, scale);
    syncCamera();
    const after = onPlane(to);
    if (before && after) bound(state.x + before.x - after.x, state.z + before.z - after.z, state.scale);
    invalidate();
  }

  function stop() {
    flight = undefined;
  }

  function animate(x, z, scale) {
    if (reducedMotion.matches) {
      stop();
      bound(x, z, scale);
    } else {
      flight = { began: performance.now(), from: { ...state }, to: { x, z, scale: clamp(scale, minScale, maxScale) } };
    }
    invalidate();
  }

  function invalidate() {
    if (!frame && !disposed) frame = requestAnimationFrame(draw);
  }

  function project(point) {
    projection.copy(point).project(camera);
    return { x: (projection.x + 1) * viewportWidth / 2,
      y: (1 - projection.y) * viewportHeight / 2,
      visible: Math.abs(projection.x) < .98 && Math.abs(projection.y) < .95 && Math.abs(projection.z) < 1 };
  }

  function place(node, x, y) {
    node.style.transform = 'translate(' + x.toFixed(1) + 'px,' + y.toFixed(1) + 'px) translate(-50%,-50%)';
  }

  function groupsForScreen() {
    const groups = [];
    const radius = viewportWidth < 520 ? 39 : 44;
    for (const { id, point } of snapshot) {
      const screen = project(point);
      if (!screen.visible) continue;
      const group = groups.find(items =>
        items.every(other => Math.hypot(other.x - screen.x, other.y - screen.y) < radius));
      const item = { id, ...screen };
      if (group) group.push(item);
      else groups.push([item]);
    }
    return groups;
  }

  function drawHeroes() {
    if (!view) return;
    const groups = groupsForScreen();
    const key = groups.map(group => group.map(p => p.id).join(',')).join('|');
    if (key !== previousGroups) {
      const oldFocus = document.activeElement?.dataset.ids;
      buttons = groups.map(group => {
        const ids = group.map(item => item.id);
        const sides = new Set(ids.map(id => view.active.get(id).team));
        const button = create('button', 'scene-hero');
        button.type = 'button';
        button.dataset.ids = ids.join(',');
        button.dataset.team = sides.size > 1 ? 'mixed' : sides.values().next().value;
        if (ids.length === 1) {
          const player = view.active.get(ids[0]);
          button.append(portrait(player));
          button.title = playerLabel(player);
        } else {
          button.textContent = ids.length + ' 人';
          button.title = '展开 ' + ids.length + ' 人的站位';
        }
        button.setAttribute('aria-label', button.title);
        button.addEventListener('click', () => choose(ids));
        return button;
      });
      previousGroups = key;
      heroes.replaceChildren(...buttons);
      if (oldFocus) (buttons.find(button => button.dataset.ids === oldFocus) ?? surface).focus({ preventScroll: true });
    }
    groups.forEach((group, i) => {
      const button = buttons[i];
      button.dataset.focused = String(group.some(item => view.focused.has(item.id)));
      place(button, group.reduce((sum, item) => sum + item.x, 0) / group.length,
        group.reduce((sum, item) => sum + item.y, 0) / group.length);
    });
  }

  function draw(now) {
    frame = 0;
    if (disposed || !viewportWidth || !viewportHeight) return;
    if (flight) {
      const t = clamp((now - flight.began) / 480, 0, 1);
      const smooth = t * t * (3 - 2 * t);
      const { from, to } = flight;
      bound(lerp(from.x, to.x, smooth), lerp(from.z, to.z, smooth), lerp(from.scale, to.scale, smooth));
      if (t < 1) invalidate();
      else stop();
    }
    syncCamera();
    const active = eventPoint ? project(eventPoint) : null;
    for (const { node, point } of labels) {
      const screen = project(point);
      const overlaps = active && active.visible && Math.hypot(active.x - screen.x, active.y - screen.y) < 82;
      node.hidden = !screen.visible || overlaps || state.scale > 3;
      if (!node.hidden) place(node, screen.x, screen.y);
    }
    if (active) {
      pin.hidden = !active.visible;
      if (active.visible) place(pin, active.x, active.y);
    }
    drawHeroes();
    scaleReadout.value = state.scale.toFixed(1).replace(/\.0$/, '') + '×';
    minus.disabled = state.scale <= minScale;
    plus.disabled = state.scale >= maxScale;
    renderer.render(scene, camera);
  }

  function pointer(event) {
    return { x: event.clientX, y: event.clientY };
  }

  function gesture() {
    const [a, b] = pointers.values();
    return b ? { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2,
      distance: Math.max(8, Math.hypot(a.x - b.x, a.y - b.y)) } : { ...a, distance: 0 };
  }

  surface.addEventListener('wheel', event => {
    event.preventDefault();
    const multiplier = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? viewportHeight : 1;
    const delta = clamp(event.deltaY * multiplier, -180, 180);
    changeAt(state.scale * Math.exp(-delta * .0025), pointer(event));
  }, { passive: false });
  function beginDrag() {
    dragging = true;
    for (const id of pointers.keys()) surface.setPointerCapture(id);
    surface.classList.add('is-dragging');
  }

  surface.addEventListener('pointerdown', event => {
    if (event.target.closest('.scene-controls') || (event.pointerType === 'mouse' && event.button !== 0) ||
        pointers.size >= 2) return;
    stop();
    pointers.set(event.pointerId, pointer(event));
    if (pointers.size === 2 || !event.target.closest('.scene-hero')) beginDrag();
  });
  surface.addEventListener('pointermove', event => {
    if (!pointers.has(event.pointerId)) return;
    const before = gesture();
    const nextPoint = pointer(event);
    if (!dragging) {
      if (Math.hypot(nextPoint.x - before.x, nextPoint.y - before.y) < 5) return;
      beginDrag();
    }
    pointers.set(event.pointerId, nextPoint);
    const after = gesture();
    const pinch = before.distance ? after.distance / before.distance : 1;
    changeAt(state.scale * pinch, before, after);
  });
  for (const name of ['pointerup', 'pointercancel', 'lostpointercapture', 'pointerleave']) {
    surface.addEventListener(name, event => {
      if ((name === 'lostpointercapture' && event.target !== surface) ||
          (name === 'pointerleave' && dragging) || !pointers.delete(event.pointerId)) return;
      if (!pointers.size) {
        if (dragging) ignoreTapUntil = performance.now() + 180;
        dragging = false;
        surface.classList.remove('is-dragging');
      }
    });
  }
  surface.addEventListener('click', event => {
    if (event.detail && event.target.closest('.scene-hero') && performance.now() < ignoreTapUntil) {
      event.stopPropagation();
    }
  }, true);
  surface.addEventListener('keydown', event => {
    if (event.target !== surface) return;
    const moves = { ArrowLeft: [-48, 0], ArrowRight: [48, 0], ArrowUp: [0, -48], ArrowDown: [0, 48] };
    const rect = surface.getBoundingClientRect();
    const center = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
    if (Object.hasOwn(moves, event.key)) {
      const [x, y] = moves[event.key];
      changeAt(state.scale, { x: center.x + x, y: center.y + y }, center);
    } else if (event.key === '+' || event.key === '=') {
      changeAt(state.scale * 1.28, center);
    } else if (event.key === '-') {
      changeAt(state.scale / 1.28, center);
    } else if (event.key === 'Home') {
      animate(0, 0, 1);
    } else {
      return;
    }
    event.preventDefault();
  });

  const observer = new ResizeObserver(resize);
  observer.observe(viewport);
  resize();

  function destroy() {
    if (disposed) return;
    disposed = true;
    observer.disconnect();
    if (frame) cancelAnimationFrame(frame);
    scene.traverse(object => {
      object.geometry?.dispose();
      object.material?.dispose();
    });
    renderer.dispose();
    viewport.classList.remove('map-3d-active');
    surface.remove();
  }

  renderer.domElement.addEventListener('webglcontextlost', () => {
    destroy();
    onFallback();
  }, { once: true });

  return {
    update(next) {
      view = next;
      snapshot = next.positions.filter(position => next.active.has(position.id))
        .map(position => ({ id: position.id, point: worldPosition(position, 2.1) }));
      eventPoint = next.event?.position ? worldPosition(next.event.position, 1.12) : undefined;
      pin.hidden = !eventPoint;
      focusRing.visible = Boolean(eventPoint);
      if (eventPoint) {
        pin.dataset.kind = next.event.kind;
        pinIcon.textContent = next.event.kind === 'kill' ? '×' :
          ['tower','nexusTower','inhibitor'].includes(next.event.kind) ? '▥' : '◆';
        pinText.textContent = kinds[next.event.kind] ?? '资源落点';
        pin.title = next.eventLabel;
        focusRing.position.copy(eventPoint).add(new THREE.Vector3(0, -.9, 0));
        focusRing.material.color.setHex(next.event.kind === 'kill' ? 0xff8676 : 0xffc078);
      }
      if (next.reframe || lastEvent !== next.event || localView !== next.local) {
        const initial = localView === undefined;
        lastEvent = next.event;
        localView = next.local;
        if (next.local && eventPoint) {
          const zoom = next.event.kind === 'baron' || next.event.kind === 'dragon' ? 1.65 : 2.1;
          if (initial) bound(eventPoint.x * .77, eventPoint.z * .77, zoom);
          else animate(eventPoint.x, eventPoint.z, zoom);
        } else if (!initial) {
          animate(0, 0, 1);
        }
      }
      invalidate();
    },
  };
}
