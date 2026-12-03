import * as THREE from '/vendor/three.module.min.js';

const half = 75;
const river = [[-75,-73],[-59,-55],[-48,-46],[-37,-22],[-23,-18],[-10,-9],
  [5,5],[16,16],[26,34],[43,49],[58,54],[75,72]];
const lanes = [
  [[-65,63],[-66,45],[-69,19],[-66,-17],[-63,-49],[-54,-61],[-32,-64],[10,-67],[43,-65],[63,-63]],
  [[-65,63],[-47,49],[-32,33],[-15,15],[0,0],[15,-15],[34,-31],[50,-49],[63,-63]],
  [[-65,63],[-42,67],[-14,68],[20,67],[51,66],[65,53],[66,27],[67,-15],[63,-42],[63,-63]],
];
const crossings = [[-35,-25],[-14,-20],[9,21],[29,36],[-29,8],[26,-8]];
const junglePaths = [
  [[-58,37],[-44,30],[-36,15],[-29,8],[-22,1],[-21,-14],[-35,-25],[-47,-20],[-64,-18]],
  [[-58,18],[-47,12],[-43,-3],[-46,-15],[-47,-32],[-50,-49],[-55,-61]],
  [[-33,33],[-23,39],[-11,48],[13,49],[27,55],[31,66]],
  [[-14,16],[-13,28],[-3,40],[15,43],[29,36],[41,38],[61,30]],
  [[14,-17],[13,-28],[3,-39],[-18,-44],[-30,-41],[-47,-42],[-52,-62]],
  [[32,-30],[40,-22],[45,-11],[43,3],[44,16],[53,30],[67,34]],
  [[65,-18],[48,-14],[34,-10],[26,-8],[16,0],[16,11],[9,21],[14,35]],
  [[-65,44],[-47,45],[-33,53],[-26,66]], [[64,-48],[48,-48],[25,-54],[20,-66]],
];
const camps = [
  [-43,13],[-48,-10],[-50,-35],[-23,-13],[-17,36],[-8,52],[20,54],[34,44],
  [25,-49],[39,-37],[43,-17],[36,5],[49,12],[57,37],[-19,-46],[-39,-46],
];
const pits = [
  { x: -24.93, z: -29.71, angle: -0.65, radius: 8.5 },
  { x: 23.66, z: 30.86, angle: 2.55, radius: 8.2 },
];

function distanceToPath(x, z, path) {
  let nearest = Infinity;
  for (let i = 1; i < path.length; i++) {
    const [ax, az] = path[i - 1];
    const [bx, bz] = path[i];
    const dx = bx - ax;
    const dz = bz - az;
    const t = THREE.MathUtils.clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz), 0, 1);
    nearest = Math.min(nearest, Math.hypot(x - ax - dx * t, z - az - dz * t));
  }
  return nearest;
}

const laneDistance = (x, z) => Math.min(...lanes.map(line => distanceToPath(x, z, line)));
const pathDistance = (x, z) => Math.min(...junglePaths.map(line => distanceToPath(x, z, line)));
const riverDistance = (x, z) => distanceToPath(x, z, river);
const baseDistance = (x, z) => Math.min(Math.hypot(x + 64, z - 63), Math.hypot(x - 63, z + 64));
const pitDistance = (x, z) => Math.min(...pits.map(pit => Math.hypot(x - pit.x, z - pit.z)));
const noise = (x, z) => Math.sin(x * .17 + Math.cos(z * .24)) * Math.cos(z * .15) +
  .45 * Math.sin(x * .48 + z * .46) + .38 * Math.cos(x * .12 - z * .19);
const smoothstep = THREE.MathUtils.smoothstep;

export function elevation(x, z) {
  const bank = smoothstep(riverDistance(x, z), 4.5, 10.8);
  const pit = smoothstep(pitDistance(x, z), 3.7, 9.6);
  const flat = Math.min(smoothstep(laneDistance(x, z), 3, 9), smoothstep(pathDistance(x, z), 1.7, 6));
  const plateau = 1 - smoothstep(baseDistance(x, z), 8, 19);
  return -2.55 + Math.min(bank, pit) * (3.3 + flat * (1.3 + noise(x, z) * .95) + plateau * 1.65);
}

export function worldPosition(position, offset = 0) {
  const x = position.x / 100 - half;
  const z = half - position.y / 100;
  return new THREE.Vector3(x, elevation(x, z) + offset, z);
}

const color = hex => new THREE.Color(hex);
const land = color(0x395348);
const shadedLand = color(0x263b36);
const bank = color(0x61736a);
const sand = color(0x88917a);
const path = color(0x626453);
const base = color(0x7b8383);
const water = color(0x28676c);
const deepWater = color(0x10333f);
const lakeY = -.91;
const widthAt = (x, z) => 5.4 + .55 * Math.sin(x * .19 + z * .1);

function groundMesh() {
  const mesh = new THREE.PlaneGeometry(150, 150, 126, 126);
  mesh.rotateX(-Math.PI / 2);
  const points = mesh.getAttribute('position');
  const colors = [];
  const fill = new THREE.Color();
  for (let i = 0; i < points.count; i++) {
    const x = points.getX(i);
    const z = points.getZ(i);
    points.setY(i, elevation(x, z));
    const texture = noise(x, z);
    const rd = riverDistance(x, z);
    const lane = laneDistance(x, z);
    const bd = baseDistance(x, z);
    fill.copy(land).lerp(shadedLand, smoothstep(texture, -.9, 1.2) * .75)
      .lerp(bank, (1 - smoothstep(rd, 4.8, 12.5)) * .85)
      .lerp(path, (1 - smoothstep(pathDistance(x, z), 1.3, 2.5)) * .72)
      .lerp(sand, (1 - smoothstep(lane, 2.9, 5.3)) * .87)
      .lerp(base, 1 - smoothstep(bd, 8, 15));
    if (rd < widthAt(x, z) + 1) fill.lerp(deepWater, (1 - smoothstep(rd, 3, 7.5)) * .70);
    fill.multiplyScalar(.98 + .07 * Math.sin(x * 2.6 + z * 2.7));
    colors.push(fill.r, fill.g, fill.b);
  }
  mesh.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  mesh.computeVertexNormals();
  const ground = new THREE.Mesh(mesh, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .91 }));
  return ground;
}

function riverMesh() {
  const curve = new THREE.CatmullRomCurve3(river.map(([x, z]) => new THREE.Vector3(x, lakeY, z)));
  const positions = [];
  const colors = [];
  const faces = [];
  const bands = 6;
  const rows = 132;
  const fill = new THREE.Color();
  for (let i = 0; i <= rows; i++) {
    const point = curve.getPoint(i / rows);
    const tangent = curve.getTangent(i / rows);
    for (let j = 0; j <= bands; j++) {
      const lateral = j / bands * 2 - 1;
      const offset = lateral * widthAt(point.x, point.z);
      const x = THREE.MathUtils.clamp(point.x - tangent.z * offset, -half, half);
      const z = THREE.MathUtils.clamp(point.z + tangent.x * offset, -half, half);
      positions.push(x, lakeY, z);
      fill.copy(deepWater).lerp(water, .36 + Math.abs(lateral) * .62 + noise(x, z) * .075);
      colors.push(fill.r, fill.g, fill.b);
      if (i > 0 && j > 0) {
        const current = i * (bands + 1) + j;
        const above = current - bands - 1;
        faces.push(current - 1, above - 1, current, current, above - 1, above);
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(faces);
  geometry.computeVertexNormals();
  return new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({
    vertexColors: true, roughness: .29, metalness: .11, side: THREE.DoubleSide,
  }));
}

function createRandom() {
  let seed = 37917;
  return () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

function addInstances(parent, geometry, items, roughness = .92) {
  if (!items.length) return;
  const material = new THREE.MeshStandardMaterial({ roughness, flatShading: true });
  const mesh = new THREE.InstancedMesh(geometry, material, items.length);
  const object = new THREE.Object3D();
  for (const [index, [x, y, z, sx, sy, sz, turn, tint]] of items.entries()) {
    object.position.set(x, y, z);
    object.scale.set(sx, sy, sz);
    object.rotation.y = turn;
    object.updateMatrix();
    mesh.setMatrixAt(index, object.matrix);
    mesh.setColorAt(index, tint);
  }
  parent.add(mesh);
}

function addForest(parent, random) {
  const rocks = [];
  const trunks = [];
  const crowns = [];
  const grass = [];
  const canopy = [0x305f4a, 0x254a3c, 0x406648, 0x4e7254, 0x2d5649].map(color);
  const boulders = [0x485e5b, 0x576d69, 0x718277, 0x5e6861, 0x384d4f].map(color);
  const bark = color(0x53534a);
  const reeds = [0x70835a, 0x54765e, 0x344e40].map(color);
  for (let i = 0; i < 3300; i++) {
    const x = (random() - .5) * 145;
    const z = (random() - .5) * 145;
    const hill = noise(x, z);
    if (laneDistance(x, z) < 5.4 || pathDistance(x, z) < 2.5 || baseDistance(x, z) < 15 ||
        pitDistance(x, z) < 9.5 || camps.some(([cx, cz]) => Math.hypot(x - cx, z - cz) < 3.8)) continue;
    const y = elevation(x, z);
    const rd = riverDistance(x, z);
    const size = .65 + random() * .95;
    const angle = random() * Math.PI * 2;
    if (rd > 12.3 && hill > -.55 && random() > .18) {
      const tall = size * (1.2 + random() * .35);
      trunks.push([x, y + tall * .50, z, size * .20, tall, size * .20, angle, bark]);
      const tint = canopy[Math.floor(random() * canopy.length)];
      crowns.push([x, y + tall * 1.42, z, size * 1.15, tall * 1.65, size * 1.15, angle, tint]);
      crowns.push([x, y + tall * 2.06, z, size * .88, tall * 1.55, size * .88, angle + .45, tint]);
    } else if (rd > 5.9 && (rd < 11 || hill > .4) && random() < .54) {
      rocks.push([x, y + size * .21, z, size * 1.26, size * (.52 + random() * .72),
        size * (.65 + random() * .48), angle, boulders[Math.floor(random() * boulders.length)]]);
    } else if (rd > 6.7) {
      grass.push([x, y + size * .12, z, size * .49, size * .45, size * .65, angle,
        reeds[Math.floor(random() * reeds.length)]]);
    }
  }
  for (const pit of pits) {
    for (let i = 0; i < 23; i++) {
      const angle = pit.angle + 1.02 + i / 22 * (Math.PI * 2 - 2.04);
      const radius = pit.radius + random() * 2 - 1;
      const x = pit.x + Math.cos(angle) * radius;
      const z = pit.z + Math.sin(angle) * radius;
      const offset = elevation(x, z);
      const height = 1.4 + random() * 2.4;
      rocks.push([x, offset + height * .31, z, 1.8 + random(), height, 2 + random(), angle,
        boulders[i % boulders.length]]);
    }
  }
  addInstances(parent, new THREE.DodecahedronGeometry(1, 0), rocks);
  addInstances(parent, new THREE.CylinderGeometry(.37, .53, 1, 5), trunks);
  addInstances(parent, new THREE.ConeGeometry(1, 1, 5), crowns);
  addInstances(parent, new THREE.IcosahedronGeometry(1, 0), grass);
}

function piece(parent, geometry, material, x, y, z) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(x, y, z);
  parent.add(mesh);
  return mesh;
}

function addLandmarks(parent, events) {
  const stone = new THREE.MeshStandardMaterial({ color: 0x788e8c, roughness: .68, flatShading: true });
  const stoneDark = new THREE.MeshStandardMaterial({ color: 0x465d64, roughness: .76, flatShading: true });
  const blue = new THREE.MeshStandardMaterial({ color: 0x8fdbff, emissive: 0x368cca, emissiveIntensity: .7 });
  const red = new THREE.MeshStandardMaterial({ color: 0xffb1a4, emissive: 0xb03130, emissiveIntensity: .65 });
  const towns = [[-64,64,blue], [63,-64,red]];
  const records = new Map();
  for (const event of events) {
    if (!event.position || !['tower','nexusTower','inhibitor'].includes(event.kind)) continue;
    records.set(event.position.x + ',' + event.position.y, event);
  }
  for (const event of records.values()) {
    const point = worldPosition(event.position);
    const tall = event.kind === 'tower' ? 3.4 : event.kind === 'nexusTower' ? 3.8 : 1.8;
    const team = event.team === 200 ? blue : red;
    const { x, y, z } = point;
    piece(parent, new THREE.CylinderGeometry(1.34, 1.67, .43, 6), stoneDark, x, y + .21, z);
    piece(parent, new THREE.CylinderGeometry(.56, .86, tall, 6), stone, x, y + tall / 2, z);
    piece(parent, new THREE.CylinderGeometry(.90, .57, .56, 6), stoneDark, x, y + tall, z);
    piece(parent, new THREE.OctahedronGeometry(.53), team, x, y + tall + .52, z);
  }
  for (const [x, z, team] of towns) {
    const y = elevation(x, z);
    piece(parent, new THREE.CylinderGeometry(3.75, 4.15, .55, 8), stoneDark, x, y + .28, z);
    piece(parent, new THREE.CylinderGeometry(2.7, 3.13, .74, 6), stone, x, y + .88, z);
    const gem = piece(parent, new THREE.OctahedronGeometry(1.85), team, x, y + 3.05, z);
    gem.scale.set(.78, 1.24, .78);
    const ring = piece(parent, new THREE.TorusGeometry(3.35, .095, 6, 48), team, x, y + .65, z);
    ring.rotation.x = -Math.PI / 2;
  }
  for (const pit of pits) {
    const point = worldPosition({x: (pit.x + 75) * 100, y: (75 - pit.z) * 100});
    const color = pit.x < 0 ? 0x8a77b9 : 0xb49362;
    const glyph = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: .69, depthWrite: false });
    const ring = piece(parent, new THREE.RingGeometry(2.15, 2.33, 35), glyph, point.x, point.y + .09, point.z);
    ring.rotation.x = -Math.PI / 2;
  }
  const traces = new THREE.MeshBasicMaterial({ color: 0x98bdc0, transparent: true, opacity: .20, depthWrite: false });
  for (const [x, z] of crossings) {
    if (riverDistance(x, z) > 9) continue;
    const ripple = piece(parent, new THREE.RingGeometry(.6, .66, 18), traces, x, lakeY + .03, z);
    ripple.rotation.x = -Math.PI / 2;
    ripple.scale.set(2, .49, 1);
  }
}

export function terrain(events) {
  const scene = new THREE.Scene();
  scene.background = color(0x101b23);
  const table = new THREE.Group();
  const plinth = new THREE.Mesh(new THREE.BoxGeometry(150, 4.1, 150),
    new THREE.MeshStandardMaterial({ color: 0x283b43, roughness: .81 }));
  plinth.position.y = -4.74;
  table.add(plinth, groundMesh(), riverMesh());
  addForest(table, createRandom());
  addLandmarks(table, events);
  scene.add(table, new THREE.HemisphereLight(0xebf7ff, 0x59656a, 1.86));
  const sun = new THREE.DirectionalLight(0xffe3bd, 2.15);
  sun.position.set(-75, 115, 65);
  scene.add(sun);
  return scene;
}
