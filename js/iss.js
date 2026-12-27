// Position of the ISS from its published orbital elements (a TLE). Only the steady effects of the
// Earth's flattening are included, which keeps it within a few dozen kilometres for a day or two.

import { siderealAngle } from './astro.js';

const RAD = Math.PI / 180;
const MU = 398600.4418;  // km^3/s^2
const RADIUS = 6378.137; // km
const J2 = 0.00108263;

export function parseElements(line1, line2) {
  const year = Number(line1.slice(18, 20));
  const epoch = Date.UTC(year < 57 ? 2000 + year : 1900 + year, 0, 1) + (Number(line1.slice(20, 32)) - 1) * 86400000;
  const at = (from, to) => Number(line2.slice(from, to));
  const motion = (at(52, 63) * 2 * Math.PI) / 86400; // rad/s
  const elements = {
    epoch,
    inclination: at(8, 16) * RAD,
    node: at(17, 25) * RAD,
    eccentricity: Number(`0.${line2.slice(26, 33).trim()}`),
    perigee: at(34, 42) * RAD,
    anomaly: at(43, 51) * RAD,
    motion,
    drag: (Number(line1.slice(33, 43)) * 2 * Math.PI) / 86400 ** 2,
    axis: Math.cbrt(MU / motion ** 2),
  };
  if (!Object.values(elements).every(Number.isFinite)) throw new Error('bad orbital elements');
  return elements;
}

/** @returns {{lat, lon, height, speed}} in degrees, km and km/h */
export function locate(e, date) {
  const t = (date - e.epoch) / 1000;
  const p = e.axis * (1 - e.eccentricity ** 2);
  const k = 1.5 * J2 * (RADIUS / p) ** 2 * e.motion;
  const c = Math.cos(e.inclination);
  const node = e.node - k * c * t;
  const perigee = e.perigee + k * (2 - 2.5 * Math.sin(e.inclination) ** 2) * t;
  const mean = e.anomaly + e.motion * t + e.drag * t * t;
  let E = mean;
  for (let i = 0; i < 5; i++) E = mean + e.eccentricity * Math.sin(E);
  const angle = perigee + 2 * Math.atan2(
    Math.sqrt(1 + e.eccentricity) * Math.sin(E / 2), Math.sqrt(1 - e.eccentricity) * Math.cos(E / 2));
  const r = e.axis * (1 - e.eccentricity * Math.cos(E));
  const lat = Math.asin(Math.sin(e.inclination) * Math.sin(angle));
  const lon = node + Math.atan2(c * Math.sin(angle), Math.cos(angle)) - siderealAngle(date) * RAD;
  return {
    lat: lat / RAD,
    lon: Math.atan2(Math.sin(lon), Math.cos(lon)) / RAD,
    height: r - RADIUS * (1 - Math.sin(lat) ** 2 / 298.257),
    speed: Math.sqrt(MU * (2 / r - 1 / e.axis)) * 3600,
  };
}
