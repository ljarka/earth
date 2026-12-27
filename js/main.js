import { Globe, DISTANCE } from './globe.js';
import { drawSky } from './sky.js';
import { axisAngle, lookAt, multiply, normalize, slerp } from './math.js';

const PHOTO = lookAt(-1.727, -17.468, 214.311); // recovered from coastlines and city lights
const VIEWS = [
  ['Jak na zdjęciu', PHOTO],
  ['Europa', lookAt(50, 15)],
  ['Afryka', lookAt(4, 18)],
  ['Azja', lookAt(32, 95)],
  ['Ameryka Północna', lookAt(42, -98)],
  ['Ameryka Południowa', lookAt(-16, -60)],
  ['Australia', lookAt(-25, 134)],
  ['Arktyka', lookAt(84, 0)],
  ['Antarktyda', lookAt(-84, 0)],
];
const MAX_ZOOM = 4;
const SPIN = 0.07; // radians per second
const DRIFT_FRAME = 30; // ms between frames when only the clouds move, to spare the battery

const $ = (id) => document.getElementById(id);
const canvas = $('globe');
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const clamp = (v, low, high) => Math.min(high, Math.max(low, v));

let turn = PHOTO;
let zoom = 1;
let velocity = [0, 0]; // radians per second around the screen's x and y axes
let flight = null;     // animated move to another view
let spinning = false;
let cloudy = true;
let stars = [];
let globe;

/* ---------- layout ---------- */

function disc(z = zoom) {
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  const room = height - 76; // the bar at the bottom
  return { x: width / 2, y: room / 2, radius: Math.min(width * 0.455, room * 0.43) * z };
}
const paintSky = () => drawSky($('sky'), stars, disc(1));

/* ---------- drawing: only when something changes, sharper when still ---------- */

const sharpest = () => Math.min(devicePixelRatio || 1, 3);
let quality = Math.min(sharpest(), 2);
let frame = 0;
let last = 0;
let slow = 0;
let drifting = false; // only the clouds moved in the last frame

/** Something the person did needs a frame now, not at the clouds' slower pace. */
function wake() {
  drifting = false;
  redraw();
}

function redraw() {
  if (!frame) frame = requestAnimationFrame(tick);
}

function tick(now) {
  frame = 0;
  const gap = last ? now - last : 16;
  if (drifting && gap < DRIFT_FRAME) { redraw(); return; }
  const step = Math.min(gap, 50) / 1000;
  const moving = advance(step, now);
  const drift = driftClouds(step);

  if (moving && last && !drifting) {
    // Lower the resolution a little if this phone can't keep up.
    slow = gap > 21 ? slow + 1 : Math.max(0, slow - 0.5);
    if (slow > 8) { quality = Math.max(1, quality * 0.85); slow = 0; }
  }
  globe.draw(turn, disc(), moving || drift ? Math.min(quality, sharpest()) : sharpest());
  drifting = drift && !moving;
  last = moving || drift ? now : 0;
  if (moving || drift) redraw();
}

/** Moves the clouds and fades them in or out; true while there is something to animate. */
function driftClouds(step) {
  if (!globe.layers) return false;
  const target = cloudy ? 1 : 0;
  const change = calm.matches ? 1 : step * 1.8;
  globe.cover += clamp(target - globe.cover, -change, change);
  if (globe.cover > 0 && !calm.matches) globe.time += step;
  return globe.cover !== target || (cloudy && !calm.matches);
}

function advance(step, now) {
  let moving = pointers.size > 0;
  if (globe.layers && globe.ready < 1) {
    globe.ready = calm.matches ? 1 : Math.min(1, globe.ready + step * 1.6);
    moving = true;
  }
  if (flight) {
    flight.start ??= now;
    const t = clamp((now - flight.start) / flight.time, 0, 1);
    const eased = t * t * (3 - 2 * t);
    turn = slerp(flight.from, flight.to, eased);
    zoom = flight.zoomFrom * (flight.zoomTo / flight.zoomFrom) ** eased;
    if (t === 1) flight = null;
    return true;
  }
  if (!pointers.size) {
    const speed = Math.hypot(...velocity);
    if (speed > 0.004) {
      rotate(velocity[0] * step, velocity[1] * step);
      const drag = Math.exp(-step * 2.4);
      velocity = velocity.map((v) => v * drag);
      moving = true;
    } else velocity = [0, 0];
    if (spinning) {
      turn = normalize(multiply(turn, axisAngle(0, 0, 1, SPIN * step)));
      moving = true;
    }
  }
  return moving;
}

function rotate(aroundX, aroundY) {
  const angle = Math.hypot(aroundX, aroundY);
  if (angle) turn = normalize(multiply(axisAngle(aroundX, aroundY, 0, angle), turn));
}

function fly(to, zoomTo = 1) {
  velocity = [0, 0];
  flight = { from: turn, to, zoomFrom: zoom, zoomTo, time: calm.matches ? 1 : 1100 };
  wake();
}

/* ---------- touch and mouse ---------- */

const pointers = new Map();
let moved = 0;
let lastMove = 0;
let lastTap = 0;

/** Radians per CSS pixel, so the ground under the finger follows it. */
const grip = () => (DISTANCE - 1) / (disc().radius * Math.sqrt(DISTANCE ** 2 - 1));

canvas.addEventListener('pointerdown', (e) => {
  canvas.setPointerCapture(e.pointerId);
  if (!pointers.size) moved = 0;
  pointers.set(e.pointerId, [e.clientX, e.clientY]);
  velocity = [0, 0];
  flight = null;
  lastMove = e.timeStamp;
  wake();
});

canvas.addEventListener('pointermove', (e) => {
  const before = pointers.get(e.pointerId);
  if (!before) return;
  const now = [e.clientX, e.clientY];
  const dx = now[0] - before[0];
  const dy = now[1] - before[1];
  moved += Math.hypot(dx, dy);
  if (moved > 6) mark(null);

  if (pointers.size === 1) {
    const k = grip();
    rotate(dy * k, dx * k);
    const dt = Math.max(e.timeStamp - lastMove, 4) / 1000;
    const blend = 1 - Math.exp(-dt / 0.04);
    velocity = [velocity[0] + ((dy * k) / dt - velocity[0]) * blend, velocity[1] + ((dx * k) / dt - velocity[1]) * blend];
  } else if (pointers.size === 2) {
    const other = [...pointers].find(([id]) => id !== e.pointerId)[1];
    const from = [before[0] - other[0], before[1] - other[1]];
    const to = [now[0] - other[0], now[1] - other[1]];
    zoom = clamp((zoom * Math.hypot(...to)) / Math.max(Math.hypot(...from), 1), 0.7, MAX_ZOOM);
    let twist = Math.atan2(to[1], to[0]) - Math.atan2(from[1], from[0]);
    twist = Math.atan2(Math.sin(twist), Math.cos(twist));
    turn = normalize(multiply(axisAngle(0, 0, 1, -twist), turn));
    rotate((dy * grip()) / 2, (dx * grip()) / 2);
  }
  pointers.set(e.pointerId, now);
  lastMove = e.timeStamp;
  wake();
});

function release(e) {
  if (!pointers.delete(e.pointerId)) return;
  if (pointers.size || e.timeStamp - lastMove > 90 || calm.matches) velocity = [0, 0];
  if (!pointers.size && moved < 8 && e.type === 'pointerup') {
    if (e.timeStamp - lastTap < 320) {
      lastTap = 0;
      fly(turn, zoom > 1.6 ? 1 : 2.6);
    } else lastTap = e.timeStamp;
  }
  wake();
}
canvas.addEventListener('pointerup', release);
canvas.addEventListener('pointercancel', release);

canvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  flight = null;
  zoom = clamp(zoom * Math.exp(-e.deltaY * 0.0015), 0.7, MAX_ZOOM);
  wake();
}, { passive: false });

canvas.addEventListener('keydown', (e) => {
  const turns = { ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [-1, 0], ArrowDown: [1, 0] }[e.key];
  if (turns) {
    velocity = turns.map((v) => (v * 0.9) / zoom);
    mark(null);
  } else if (e.key === '+' || e.key === '=') zoom = Math.min(MAX_ZOOM, zoom * 1.2);
  else if (e.key === '-') zoom = Math.max(0.7, zoom / 1.2);
  else return;
  flight = null;
  e.preventDefault();
  wake();
});

/* ---------- buttons ---------- */

function mark(chosen) {
  for (const button of $('views').children) button.setAttribute('aria-current', String(button === chosen));
}

function setSpin(on) {
  spinning = on;
  $('spin').setAttribute('aria-pressed', String(on));
  if (on) mark(null);
  wake();
}

for (const [name, target] of VIEWS) {
  const button = document.createElement('button');
  button.textContent = name;
  button.addEventListener('click', () => {
    setSpin(false);
    mark(button);
    button.scrollIntoView({ inline: 'center', block: 'nearest', behavior: calm.matches ? 'auto' : 'smooth' });
    fly(target);
  });
  $('views').append(button);
}
mark($('views').firstChild);
$('spin').addEventListener('click', () => setSpin(!spinning));

$('clouds').addEventListener('click', () => {
  cloudy = !cloudy;
  $('clouds').setAttribute('aria-pressed', String(cloudy));
  wake();
});

function toggleAbout(open) {
  $('about').hidden = !open;
  $('about-open').hidden = open;
  $('about-open').setAttribute('aria-expanded', String(open));
  $(open ? 'about-close' : 'about-open').focus();
}
$('about-open').addEventListener('click', () => toggleAbout(true));
$('about-close').addEventListener('click', () => toggleAbout(false));
$('about').addEventListener('keydown', (e) => { if (e.key === 'Escape') toggleAbout(false); });

/* ---------- start ---------- */

async function start() {
  paintSky();
  fetch('textures/stars.json').then((r) => r.json()).then((list) => { stars = list; paintSky(); }).catch(() => {});
  try {
    globe = new Globe(canvas, () => { $('status').textContent = ''; wake(); });
  } catch (error) {
    console.error(error);
    $('status').textContent = 'Ta przeglądarka nie obsługuje grafiki 3D (WebGL 2). Otwórz stronę w aktualnym Chrome.';
    return;
  }
  globe.busy = () => pointers.size > 0 || flight !== null || Math.hypot(...velocity) > 0.004;
  new ResizeObserver(() => { paintSky(); wake(); }).observe(canvas);
  try {
    await globe.load();
  } catch (error) {
    console.error(error);
    if (!globe.layers) $('status').textContent = 'Nie udało się wczytać Ziemi. Sprawdź połączenie i odśwież stronę.';
  }
}
start();
