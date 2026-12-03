import * as THREE from '/vendor/three.module.min.js';

const half = 75;
const floor = -2.55;

export const terrainView = {
  offset: new THREE.Vector3(72, 171, 186),
  corners: [-half, half].flatMap(x => [-half, half].flatMap(z =>
    [-7, 6].map(y => new THREE.Vector3(x, y, z)))),
  margin: .88,
};

function mapPath(points) {
  const curve = new THREE.CatmullRomCurve3(points.map(([x, z]) => new THREE.Vector3(x, 0, z)));
  return curve.getPoints(Math.max(12, points.length * 4)).map(({ x, z }) => [x, z]);
}

const river = mapPath([
  [-75,-54], [-61,-47], [-50,-39], [-41,-29], [-31,-22], [-19,-16],
  [-8,-7], [3,2], [13,13], [24,22], [35,29], [49,38], [60,47], [75,55],
]);
const lanes = [
  mapPath([[-64,62],[-63.3,32.1],[-59.88,8.01],[-65.19,-29.41],[-64,-50],
    [-57,-59],[-43,-64],[-31.82,-63.75],[4.43,-59.11],[30,-62],[51,-63],[62,-62]]),
  mapPath([[-64,62],[-42.9,42.83],[-38.49,38.04],[-24.52,26.88],[-16.54,11.04],
    [0,0],[14.55,-10.1],[22.67,-26.13],[36.34,-37.07],[40.93,-41.69],[62,-62]]),
  mapPath([[-64,62],[-48,63],[-31,63],[-5.81,60.17],[30.04,64.71],[51,62],[61,50],
    [64,34],[63.66,29.95],[58.27,-7.26],[61.24,-30.72],[62,-62]]),
];
const junglePaths = [
  // Blue side, top jungle.
  [[-60,38],[-47,35],[-37,26],[-29,19],[-23,8],[-25,-3],[-28,-12],[-31,-22]],
  [[-61,-24],[-51,-20],[-43,-12],[-43,0],[-40,11],[-37,26]],
  [[-56,-58],[-52,-45],[-46,-38],[-41,-29]],
  [[-53,26],[-49,13],[-49,4],[-43,0]],
  // Blue side, bottom jungle.
  [[-34,36],[-28,44],[-19,51],[-8,54],[-5,61]],
  [[-18,15],[-12,26],[-6,32],[3,36],[9,31],[13,22],[13,13]],
  [[-6,32],[-10,42],[-8,54],[7,54],[18,50],[29,50],[40,55],[47,63]],
  [[18,50],[20,43],[15,37],[9,31]],
  // Red side, top jungle.
  [[29,-31],[24,-42],[17,-48],[8,-49],[4,-59]],
  [[14,-13],[9,-25],[3,-35],[-8,-41],[-14,-34],[-18,-25],[-19,-16]],
  [[3,-35],[7,-45],[8,-49],[-6,-54],[-23,-53],[-32,-63]],
  // Red side, bottom jungle.
  [[40,-41],[47,-34],[45,-22],[37,-15],[27,-9],[20,-2],[13,13]],
  [[60,-12],[51,-7],[45,1],[43,13],[35,23],[35,29]],
  [[63,35],[56,34],[49,27],[43,13]],
  [[45,-22],[53,-20],[57,-24],[60,-31]],
].map(mapPath);

const pits = [
  { center: [-24.93,-29.71], entrance: [-31,-22], radius: 8.8 },
  { center: [23.66,30.86], entrance: [29,25], radius: 8.4 },
];
const camps = [
  [-47,15], [-50,-8], [-39,-24], [-27,38], [-13,39], [8,45],
  [27,-40], [13,-38], [-11,-49], [44,-31], [49,-1], [43,20],
];
const bases = [
  { side: 'blue', nexus: [1170,1170], fountain: [560,540],
    lanes: [
      [[981,10441],[1512,6699],[1169,4287],[1172,3583]],
      [[5846,6396],[5048,4812],[3651,3696],[3210,3217]],
      [[10504,1029],[6919,1483],[4280,1250],[3590,1190]],
    ],
    nexusTowers: [[1748,2270],[2177,1807]],
    walls: [[-59,41,-53,41],[-53,41,-48,36],[-43,32,-37,32],
      [-32,38,-32,43],[-38,49,-41,52],[-41,52,-41,59]],
  },
  { side: 'red', nexus: [13810,13800], fountain: [14450,14480],
    lanes: [
      [[4318,13875],[7943,13411],[10610,13600],[11310,13770]],
      [[8955,8510],[9767,10113],[11134,11207],[11593,11669]],
      [[13866,4505],[13327,8226],[13624,10572],[13705,11300]],
    ],
    nexusTowers: [[13052,12612],[12611,13084]],
    walls: [[57,-40,51,-40],[51,-40,47,-35],[42,-31,36,-31],
      [31,-37,31,-42],[37,-48,40,-51],[40,-51,40,-58]],
  },
];

function distanceToPath(x, z, path) {
  let nearest = Infinity;
  for (let i = 1; i < path.length; i++) {
    const [ax, az] = path[i - 1];
    const [bx, bz] = path[i];
    const dx = bx - ax;
    const dz = bz - az;
    const t = THREE.MathUtils.clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz), 0, 1);
    const rx = x - ax - dx * t;
    const rz = z - az - dz * t;
    nearest = Math.min(nearest, rx * rx + rz * rz);
  }
  return Math.sqrt(nearest);
}

function distanceToPaths(x, z, paths) {
  let nearest = Infinity;
  for (const path of paths) nearest = Math.min(nearest, distanceToPath(x, z, path));
  return nearest;
}

function distanceToPoints(x, z, points) {
  let nearest = Infinity;
  for (const [cx, cz] of points) nearest = Math.min(nearest, Math.hypot(x - cx, z - cz));
  return nearest;
}

const basins = pits.map(pit => pit.center);
const mouths = pits.map(pit => [pit.center, pit.entrance]);
const terraces = [[-60,60],[60,-60]];
const smoothstep = THREE.MathUtils.smoothstep;
const noise = (x, z) => Math.sin(x * .21 + Math.cos(z * .19)) * Math.cos(z * .15)
  + .34 * Math.sin(x * .49 + z * .41);
const color = hex => new THREE.Color(hex);

function surfaceAt(x, z) {
  const channel = distanceToPath(x, z, river);
  const lane = distanceToPaths(x, z, lanes);
  const trail = distanceToPaths(x, z, junglePaths);
  const base = distanceToPoints(x, z, terraces);
  const camp = distanceToPoints(x, z, camps);
  const pit = distanceToPoints(x, z, basins);
  const mouth = distanceToPaths(x, z, mouths);
  const ford = (1 - smoothstep(lane, 2.1, 4.8)) * (1 - smoothstep(Math.hypot(x, z), 8, 17));
  const valley = Math.min(smoothstep(channel, 3.4, 8),
    smoothstep(pit, 5.4, 10), smoothstep(mouth, 2.7, 5));
  const plateau = 1 - smoothstep(base, 12, 22);
  const ridge = Math.min(smoothstep(lane, 3.2, 7), smoothstep(trail, 2, 5),
    smoothstep(camp, 3.2, 6), 1 - plateau);
  const y = floor + valley * (3.35 + plateau * 1.55 + ridge * (1.3 + noise(x, z) * .75))
    + ford * (1 - valley) * 1.15;
  return { y, channel, lane, trail, base, camp, pit, mouth, ford };
}

export function worldPosition(position, offset = 0) {
  const x = position.x / 100 - half;
  const z = half - position.y / 100;
  return new THREE.Vector3(x, surfaceAt(x, z).y + offset, z);
}

const palette = {
  soil: color(0x69747a), low: color(0x4d5960), rock: color(0x505e68), water: color(0x304c5a),
  shore: color(0x7e8a90), paving: color(0xbac0bd), trail: color(0x8b9697),
  base: color(0x9aa8ad), camp: color(0xa2a5a0), slate: color(0x293640),
};

function groundMesh() {
  const size = half * 2;
  const geometry = new THREE.PlaneGeometry(size, size, size, size);
  geometry.rotateX(-Math.PI / 2);
  const points = geometry.getAttribute('position');
  const colors = [];
  const fill = new THREE.Color();
  for (let i = 0; i < points.count; i++) {
    const x = points.getX(i);
    const z = points.getZ(i);
    const { y, channel, lane, trail, base, camp, pit, mouth, ford } = surfaceAt(x, z);
    points.setY(i, y);
    const texture = noise(x, z);
    fill.copy(palette.soil)
      .lerp(palette.rock, smoothstep(texture, -.7, 1) * .78)
      .lerp(palette.base, 1 - smoothstep(base, 13, 18))
      .lerp(palette.trail, (1 - smoothstep(trail, 1.25, 3.2)) * .74)
      .lerp(palette.camp, (1 - smoothstep(camp, 2.2, 4.7)) * .96)
      .lerp(palette.paving, 1 - smoothstep(lane, 2.6, 5))
      .lerp(palette.shore, (1 - smoothstep(channel, 4.5, 8.3)) * .73)
      .lerp(palette.water, 1 - smoothstep(channel, 2.9, 5))
      .lerp(palette.shore, ford * (1 - smoothstep(channel, 4, 9)) * .68)
      .lerp(palette.low, (1 - Math.min(smoothstep(pit, 5.4, 8.5), smoothstep(mouth, 2.1, 4))) * .80);
    fill.multiplyScalar(.985 + .024 * Math.sin(x * 2.2 + z * 2.3));
    colors.push(fill.r, fill.g, fill.b);
  }
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  return new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .94 }));
}

const material = (hex, roughness = .9) => new THREE.MeshStandardMaterial({
  color: hex, roughness, flatShading: true,
});
const stone = material(0x8c9aa3);
const darkStone = material(0x535f69);
const shoreStone = material(0x788994);
const trims = { blue: material(0x7ca7bd), red: material(0xb18b86) };

function place(parent, geometry, surface, x, y, z) {
  const mesh = new THREE.Mesh(geometry, surface);
  mesh.position.set(x, y, z);
  parent.add(mesh);
  return mesh;
}

function wall(parent, ax, az, bx, bz, height, width, surface) {
  const x = (ax + bx) / 2;
  const z = (az + bz) / 2;
  const bottom = Math.min(surfaceAt(ax, az).y, surfaceAt(x, z).y, surfaceAt(bx, bz).y) - .4;
  const mesh = place(parent, new THREE.BoxGeometry(Math.hypot(bx - ax, bz - az) + .22, height, width),
    surface, x, bottom + height / 2, z);
  mesh.rotation.y = -Math.atan2(bz - az, bx - ax);
}

function terrainSides() {
  const positions = [];
  const indices = [];
  const edges = [
    step => [-half + step, -half],
    step => [half, -half + step],
    step => [half - step, half],
    step => [-half, half - step],
  ];
  for (const edge of edges) {
    for (let step = 0; step <= half * 2; step++) {
      const [x, z] = edge(step);
      const index = positions.length / 3;
      positions.push(x, surfaceAt(x, z).y - .015, z, x, -2.61, z);
      if (step) indices.push(index - 2, index, index - 1, index - 1, index, index + 1);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return new THREE.Mesh(geometry, darkStone);
}

function addPitWalls(parent) {
  for (const { center: [x, z], entrance: [ex, ez], radius } of pits) {
    const direction = Math.atan2(ez - z, ex - x);
    const segments = 12;
    const gap = .69;
    const points = Array.from({ length: segments + 1 }, (_, i) => {
      const angle = direction + gap + i / segments * (Math.PI * 2 - 2 * gap);
      const reach = radius + .46 * Math.sin(i * 1.5);
      return [x + reach * Math.cos(angle), z + reach * Math.sin(angle)];
    });
    for (let i = 0; i < segments; i++) {
      const edge = Math.min(i, segments - 1 - i);
      wall(parent, ...points[i], ...points[i + 1], 2.9 + Math.min(edge * .64, 2.3), 1.45,
        i % 3 === 0 ? shoreStone : darkStone);
    }
    const rim = place(parent, new THREE.RingGeometry(2, 2.18, 24), stone, x, floor + .06, z);
    rim.rotation.x = -Math.PI / 2;
  }
}

function addRidges(parent) {
  // These short ridges separate nearby routes while leaving the river mouths and lane crossings open.
  const ridges = [
    [-56,8,-55,-6],[-53,-17,-50,-25],[-39,-5,-36,-15],[-32,2,-27,4],
    [-29,27,-22,33],[-21,58,-12,60],[-2,45,6,47],[22,55,34,56],
    [-40,-50,-33,-47],[-23,-59,-12,-58],[-13,-35,-5,-30],[13,-54,22,-55],
    [32,-21,39,-26],[33,3,36,12],[48,11,55,18],[57,18,61,26],
  ];
  for (const [ax, az, bx, bz] of ridges) {
    const points = [[ax, az],[(ax * 2 + bx) / 3, (az * 2 + bz) / 3 + .55],
      [(ax + bx * 2) / 3, (az + bz * 2) / 3 - .75],[bx, bz]];
    for (let i = 1; i < points.length; i++) {
      wall(parent, ...points[i - 1], ...points[i], 1.65 + i * .55, 2.4 - i * .25,
        i === 2 ? shoreStone : darkStone);
    }
  }
  const pad = new THREE.CylinderGeometry(1.8, 2.05, .32, 8);
  const marker = new THREE.CylinderGeometry(.67, .85, .43, 6);
  for (const [x, z] of camps) {
    const { y } = surfaceAt(x, z);
    place(parent, pad, stone, x, y + .12, z);
    place(parent, marker, darkStone, x, y + .46, z);
  }
}

function addBases(parent) {
  const pad = new THREE.CylinderGeometry(1.46, 1.69, .38, 8);
  const tower = new THREE.CylinderGeometry(.59, .88, 2.65, 6);
  const cap = new THREE.CylinderGeometry(.88, .57, .36, 6);
  const crystal = new THREE.OctahedronGeometry(.67);
  const nexusPad = new THREE.CylinderGeometry(3.4, 3.8, .72, 8);
  const fountainPad = new THREE.CylinderGeometry(2.8, 3.1, .5, 8);
  const nexusCrystal = new THREE.OctahedronGeometry(1.94);

  for (const base of bases) {
    const trim = trims[base.side];
    for (const [ax, az, bx, bz] of base.walls) wall(parent, ax, az, bx, bz, 2.25, 1.3, darkStone);
    const point = ([x, y]) => worldPosition({ x, y });
    for (const position of [...base.lanes.flatMap(lane => lane.slice(0, 3)), ...base.nexusTowers]) {
      const { x, y, z } = point(position);
      place(parent, pad, darkStone, x, y + .18, z);
      place(parent, tower, stone, x, y + 1.52, z);
      place(parent, cap, trim, x, y + 3, z);
    }
    for (const lane of base.lanes) {
      const { x, y, z } = point(lane[3]);
      place(parent, pad, darkStone, x, y + .18, z);
      place(parent, crystal, trim, x, y + .89, z).scale.y = 1.15;
    }
    const nexus = point(base.nexus);
    place(parent, nexusPad, darkStone, nexus.x, nexus.y + .32, nexus.z);
    place(parent, nexusCrystal, trim, nexus.x, nexus.y + 2.65, nexus.z).scale.y = 1.17;
    const fountain = point(base.fountain);
    place(parent, fountainPad, stone, fountain.x, fountain.y + .21, fountain.z);
  }
}

export function terrain() {
  const scene = new THREE.Scene();
  scene.background = color(0x0b1116);
  const table = new THREE.Group();
  place(table, new THREE.BoxGeometry(150, 4, 150), material(palette.slate), 0, -4.57, 0);
  place(table, new THREE.BoxGeometry(150.8, .62, 150.8), darkStone, 0, -5.96, 0);
  table.add(groundMesh(), terrainSides());
  addRidges(table);
  addPitWalls(table);
  addBases(table);
  scene.add(table, new THREE.HemisphereLight(0xe8f3ff, 0x65727c, 1.42));
  const light = new THREE.DirectionalLight(0xf3f6fa, 1.73);
  light.position.set(-75, 115, 65);
  scene.add(light);
  return scene;
}
