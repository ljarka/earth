// The time the globe shows: the present, unless the person has moved it.

export const EARLIEST = Date.UTC(1900, 0, 1);
export const LATEST = Date.UTC(2100, 11, 31, 23, 59);

let chosen = null; // ms, or null for the present
let playing = null; // null, 'hours' or 'days'

export const now = () => chosen ?? Date.now();
export const isPresent = () => chosen === null;
export const playMode = () => playing;

export function setTime(ms) {
  chosen = Math.min(LATEST, Math.max(EARLIEST, ms));
}

export function backToPresent() {
  chosen = null;
  playing = null;
}

export function play(mode) {
  playing = mode;
  if (mode) chosen = now();
}

let carried = 0; // part of a day not yet shown

/** Moves the time on by `seconds` of playing: an hour, or four days, for each second. */
export function advanceClock(seconds) {
  if (!playing) return false;
  if (playing === 'hours') setTime(chosen + seconds * 3600000);
  else {
    // Whole days at the same hour: the seasons and the Moon change, the globe does not flicker.
    carried += seconds * 4;
    const days = Math.floor(carried);
    carried -= days;
    if (days) setTime(shiftDays(chosen, days));
  }
  if (chosen >= LATEST) playing = null;
  return true;
}

/** The same local hour some days later, also across the change to summer time. */
export function shiftDays(ms, days) {
  const date = new Date(ms);
  date.setDate(date.getDate() + days);
  return date.getTime();
}

export function minutesOfDay(ms) {
  const date = new Date(ms);
  return date.getHours() * 60 + date.getMinutes();
}

export function atMinute(ms, minute) {
  const date = new Date(ms);
  date.setHours(0, minute, 0, 0);
  return date.getTime();
}
