import * as THREE from 'three';
import { HALF, WALLS, collide, canSee, waveSize } from './logic.js';

const $ = id => document.getElementById(id);
const COLORS = [0x3fd0ff, 0xffc93f, 0x7dff6a, 0xd58bff];
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
document.body.prepend(renderer.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x17233f);
scene.fog = new THREE.Fog(0x17233f, 35, 120);
const camera = new THREE.PerspectiveCamera(80, 1, 0.05, 160);
camera.rotation.order = 'YXZ';
scene.add(camera, new THREE.HemisphereLight(0xbfd4ff, 0x33261c, 1.4));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const sun = new THREE.DirectionalLight(0xfff0d8, 2.2);
sun.position.set(25, 45, 18); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -.0005;
Object.assign(sun.shadow.camera, { left: -60, right: 60, top: 60, bottom: -60, far: 120 });
scene.add(sun);
const resize = () => { renderer.setSize(innerWidth, innerHeight); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); };
addEventListener('resize', resize); resize();

function box(w, h, d, color, x = 0, y = 0, z = 0, parent = scene) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshLambertMaterial({ color }));
  m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; parent.add(m); return m;
}
function round(r1, r2, len, color, x, y, z, parent) {
  const m = box(1, 1, 1, color, x, y, z, parent);
  m.geometry.dispose(); m.geometry = new THREE.CylinderGeometry(r1, r2, len, 14); return m;
}
const solids = [box(HALF * 2, 1, HALF * 2, 0x4a5263, 0, -0.5, 0)];
scene.add(new THREE.GridHelper(HALF * 2, 40, 0x7f8ba6, 0x626c82));
for (const [x, z, w, d] of WALLS) solids.push(box(w, 3, d, 0xb0643c, x, 1.5, z));
for (const s of [-1, 1]) solids.push(box(HALF * 2, 4, 1, 0x2d3447, 0, 2, s * (HALF + .5)), box(1, 4, HALF * 2, 0x2d3447, s * (HALF + .5), 2, 0));
const gun = new THREE.Group(); camera.add(gun);
const METAL = 0x2b2f38, DARK = 0x15171c, WOOD = 0x8a5a34, SKIN = 0xd9a77c;
// receiver, handguard, stock, grip, magazine
box(.09, .11, .34, METAL, 0, 0, 0, gun); box(.085, .085, .24, WOOD, 0, -.005, -.29, gun);
box(.07, .1, .18, WOOD, 0, -.035, .25, gun); box(.075, .14, .03, DARK, 0, -.045, .35, gun);
box(.05, .14, .07, DARK, 0, -.11, .11, gun).rotation.x = .3;
box(.055, .19, .09, METAL, 0, -.14, -.07, gun).rotation.x = -.25;
round(.022, .022, .3, METAL, 0, .015, -.55, gun).rotation.x = Math.PI / 2;
round(.033, .033, .07, DARK, 0, .015, -.72, gun).rotation.x = Math.PI / 2;
// iron sights: their tips sit at y = .13, the screen centre when aiming
for (const x of [-.025, .025]) box(.014, .07, .02, DARK, x, .095, .13, gun);
box(.012, .1, .014, DARK, 0, .08, -.66, gun); box(.006, .012, .016, 0xff5040, 0, .124, -.66, gun);
// hands
box(.07, .07, .11, SKIN, 0, -.1, .13, gun); box(.11, .05, .09, SKIN, 0, -.065, -.3, gun);
box(.09, .09, .4, 0x3d5240, .08, -.16, .32, gun).rotation.set(.2, .3, 0);
gun.traverse(m => m.castShadow = m.receiveShadow = false);
const flash = box(.11, .11, .06, 0xffe28a, 0, .015, -.79, gun); flash.material.emissive.set(0xffc040); flash.visible = false;

let ac;
function sound(freq, dur, type = 'square', vol = .08) {
  if (!ac) return;
  const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime;
  o.type = type; o.frequency.setValueAtTime(freq, t); o.frequency.exponentialRampToValueAtTime(40, t + dur);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.001, t + dur);
  o.connect(g).connect(ac.destination); o.start(t); o.stop(t + dur);
}

// State. The host owns enemies, health, waves and score.
let me = 'h', isHost = true, running = false, peer, hostConn;
let players = {}, enemies = [], wave = 0, score = 0, over = false, nextId = 1, pause = 3;
const conns = new Map();
const newPlayer = (name, slot) => ({ name, slot, x: -6 + slot * 4, z: HALF - 6, y: 0, yaw: 0, hp: 100, rev: 0 });
const num = (v, lim) => Number.isFinite(v) ? Math.max(-lim, Math.min(lim, v)) : 0;
const cleanName = n => String(n || 'Player').slice(0, 14);

function restart() {
  enemies = []; wave = 0; score = 0; over = false; pause = 3;
  for (const p of Object.values(players)) Object.assign(p, newPlayer(p.name, p.slot));
  respawn(); conns.forEach(c => c.send({ t: 'reset' }));
}
function respawn() {
  const p = players[me]; camera.position.set(p ? p.x : 0, 1.6, HALF - 6); jumpY = vy = 0; eye = 1.6; camera.rotation.set(0, 0, 0); ammo = 24; reloading = 0;
}
function spawn() {
  wave++;
  for (let i = 0; i < waveSize(wave, Object.keys(players).length); i++) {
    const type = i % 3 === 2 ? 1 : 0;
    enemies.push({ id: nextId++, type, x: (Math.random() - .5) * (HALF * 2 - 4), z: 4 - HALF + Math.random() * 8, hp: type ? 60 : 80 + wave * 5, cd: 2 });
  }
}
function damage(id, head, from) {
  const e = enemies.find(e => e.id === id), p = players[from];
  if (!e || !p || p.hp <= 0) return;
  e.hp -= head ? 80 : 34;
  const d = Math.hypot(e.x - p.x, e.z - p.z) || 1;
  e.x += (e.x - p.x) / d * .6; e.z += (e.z - p.z) / d * .6; collide(e, .6);
  if (e.hp <= 0) { enemies.splice(enemies.indexOf(e), 1); score += head ? 150 : 100; }
}
function simulate(dt) {
  const all = Object.values(players), alive = all.filter(p => p.hp > 0);
  if (over) return;
  if (!alive.length) { over = true; return; }
  if (!enemies.length && (pause -= dt) <= 0) { spawn(); pause = 4; alive.forEach(p => p.hp = Math.min(100, p.hp + 25)); }
  for (const e of enemies) {
    const p = alive.reduce((a, b) => Math.hypot(a.x - e.x, a.z - e.z) < Math.hypot(b.x - e.x, b.z - e.z) ? a : b);
    const d = Math.hypot(p.x - e.x, p.z - e.z) || 1, sees = canSee(e, p);
    e.cd -= dt;
    if (!(e.type && sees && d < 16) && d > 1.2) {
      // slide sideways when the straight path is blocked
      const side = sees ? 0 : (e.id % 2 ? 1 : -1), speed = (e.type ? 3 : 4.2 + Math.min(wave * .15, 2)) * dt / d;
      e.x += ((p.x - e.x) - side * (p.z - e.z)) * speed * (side ? .7 : 1);
      e.z += ((p.z - e.z) + side * (p.x - e.x)) * speed * (side ? .7 : 1);
      collide(e, .6);
    }
    if (e.cd <= 0 && sees && (e.type ? d < 25 : d < 1.6)) {
      e.cd = e.type ? 1.8 : .9;
      const hit = !e.type || Math.random() < .6;
      if (hit) p.hp = Math.max(0, p.hp - (e.type ? 9 : 14));
      if (e.type) { const shot = [e.x, e.z, p.x + (hit ? 0 : 1.5), p.z]; tracer(shot); conns.forEach(c => c.send({ t: 'shot', shot })); }
    }
  }
  for (const p of all) {
    if (p.hp > 0) continue;
    const helped = alive.some(a => Math.hypot(a.x - p.x, a.z - p.z) < 2.5);
    p.rev = helped ? p.rev + dt : 0;
    if (p.rev >= 3) { p.hp = 50; p.rev = 0; }
  }
}

const meshes = new Map(), mates = new Map();
// every part is a direct child of the group, which is how shoot() finds the owner
function figure(color, skin = SKIN, horns = false, armed = true) {
  const g = new THREE.Group();
  const legs = [-.2, .2].map(x => {
    const leg = box(.26, .7, .3, 0x262b36, x, .45, 0, g);
    box(.3, .16, .42, DARK, 0, -.37, .06, leg); return leg;
  });
  box(.72, .72, .4, color, 0, 1.16, 0, g); box(.6, .42, .1, METAL, 0, 1.24, .22, g); box(.74, .1, .42, DARK, 0, .84, 0, g);
  for (const x of [-.48, .48]) {
    round(.16, .16, .24, METAL, x, 1.45, 0, g);
    const arm = round(.1, .08, .66, color, x, armed ? 1.2 : 1.32, armed ? .12 : .28, g);
    arm.rotation.x = armed ? -.5 : -1.35;
    box(.16, .16, .16, skin, 0, -.38, 0, arm);
  }
  const head = [round(.23, .2, .42, skin, 0, 1.76, 0, g), box(.3, .07, .08, DARK, 0, 1.68, .18, g)];
  for (const x of [-.09, .09]) {
    const eye = box(.08, .06, .04, 0xffee55, x, 1.8, .22, g); eye.material.emissive.set(0xaa8800); head.push(eye);
  }
  if (horns) for (const x of [-.15, .15]) { const h = round(0, .07, .25, 0xeee6d0, x, 2.06, 0, g); h.rotation.z = -x * 2; head.push(h); }
  else head.push(round(.26, .26, .14, METAL, 0, 1.98, 0, g));
  head.forEach(m => m.userData.head = true);
  if (armed) { box(.12, .14, .7, DARK, .2, 1.05, .5, g); box(.08, .2, .1, METAL, .2, .92, .45, g); }
  g.userData.legs = legs;
  scene.add(g); return g;
}
function walk(g, x, z) {
  const moved = Math.hypot(x - g.position.x, z - g.position.z);
  g.userData.step = (g.userData.step || 0) + Math.min(moved, .3) * 4;
  g.userData.legs.forEach((leg, i) => leg.rotation.x = moved > .002 ? Math.sin(g.userData.step + i * Math.PI) * .6 : 0);
}
function sync(map, items, make, place) {
  for (const [k, v] of items) { if (!map.has(k)) map.set(k, make(v)); place(map.get(k), v); }
  const keys = new Set(items.map(i => i[0]));
  for (const [k, m] of map) if (!keys.has(k)) { scene.remove(m); m.traverse(o => { o.geometry?.dispose(); o.material?.dispose(); }); map.delete(k); }
}
function tracer([x1, z1, x2, z2]) {
  const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(x1, 1.5, z1), new THREE.Vector3(x2, 1.4, z2)]), new THREE.LineBasicMaterial({ color: 0xff5050 }));
  scene.add(l); setTimeout(() => { scene.remove(l); l.geometry.dispose(); l.material.dispose(); }, 90); sound(300, .15, 'sawtooth', .04);
}

const keys = {};
let ammo = 24, reloading = 0, cooldown = 0, firing = false, recoil = 0;
let aiming = false, aim = 0, jumpY = 0, vy = 0, eye = 1.6;
const ray = new THREE.Raycaster();
function reload() { if (!reloading && ammo < 24) { reloading = 1.3; sound(180, .2, 'triangle'); } }
function shoot() {
  if (cooldown > 0 || reloading || !players[me] || players[me].hp <= 0 || over) return;
  if (!ammo) return reload();
  ammo--; cooldown = .16; recoil = 1; sound(520, .12);
  camera.rotation.x = Math.min(1.5, camera.rotation.x + .012);
  scene.updateMatrixWorld();
  ray.setFromCamera({ x: 0, y: 0 }, camera);
  const hit = ray.intersectObjects([...solids, ...meshes.values()], true)[0];
  if (!hit) return;
  const found = [...meshes].find(([, g]) => g === hit.object.parent);
  if (!found) return;
  const msg = { t: 'hit', id: found[0], head: !!hit.object.userData.head };
  isHost ? damage(msg.id, msg.head, me) : hostConn.send(msg);
  $('cross').className = 'hit'; setTimeout(() => $('cross').className = '', 100); sound(msg.head ? 1400 : 900, .07, 'triangle');
}

addEventListener('keydown', e => { keys[e.code] = true; if (e.code === 'KeyR') reload(); if (e.code === 'Space') { e.preventDefault(); if (!jumpY && document.pointerLockElement) vy = 6.5; } if (e.code === 'Enter' && over && isHost) restart(); });
addEventListener('keyup', e => keys[e.code] = false);
addEventListener('mousedown', () => { 
  if (!document.pointerLockElement) return;
  if (e.button === 0) firing = true;
  if (e.button === 2) aiming = true;
});
addEventListener('contextmenu', e => e.preventDefault());
addEventListener('mouseup', e => { if (e.button === 0) firing = false; if (e.button === 2) aiming = false; });
addEventListener('mousemove', e => {
  if (!document.pointerLockElement) return;
  const sens = .0022 * camera.fov / 80;
  camera.rotation.y -= e.movementX * sens;
  camera.rotation.x = Math.max(-1.5, Math.min(1.5, camera.rotation.x - e.movementY * sens));
});
document.addEventListener('pointerlockchange', () => { $('menu').hidden = !!document.pointerLockElement; firing = aiming = false; for (const k in keys) keys[k] = false; });
renderer.domElement.onclick = () => running && renderer.domElement.requestPointerLock();

function begin() {
  running = true; ac ||= new AudioContext();
  $('setup').hidden = true; $('resume').hidden = false;
}
const myName = () => cleanName($('name').value);
const status = t => $('status').textContent = t;
function hostGame(online) {
  isHost = true; me = 'h'; players = { h: newPlayer(myName(), 0) }; begin(); restart();
  if (!online) return renderer.domElement.requestPointerLock();
  const code = Math.random().toString(36).slice(2, 7).toUpperCase();
  status('Creating room…');
  peer = new Peer('fpsarena-' + code);
  peer.on('open', () => status('Room code: ' + code + '. Send it to friends, then press Play.'));
  peer.on('error', e => status('Connection problem (' + e.type + '). Reload the page and try again.'));
  peer.on('connection', c => c.on('open', () => {
    const used = Object.values(players).map(p => p.slot), slot = [1, 2, 3].find(s => !used.includes(s));
    if (!slot) return c.close();
    conns.set(c.peer, c);
    players[c.peer] = newPlayer(cleanName(c.metadata?.name), slot);
    c.on('data', m => {
      const p = players[c.peer];
      if (!p || !m) return;
      if (m.t === 'move' && p.hp > 0) Object.assign(p, collide({ x: num(m.x, HALF), z: num(m.z, HALF) }), { y: Math.max(0, num(m.y, 3)), yaw: num(m.yaw, 1e6) });
      if (m.t === 'hit') damage(m.id, m.head === true, c.peer);
    });
    c.on('close', () => { conns.delete(c.peer); delete players[c.peer]; });
  }));
}
function joinGame() {
  const code = $('code').value.trim().toUpperCase();
  if (!code) return status('Type the room code first.');
  status('Joining…');
  peer?.destroy();
  peer = new Peer();
  peer.on('error', e => status('Could not join (' + e.type + '). Check the code and try again.'));
  peer.on('open', () => {
    hostConn = peer.connect('fpsarena-' + code, { metadata: { name: myName() } });
    let first = true;
    hostConn.on('data', m => {
      if (m.t === 'state') {
        ({ players, enemies, wave, score, over } = m); me = peer.id;
        if (first && players[me]) { first = false; isHost = false; begin(); respawn(); status('Joined. Press Play.'); }
      }
      if (m.t === 'reset') setTimeout(respawn, 100);
      if (m.t === 'shot') tracer(m.shot);
    });
    hostConn.on('close', () => { status('The host left, or the room is full. Reload to play again.'); running = false; document.exitPointerLock(); $('resume').hidden = true; });
  });
}
$('solo').onclick = () => hostGame(false);
$('host').onclick = () => hostGame(true);
$('join').onclick = joinGame;
$('resume').onclick = () => renderer.domElement.requestPointerLock();

let last = performance.now(), sendIn = 0, lastHp = 100;
renderer.setAnimationLoop(now => {
  const dt = Math.min((now - last) / 1000, .05); last = now;
  const p = players[me], locked = !!document.pointerLockElement;
  if (running && p) {
    cooldown -= dt;
    if (reloading && (reloading -= dt) <= 0) { reloading = 0; ammo = 24; }
    if (p.hp > 0 && locked && !over) {
      const f = !!keys.KeyW - !!keys.KeyS, s = !!keys.KeyD - !!keys.KeyA, y = camera.rotation.y;
      const v = (aiming ? 3.5 : keys.ShiftLeft ? 9 : 6) * dt / (Math.hypot(f, s) || 1);
      camera.position.x += (-Math.sin(y) * f + Math.cos(y) * s) * v;
      camera.position.z += (-Math.cos(y) * f - Math.sin(y) * s) * v;
      collide(camera.position);
      if (firing) shoot();
    }
    if (isHost) Object.assign(p, { x: camera.position.x, z: camera.position.z, y: jumpY, yaw: camera.rotation.y });
    // solo pauses in the menu; online games keep going
    if (isHost && (locked || conns.size)) simulate(dt);
    if ((sendIn -= dt) <= 0) {
      sendIn = .05;
      if (isHost) conns.forEach(c => c.send({ t: 'state', players, enemies, wave, score, over }));
      else hostConn.send({ t: 'move', x: camera.position.x, z: camera.position.z, y: jumpY, yaw: camera.rotation.y });
    }
    if (locked || !isHost || conns.size) { vy -= 18 * dt; jumpY = Math.max(0, jumpY + vy * dt); if (!jumpY) vy = 0; }
    eye += ((p.hp > 0 ? 1.6 : .5) - eye) * .15;
    camera.position.y = eye + jumpY;
    if (p.hp < lastHp) { $('hurt').style.opacity = .6; sound(120, .25, 'sawtooth', .12); }
    lastHp = p.hp;
    let best = 0;
    try { best = +localStorage.getItem('best') || 0; if (score > best) localStorage.setItem('best', best = score); } catch {}
    $('hp').textContent = Math.ceil(p.hp); $('ammo').textContent = reloading ? 'Reloading' : ammo + ' / 24';
    $('info').textContent = `Wave ${wave}   Score ${score}   Best ${Math.max(best, score)}`;
    $('team').textContent = Object.values(players).map(q => `${q.name}: ${q.hp > 0 ? Math.ceil(q.hp) : 'down'}`).join('\n');
    $('msg').textContent = over ? (isHost ? 'Game over. Press Enter to restart.' : 'Game over. Waiting for the host.') : p.hp <= 0 ? 'You are down. A teammate can stand next to you to revive you.' : '';
  }
  sync(meshes, enemies.map(e => [e.id, e]), e => figure(e.type ? 0x8b3fd1 : 0xd9363e, 0x8fb06a, !e.type, !!e.type), (g, e) => {
    g.rotation.y = p ? Math.atan2(p.x - e.x, p.z - e.z) : 0; walk(g, e.x, e.z); g.position.set(e.x, 0, e.z);
  });
  sync(mates, Object.entries(players).filter(([k]) => k !== me), q => figure(COLORS[q.slot]), (g, q) => {
    walk(g, q.x, q.z); g.position.set(q.x, q.y, q.z); g.rotation.y = q.yaw + Math.PI; g.scale.y = q.hp > 0 ? 1 : .3;
  });
  recoil = Math.max(0, recoil - dt * 8); aim += ((aiming && !reloading ? 1 : 0) - aim) * Math.min(1, dt * 14);
  gun.position.set(.25 * (1 - aim), -.22 + .09 * aim, -.55 + .05 * aim + recoil * .08);
  gun.rotation.x = recoil * .12 * (1 - aim * .8);
  camera.fov = 80 - 35 * aim; camera.updateProjectionMatrix();
  $('cross').style.opacity = aim > .5 && !$('cross').className ? 0 : 1;
  flash.visible = recoil > .6; $('hurt').style.opacity *= .92;
  renderer.render(scene, camera);
});
