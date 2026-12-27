import { Globe, DISTANCE } from './globe.js';
import { drawSky } from './sky.js';
import { drawOverlay, pick } from './overlay.js';
import { cityNear, loadPlaces, regionAt, search } from './places.js';
import { moonPhase, phaseName, sunPoint } from './astro.js';
import { locate, parseElements } from './iss.js';
import * as clock from './clock.js';
import { cloudMap, issElements, OFFLINE } from './live.js';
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
const NEAR_SIDE = lookAt(0, 0);
const MAX_ZOOM = 4;
const SPIN = 0.07; // radians per second
const DRIFT_FRAME = 30; // ms between frames when only the clouds move, to spare the battery

const $ = (id) => document.getElementById(id);
const canvas = $('globe');
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const clamp = (v, low, high) => Math.min(high, Math.max(low, v));

let turn = PHOTO;
let moonTurn = NEAR_SIDE;
let toMoon = 0;         // 0: the Earth fills the screen, 1: the Moon does
let zoom = 1;
let velocity = [0, 0]; // radians per second around the screen's x and y axes
let flight = null;     // animated move to another view
let spinning = false;
let clouds = 'moving';  // off, moving or live
let light = 'photo';    // photo or real
let place = null;       // the marked place
let station = null;     // the ISS: { elements, path, now }
let stars = [];
let globe;

/* ---------- layout ---------- */

let lift = 0; // room given to an open panel, follows its height smoothly
const openPanelHeight = () => Math.max($('layers').offsetHeight, $('time').offsetHeight);

const between = (a, b, t) => a + (b - a) * t;

/** The disc that fills the screen, and the small one in the corner of the sky. */
function discs(z = zoom, panel = lift) {
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  const room = Math.max(height - 76 - panel, height * 0.45); // above the bar at the bottom and an open panel
  const fit = Math.min(width * 0.455, room * 0.43);
  return {
    main: { x: width / 2, y: room / 2, radius: fit * z },
    small: { x: width / 2 - Math.min(width * 0.34, fit * 1.3), y: Math.max(room / 2 - fit * 1.38, 96), radius: Math.max(fit * 0.09, 12) },
  };
}

function bodies() {
  const { main, small } = discs();
  const mix = (a, b, t) => ({ x: between(a.x, b.x, t), y: between(a.y, b.y, t), radius: a.radius * (b.radius / a.radius) ** t });
  return { earth: mix(main, small, toMoon), moon: mix(small, main, toMoon) };
}

const paintSky = () => drawSky($('sky'), stars, discs(1, 0).main, light === 'photo' && toMoon < 0.5);

const onSphere = (lat, lon) => {
  const rad = Math.PI / 180;
  return [Math.cos(lat * rad) * Math.cos(lon * rad), Math.cos(lat * rad) * Math.sin(lon * rad), Math.sin(lat * rad)];
};

function suns() {
  const { lat, lon } = sunPoint(clock.now());
  return { earth: onSphere(lat, lon), moon: onSphere(0, 180 - moonPhase(clock.now()).angle) };
}

/* ---------- drawing: only when something changes, sharper when still ---------- */

const sharpest = () => Math.min(devicePixelRatio || 1, 3);
let quality = Math.min(sharpest(), 2);
let frame = 0;
let last = 0;
let slow = 0;
let drifting = false; // only the clouds moved in the last frame

/** Something the person did needs a frame now, not at the clouds' slower pace. */
function wake() {
  if (!globe) return;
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
  const { earth, moon } = bodies();
  const sun = suns();
  globe.draw({ turn, disc: earth, sun: sun.earth }, { turn: moonTurn, disc: moon, sun: sun.moon },
    moving || drift ? Math.min(quality, sharpest()) : sharpest());
  followStation();
  drawOverlay($('marks'), { turn, disc: earth, place, station: station?.now ? station : null, visible: 1 - toMoon * 4 });
  drifting = drift && !moving;
  last = moving || drift ? now : 0;
  if (moving || drift) redraw();
}

/** Moves the clouds and fades layers in or out; true while there is something to animate. */
function driftClouds(step) {
  if (!globe.layers) return false;
  const change = calm.matches ? 1 : step * 1.8;
  const approach = (value, target) => value + clamp(target - value, -change, change);
  // Changing between the two kinds of clouds goes through a clear sky.
  const live = clouds === 'live' && globe.liveClouds !== null;
  if (live !== globe.live && globe.cover === 0) globe.useLiveClouds(live);
  const cover = clouds === 'off' || live !== globe.live ? 0 : 1;
  const real = light === 'real' ? 1 : 0;
  globe.cover = approach(globe.cover, cover);
  globe.real = approach(globe.real, real);
  const flowing = globe.cover > 0 && !globe.live && !calm.matches && toMoon < 1;
  if (flowing) globe.time += step;
  return flowing || globe.cover !== cover || globe.real !== real || (live !== globe.live && clouds !== 'off');
}

function advance(step, now) {
  let moving = clock.advanceClock(step) || pointers.size > 0;
  if (clock.playMode() || playShown) showTime();
  const wanted = openPanelHeight();
  if (lift !== wanted) {
    lift = calm.matches || Math.abs(wanted - lift) < 0.5 ? wanted : between(lift, wanted, 1 - Math.exp(-step * 10));
    moving = true;
  }
  if (globe.layers && globe.ready < 1) {
    globe.ready = calm.matches ? 1 : Math.min(1, globe.ready + step * 1.6);
    moving = true;
  }
  if (flight) {
    flight.start ??= now;
    const t = clamp((now - flight.start) / flight.time, 0, 1);
    const eased = t * t * (3 - 2 * t);
    if (flight.moon) moonTurn = slerp(flight.from, flight.to, eased);
    else turn = slerp(flight.from, flight.to, eased);
    const before = toMoon;
    toMoon = between(flight.moonFrom, flight.moon ? 1 : 0, eased);
    if (before < 0.5 !== toMoon < 0.5) paintSky();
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
      const spin = axisAngle(0, 0, 1, SPIN * step);
      if (toMoon) moonTurn = normalize(multiply(moonTurn, spin));
      else turn = normalize(multiply(turn, spin));
      moving = true;
    }
  }
  return moving;
}

/** Turns whichever body fills the screen, around an axis of the screen. */
function turnBy(change) {
  if (toMoon > 0.5) moonTurn = normalize(multiply(change, moonTurn));
  else turn = normalize(multiply(change, turn));
}

function rotate(aroundX, aroundY) {
  const angle = Math.hypot(aroundX, aroundY);
  if (angle) turnBy(axisAngle(aroundX, aroundY, 0, angle));
}

function fly(to, zoomTo = 1, moon = false) {
  velocity = [0, 0];
  flight = {
    from: moon ? moonTurn : turn, to, zoomFrom: zoom, zoomTo, moon, moonFrom: toMoon,
    time: calm.matches ? 1 : (moon ? 1 : 0) !== toMoon ? 1800 : 1100,
  };
  wake();
}

/* ---------- touch and mouse ---------- */

const pointers = new Map();
let moved = 0;
let lastMove = 0;
let lastTap = 0;

/** Radians per CSS pixel, so the ground under the finger follows it. */
const grip = () => (DISTANCE - 1) / (discs().main.radius * Math.sqrt(DISTANCE ** 2 - 1));

/** A touch takes over a turn at once, but a trip between the Earth and the Moon always finishes. */
function stopFlight() {
  if (flight && (toMoon === 0 || toMoon === 1)) flight = null;
}

canvas.addEventListener('pointerdown', (e) => {
  canvas.setPointerCapture(e.pointerId);
  if (!pointers.size) moved = 0;
  pointers.set(e.pointerId, [e.clientX, e.clientY]);
  velocity = [0, 0];
  stopFlight();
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
    turnBy(axisAngle(0, 0, 1, -twist));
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
      const moon = toMoon > 0.5;
      fly(moon ? moonTurn : turn, zoom > 1.6 ? 1 : 2.6, moon);
    } else {
      lastTap = e.timeStamp;
      tap(e.clientX, e.clientY);
    }
  }
  wake();
}
canvas.addEventListener('pointerup', release);
canvas.addEventListener('pointercancel', release);

canvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  stopFlight();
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
  stopFlight();
  e.preventDefault();
  wake();
});

/* ---------- places, the Moon and the space station ---------- */

const number = (value) => Math.round(value).toLocaleString('pl-PL');
const coordinates = ({ lat, lon }) => {
  const degrees = (v) => `${Math.abs(v).toLocaleString('pl-PL', { maximumFractionDigits: 1 })}°`;
  return `${degrees(lat)} ${lat < 0 ? 'S' : 'N'}, ${degrees(lon)} ${lon < 0 ? 'W' : 'E'}`;
};

let cardOwner = null; // what the card is about, so that a late answer never replaces a newer one

function card(owner, title, text) {
  cardOwner = owner;
  $('card').hidden = !title;
  $('card-title').textContent = title ?? '';
  $('card-text').textContent = text ?? '';
}

function closeCard() {
  card(null);
  place = null;
  wake();
}
$('card-close').addEventListener('click', closeCard);

const inside = (x, y, { x: cx, y: cy, radius }) => Math.hypot(x - cx, y - cy) <= Math.max(radius, 24);

async function tap(x, y) {
  if (flight) return;
  const { earth, moon } = bodies();
  if (toMoon === 1) {
    if (inside(x, y, earth) && !inside(x, y, moon)) { mark(null); goHome(turn); }
    return;
  }
  const spot = pick(x, y, turn, earth);
  if (!spot) {
    if (inside(x, y, moon)) visitMoon();
    else closeCard();
    return;
  }
  place = spot;
  wake();
  try {
    await loadPlaces();
  } catch (error) {
    console.error(error);
  }
  if (place !== spot) return;
  const region = regionAt(spot.lat, spot.lon);
  const city = region?.kind === 'sea' ? null : cityNear(spot.lat, spot.lon, 22 * grip() * (180 / Math.PI));
  if (city) {
    place = city;
    describe(city);
  } else card(spot, region?.name ?? coordinates(spot), region ? coordinates(spot) : '');
  wake();
}

/** City sizes in the list are a few years old, so they are shown rounded. */
function people(count) {
  if (count >= 1e6) return `ok. ${(count / 1e6).toLocaleString('pl-PL', { maximumFractionDigits: 1 })} mln mieszk.`;
  if (count >= 1e4) return `ok. ${number(count / 1e4) * 10} tys. mieszk.`;
  return count ? 'poniżej 10 tys. mieszk.' : '';
}

function describe(target) {
  if (target.kind === 'country') card(target, target.name, 'Kraj lub terytorium');
  else card(target, target.name, [target.capital ? `stolica, ${target.country}` : target.country,
    people(target.people)].filter(Boolean).join(', '));
}

function goTo(target) {
  setSpin(false);
  mark(null);
  place = target;
  describe(target);
  fly(lookAt(target.lat, target.lon), target.kind === 'city' ? 3 : clamp(45 / Math.max(target.size, 1), 1, 3.5));
}

/** Back from the Moon to the Earth, if needed. */
function goHome(to, zoomTo = 1) {
  if (cardOwner === 'moon') closeCard();
  fly(to, zoomTo);
}

function moonCard() {
  const phase = moonPhase(clock.now());
  card('moon', `Księżyc: ${phaseName(phase)}`, `Oświetlone ${number(phase.lit * 100)}% tarczy widocznej z Ziemi`);
}

function visitMoon() {
  setSpin(false);
  mark([...$('views').children].at(-1));
  place = null;
  moonCard();
  fly(NEAR_SIDE, 1, true);
}

const STATION_REACH = 4 * 86400000; // further from the published elements the orbit is a guess

/** Puts the station where it is at the shown time; off the map when that is too far away. */
function followStation() {
  if (!station) return;
  const now = clock.now();
  if (Math.abs(now - station.elements.epoch) > STATION_REACH) {
    station.now = null;
    return;
  }
  if (!station.now || Math.abs(now - station.drawn) > 20000) {
    station.drawn = now;
    station.path = Array.from({ length: 140 }, (_, i) => locate(station.elements, now + (i - 25) * 45000));
  }
  station.now = locate(station.elements, now);
}

function stationCard() {
  if (!station || cardOwner !== 'iss') return;
  if (!station.now) {
    card('iss', 'Stacja ISS', 'Dla tej daty jej położenie nie jest znane.');
    return;
  }
  const region = regionAt(station.now.lat, station.now.lon);
  card('iss', region ? `ISS nad: ${region.name}` : 'Stacja ISS',
    `${number(station.now.height)} km nad Ziemią, ${number(station.now.speed)} km/h`);
}

setInterval(() => {
  if (!station || document.hidden) return;
  followStation();
  stationCard();
  if (toMoon < 1) wake();
}, 1000);

$('iss').addEventListener('change', async () => {
  if (!$('iss').checked) {
    station = null;
    if (cardOwner === 'iss') closeCard();
    wake();
    return;
  }
  card('iss', 'Stacja ISS', 'Pobieram orbitę…');
  loadPlaces().catch(console.error);
  try {
    const { line1, line2 } = await issElements();
    const elements = parseElements(line1, line2);
    if (Math.abs(Date.now() - elements.epoch) > STATION_REACH) throw new Error('orbital elements are too old');
    if (!$('iss').checked) return;
    station = { elements };
    if (Math.abs(clock.now() - elements.epoch) > STATION_REACH) returnToPresent();
    followStation();
    stationCard();
    togglePanel('layers', false);
    setSpin(false);
    mark(null);
    place = null;
    fly(lookAt(station.now.lat, station.now.lon), 1);
  } catch (error) {
    console.error(error);
    if (!$('iss').checked) return;
    $('iss').checked = false;
    card('iss', 'Nie udało się pobrać orbity ISS', OFFLINE);
  }
});

/* ---------- search ---------- */

function toggleFinder(open) {
  $('find-open').hidden = open;
  $('find').hidden = !open;
  $('found').hidden = true;
  $('find').value = '';
  if (open) $('find').focus();
}

function showFound() {
  const text = $('find').value;
  const results = search(text);
  $('found').hidden = !text.trim();
  $('found').replaceChildren(...results.map((result) => {
    const button = document.createElement('button');
    const name = document.createElement('span');
    const where = document.createElement('small');
    name.textContent = result.name;
    where.textContent = result.kind === 'country' ? 'kraj' : result.country;
    button.append(name, where);
    button.addEventListener('click', () => { toggleFinder(false); goTo(result); });
    return button;
  }));
  if (!results.length) {
    const none = document.createElement('p');
    none.textContent = 'Nie ma takiego miejsca w spisie.';
    $('found').append(none);
  }
}

$('find-open').addEventListener('click', () => {
  toggleFinder(true);
  loadPlaces().then(() => { if ($('find').value) showFound(); }).catch((error) => {
    console.error(error);
    card('find', 'Nie udało się wczytać spisu miejsc', 'Odśwież stronę i spróbuj ponownie.');
  });
});
$('find').addEventListener('input', () => loadPlaces().then(showFound, () => {}));
$('find').addEventListener('keydown', (e) => {
  if (e.key === 'Escape') toggleFinder(false);
  if (e.key === 'Enter') $('found').querySelector('button')?.click();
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

for (const [name, target] of [...VIEWS, ['Księżyc']]) {
  const button = document.createElement('button');
  button.textContent = name;
  button.addEventListener('click', () => {
    if (target) {
      setSpin(false);
      mark(button);
      goHome(target);
    } else visitMoon();
    button.scrollIntoView({ inline: 'center', block: 'nearest', behavior: calm.matches ? 'auto' : 'smooth' });
  });
  $('views').append(button);
}
mark($('views').firstChild);
$('spin').addEventListener('click', () => setSpin(!spinning));

/** One panel at a time, so that they never cover the globe together. */
function togglePanel(panel, open) {
  for (const id of ['layers', 'time']) {
    const shown = id === panel && open;
    $(id).hidden = !shown;
    $(`${id}-open`).setAttribute('aria-expanded', String(shown));
  }
  wake();
}
$('layers-open').addEventListener('click', () => togglePanel('layers', $('layers').hidden));

const remember = (key, value) => { try { localStorage.setItem(key, value); } catch { /* private mode */ } };
const recall = (key) => { try { return localStorage.getItem(key); } catch { return null; } };
const choose = (name, value) => {
  const option = document.querySelector(`input[name="${name}"][value="${value}"]`);
  if (option) option.checked = true;
};

function setLight(value) {
  light = value;
  remember('light', value);
  paintSky();
  wake();
}
$('light').addEventListener('change', (e) => setLight(e.target.value));

/* ---------- time ---------- */

let playShown = null; // the play mode the buttons show

function showTime() {
  const now = clock.now();
  const date = new Date(now);
  const two = (v) => String(v).padStart(2, '0');
  const day = `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
  if ($('date').value !== day && document.activeElement !== $('date')) $('date').value = day;
  if (!scrubbing) $('hour').value = clock.minutesOfDay(now);
  $('hour-text').value = `${two(date.getHours())}:${two(date.getMinutes())}`;
  $('hour').setAttribute('aria-valuetext', $('hour-text').value);
  $('time-open').classList.toggle('shifted', !clock.isPresent());
  playShown = clock.playMode();
  for (const mode of ['hours', 'days']) {
    const on = playShown === mode;
    $(`play-${mode}`).setAttribute('aria-pressed', String(on));
    $(`play-${mode}`).textContent = `${on ? '❚❚' : '▶'} ${mode === 'hours' ? 'Godziny' : 'Dni'}`;
  }
  if (cardOwner === 'moon') moonCard();
}

/** Every change of time shows real light, because the photograph's light never changes. */
function changeTime(ms) {
  clock.play(null);
  clock.setTime(ms);
  timeChanged();
}

function timeChanged() {
  if (light !== 'real') {
    choose('light', 'real');
    setLight('real');
  }
  showTime();
  followStation();
  stationCard();
  wake();
}

function returnToPresent() {
  clock.backToPresent();
  showTime();
  followStation();
  stationCard();
  wake();
}

let scrubbing = false;
$('hour').addEventListener('input', () => {
  scrubbing = true;
  changeTime(clock.atMinute(clock.now(), Number($('hour').value)));
  scrubbing = false;
});
$('date').addEventListener('change', () => {
  const [year, month, day] = $('date').value.split('-').map(Number);
  if (!day || year < 1900 || year > 2100) { $('date').blur(); showTime(); return; }
  const date = new Date(clock.now());
  date.setFullYear(year, month - 1, day);
  changeTime(date.getTime());
});
$('date').addEventListener('blur', showTime);
$('day-back').addEventListener('click', () => changeTime(clock.shiftDays(clock.now(), -1)));
$('day-on').addEventListener('click', () => changeTime(clock.shiftDays(clock.now(), 1)));
for (const mode of ['hours', 'days']) {
  $(`play-${mode}`).addEventListener('click', () => {
    clock.play(clock.playMode() === mode ? null : mode);
    timeChanged();
  });
}
$('present').addEventListener('click', returnToPresent);
$('time-open').addEventListener('click', () => {
  togglePanel('time', $('time').hidden);
  if (!$('time').hidden) timeChanged();
});

async function setClouds(value) {
  const before = clouds;
  clouds = value;
  if (value === 'live') {
    card('clouds', 'Aktualne chmury', 'Pobieram zdjęcia satelitarne…');
    try {
      globe.setLiveClouds(await cloudMap());
      if (clouds === 'live' && cardOwner === 'clouds') card('clouds', 'Aktualne chmury', 'Z satelitów, odświeżane co 3 godziny. Bez obszarów przy biegunach.');
    } catch (error) {
      console.error(error);
      if (clouds !== 'live') return;
      clouds = before === 'live' ? 'moving' : before;
      choose('clouds', clouds);
      card('clouds', 'Nie udało się pobrać aktualnych chmur', OFFLINE);
    }
  } else if (cardOwner === 'clouds') card(null);
  remember('clouds', clouds);
  wake();
}
$('clouds').addEventListener('change', (e) => setClouds(e.target.value));

// Real daylight creeps along even when nothing else moves.
setInterval(() => {
  if (document.hidden) return;
  showTime();
  if (light === 'real') wake();
}, 20000);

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
  if (recall('light') === 'real') { light = 'real'; choose('light', light); }
  if (recall('clouds') === 'off') { clouds = 'off'; choose('clouds', clouds); }
  paintSky();
  fetch('textures/stars.json').then((r) => r.json()).then((list) => { stars = list; paintSky(); }).catch(() => {});
  try {
    globe = new Globe(canvas, () => { $('status').textContent = ''; wake(); });
  } catch (error) {
    console.error(error);
    $('status').textContent = 'Ta przeglądarka nie obsługuje grafiki 3D (WebGL 2). Otwórz stronę w aktualnym Chrome.';
    return;
  }
  if (light === 'real') globe.real = 1;
  if (clouds === 'off') globe.cover = 0;
  globe.busy = () => pointers.size > 0 || flight !== null || Math.hypot(...velocity) > 0.004;
  new ResizeObserver(() => { paintSky(); wake(); }).observe(canvas);
  try {
    await globe.load();
    if (recall('clouds') === 'live') { choose('clouds', 'live'); await setClouds('live'); }
    await loadPlaces(); // ready before the first touch
  } catch (error) {
    console.error(error);
    if (!globe.layers) $('status').textContent = 'Nie udało się wczytać Ziemi. Sprawdź połączenie i odśwież stronę.';
  }
}
start();
