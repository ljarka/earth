// Where the Sun and the Moon are, from the short series in Meeus' "Astronomical Algorithms".
// Good to a few hundredths of a degree for the Sun and about half a degree for the Moon.

const RAD = Math.PI / 180;
const sin = (deg) => Math.sin(deg * RAD);
const cos = (deg) => Math.cos(deg * RAD);
const wrap = (deg) => ((((deg + 180) % 360) + 360) % 360) - 180;

export const daysSince2000 = (date) => date / 86400000 - 10957.5;

/** Rotation of the Earth: Greenwich sidereal angle in degrees. */
export const siderealAngle = (date) => (280.46061837 + 360.98564736629 * daysSince2000(date)) % 360;

const sunLongitude = (d) => {
  const g = 357.529 + 0.98560028 * d;
  return 280.459 + 0.98564736 * d + 1.915 * sin(g) + 0.02 * sin(2 * g);
};

/** The point on Earth that has the Sun straight overhead. */
export function sunPoint(date) {
  const d = daysSince2000(date);
  const longitude = sunLongitude(d);
  const tilt = 23.439 - 0.00000036 * d;
  const rightAscension = Math.atan2(cos(tilt) * sin(longitude), cos(longitude)) / RAD;
  return {
    lat: Math.asin(sin(tilt) * sin(longitude)) / RAD,
    lon: wrap(rightAscension - siderealAngle(date)),
  };
}

/** Phase of the Moon: elongation 0 is new, 90 first quarter, 180 full; lit is the bright share. */
export function moonPhase(date) {
  const d = daysSince2000(date);
  const mean = 218.316 + 13.17639648 * d;
  const elongation = 297.85 + 12.19074912 * d;
  const moon = 134.963 + 13.06499295 * d;
  const sun = 357.529 + 0.98560028 * d;
  const node = 93.272 + 13.2293502 * d;
  const longitude = mean + 6.289 * sin(moon) + 1.274 * sin(2 * elongation - moon) + 0.658 * sin(2 * elongation)
    + 0.214 * sin(2 * moon) - 0.186 * sin(sun) - 0.114 * sin(2 * node);
  const latitude = 5.128 * sin(node) + 0.281 * sin(moon + node) + 0.278 * sin(moon - node);
  const angle = (((longitude - sunLongitude(d)) % 360) + 360) % 360;
  return { angle, lit: (1 - cos(latitude) * cos(angle)) / 2 };
}

export function phaseName({ angle, lit }) {
  if (lit < 0.02) return 'nów';
  if (lit > 0.98) return 'pełnia';
  const waxing = angle < 180;
  if (Math.abs(lit - 0.5) < 0.05) return waxing ? 'pierwsza kwadra' : 'ostatnia kwadra';
  return waxing ? 'przybywa' : 'ubywa';
}
