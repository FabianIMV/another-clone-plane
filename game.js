// ============================================================================
// Sling Glider 3D — juego casero de lanzar un planeador con resortera.
// Hecho desde cero con Three.js. Todos los gráficos son low-poly generados
// por código; no se usa ningún asset de terceros.
//
// ⚙️ AJUSTA A TU GUSTO: todo lo importante vive en CONFIG, aquí abajo.
//    Además hay un panel de trucos en el botón ⚙️ dentro del juego.
// ============================================================================

import * as THREE from './vendor/three.module.min.js';

// ----------------------------------------------------------------------------
// CONFIG — parámetros del juego (edítalos libremente)
// ----------------------------------------------------------------------------
const CONFIG = {
  // Física
  gravity: 22,               // m/s² hacia abajo
  launchAngleDeg: 24,        // ángulo de salida de la resortera
  baseLaunchSpeed: 32,       // m/s en nivel 1 de resortera
  launchSpeedPerLevel: 4.5,  // m/s extra por nivel de resortera
  drag: 0.045,               // fricción con el aire (por segundo)
  glideBase: 0.50,           // 0..1: cuánta gravedad anula el planeo (nivel 1 de avión)
  glidePerLevel: 0.028,      // planeo extra por nivel de avión
  glideMax: 0.94,
  boostAccel: 24,            // empuje hacia adelante del cohete (m/s²)
  boostLift: 34,             // empuje hacia arriba del cohete (m/s²)
  fuelBase: 1.7,             // segundos de cohete en nivel 1 de avión
  fuelPerLevel: 0.3,         // segundos extra por nivel de avión

  // Economía
  moneyPerMeter: 2,          // $ base por metro volado
  coinValue: 60,             // $ base por moneda recogida en el aire
  incomeMultPerLevel: 0.75,  // multiplicador: 1 + nivel*esto
  costs:  { slingshot: 100, plane: 150, income: 200 },
  costGrowth: 1.30,          // cada mejora cuesta 30% más

  // Progresión de niveles
  goalBase: 300,             // metros para pasar el nivel 1
  goalGrowth: 1.35,          // la meta crece 35% por nivel
  levelsPerPlane: 3,         // cada cuántos niveles evoluciona el avión

  // Mundo
  corridorHalfWidth: 26,     // ancho del pasillo libre entre ruinas
  coinEvery: 70,             // cada cuántos metros aparece un arco de monedas
  chunkEvery: 55,            // cada cuántos metros se generan ruinas nuevas
};

// Ajustes en vivo del panel de trucos (multiplicadores sobre CONFIG)
const LIVE = { timeScale: 1, gravityOverride: null, boostMult: 1, fuelMult: 1, moneyCheat: 1 };

// ----------------------------------------------------------------------------
// Estado y guardado
// ----------------------------------------------------------------------------
const SAVE_KEY = 'slingglider_save_v1';

const state = {
  money: 0,
  level: 1,
  up: { slingshot: 1, plane: 1, income: 1 },
  phase: 'ready',            // ready | flying | landed
  dist: 0,
  coinsThisRun: 0,
  fuel: 0,
  boosting: false,
  vel: new THREE.Vector3(),
};

function save() {
  localStorage.setItem(SAVE_KEY, JSON.stringify({
    money: state.money, level: state.level, up: state.up,
  }));
}
function load() {
  try {
    const d = JSON.parse(localStorage.getItem(SAVE_KEY));
    if (d) { state.money = d.money || 0; state.level = d.level || 1; Object.assign(state.up, d.up); }
  } catch { /* partida nueva */ }
}
load();

// Derivados de las mejoras (tier() = tipo de avión actual, definido más abajo)
const launchSpeed = () => (CONFIG.baseLaunchSpeed + (state.up.slingshot - 1) * CONFIG.launchSpeedPerLevel) * tier().speedMult;
const glideFactor = () => Math.min(CONFIG.glideMax, CONFIG.glideBase + (state.up.plane - 1) * CONFIG.glidePerLevel + tier().glideBonus);
const maxFuel     = () => (CONFIG.fuelBase + (state.up.plane - 1) * CONFIG.fuelPerLevel) * tier().fuelMult * LIVE.fuelMult;
const incomeMult  = () => 1 + (state.up.income - 1) * CONFIG.incomeMultPerLevel;
const upgradeCost = (k) => Math.round(CONFIG.costs[k] * Math.pow(CONFIG.costGrowth, state.up[k] - 1));
const levelGoal   = () => Math.round(CONFIG.goalBase * Math.pow(CONFIG.goalGrowth, state.level - 1));
const gravity     = () => LIVE.gravityOverride ?? CONFIG.gravity;

// ----------------------------------------------------------------------------
// Escena Three.js
// ----------------------------------------------------------------------------
const canvas = document.getElementById('game-canvas');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x7ee3e8);
scene.fog = new THREE.Fog(0xbfeef0, 120, 520);

const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 1200);

function resize() {
  renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize); resize();

// Luces
scene.add(new THREE.HemisphereLight(0xeaf6ff, 0xd9b98a, 0.9));
const sun = new THREE.DirectionalLight(0xfff2d8, 1.4);
sun.position.set(-60, 120, -40);
sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024);
sun.shadow.camera.left = -120; sun.shadow.camera.right = 120;
sun.shadow.camera.top = 120; sun.shadow.camera.bottom = -120;
sun.shadow.camera.far = 400;
scene.add(sun); scene.add(sun.target);

// Materiales compartidos
const MAT = {
  sand:   new THREE.MeshLambertMaterial({ color: 0xf2dfae }),
  sand2:  new THREE.MeshLambertMaterial({ color: 0xecd193 }),
  ruin:   new THREE.MeshLambertMaterial({ color: 0xd8bd94 }),
  ruinDark: new THREE.MeshLambertMaterial({ color: 0xc4a87e }),
  redcol: new THREE.MeshLambertMaterial({ color: 0xc96b5a }),
  white:  new THREE.MeshLambertMaterial({ color: 0xf5f5f5 }),
  dark:   new THREE.MeshLambertMaterial({ color: 0x2e3440 }),
  red:    new THREE.MeshLambertMaterial({ color: 0xd94f3d }),
  gold:   new THREE.MeshLambertMaterial({ color: 0xffc93c, emissive: 0x996b00 }),
  green:  new THREE.MeshLambertMaterial({ color: 0x39d353 }),
  teal:   new THREE.MeshLambertMaterial({ color: 0x9fd8cb }),
  grey:   new THREE.MeshLambertMaterial({ color: 0x91a7bd }),
  yellow: new THREE.MeshLambertMaterial({ color: 0xffd54f }),
};

// --- Temas de escenario: cambian con cada nivel (ciclo de 4) ---
const THEMES = [
  { name: 'Desierto', sky: 0x7ee3e8, fog: 0xbfeef0, sand: 0xf2dfae, sand2: 0xecd193, ruin: 0xd8bd94, ruinDark: 0xc4a87e, pyramid: 0x9fd8cb },
  { name: 'Oasis',    sky: 0x86e0ff, fog: 0xcdf3e1, sand: 0xbfe08a, sand2: 0xa7d276, ruin: 0xa3bd8e, ruinDark: 0x87a276, pyramid: 0xf0d9a0 },
  { name: 'Nieve',    sky: 0xbfe6ff, fog: 0xe8f4ff, sand: 0xf4f8ff, sand2: 0xe2ecf7, ruin: 0xcdd8e6, ruinDark: 0xb4c2d4, pyramid: 0x8fb7d9 },
  { name: 'Volcán',   sky: 0xffb27d, fog: 0xffd0a8, sand: 0x9a7a66, sand2: 0x8a6a58, ruin: 0x7e665c, ruinDark: 0x6a564e, pyramid: 0xd96b4a },
];

function applyTheme() {
  const t = THEMES[(state.level - 1) % THEMES.length];
  scene.background.set(t.sky);
  scene.fog.color.set(t.fog);
  MAT.sand.color.set(t.sand);
  MAT.sand2.color.set(t.sand2);
  MAT.ruin.color.set(t.ruin);
  MAT.ruinDark.color.set(t.ruinDark);
  MAT.teal.color.set(t.pyramid);
}

// Suelo infinito (se recicla siguiendo al avión)
const ground = new THREE.Mesh(new THREE.PlaneGeometry(1400, 1400), MAT.sand);
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
scene.add(ground);

// Dunas decorativas
const dunes = new THREE.Group(); scene.add(dunes);
for (let i = 0; i < 24; i++) {
  const d = new THREE.Mesh(new THREE.SphereGeometry(14 + Math.random() * 26, 10, 8), MAT.sand2);
  d.scale.y = 0.16; d.position.set((Math.random() - 0.5) * 700, -1, Math.random() * 900 - 100);
  dunes.add(d);
}

// --- Aviones: el modelo evoluciona cada CONFIG.levelsPerPlane niveles ---
const flameMat = new THREE.MeshBasicMaterial({ color: 0xffa726 });
function addFlame(g, z, size = 1) {
  const flame = new THREE.Mesh(new THREE.ConeGeometry(0.3 * size, 1.6 * size, 8), flameMat);
  flame.rotation.x = Math.PI / 2; flame.position.z = z; flame.visible = false;
  flame.name = 'flame'; g.add(flame);
}

function buildGlider() { // planeador blanco de alas largas
  const g = new THREE.Group();
  const fus = new THREE.Mesh(new THREE.CapsuleGeometry(0.42, 4.6, 6, 10), MAT.white);
  fus.rotation.x = Math.PI / 2; fus.castShadow = true; g.add(fus);
  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.42, 10, 8), MAT.dark);
  nose.position.z = 2.6; nose.scale.z = 1.5; g.add(nose);
  const wing = new THREE.Mesh(new THREE.BoxGeometry(13, 0.14, 1.5), MAT.dark);
  wing.position.set(0, 0.28, 0.4); wing.castShadow = true; g.add(wing);
  const wingTop = new THREE.Mesh(new THREE.BoxGeometry(13.2, 0.05, 1.2), MAT.white);
  wingTop.position.set(0, 0.38, 0.4); g.add(wingTop);
  const tail = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.12, 0.9), MAT.dark);
  tail.position.set(0, 0.2, -2.6); g.add(tail);
  const fin = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.1, 0.9), MAT.red);
  fin.position.set(0, 0.7, -2.7); g.add(fin);
  addFlame(g, -3.4);
  return g;
}

function buildProp() { // avioneta roja de hélice
  const g = new THREE.Group();
  const fus = new THREE.Mesh(new THREE.CapsuleGeometry(0.62, 3.4, 6, 10), MAT.red);
  fus.rotation.x = Math.PI / 2; fus.castShadow = true; g.add(fus);
  const cowl = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.64, 0.6, 10), MAT.dark);
  cowl.rotation.x = Math.PI / 2; cowl.position.z = 2.3; g.add(cowl);
  const prop = new THREE.Group(); prop.name = 'prop'; prop.position.z = 2.7;
  for (let i = 0; i < 2; i++) {
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.2, 2.8, 0.1), MAT.dark);
    blade.rotation.z = i * Math.PI / 2; prop.add(blade);
  }
  g.add(prop);
  const wing = new THREE.Mesh(new THREE.BoxGeometry(9.4, 0.24, 2), MAT.white);
  wing.position.set(0, 0.4, 0.5); wing.castShadow = true; g.add(wing);
  for (const s of [-1, 1]) {
    const tip = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.26, 2), MAT.red);
    tip.position.set(s * 4, 0.4, 0.5); g.add(tip);
  }
  const tail = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.18, 1), MAT.white);
  tail.position.set(0, 0.25, -2.2); g.add(tail);
  const fin = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.3, 1), MAT.red);
  fin.position.set(0, 0.8, -2.3); g.add(fin);
  addFlame(g, -3.1);
  return g;
}

function buildJet() { // jet gris de alas en flecha
  const g = new THREE.Group();
  const fus = new THREE.Mesh(new THREE.CapsuleGeometry(0.52, 4.8, 6, 10), MAT.grey);
  fus.rotation.x = Math.PI / 2; fus.castShadow = true; g.add(fus);
  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.5, 1.6, 10), MAT.dark);
  nose.rotation.x = Math.PI / 2; nose.position.z = 3.4; g.add(nose);
  const canopy = new THREE.Mesh(new THREE.SphereGeometry(0.42, 10, 8), MAT.dark);
  canopy.position.set(0, 0.45, 1.2); canopy.scale.set(0.8, 0.6, 1.6); g.add(canopy);
  for (const s of [-1, 1]) {
    const wing = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.16, 2.4), MAT.grey);
    wing.position.set(s * 2.6, 0.1, -0.4);
    wing.rotation.y = s * 0.55; wing.castShadow = true; g.add(wing);
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.4, 1.1), MAT.red);
    fin.position.set(s * 0.7, 0.8, -2.6); fin.rotation.z = -s * 0.35; g.add(fin);
    const engine = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.36, 1.6, 8), MAT.dark);
    engine.rotation.x = Math.PI / 2; engine.position.set(s * 1.1, -0.25, -1.8); g.add(engine);
  }
  addFlame(g, -3.6, 1.4);
  return g;
}

function buildRocket() { // cohete blanco y rojo
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.85, 4.6, 12), MAT.white);
  body.rotation.x = Math.PI / 2; body.castShadow = true; g.add(body);
  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.76, 1.8, 12), MAT.red);
  nose.rotation.x = Math.PI / 2; nose.position.z = 3.2; g.add(nose);
  const porthole = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.1, 10), MAT.dark);
  porthole.rotation.z = Math.PI / 2; porthole.rotation.y = Math.PI / 2;
  porthole.position.set(0, 0.72, 1.1); g.add(porthole);
  for (const s of [-1, 1]) {
    const wing = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.14, 1.6), MAT.yellow);
    wing.position.set(s * 1.6, 0, 0.2); g.add(wing);
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.2, 1.8), MAT.red);
    fin.position.set(s * 0.8, 0, -2); fin.rotation.z = s * 1.1; g.add(fin);
  }
  const finUp = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.6, 1.8), MAT.red);
  finUp.position.set(0, 1, -2); g.add(finUp);
  addFlame(g, -3.6, 2);
  return g;
}

// Cada tipo de avión mejora velocidad de salida, planeo y combustible.
const PLANE_TIERS = [
  { name: 'PLANEADOR', emoji: '✈️', speedMult: 1.00, glideBonus: 0.00, fuelMult: 1.0, build: buildGlider },
  { name: 'AVIONETA',  emoji: '🛩️', speedMult: 1.20, glideBonus: 0.05, fuelMult: 1.5, build: buildProp },
  { name: 'JET',       emoji: '⚡',  speedMult: 1.45, glideBonus: 0.10, fuelMult: 2.1, build: buildJet },
  { name: 'COHETE',    emoji: '🚀', speedMult: 1.80, glideBonus: 0.14, fuelMult: 3.0, build: buildRocket },
];
const tierIndex = () => Math.min(Math.floor((state.level - 1) / CONFIG.levelsPerPlane), PLANE_TIERS.length - 1);
const tier = () => PLANE_TIERS[tierIndex()];

let plane = buildGlider(); scene.add(plane);
let currentTierIdx = 0;
function syncPlaneTier() {
  if (tierIndex() === currentTierIdx) return;
  currentTierIdx = tierIndex();
  scene.remove(plane);
  plane = tier().build();
  scene.add(plane);
}

// --- Resortera: dos postes rojos + gomas verdes ---
const slingshot = new THREE.Group(); scene.add(slingshot);
const poleGeo = new THREE.CylinderGeometry(0.5, 0.6, 10, 8);
const poleL = new THREE.Mesh(poleGeo, MAT.redcol); poleL.position.set(-14, 5, 0); poleL.castShadow = true;
const poleR = poleL.clone(); poleR.position.x = 14;
slingshot.add(poleL, poleR);
const bandMat = new THREE.LineBasicMaterial({ color: 0x2ee83c, linewidth: 3 });
const bandGeoL = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]);
const bandGeoR = bandGeoL.clone();
const bandL = new THREE.Line(bandGeoL, bandMat), bandR = new THREE.Line(bandGeoR, bandMat);
scene.add(bandL, bandR);

function updateBands() {
  const show = state.phase === 'ready' || (state.phase === 'flying' && plane.position.z < 6);
  bandL.visible = bandR.visible = show;
  if (!show) return;
  const anchor = plane.position.clone().add(new THREE.Vector3(0, 0.1, 0.6));
  bandGeoL.setFromPoints([new THREE.Vector3(-14, 9.6, 0), anchor]);
  bandGeoR.setFromPoints([new THREE.Vector3(14, 9.6, 0), anchor]);
}

// --- Escenografía: ruinas del desierto generadas por chunks ---
const scenery = new THREE.Group(); scene.add(scenery);
const coins = [];  // {mesh, taken}
const coinGeo = new THREE.CylinderGeometry(1.1, 1.1, 0.3, 14);
let generatedUpTo = 0;
let goalMarker = null;

function addRuin(x, z) {
  const r = Math.random();
  let m;
  if (r < 0.35) {          // obelisco
    m = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 1.6, 14 + Math.random() * 14, 4), MAT.ruinDark);
  } else if (r < 0.7) {    // columna
    const h = 8 + Math.random() * 10;
    m = new THREE.Group();
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.6, h, 8), MAT.ruin);
    const cap = new THREE.Mesh(new THREE.BoxGeometry(4.2, 1, 4.2), MAT.ruinDark);
    cap.position.y = h / 2 + 0.5; shaft.castShadow = true;
    m.add(shaft, cap);
    m.userData.h = h;
  } else {                 // bloques caídos
    m = new THREE.Group();
    for (let i = 0; i < 3 + Math.random() * 3; i++) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(2 + Math.random() * 3, 1.5, 2 + Math.random() * 2), MAT.ruin);
      b.position.set((Math.random() - 0.5) * 6, 0.8 + i * 0.2, (Math.random() - 0.5) * 6);
      b.rotation.y = Math.random() * Math.PI;
      m.add(b);
    }
  }
  const h = m.userData.h || (m.geometry ? m.geometry.parameters.height : 0) || 0;
  m.position.set(x, h ? h / 2 : 0, z);
  m.traverse(o => { if (o.isMesh) o.castShadow = true; });
  scenery.add(m);
}

function addCoinArc(z) {
  const x = (Math.random() - 0.5) * CONFIG.corridorHalfWidth;
  const baseY = 8 + Math.random() * 22;
  for (let i = -2; i <= 2; i++) {
    const c = new THREE.Mesh(coinGeo, MAT.gold);
    c.rotation.z = Math.PI / 2;
    c.position.set(x + i * 3, baseY + Math.cos(i * 0.6) * 3, z + i * 1.2);
    scenery.add(c);
    coins.push({ mesh: c, taken: false });
  }
}

function generateWorldUpTo(z) {
  while (generatedUpTo < z) {
    generatedUpTo += CONFIG.chunkEvery;
    const side = Math.random() < 0.5 ? -1 : 1;
    const n = 1 + Math.floor(Math.random() * 3);
    for (let i = 0; i < n; i++) {
      const s = i === 0 ? side : (Math.random() < 0.5 ? -1 : 1);
      addRuin(s * (CONFIG.corridorHalfWidth + 6 + Math.random() * 40), generatedUpTo + Math.random() * 40);
    }
    if (generatedUpTo % CONFIG.coinEvery < CONFIG.chunkEvery) addCoinArc(generatedUpTo + 20);
  }
  placeGoalMarker();
}

function placeGoalMarker() {
  const gz = levelGoal();
  if (goalMarker && goalMarker.userData.z === gz) return;
  if (goalMarker) scene.remove(goalMarker);
  goalMarker = new THREE.Group();
  goalMarker.userData.z = gz;
  // Pirámide de meta con anillo dorado
  const pyr = new THREE.Mesh(new THREE.ConeGeometry(26, 30, 4), MAT.teal);
  pyr.position.set(0, 15, 60); goalMarker.add(pyr);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(9, 0.9, 10, 24), MAT.gold);
  ring.position.y = 14; goalMarker.add(ring);
  const postL = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 22, 6), MAT.redcol);
  postL.position.set(-9, 11, 0); goalMarker.add(postL);
  const postR = postL.clone(); postR.position.x = 9; goalMarker.add(postR);
  goalMarker.position.z = gz;
  scene.add(goalMarker);
}

function clearWorld() {
  for (const c of coins) scenery.remove(c.mesh);
  coins.length = 0;
  while (scenery.children.length) scenery.remove(scenery.children[0]);
  generatedUpTo = 0;
  generateWorldUpTo(300);
}

// ----------------------------------------------------------------------------
// UI
// ----------------------------------------------------------------------------
const $ = (id) => document.getElementById(id);
const ui = {
  money: $('money-text'), level: $('level-text'),
  centerMsg: $('center-msg'), flightDist: $('flight-dist'),
  shop: $('shop'), speedo: $('speedo'), speedText: $('speed-text'),
  progressWrap: $('progress-wrap'), progressFill: $('progress-fill'),
  progressPlane: $('progress-plane'), progressPct: $('progress-pct'),
  results: $('results'),
};

function fmtMoney(n) {
  if (n >= 1e9) return (n / 1e9).toFixed(n < 1e10 ? 2 : 1) + 'B';
  if (n >= 1e6) return (n / 1e6).toFixed(n < 1e7 ? 2 : 1) + 'M';
  if (n >= 1e3) return (n / 1e3).toFixed(n < 1e4 ? 1 : 0) + 'K';
  return Math.floor(n).toString();
}

function refreshShop() {
  ui.money.textContent = fmtMoney(state.money);
  ui.level.textContent = state.level;
  const t = tier();
  document.querySelector('#level-badge small').textContent = `${t.emoji} ${t.name} · meta ${levelGoal()}m`;
  document.querySelector('#card-plane .head span').textContent = t.name;
  document.querySelector('#card-plane .icon').textContent = t.emoji;
  for (const k of ['slingshot', 'plane', 'income']) {
    const cost = upgradeCost(k);
    $('lvl-' + k).textContent = state.up[k];
    $('cost-' + k).textContent = '$' + fmtMoney(cost);
    $('card-' + k).classList.toggle('disabled', state.money < cost);
    const pips = $('pips-' + k);
    if (!pips.children.length) for (let i = 0; i < 5; i++) pips.appendChild(document.createElement('span'));
    const on = state.up[k] % 5 === 0 ? 5 : state.up[k] % 5;
    [...pips.children].forEach((p, i) => p.classList.toggle('on', i < on));
  }
  $('mult-income').textContent = 'x' + incomeMult().toFixed(2).replace(/\.?0+$/, '');
}

function buyUpgrade(k) {
  const cost = upgradeCost(k);
  if (state.money < cost || state.phase !== 'ready') return;
  state.money -= cost;
  state.up[k]++;
  save(); refreshShop();
}
for (const k of ['slingshot', 'plane', 'income']) {
  $('card-' + k).addEventListener('pointerdown', (e) => { e.stopPropagation(); buyUpgrade(k); });
}

// Velocímetro
const spdCtx = $('speedo-canvas').getContext('2d');
function drawSpeedo(kmh) {
  const c = spdCtx, W = 260, R = 108;
  c.clearRect(0, 0, W, W);
  c.save(); c.translate(130, 130);
  c.beginPath(); c.arc(0, 0, R + 14, 0, Math.PI * 2);
  c.fillStyle = 'rgba(90,90,80,.55)'; c.fill();
  c.lineWidth = 8; c.strokeStyle = '#e8f6ff'; c.stroke();
  const maxK = 400;
  for (let v = 0; v <= maxK; v += 20) {
    const a = Math.PI * 0.75 + (v / maxK) * Math.PI * 1.5;
    c.beginPath();
    c.moveTo(Math.cos(a) * (R - 14), Math.sin(a) * (R - 14));
    c.lineTo(Math.cos(a) * R, Math.sin(a) * R);
    c.lineWidth = v % 100 === 0 ? 5 : 2;
    c.strokeStyle = '#ffe9b0'; c.stroke();
  }
  const a = Math.PI * 0.75 + Math.min(kmh / maxK, 1) * Math.PI * 1.5;
  c.beginPath(); c.moveTo(0, 0); c.lineTo(Math.cos(a) * (R - 24), Math.sin(a) * (R - 24));
  c.lineWidth = 6; c.lineCap = 'round'; c.strokeStyle = '#ffb300'; c.stroke();
  c.restore();
}

// ----------------------------------------------------------------------------
// Fases del juego
// ----------------------------------------------------------------------------
function setPhase(p) {
  state.phase = p;
  ui.shop.style.display = p === 'ready' ? 'flex' : 'none';
  ui.centerMsg.style.display = p === 'ready' ? 'block' : 'none';
  ui.flightDist.style.display = p === 'flying' ? 'block' : 'none';
  ui.speedo.style.display = p === 'flying' ? 'block' : 'none';
  ui.progressWrap.style.display = p === 'flying' ? 'block' : 'none';
  ui.results.style.display = p === 'landed' ? 'flex' : 'none';
}

function resetToReady() {
  syncPlaneTier();
  applyTheme();
  plane.position.set(0, 2.2, -6);
  plane.rotation.set(0, 0, 0);
  state.vel.set(0, 0, 0);
  state.dist = 0; state.coinsThisRun = 0;
  state.fuel = maxFuel(); state.boosting = false;
  clearWorld();
  setPhase('ready');
  refreshShop();
  camera.position.set(0, 6, -26);
  camera.lookAt(0, 5, 30);
}

let stretchT = -1; // animación de estiramiento antes del disparo
function launch() {
  if (state.phase !== 'ready' || stretchT >= 0) return;
  stretchT = 0;
}

function doRelease() {
  const ang = THREE.MathUtils.degToRad(CONFIG.launchAngleDeg);
  const v = launchSpeed();
  state.vel.set(0, Math.sin(ang) * v, Math.cos(ang) * v);
  state.fuel = maxFuel();
  setPhase('flying');
}

function endFlight() {
  const distMoney = Math.round(state.dist * CONFIG.moneyPerMeter * incomeMult() * LIVE.moneyCheat);
  const coinMoney = Math.round(state.coinsThisRun * CONFIG.coinValue * incomeMult() * LIVE.moneyCheat);
  state.money += distMoney + coinMoney;

  const oldTier = tierIndex();
  const leveledUp = state.dist >= levelGoal();
  if (leveledUp) state.level++;
  save();

  const newPlane = tierIndex() !== oldTier;
  $('results-title').textContent = newPlane
    ? `¡AVIÓN NUEVO: ${tier().name}! ${tier().emoji}`
    : leveledUp ? `¡NIVEL ${state.level}! 🎉` : '¡Buen vuelo! ✈️';
  $('res-dist').textContent = Math.round(state.dist) + ' m';
  $('res-coins').textContent = state.coinsThisRun;
  $('res-mult').textContent = 'x' + (incomeMult() * LIVE.moneyCheat).toFixed(2).replace(/\.?0+$/, '');
  $('res-total').textContent = '+$' + fmtMoney(distMoney + coinMoney);
  setPhase('landed');
  refreshShop();
}

$('btn-continue').addEventListener('pointerdown', (e) => { e.stopPropagation(); resetToReady(); });

// Controles: tocar = lanzar / mantener = boost
function pressStart(e) {
  if (e.target.closest('#cheats') || e.target.closest('#btn-cheats') || e.target.closest('#results')) return;
  if (state.phase === 'ready') launch();
  else if (state.phase === 'flying') state.boosting = true;
}
function pressEnd() { state.boosting = false; }
addEventListener('pointerdown', pressStart);
addEventListener('pointerup', pressEnd);
addEventListener('pointercancel', pressEnd);
addEventListener('keydown', (e) => { if (e.code === 'Space' && !e.repeat) pressStart(e); });
addEventListener('keyup', (e) => { if (e.code === 'Space') pressEnd(); });

// ----------------------------------------------------------------------------
// Panel de trucos
// ----------------------------------------------------------------------------
const cheats = $('cheats');
$('btn-cheats').addEventListener('pointerdown', (e) => { e.stopPropagation(); cheats.classList.toggle('open'); });
$('cheat-close').addEventListener('pointerdown', () => cheats.classList.remove('open'));
cheats.addEventListener('pointerdown', (e) => e.stopPropagation());

function bindSlider(id, out, fn, fmt) {
  $(id).addEventListener('input', (e) => {
    const v = parseFloat(e.target.value);
    fn(v);
    $(out).textContent = fmt(v);
  });
}
bindSlider('in-timescale', 'out-timescale', v => LIVE.timeScale = v, v => v.toFixed(2) + 'x');
bindSlider('in-gravity', 'out-gravity', v => LIVE.gravityOverride = v, v => v.toString());
bindSlider('in-boost', 'out-boost', v => LIVE.boostMult = v, v => v.toFixed(2) + 'x');
bindSlider('in-fuel', 'out-fuel', v => LIVE.fuelMult = v, v => v.toFixed(1) + 'x');
bindSlider('in-money', 'out-money', v => LIVE.moneyCheat = v, v => v + 'x');

$('cheat-money').addEventListener('pointerdown', () => { state.money += 1_000_000; save(); refreshShop(); });
$('cheat-level').addEventListener('pointerdown', () => {
  state.level++; save();
  if (state.phase === 'ready') resetToReady(); else refreshShop();
});
$('cheat-maxup').addEventListener('pointerdown', () => {
  state.up.slingshot += 10; state.up.plane += 10; state.up.income += 10;
  save(); refreshShop();
});
$('cheat-reset').addEventListener('pointerdown', () => {
  if (confirm('¿Borrar toda la partida guardada?')) {
    localStorage.removeItem(SAVE_KEY);
    location.reload();
  }
});

// ----------------------------------------------------------------------------
// Bucle principal
// ----------------------------------------------------------------------------
const camTarget = new THREE.Vector3();
let last = performance.now();

function tick(now) {
  requestAnimationFrame(tick);
  const rawDt = Math.min((now - last) / 1000, 0.05);
  last = now;
  const dt = rawDt * LIVE.timeScale;

  // Animación de estiramiento de la resortera
  if (stretchT >= 0) {
    stretchT += dt * 1.8;
    const pull = Math.sin(Math.min(stretchT, 1) * Math.PI / 2) * 14;
    plane.position.z = -6 - pull;
    plane.position.y = 2.2 + pull * 0.12;
    if (stretchT >= 1) { stretchT = -1; doRelease(); }
  }

  // Hélice de la avioneta
  const prop = plane.getObjectByName('prop');
  if (prop) prop.rotation.z += dt * (state.phase === 'flying' ? 45 : 5);

  if (state.phase === 'flying') {
    const v = state.vel;

    // Gravedad reducida por el planeo (mejor avión = planea más)
    const fwdSpeed = Math.max(v.z, 0);
    const glide = glideFactor() * Math.min(fwdSpeed / 25, 1);
    v.y -= gravity() * (1 - glide) * dt;

    // Boost de cohete (mantener presionado)
    const flame = plane.getObjectByName('flame');
    if (state.boosting && state.fuel > 0) {
      state.fuel -= dt;
      v.z += CONFIG.boostAccel * LIVE.boostMult * dt;
      v.y += CONFIG.boostLift * LIVE.boostMult * dt;
      flame.visible = true;
      flame.scale.setScalar(0.8 + Math.random() * 0.5);
    } else {
      flame.visible = false;
    }

    // Arrastre
    v.multiplyScalar(Math.max(1 - CONFIG.drag * dt, 0));

    plane.position.addScaledVector(v, dt);
    state.dist = Math.max(state.dist, plane.position.z);

    // Actitud del avión según la velocidad
    plane.rotation.x = THREE.MathUtils.clamp(-Math.atan2(v.y, Math.max(v.z, 4)), -0.7, 0.9);
    plane.rotation.z = Math.sin(now / 700) * 0.05;

    // Suelo: rebote o deslizamiento
    if (plane.position.y <= 0.6) {
      plane.position.y = 0.6;
      if (v.y < -6 && v.z > 10) {
        v.y = -v.y * 0.32; v.z *= 0.82; // rebote
      } else {
        v.y = 0; v.z *= Math.max(1 - 2.2 * dt, 0); // derrapa en la arena
        plane.rotation.x = 0;
        if (v.z < 1.5) { endFlight(); }
      }
    }

    // Monedas
    for (const c of coins) {
      if (c.taken) continue;
      c.mesh.rotation.y += dt * 3;
      if (c.mesh.position.distanceToSquared(plane.position) < 26) {
        c.taken = true; c.mesh.visible = false;
        state.coinsThisRun++;
      }
    }

    // Mundo infinito + suelo que sigue al avión
    generateWorldUpTo(plane.position.z + 400);
    ground.position.z = plane.position.z;
    dunes.position.z = Math.floor(plane.position.z / 900) * 900;
    sun.position.z = plane.position.z - 40;
    sun.target.position.z = plane.position.z;

    // HUD de vuelo
    const kmh = v.length() * 3.6;
    ui.flightDist.textContent = Math.round(state.dist) + 'M';
    ui.speedText.textContent = Math.round(kmh);
    drawSpeedo(kmh);
    const pct = Math.min(state.dist / levelGoal(), 1);
    ui.progressFill.style.height = (pct * 100) + '%';
    ui.progressPlane.style.bottom = (pct * 100) + '%';
    ui.progressPct.textContent = Math.round(pct * 100) + '%';

    // Cámara persecución
    camTarget.set(
      plane.position.x,
      Math.max(plane.position.y + 6, 5),
      plane.position.z - 22
    );
    camera.position.lerp(camTarget, 1 - Math.pow(0.001, rawDt));
    camera.lookAt(plane.position.x, plane.position.y + 2, plane.position.z + 18);
  } else if (state.phase === 'ready') {
    // Cámara detrás de la resortera con leve vaivén
    camera.position.set(Math.sin(now / 3000) * 1.5, 6, -26);
    camera.lookAt(0, 5, 30);
    plane.rotation.x = 0;
  }

  updateBands();
  renderer.render(scene, camera);
}

resetToReady();
requestAnimationFrame(tick);
