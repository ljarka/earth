// Countries, seas and cities (Natural Earth) with Polish names. Works offline.

const RAD = Math.PI / 180;
let data = null;
let loading = null;

export function loadPlaces() {
  loading ??= fetch('data/places.json').then((r) => {
    if (!r.ok) throw new Error(`${r.status} places`);
    return r.json();
  }).then((json) => { data = prepare(json); }).catch((error) => { loading = null; throw error; });
  return loading;
}

const plain = (text) => text.toLowerCase().replaceAll('ł', 'l').normalize('NFD').replace(/[\u0300-\u036f]/g, '');

/** Outlines are stored as whole steps from point to point; `unit` steps make one degree. */
function outline(steps, unit) {
  const points = new Float32Array(steps.length);
  let x = 0;
  let y = 0;
  let [left, right, bottom, top] = [999, -999, 999, -999];
  for (let i = 0; i < steps.length; i += 2) {
    x += steps[i];
    y += steps[i + 1];
    points[i] = x / unit;
    points[i + 1] = y / unit;
    left = Math.min(left, points[i]);
    right = Math.max(right, points[i]);
    bottom = Math.min(bottom, points[i + 1]);
    top = Math.max(top, points[i + 1]);
  }
  return { points, left, right, bottom, top };
}

function prepare({ countries, seas, cities }) {
  const land = countries.map(([name, other, lat, lon, size, rings]) => (
    { kind: 'country', name, key: plain(`${name}|${other}`), lat, lon, size, rings: rings.map((r) => outline(r, 20)) }));
  return {
    land,
    seas: seas.map(([name, other, rings]) => ({ kind: 'sea', name, rings: rings.map((r) => outline(r, 4)) })),
    cities: cities.map(([name, other, country, lat, lon, people, capital]) => ({
      kind: 'city', name, key: plain(`${name}|${other}`), country: land[country]?.name ?? '', lat, lon, people, capital: capital === 1,
    })),
  };
}

function contains(rings, lat, lon) {
  let inside = false;
  for (const { points: p, left, right, bottom, top } of rings) {
    if (lon < left || lon > right || lat < bottom || lat > top) continue;
    for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) {
      if (p[i + 1] > lat !== p[j + 1] > lat
        && lon < ((p[j] - p[i]) * (lat - p[i + 1])) / (p[j + 1] - p[i + 1]) + p[i]) inside = !inside;
    }
  }
  return inside;
}

/** The country, or else the sea, at a point. */
export function regionAt(lat, lon) {
  if (!data) return null;
  return data.land.find((c) => contains(c.rings, lat, lon))
    ?? data.seas.filter((s) => contains(s.rings, lat, lon)).at(-1) ?? null;
}

/** The most important city within `reach` degrees of a point. */
export function cityNear(lat, lon, reach) {
  if (!data) return null;
  let best = null;
  let bestScore = 0;
  for (const city of data.cities) {
    if (Math.abs(city.lat - lat) > reach) continue;
    const across = Math.abs(((city.lon - lon + 540) % 360) - 180) * Math.cos(lat * RAD);
    const distance = Math.hypot(city.lat - lat, across);
    if (distance > reach) continue;
    const score = (1.15 - distance / reach) * Math.log10(city.people + 1000);
    if (score > bestScore) { best = city; bestScore = score; }
  }
  return best;
}

export function search(text) {
  const wanted = plain(text.trim());
  if (!data || !wanted) return [];
  const starts = (place) => place.key.split('|').some((name) => name.startsWith(wanted));
  const has = (place) => !starts(place) && place.key.includes(wanted);
  return [
    ...data.land.filter(starts), ...data.cities.filter(starts),
    ...data.land.filter(has), ...data.cities.filter(has),
  ].slice(0, 7);
}
