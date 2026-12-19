// The ontology board. One orthographic scene; scroll position `ts` (in steps) drives everything.
import * as THREE from './vendor/three.module.min.js';
import LOGOS from './logos.js';

const root = document.documentElement;
const canvas = document.getElementById('scene');
const labelLayer = document.getElementById('labels');
const steps = [...document.querySelectorAll('.step')];
const navLinks = [...document.querySelectorAll('.bar nav a')];
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
// A step with data-span="2" fills two slots: its card stays, and gains its later rows in the second.
const slots = steps.flatMap((s) => Array.from({ length: +s.dataset.span || 1 }, (_, part) => ({ s, part })));

let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
} catch (e) {
  root.classList.remove('live'); // falls back to the plain document
  throw e;
}
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));

// ---------- helpers ----------
const sat = (x) => Math.min(1, Math.max(0, x));
const lerp = (a, b, k) => a + (b - a) * k;
const win = (t, a, b) => sat((t - a) / (b - a));
const smooth = (x) => x * x * x * (x * (x * 6 - 15) + 10);
const out = (x) => 1 - Math.pow(1 - x, 3);

const INK = 0x111418, LINE = 0x404854, GREY = 0x8f99a8, BLUE = 0x2d72d2, INDIGO = 0x7961db;

const scene = new THREE.Scene();
scene.add(new THREE.AmbientLight(0xffffff, Math.PI * 0.55));
const sun = new THREE.DirectionalLight(0xffffff, Math.PI * 0.52);
sun.position.set(-0.35, 1, 0.5);
scene.add(sun);

const lam = (c) => new THREE.MeshLambertMaterial({ color: c });
const flat = (c, o) => new THREE.MeshBasicMaterial({ color: c, ...o });
const M = { white: lam(0xffffff), ink: lam(INK), inkSide: lam(0x383e47), blue: lam(0x8abbff), indigo: lam(0xbdadff), green: lam(0x72ca9b) };
const hull = flat(LINE, { side: THREE.BackSide });
const crease = new THREE.LineBasicMaterial({ color: LINE });
const creaseSoft = new THREE.LineBasicMaterial({ color: 0xabb3bf });
const creaseLogic = new THREE.LineBasicMaterial({ color: INDIGO });

const edged = (geo, m, line = crease) => {
  const mesh = new THREE.Mesh(geo, m);
  mesh.add(new THREE.LineSegments(new THREE.EdgesGeometry(geo, 25), line));
  return mesh;
};
// Every primitive sits on y (its base), so models stack by reading top to bottom.
const box = (w, h, d, m = M.white, y = 0, line = crease) => {
  const mesh = edged(new THREE.BoxGeometry(w, h, d), m, line);
  mesh.position.y = y + h / 2;
  return mesh;
};
const cyl = (rt, rb, h, m = M.white, y = 0, e = 0.03) => {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, 36), m);
  mesh.add(new THREE.Mesh(new THREE.CylinderGeometry(rt + e, rb + e, h + e * 2, 36), hull));
  mesh.position.y = y + h / 2;
  return mesh;
};
const ball = (r, m = M.white, y = 0, e = 0.03) => {
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(r, 32, 20), m);
  mesh.add(new THREE.Mesh(new THREE.SphereGeometry(r + e, 32, 20), hull));
  mesh.position.y = y + r;
  return mesh;
};
const group = (...kids) => { const g = new THREE.Group(); g.add(...kids); return g; };
const at = (o, x, z) => { o.position.x = x; o.position.z = z; return o; };

// ---------- timeline registries ----------
const grows = [];   // objects that scale in over [t0, t1]
const ribbons = []; // ground links that draw over [t0, t1]
const labels = [];  // DOM pills pinned to world points
const ticks = [];   // per-frame custom updates (ts, time)

const grow = (o, t0, t1) => { grows.push({ o, t0, t1 }); o.visible = false; return o; };

const planeGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
function ribbon([ax, az], [bx, bz], color, t0, t1, width = 0.1) {
  const len = Math.hypot(bx - ax, bz - az);
  const mesh = new THREE.Mesh(planeGeo, flat(color));
  mesh.rotation.y = Math.atan2(-(bz - az), bx - ax);
  mesh.position.y = 0.012;
  mesh.visible = false;
  scene.add(mesh);
  ribbons.push({ mesh, ax, az, dx: (bx - ax) / len, dz: (bz - az) / len, len, t0, t1, width });
}

// g: the cluster a pill belongs to. It shows only while the camera is on that cluster; without g it always shows.
function pill(text, kind, [x, z], t0, { g, r = 0 } = {}) {
  const el = document.createElement('span');
  el.className = 'pill ' + kind;
  el.textContent = text;
  labelLayer.append(el);
  labels.push({ el, pos: new THREE.Vector3(x, 0, z), t0, g, r, w: 0, shown: -1 });
}

// A node is the one standard component: disc + ring + model + pill.
function node([x, z], r, t0, t1, models, label, g) {
  const fill = new THREE.Mesh(new THREE.CircleGeometry(r, 72), flat(0xf2f6fd));
  fill.rotation.x = -Math.PI / 2; fill.position.y = 0.02;
  const ring = new THREE.Mesh(new THREE.RingGeometry(r - 0.07, r, 72), flat(BLUE));
  ring.rotation.x = -Math.PI / 2; ring.position.y = 0.03;
  const n = group(fill, ring, ...models);
  n.position.set(x, 0, z);
  scene.add(grow(n, t0, t1));
  pill(label, 'obj', [x, z], t1 - 0.08, { g, r });
}

// A cluster: one hub, its objects on a ring around it, every object linked to the hub and to its neighbours.
function cluster(g, hub, radius, t0, hubLabel, hubModels, parts) {
  const [hx, hz] = hub, n = parts.length, toMe = Math.atan2(-hz, -hx), s = 0.16 / n;
  const pos = parts.map((_, i) => {
    const a = toMe + (i + 0.5) * ((2 * Math.PI) / n); // the gap in the ring faces Tomas, so his link has a clear path
    return [hx + Math.cos(a) * radius, hz + Math.sin(a) * radius];
  });
  ribbon([0, 0], hub, BLUE, t0, t0 + 0.18);
  node(hub, 2.2, t0 + 0.12, t0 + 0.3, hubModels, hubLabel);
  parts.forEach(({ label, build }, i) => {
    const a = t0 + 0.26 + i * s;
    ribbon(hub, pos[i], BLUE, a, a + 0.1);
    node(pos[i], 1.8, a + 0.04, a + 0.2, build(a + 0.1, a + 0.26), label, g);
    ribbon(pos[i], pos[(i + 1) % n], BLUE, t0 + 0.5, t0 + 0.6, 0.06);
  });
}

// ---------- models ----------
const G = {
  body: new THREE.CylinderGeometry(0.14, 0.23, 0.62, 20), bodyHull: new THREE.CylinderGeometry(0.168, 0.258, 0.676, 20),
  head: new THREE.SphereGeometry(0.17, 20, 14), headHull: new THREE.SphereGeometry(0.198, 20, 14),
};
function person(m = M.white) {
  const b = new THREE.Mesh(G.body, m); b.position.y = 0.31; b.add(new THREE.Mesh(G.bodyHull, hull));
  const h = new THREE.Mesh(G.head, m); h.position.y = 0.8; h.add(new THREE.Mesh(G.headHull, hull));
  return group(b, h);
}
function crowd(n, cols, gap, t0, t1) {
  const g = new THREE.Group(), rows = Math.ceil(n / cols);
  for (let i = 0; i < n; i++) {
    const p = person();
    p.position.set((i % cols - (cols - 1) / 2) * gap, 0, (Math.floor(i / cols) - (rows - 1) / 2) * gap);
    const a = lerp(t0, t1 - 0.06, i / n);
    g.add(grow(p, a, a + 0.06));
  }
  return g;
}
function committee() { // leadership: three people on a podium
  const g = group(box(1.9, 0.24, 0.8));
  for (const x of [-0.6, 0, 0.6]) { const p = person(); p.position.set(x, 0.24, 0); g.add(p); }
  return g;
}
function building() { // a customer: an office with floors, windows and a door
  const g = group(box(1.5, 2.2, 1.2), box(1.64, 0.1, 1.34, M.white, 2.2), at(box(0.3, 0.5, 0.03, M.ink), 0, 0.61));
  const pane = new THREE.BoxGeometry(0.22, 0.24, 0.03);
  for (let floor = 0; floor < 4; floor++) for (let c = -1; c <= 1; c++) {
    const y = 0.62 + floor * 0.4;
    if (floor || c) { const front = new THREE.Mesh(pane, M.blue); front.position.set(c * 0.42, y, 0.61); g.add(front); } // the door takes the middle of the ground floor
    const side = new THREE.Mesh(pane, M.blue); side.position.set(0.76, y, c * 0.34); side.rotation.y = Math.PI / 2; g.add(side);
  }
  return g;
}
const factory = () => group(
  box(1.9, 0.9, 1.3), at(box(0.9, 0.5, 1.3, M.white, 0.9), -0.5, 0),
  at(cyl(0.13, 0.17, 1.3, M.white, 0.9), 0.5, -0.32), at(cyl(0.13, 0.17, 1.0, M.white, 0.9), 0.5, 0.28),
);
const packs = () => group( // product categories: three different packs
  at(box(0.5, 1.1, 0.34), -0.66, 0.05), at(box(0.66, 0.72, 0.42, M.blue), 0.02, 0.12), at(cyl(0.3, 0.3, 0.34), 0.78, -0.02),
);
const bars = () => group( // go-to-market: revenue going up
  box(2.0, 0.08, 0.9), at(box(0.44, 0.6, 0.44, M.green, 0.08), -0.6, 0), at(box(0.44, 1.1, 0.44, M.green, 0.08), 0, 0), at(box(0.44, 1.65, 0.44, M.green, 0.08), 0.6, 0),
);
function globe() {
  const spin = group(ball(0.78, M.white, 0));
  const ring = (radius, y, rx, ry) => {
    const pts = [];
    for (let i = 0; i < 64; i++) pts.push(new THREE.Vector3(Math.cos(i / 64 * Math.PI * 2) * radius, 0, Math.sin(i / 64 * Math.PI * 2) * radius));
    const l = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(pts), crease);
    l.position.y = 0.78 + y; l.rotation.order = 'YXZ'; l.rotation.set(rx, ry, 0);
    return l;
  };
  for (const lat of [-0.45, 0, 0.45]) spin.add(ring(Math.sqrt(0.79 * 0.79 - lat * lat), lat, 0, 0));
  for (const a of [0, Math.PI / 3, (2 * Math.PI) / 3]) spin.add(ring(0.79, 0, Math.PI / 2, a));
  spin.position.y = 0.7;
  ticks.push((ts, time) => { spin.rotation.y = time * 0.25; });
  return group(cyl(0.4, 0.46, 0.1), cyl(0.07, 0.07, 0.7, M.white, 0.1), spin);
}
function magnifier() { // competitive intelligence
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.74, 0.09, 14, 56), M.ink);
  const glass = new THREE.Mesh(new THREE.CircleGeometry(0.68, 56), flat(0xd9e8fb, { side: THREE.DoubleSide }));
  const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.95, 16), M.ink);
  handle.position.set(0.92, -0.92, 0); handle.rotation.z = Math.PI / 4;
  const g = group(rim, glass, handle);
  g.rotation.y = Math.PI / 4; g.scale.setScalar(1.25);
  ticks.push((ts, time) => { g.position.y = 2.4 + Math.sin(time * 0.7) * 0.08; });
  return g;
}
function funnel() {
  const mouth = new THREE.Mesh(new THREE.CircleGeometry(0.84, 36), flat(0xc5cbd3));
  mouth.rotation.x = -Math.PI / 2; mouth.position.y = 1.605;
  return group(cyl(0.22, 0.22, 0.75), cyl(0.9, 0.22, 0.85, M.white, 0.75), mouth);
}
function rocket() {
  const ship = group(cyl(0.3, 0.3, 1.9, M.white, 0.45), cyl(0.001, 0.3, 0.75, M.ink, 2.35), cyl(0.2, 0.26, 0.2, M.ink, 0.25));
  for (const a of [0.5, 0.5 + (2 * Math.PI) / 3, 0.5 + (4 * Math.PI) / 3]) {
    const fin = box(0.42, 0.55, 0.05, M.ink, 0.45);
    fin.position.x = Math.cos(a) * 0.5; fin.position.z = -Math.sin(a) * 0.5; fin.rotation.y = a;
    ship.add(fin);
  }
  ticks.push((ts, time) => { ship.position.y = 0.25 + Math.sin(time * 0.7) * 0.12; });
  return group(box(1.5, 0.1, 1.5), ship);
}
function satellite() {
  const sat = group(
    box(0.7, 0.7, 0.7), box(2.3, 0.04, 0.04, M.ink, 0.33),
    at(box(1.2, 0.05, 0.62, M.blue, 0.325), -1.2, 0), at(box(1.2, 0.05, 0.62, M.blue, 0.325), 1.2, 0),
    cyl(0.32, 0.06, 0.2, M.white, 0.7),
  );
  ticks.push((ts, time) => { sat.position.y = 1.25 + Math.sin(time * 0.6 + 2) * 0.1; sat.rotation.y = 0.5 + Math.sin(time * 0.3) * 0.2; });
  return group(cyl(0.03, 0.03, 1.2, M.ink, 0, 0), sat);
}
function turntable() { // the music-tech startup
  const arm = box(0.06, 0.06, 0.95, M.ink, 0.42);
  at(arm, 0.62, 0.05).rotation.y = 0.35;
  return group(
    box(1.9, 0.32, 1.5), at(cyl(0.58, 0.58, 0.07, M.ink, 0.32), -0.25, 0), at(cyl(0.17, 0.17, 0.03, M.white, 0.39, 0), -0.25, 0),
    arm, at(cyl(0.1, 0.1, 0.16, M.white, 0.32), 0.78, -0.42),
  );
}
function palantirMark(R, depth) {
  const ring = new THREE.Shape(); ring.absarc(0, 0, R, 0, Math.PI * 2, false);
  const hole = new THREE.Path(); hole.absarc(0, 0, R * 0.69, 0, Math.PI * 2, true); ring.holes.push(hole);
  const chev = new THREE.Shape();
  [[-0.908, -0.89], [0, -1.257], [0.908, -0.89], [1.051, -1.171], [0, -1.61], [-1.051, -1.171]]
    .forEach(([x, y], i) => (i ? chev.lineTo(x * R, y * R) : chev.moveTo(x * R, y * R)));
  const geo = new THREE.ExtrudeGeometry([ring, chev], { depth, bevelEnabled: false, curveSegments: 48 });
  geo.translate(0, 1.61 * R, -depth / 2);
  const mesh = new THREE.Mesh(geo, [M.ink, M.inkSide]);
  mesh.add(new THREE.LineSegments(new THREE.EdgesGeometry(geo, 25), new THREE.LineBasicMaterial({ color: 0x738091 })));
  return mesh;
}

// The workflow layer: tool cards that rise from a hub and stand above it, facing the viewer, with work passing between them.
function toolCard(name) {
  const logo = LOGOS[name], cv = document.createElement('canvas');
  cv.width = cv.height = 512;
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
  const paint = (img) => {
    const c = cv.getContext('2d'), s = 250, x = (512 - s) / 2, y = 62;
    c.fillStyle = '#fff'; c.fillRect(0, 0, 512, 512);
    if (img) c.drawImage(img, x, y, s, s);
    else if (logo.paths) {
      c.save(); c.translate(x, y); c.scale(s / logo.box, s / logo.box);
      for (const [d, fill] of logo.paths) { c.fillStyle = fill; c.fill(new Path2D(d)); }
      c.restore();
    }
    c.fillStyle = '#111418'; c.textAlign = 'center';
    c.font = '500 64px "Helvetica Neue", Helvetica, Arial, sans-serif';
    c.fillText(name, 256, 422);
    tex.needsUpdate = true;
  };
  paint();
  if (logo.src) { const img = new Image(); img.onload = () => paint(img); img.src = logo.src; }
  const face = new THREE.Mesh(new THREE.PlaneGeometry(CARD - 0.2, CARD - 0.2), new THREE.MeshBasicMaterial({ map: tex }));
  face.position.z = 0.065;
  const g = group(edged(new THREE.BoxGeometry(CARD, CARD, 0.12), M.white, creaseLogic), face);
  g.rotation.y = Math.PI / 4;
  return g;
}
const CARD = 2.8;
function tools([hx, hz], t0, names) {
  const GAP = 3.7, HEIGHT = 8, n = names.length, done = t0 + 0.12 * (n - 1) + 0.25, side = (CARD / 2) * Math.SQRT1_2;
  const home = names.map((_, i) => { const k = (i - (n - 1) / 2) * GAP * Math.SQRT1_2; return new THREE.Vector3(hx + k, HEIGHT, hz - k); }); // a row across the screen
  names.forEach((name, i) => {
    const card = toolCard(name);
    const geo = new THREE.BufferGeometry().setFromPoints([home[i], new THREE.Vector3(hx, 1.2, hz)]);
    const drop = new THREE.Line(geo, creaseLogic);
    drop.frustumCulled = false;
    scene.add(card, drop);
    ticks.push((ts) => {
      const k = out(win(ts, t0 + i * 0.12, t0 + i * 0.12 + 0.25));
      card.visible = drop.visible = k > 0.001;
      if (!card.visible) return;
      card.position.set(lerp(hx, home[i].x, k), lerp(2.6, HEIGHT, k), lerp(hz, home[i].z, k));
      card.scale.setScalar(k);
      geo.attributes.position.setXYZ(0, card.position.x, card.position.y - (CARD / 2) * k, card.position.z);
      geo.attributes.position.needsUpdate = true;
    });
  });
  const dotGeo = new THREE.BoxGeometry(0.2, 0.2, 0.2);
  for (let i = 0; i < n - 1; i++) {
    const a = home[i].clone().add(new THREE.Vector3(side, 0, -side)), b = home[i + 1].clone().add(new THREE.Vector3(-side, 0, side));
    const wire = new THREE.Line(new THREE.BufferGeometry().setFromPoints([a, b]), creaseLogic);
    const dots = [0, 1].map(() => new THREE.Mesh(dotGeo, M.indigo));
    scene.add(wire, ...dots);
    ticks.push((ts, time) => {
      const on = win(ts, done, done + 0.1);
      wire.visible = on > 0.001;
      dots.forEach((d, j) => {
        const s = (time * 0.45 + j / 2 + i * 0.3) % 1, k = on * Math.sin(Math.PI * s);
        d.visible = k > 0.001;
        d.position.lerpVectors(a, b, smooth(s)); d.scale.setScalar(Math.max(k, 0.001));
      });
    });
  }
}

// ---------- the board ----------
for (const [top, h] of [[0, 1], [-1.9, 0.7], [-3.5, 0.7]]) scene.add(box(44, h, 44, M.white, top - h, creaseSoft));
{
  const pts = [];
  for (let i = -20; i <= 20; i += 2) pts.push(i, 0.004, -22, i, 0.004, 22, -22, 0.004, i, 22, 0.004, i);
  const geo = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  scene.add(new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: 0xdce0e5 })));
}

// Palantir: where the board points. Present from the first frame.
const P = [-13, -13], R = 1.5, MARK_Y = 1.3;
const mark = palantirMark(R, 0.55);
mark.position.set(P[0], MARK_Y, P[1]);
scene.add(mark, at(cyl(2.7, 2.7, 0.3, M.white, 0, 0.012), ...P), at(cyl(0.02, 0.02, MARK_Y - 0.3, M.ink, 0.3, 0), ...P));
pill('Palantir', 'obj', P, 0.24, { r: 2.7 });

// Tomas, the centre object.
const me = person(M.ink); me.scale.setScalar(2);
me.remove(me.children[1]); // his photo is the head
const photo = new THREE.TextureLoader().load('me.jpg');
photo.colorSpace = THREE.SRGBColorSpace;
const face = group(new THREE.Mesh(new THREE.CircleGeometry(0.8, 48), flat(INK)), new THREE.Mesh(new THREE.CircleGeometry(0.73, 48), new THREE.MeshBasicMaterial({ map: photo })));
face.children[1].position.z = 0.01;
face.position.y = 2.08;
ticks.push(() => face.quaternion.copy(camera.quaternion));
node([0, 0], 1.9, 0.16, 0.36, [me, face], 'Tomas Whiteley');

// The link that does not exist yet: dashed until the last step.
{
  const n = 22, dashGeo = new THREE.PlaneGeometry(0.42, 0.1).rotateX(-Math.PI / 2), m = flat(GREY), ds = [];
  for (let i = 0; i < n; i++) {
    const k = lerp(0.14, 0.82, i / (n - 1));
    const d = new THREE.Mesh(dashGeo, m);
    d.position.set(P[0] * k, 0.008, P[1] * k); d.rotation.y = -Math.PI / 4; // below the solid link that later covers them
    scene.add(d); ds.push(d);
  }
  ticks.push((ts) => ds.forEach((d, i) => { const k = out(win(ts, 0.22 + i * 0.008, 0.28 + i * 0.008)); d.visible = k > 0.001; d.scale.x = Math.max(k, 0.001); }));
}
ribbon([0, 0], P, INK, 5.3, 5.75, 0.16);
pill('Deployment Strategist', 'link', [P[0] / 2, P[1] / 2], 5.7);

// Philip Morris International: the ontology, then the stack that runs on it.
const PMI = [-10.5, 7.5];
cluster('pmi', PMI, 6, 0.4, 'Competitive intelligence', [magnifier()], [
  { label: 'Category', build: () => [packs()] },
  { label: 'Competitor', build: () => [factory()] },
  { label: 'Market', build: () => [globe()] },
]);
tools(PMI, 1.45, ['Snowflake', 'n8n', 'LangSmith']);

// Revolut Global Hire.
const REV = [10.5, -7.5];
cluster('rev', REV, 6.5, 2.4, 'Go-to-market', [bars()], [
  { label: 'Lead', build: () => [funnel()] },
  { label: 'Sales', build: (a, b) => [crowd(12, 4, 0.56, a, b)] },
  { label: 'Customer', build: () => [building()] },
  { label: 'Customer success', build: (a, b) => [crowd(4, 2, 0.6, a, b)] },
  { label: 'Leadership', build: () => [committee()] },
]);
tools(REV, 3.5, ['Clay', 'Salesforce']);

// Earlier: three in parallel, each linked straight to Tomas.
[[[3.5, 12.5], rocket, 'UCL Rocket'], [[9.5, 9.5], satellite, 'Almatech'], [[12.5, 3.5], turntable, 'UCSB NVC']].forEach(([pos, model, label]) => {
  ribbon([0, 0], pos, BLUE, 4.48, 4.74);
  node(pos, 1.9, 4.68, 4.9, [model()], label);
});

// ---------- camera ----------
const ISO = Math.atan(Math.SQRT1_2);
const KEYS = [ // t: step, p: look-at, w: world width to fit, hf: height it needs relative to w, g: cluster in focus, m: portrait overrides
  { t: 0,    p: [P[0], MARK_Y + 1.305 * R, P[1]], w: 5.4, hf: 1, el: 0, az: 0 },
  { t: 0.42, p: [-4, 0, -4],        w: 42,   hf: 0.62, el: ISO,  az: 0,     m: { p: [-6.5, 1.5, -6.5], w: 14, hf: 1.15 } },
  { t: 1,    p: [-10.6, 0, 7.9],    w: 18,   hf: 0.75, el: ISO,  az: 0,     g: 'pmi' },
  { t: 2,    p: [-10.5, 3.2, 7.5],  w: 19,   hf: 0.9,  el: 0.5,  az: 0.2,   g: 'pmi' },
  { t: 3,    p: [10.2, 0, -7.6],    w: 20.5, hf: 0.72, el: ISO,  az: -0.08, g: 'rev' },
  { t: 4,    p: [10.5, 3.2, -7.5],  w: 21,   hf: 0.9,  el: 0.5,  az: -0.26, g: 'rev' },
  { t: 5,    p: [5.8, 0, 5.8],      w: 19,   hf: 0.72, el: ISO,  az: 0 },
  { t: 6,    p: [-1.5, 0, -1.5],    w: 46,   hf: 0.62, el: 0.56, az: 0,     m: { p: [-6.5, 1.5, -6.5], w: 15, hf: 1.15 } },
];
const KEYS_M = KEYS.map((k) => ({ ...k, ...k.m }));
const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 600);
const cam = { p: new THREE.Vector3(), w: 1, hf: 1, el: 0, az: 0, g: undefined };
const va = new THREE.Vector3(), vb = new THREE.Vector3(), v = new THREE.Vector3();
function camAt(t, keys) {
  let i = 0;
  while (i < keys.length - 2 && t >= keys[i + 1].t) i++;
  const a = keys[i], b = keys[i + 1];
  const u = smooth(win((t - a.t) / (b.t - a.t), 0.1, 0.9)); // holds a composed frame around every step
  cam.p.lerpVectors(va.fromArray(a.p), vb.fromArray(b.p), u);
  cam.w = a.w * Math.pow(b.w / a.w, u);
  cam.hf = lerp(a.hf, b.hf, u); cam.el = lerp(a.el, b.el, u); cam.az = lerp(a.az, b.az, u);
  cam.g = u < 0.5 ? a.g : b.g;
}

// ---------- frame ----------
const free = { x: 0, y: 0, w: 1, h: 1, set: false }; // the part of the viewport the text leaves to the scene
let W = 0, H = 0, ts = 0, active = -1, last = 0, time = 0, intro = calm ? 1 : 0;

function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000 || 0);
  last = now;
  if (!calm) time += dt;
  intro = Math.min(1, intro + dt / 1.5);

  if (canvas.clientWidth !== W || canvas.clientHeight !== H) {
    W = canvas.clientWidth; H = canvas.clientHeight;
    renderer.setSize(W, H, false);
    for (const l of labels) l.w = l.el.offsetWidth;
  }

  const stepH = steps[1].offsetTop - steps[0].offsetTop;
  const t = Math.min(slots.length - 1, Math.max(0, scrollY / stepH));
  ts = calm ? t : ts + (t - ts) * (1 - Math.exp(-dt * 7));

  const idx = Math.round(t);
  if (idx !== active) {
    active = idx;
    const { s, part } = slots[idx];
    steps.forEach((x) => x.classList.toggle('active', x === s));
    s.classList.toggle('more', part > 0);
    navLinks.forEach((a) => a.classList.toggle('on', a.hash === '#' + s.dataset.nav));
  }

  const mobile = W <= 900; // same breakpoint as the stacked layout in the CSS
  const pr = slots[active].s.querySelector('.panel').getBoundingClientRect();
  const target = mobile
    ? { x: 0, y: 56, w: W, h: Math.max(160, H - pr.height - 56) }
    : { x: pr.right + 32, y: 56, w: W - pr.right - 56, h: H - 80 };
  const ease = free.set ? 1 - Math.exp(-dt * 5) : 1;
  for (const k of ['x', 'y', 'w', 'h']) free[k] += (target[k] - free[k]) * ease;
  free.set = true;

  camAt(ts, mobile ? KEYS_M : KEYS);
  const ppu = Math.min(free.w / cam.w, free.h / (cam.w * cam.hf));
  const halfW = W / ppu / 2, halfH = H / ppu / 2;
  const cx = ((free.x + free.w / 2) / W) * 2 - 1, cy = 1 - ((free.y + free.h / 2) / H) * 2;
  camera.left = -halfW - cx * halfW; camera.right = halfW - cx * halfW;
  camera.top = halfH - cy * halfH; camera.bottom = -halfH - cy * halfH;
  const az = Math.PI / 4 + cam.az, el = cam.el;
  camera.position.set(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)).multiplyScalar(200).add(cam.p);
  camera.lookAt(cam.p);
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();

  // The mark turns in on load, then sways a little while it is the only thing on screen.
  const hero = 1 - win(ts, 0, 0.4);
  mark.rotation.y = Math.PI / 4 - (1 - out(intro)) * 1.3 + Math.sin(time * 0.6) * 0.16 * hero;

  for (const g of grows) {
    const k = out(win(ts, g.t0, g.t1));
    g.o.visible = k > 0.001;
    if (g.o.visible) g.o.scale.setScalar(k);
  }
  for (const r of ribbons) {
    const len = smooth(win(ts, r.t0, r.t1)) * r.len;
    r.mesh.visible = len > 0.001;
    if (!r.mesh.visible) continue;
    r.mesh.position.x = r.ax + r.dx * len / 2; r.mesh.position.z = r.az + r.dz * len / 2;
    r.mesh.scale.set(len, 1, r.width);
  }
  for (const tick of ticks) tick(ts, time);

  renderer.render(scene, camera);

  const drop = Math.sin(el) * ppu;
  const lo = mobile ? 6 : free.x - 12, hi = W - 6, floor = mobile ? free.y + free.h - 14 : H; // where a pill may sit
  for (const l of labels) {
    v.copy(l.pos).project(camera);
    const x = (v.x * 0.5 + 0.5) * W - l.w / 2, y = (-v.y * 0.5 + 0.5) * H + l.r * drop;
    // A pill that would be cut by the text, the bar or a screen edge is hidden, never clipped. CSS fades it.
    const on = ts >= l.t0 && (!l.g || l.g === cam.g) && x > lo && x + l.w < hi && y > 78 && y < floor ? 1 : 0;
    if (on !== l.shown) { l.el.style.opacity = on; l.shown = on; }
    l.el.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) translateY(-50%)`;
  }

  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
