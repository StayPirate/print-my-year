// Slices the calendar into layers and works out when the toolhead is where.
//
// Units are calendar cells: x runs along the weeks, y goes away from the viewer.
// The year is folded into two halves, so that days stay readable on a phone.
// Layer 0 is the plate that holds every day; layers 1 to 4 are one filament
// color each, and a day is printed up to the layer that matches its level.

export const HALF_WEEKS = 27; // two halves fit the longest possible year, 54 weeks
export const HALF_GAP = 2.7; // room for the month names between the halves
export const DEPTH = 14 + HALF_GAP;
export const LAYERS = 5;
export const PURGE = { x: HALF_WEEKS - 1.4, y: DEPTH + 1.15 }; // filament changes happen here, behind the print
export const PRIME = { x: -1.15, from: 0.3, to: 7.5 }; // the priming line

const PRINT_SPEED = 54; // cells per second
const TRAVEL_SPEED = 120;
const MAX_PRINT_SECONDS = 36;
const PURGE_SECONDS = 0.6;
const HOLD_SECONDS = 9;
const CLEAR_SECONDS = 1.5; // the finished plate slides out
const LOAD_SECONDS = 0.8; // and a new one slides in
const SPLIT_GAP = 3; // hop over holes at least this wide instead of crossing them

/** Front-left corner of a day on the build plate. */
export function cellOf(day) {
  const back = day.week < HALF_WEEKS;
  return { x: day.week % HALF_WEEKS, y: (back ? 7 + HALF_GAP : 0) + 6 - day.weekday };
}

/** Splits one layer into straight strokes, front row first. */
export function strokesOf(days, layer) {
  const rows = new Map();
  for (const day of days) {
    if (day.level < layer) continue;
    const { x, y } = cellOf(day);
    if (!rows.has(y)) rows.set(y, []);
    rows.get(y).push(x);
  }
  return [...rows].sort(([a], [b]) => a - b).map(([y, xs]) => {
    const runs = [];
    for (const x of xs.sort((a, b) => a - b)) {
      const run = runs.at(-1);
      if (run && x - run.at(-1) <= SPLIT_GAP) run.push(x);
      else runs.push([x]);
    }
    return runs.map((cells) => ({ layer, y, cells, from: cells[0], to: cells.at(-1) + 1 }));
  });
}

export function createPlan(calendar) {
  const moves = [];
  const strokes = [];
  const layers = [];
  let time = 0;
  let head = { ...PURGE };

  const go = (x, y, speed, minimum) => {
    const distance = Math.hypot(x - head.x, y - head.y);
    if (distance === 0) return;
    const start = time;
    time += Math.max(minimum, distance / speed);
    moves.push({ start, end: time, from: head, to: { x, y } });
    head = { x, y };
  };

  time = LOAD_SECONDS;
  go(PRIME.x, PRIME.from, TRAVEL_SPEED, 0.3);
  const prime = { start: time };
  go(PRIME.x, PRIME.to, 14, 0.5);
  prime.end = time;

  for (let layer = 0; layer < LAYERS; layer++) {
    const rows = strokesOf(calendar.days, layer);
    if (!rows.length) break;
    const start = time;
    if (layer > 0) {
      go(PURGE.x, PURGE.y, TRAVEL_SPEED, 0.2);
      time += PURGE_SECONDS;
    }
    layers.push({ start, change: time - (layer > 0 ? PURGE_SECONDS / 2 : 0) });
    for (const row of rows) {
      // Serpentine: enter each row from the end that is closer to the nozzle.
      const y = row[0].y + 0.5;
      const reverse = Math.abs(head.x - row[0].from) > Math.abs(head.x - row.at(-1).to);
      for (const stroke of reverse ? [...row].reverse() : row) {
        go(reverse ? stroke.to : stroke.from, y, TRAVEL_SPEED, 0.05);
        const begin = time;
        go(reverse ? stroke.from : stroke.to, y, PRINT_SPEED, 0.14);
        strokes.push({ ...stroke, reverse, start: begin, end: time });
      }
    }
  }

  // Crowded years print faster rather than longer.
  const scale = Math.min(1, MAX_PRINT_SECONDS / time);
  const squeeze = (item, keys) => keys.forEach((key) => { item[key] *= scale; });
  squeeze(prime, ['start', 'end']);
  moves.forEach((move) => squeeze(move, ['start', 'end']));
  strokes.forEach((stroke) => squeeze(stroke, ['start', 'end']));
  layers.forEach((layer) => squeeze(layer, ['start', 'change']));
  time *= scale;

  const printed = time;
  go(PURGE.x, PURGE.y, TRAVEL_SPEED / 2, 0.45);
  const clear = printed + HOLD_SECONDS;
  return { moves, strokes, layers, prime, loaded: LOAD_SECONDS * scale, printed, clear, duration: clear + CLEAR_SECONDS };
}
