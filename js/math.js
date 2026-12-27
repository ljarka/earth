// Quaternions [x, y, z, w]. The globe's quaternion turns Earth coordinates
// (x: 0°E, y: 90°E, z: north pole) into view coordinates (x: right, y: up, z: towards the viewer).

export const normalize = (q) => {
  const l = Math.hypot(...q);
  return q.map((v) => v / l);
};

export const multiply = ([ax, ay, az, aw], [bx, by, bz, bw]) => [
  aw * bx + ax * bw + ay * bz - az * by,
  aw * by - ax * bz + ay * bw + az * bx,
  aw * bz + ax * by - ay * bx + az * bw,
  aw * bw - ax * bx - ay * by - az * bz,
];

export const axisAngle = (x, y, z, angle) => {
  const l = Math.hypot(x, y, z) || 1;
  const s = Math.sin(angle / 2) / l;
  return [x * s, y * s, z * s, Math.cos(angle / 2)];
};

export const slerp = (a, b, t) => {
  let cos = a.reduce((sum, v, i) => sum + v * b[i], 0);
  const sign = cos < 0 ? -1 : 1;
  cos *= sign;
  if (cos > 0.9995) return normalize(a.map((v, i) => v + (b[i] * sign - v) * t));
  const angle = Math.acos(cos);
  const wa = Math.sin((1 - t) * angle) / Math.sin(angle);
  const wb = (Math.sin(t * angle) / Math.sin(angle)) * sign;
  return a.map((v, i) => v * wa + b[i] * wb);
};

/** Orientation that puts lat/lon in the middle; roll turns the globe on screen (degrees, clockwise). */
export const lookAt = (lat, lon, roll = 0) => {
  const rad = Math.PI / 180;
  const base = multiply(axisAngle(1, 0, 0, -Math.PI / 2), axisAngle(0, 0, 1, -Math.PI / 2 - lon * rad));
  return normalize(multiply(axisAngle(0, 0, 1, -roll * rad), multiply(axisAngle(1, 0, 0, lat * rad), base)));
};

/** Column-major 3x3 matrix for WebGL. */
export const toMatrix = ([x, y, z, w]) => [
  1 - 2 * (y * y + z * z), 2 * (x * y + z * w), 2 * (x * z - y * w),
  2 * (x * y - z * w), 1 - 2 * (x * x + z * z), 2 * (y * z + x * w),
  2 * (x * z + y * w), 2 * (y * z - x * w), 1 - 2 * (x * x + y * y),
];
