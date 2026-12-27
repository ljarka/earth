// Marks drawn over the globe: the chosen place and the space station with its orbit.

import { DISTANCE } from './globe.js';
import { toMatrix } from './math.js';

const RAD = Math.PI / 180;

/** Screen position of a point above lat/lon; `hidden` when the Earth is in front of it. */
export function project({ lat, lon }, turn, disc, height = 1) {
  const m = toMatrix(turn);
  const e = [Math.cos(lat * RAD) * Math.cos(lon * RAD), Math.cos(lat * RAD) * Math.sin(lon * RAD), Math.sin(lat * RAD)];
  const [x, y, z] = [0, 1, 2].map((i) => height * (m[i] * e[0] + m[i + 3] * e[1] + m[i + 6] * e[2]));
  const away = DISTANCE - z;
  const focal = Math.sqrt(DISTANCE ** 2 - 1) * disc.radius;
  const behindEdge = z < 1 / DISTANCE;
  const outside = Math.hypot(x, y) / away > 1 / Math.sqrt(DISTANCE ** 2 - 1);
  return { x: disc.x + (x / away) * focal, y: disc.y - (y / away) * focal, hidden: behindEdge && !outside };
}

/** Latitude and longitude under a screen point, or null beside the globe. */
export function pick(px, py, turn, disc) {
  const focal = Math.sqrt(DISTANCE ** 2 - 1);
  const ray = [(px - disc.x) / disc.radius, (disc.y - py) / disc.radius, -focal];
  const length = Math.hypot(...ray);
  const [dx, dy, dz] = ray.map((v) => v / length);
  const along = -DISTANCE * dz;
  const gap = along * along - (DISTANCE * DISTANCE - 1);
  if (gap < 0) return null;
  const t = along - Math.sqrt(gap);
  const p = [dx * t, dy * t, DISTANCE + dz * t];
  const m = toMatrix(turn);
  const [x, y, z] = [0, 3, 6].map((c) => m[c] * p[0] + m[c + 1] * p[1] + m[c + 2] * p[2]);
  return { lat: Math.asin(Math.max(-1, Math.min(1, z))) / RAD, lon: Math.atan2(y, x) / RAD };
}

export function drawOverlay(canvas, { turn, disc, place, station, visible }) {
  const scale = Math.min(devicePixelRatio || 1, 3);
  const width = Math.round(canvas.clientWidth * scale);
  const height = Math.round(canvas.clientHeight * scale);
  if (canvas.width !== width || canvas.height !== height) { canvas.width = width; canvas.height = height; }
  const c = canvas.getContext('2d');
  c.setTransform(scale, 0, 0, scale, 0, 0);
  c.clearRect(0, 0, width, height);
  if (visible <= 0) return;
  c.globalAlpha = visible;

  if (station) {
    c.lineWidth = 1.5;
    c.strokeStyle = '#ffd9a8';
    c.beginPath();
    let drawing = false;
    for (const point of station.path) {
      const p = project(point, turn, disc, 1 + point.height / 6371);
      if (p.hidden) drawing = false;
      else if (drawing) c.lineTo(p.x, p.y);
      else { c.moveTo(p.x, p.y); drawing = true; }
    }
    c.globalAlpha = 0.55 * visible;
    c.stroke();
    c.globalAlpha = visible;
    const s = project(station.now, turn, disc, 1 + station.now.height / 6371);
    if (!s.hidden) {
      c.fillStyle = '#fff';
      c.fillRect(s.x - 2, s.y - 5, 4, 10);
      c.fillRect(s.x - 11, s.y - 1, 22, 2);
      c.fillStyle = '#ffb45c';
      for (const side of [-1, 1]) c.fillRect(s.x + side * 8.5 - 2.5, s.y - 6, 5, 12);
    }
  }

  if (place) {
    const p = project(place, turn, disc);
    if (!p.hidden) {
      c.beginPath();
      c.arc(p.x, p.y, 7, 0, 7);
      c.lineWidth = 4;
      c.strokeStyle = 'rgb(0 0 0 / .55)';
      c.stroke();
      c.lineWidth = 2;
      c.strokeStyle = '#fff';
      c.stroke();
    }
  }
  c.globalAlpha = 1;
}
