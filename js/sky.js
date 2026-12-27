// The still background: the stars measured in the photograph (positions in Earth radii from the
// disc centre), more of the same outside its frame, Venus, and the zodiacal light.

const FRAME = { left: -1.82, right: 2.0, top: -1.09, bottom: 1.45 };
const VENUS = { x: 0.847, y: 1.24 };

function random(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function drawZodiacalLight(c, x, y, radius, width, height) {
  const gx = x + 0.72 * radius;
  const gy = y + 0.86 * radius;
  const light = c.createRadialGradient(gx, gy, 0, gx, gy, radius * 1.05);
  light.addColorStop(0, 'rgb(128 122 118 / .55)');
  light.addColorStop(0.35, 'rgb(96 92 90 / .3)');
  light.addColorStop(1, 'rgb(60 58 58 / 0)');
  c.fillStyle = light;
  c.fillRect(0, 0, width, height);
}

export function drawSky(canvas, stars, { x, y, radius }, photo) {
  const scale = Math.min(devicePixelRatio || 1, 3);
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  canvas.width = width * scale;
  canvas.height = height * scale;
  const c = canvas.getContext('2d');
  c.scale(scale, scale);
  c.fillStyle = '#060606';
  c.fillRect(0, 0, width, height);

  // Sunlight on dust in space shows only from the photograph's point of view.
  if (photo) drawZodiacalLight(c, x, y, radius, width, height);

  const dot = (sx, sy, value) => {
    c.globalAlpha = Math.min(0.25 + value / 160, 1);
    c.beginPath();
    c.arc(sx, sy, 0.35 + value / 260, 0, 7);
    c.fill();
  };
  c.fillStyle = '#dfe6f5';
  for (const [sx, sy, value] of stars) dot(x + sx * radius, y + sy * radius, value);

  const next = random(7);
  const density = stars.length / ((FRAME.right - FRAME.left) * (FRAME.bottom - FRAME.top));
  const count = Math.min(4000, (density * width * height) / radius ** 2);
  for (let i = 0; i < count; i++) {
    const sx = (next() * width - x) / radius;
    const sy = (next() * height - y) / radius;
    const value = 18 + 150 * next() ** 6;
    const inPhoto = sx > FRAME.left && sx < FRAME.right && sy > FRAME.top && sy < FRAME.bottom;
    if (!inPhoto) dot(x + sx * radius, y + sy * radius, value);
  }

  c.globalAlpha = 1;
  if (!photo) return;
  const vx = x + VENUS.x * radius;
  const vy = y + VENUS.y * radius;
  const halo = c.createRadialGradient(vx, vy, 0, vx, vy, 7);
  halo.addColorStop(0, '#fff');
  halo.addColorStop(0.25, 'rgb(235 245 255 / .95)');
  halo.addColorStop(0.45, 'rgb(190 210 255 / .22)');
  halo.addColorStop(1, 'rgb(190 210 255 / 0)');
  c.fillStyle = halo;
  c.fillRect(vx - 7, vy - 7, 14, 14);
}
