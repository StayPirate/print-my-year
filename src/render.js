// Draws the printer and turns the plan into CSS animations.
//
// Paint order relies on one property of a camera that looks down: of two points
// that share a pixel, the higher one is always the closer one. Drawing layer by
// layer, and back to front inside a layer, therefore needs no depth sorting.
import { textPath, textWidth } from './font.js';
import { cellOf, createPlan, DEPTH, HALF_GAP, HALF_WEEKS, LAYERS, PRIME, PURGE } from './plan.js';
import { hull, num, plane, polygon, project, SCALE, X, Y, Z } from './projection.js';
import { PALETTES, shade, THEMES } from './themes.js';

const HEIGHT = 0.28; // thickness of a layer
const INSET = 0.07; // half of the seam between two days
const START_SKEW = 0.85; // how far into the plate the very first loop starts

const DONE_SECONDS = 2; // before the display moves on to the busiest day

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const TOP = plane(X, Y);
const FRONT = plane(X, Z);
const SIDE = plane(Z, Y);

const BED = { x0: -1.8, x1: HALF_WEEKS + 0.7, y0: -1.85, y1: DEPTH + 1.75 };
const SLIDE = 11; // how far a plate travels while it leaves or arrives
const FRAME = { x0: -4.1, x1: HALF_WEEKS + 2.9, y0: -3.3, y1: DEPTH + 3.5, rail: 0.8, low: 2.5, high: 3.3 };
const BODY = { z0: -6.6, z1: -1.75 };

const escapeXml = (text) => text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const number = (value) => value.toLocaleString('en-US');
const shift = ([x, y]) => `translate(${num(x)}px,${num(y)}px)`;
const path = (d, attributes) => `<path d="${d}" ${attributes}/>`;

/** The three visible faces of a box: left side, front and top. */
function box([x0, x1], [y0, y1], [z0, z1], { front, side, top }) {
  const p = project;
  return path(polygon([p(x0, y0, z0), p(x0, y1, z0), p(x0, y1, z1), p(x0, y0, z1)]), `fill="${side}"`)
    + path(polygon([p(x0, y0, z0), p(x1, y0, z0), p(x1, y0, z1), p(x0, y0, z1)]), `fill="${front}"`)
    + path(polygon([p(x0, y0, z1), p(x1, y0, z1), p(x1, y1, z1), p(x0, y1, z1)]), `fill="${top}"`);
}

const solid = (color) => ({ front: color, side: shade(color, 0.72), top: shade(color, 1.25) });

/** Dot-matrix text on a plane: `right` and `down` are the screen vectors of one dot. */
function text(content, origin, right, down, attributes, align = 0) {
  const matrix = [...right, ...down, ...origin].map((v) => num(v, 3)).join();
  return path(textPath(content, -textWidth(content) * align), `class="x" transform="matrix(${matrix})" ${attributes}`);
}
const onBed = (content, x, y, width, height, attributes, align) =>
  text(content, project(x, y, 0), X.map((v) => v * width), Y.map((v) => -v * height), attributes, align);
const onPanel = (content, x, z, dot, attributes, align) =>
  text(content, project(x, FRAME.y0, z), X.map((v) => v * dot), Z.map((v) => -v * dot), attributes, align);

/** Collects keyframes in seconds and writes them as percentages of the loop. */
function createTimeline(duration) {
  let css = '';
  let count = 0;
  const percent = (time) => `${num(Math.min(100, Math.max(0, (time / duration) * 100)), 3)}%`;
  return {
    /** `frames` is a list of [time, declarations]; returns the animation name. */
    add(frames) {
      const name = `k${(count++).toString(36)}`;
      const useful = frames.filter(([, value], i) => value !== frames[i - 1]?.[1] || value !== frames[i + 1]?.[1]);
      const merged = [];
      for (const [time, value] of useful) {
        const at = percent(time);
        const last = merged.at(-1);
        if (last?.value === value && last.single) Object.assign(last, { at: `${last.at},${at}`, single: false });
        else merged.push({ at, value, single: true });
      }
      css += `@keyframes ${name}{${merged.map(({ at, value }) => `${at}{${value}}`).join('')}}`;
      return name;
    },
    /** Visible only between two moments. */
    window(from, to) {
      const frames = [[0, `opacity:${from <= 0 ? 1 : 0}`]];
      if (from > 0) frames.push([from, 'opacity:0'], [from + 0.01, 'opacity:1']);
      if (to < duration) frames.push([to, 'opacity:1'], [to + 0.01, 'opacity:0'], [duration, 'opacity:0']);
      else frames.push([duration, 'opacity:1']);
      return this.add(frames);
    },
    get css() { return css; },
  };
}

function strokeShapes({ layer, y, cells, from, to }) {
  const z = layer * HEIGHT;
  const width = 1 - 2 * INSET;
  const at = (target, ...point) => target.local(project(...point)).map((v) => num(v, 2)).join(' ');
  let tops = '';
  let fronts = '';
  let sides = '';
  for (const x of [...cells].reverse()) {
    tops += `M${at(TOP, x + INSET, y + 0.5, z + HEIGHT)}h${width}`;
    fronts += `M${at(FRONT, x + INSET, y + INSET, z + HEIGHT / 2)}h${width}`;
    sides += `M${at(SIDE, x + INSET, y + INSET, z + HEIGHT / 2)}v${width}`;
  }
  if (layer > 0) return path(sides, `class="s s${layer}"`) + path(fronts, `class="f f${layer}"`) + path(tops, `class="t t${layer}"`);
  // The plate is one solid slab, with a tile for every day.
  let slab = '';
  for (const [start, end] of runsOf(cells)) {
    slab += path(`M${at(SIDE, start, y, HEIGHT / 2)}v1`, 'class="s s0"')
      + path(`M${at(FRONT, start, y, HEIGHT / 2)}h${end - start}`, 'class="f f0"')
      + path(`M${at(TOP, start, y + 0.5, HEIGHT)}h${end - start}`, 'class="t p"');
  }
  return slab + path(tops, 'class="t t0"');
}

function runsOf(cells) {
  const runs = [];
  for (const x of cells) {
    if (runs.at(-1)?.[1] === x) runs.at(-1)[1]++;
    else runs.push([x, x + 1]);
  }
  return runs;
}

/** Outline of the material of a stroke; sliding it along x uncovers the stroke. */
function strokeOutline({ layer, y, from, to }) {
  const [z0, z1] = [layer * HEIGHT, (layer + 1) * HEIGHT];
  return polygon([[from, y + 1, z1], [to, y + 1, z1], [to, y, z1], [to, y, z0], [from, y, z0], [from, y + 1, z0]].map((p) => project(...p)));
}

function drawModel(plan, timeline) {
  let clips = '';
  let model = '';
  // Inside a layer: far rows first. Strokes were planned from front to back.
  const ordered = [...plan.strokes].sort((a, b) => a.layer - b.layer || b.y - a.y || b.from - a.from);
  ordered.forEach((stroke, index) => {
    // The extra bit keeps antialiased slivers of unprinted strokes off the plate.
    const length = (stroke.to - stroke.from + 0.15) * (stroke.reverse ? 1 : -1);
    const closed = `transform:${shift([length * X[0], length * X[1]])}`;
    const name = timeline.add([[0, closed], [stroke.start, closed], [stroke.end, 'transform:none'], [plan.duration, 'transform:none']]);
    clips += `<clipPath id="c${index}"><path d="${strokeOutline(stroke)}" style="animation-name:${name}"/></clipPath>`;
    model += `<g clip-path="url(#c${index})">${strokeShapes(stroke)}</g>`;
  });
  return { clips, model };
}

function monthLabels(calendar) {
  const starts = [];
  for (const day of calendar.days) {
    const month = Number(day.date.slice(5, 7)) - 1;
    if (starts.at(-1)?.month !== month) starts.push({ month, week: day.weekday === 0 || !starts.length ? day.week : day.week + 1 });
  }
  return starts.map(({ month, week: start }, index) => {
    const next = starts[index + 1]?.week ?? calendar.weeks;
    // A name needs three columns: near the end of the first half it moves to the
    // second one, and it is skipped when the next month leaves no room for it.
    const week = start < HALF_WEEKS && start > HALF_WEEKS - 3 ? HALF_WEEKS : start;
    const { x, y } = cellOf({ week, weekday: 6 });
    if (next - week < (index < starts.length - 1 ? 3 : 1) || x > HALF_WEEKS - 3) return '';
    return onBed(MONTHS[month].toUpperCase(), x + 0.1, y - 0.18, 0.17, 0.19, 'stroke="var(--label)"');
  }).join('');
}

/** The heater under the plate, visible only while plates are swapped. */
function heatingTrace() {
  const points = [];
  for (let y = BED.y0 + 1.4, left = true; y < BED.y1 - 0.8; y += 1.5, left = !left) {
    const ends = [BED.x0 + 1.2, BED.x1 - 1.2];
    points.push(...(left ? ends : ends.reverse()).map((x) => project(x, y, -0.14)));
  }
  return path(polygon(points).replace('z', ''), 'fill="none" stroke="#b0643a" stroke-width="2.2" stroke-linejoin="round"');
}

/** A pulsing outline on top of the busiest day. */
function bestMarker(best) {
  const { x, y } = cellOf(best);
  const z = (best.level + 1) * HEIGHT;
  const outline = polygon([[x, y], [x + 1, y], [x + 1, y + 1], [x, y + 1]].map(([px, py]) => project(px, py, z)));
  const ring = (color, width) => path(outline, `fill="none" stroke="${color}" stroke-width="${width}" stroke-linejoin="round"`);
  return `<g id="y">${ring('#0e131b', 5.5)}${ring('#fff', 2.8)}</g>`;
}

function drawSpool(x, y, z, color, flange) {
  const radius = 1.75;
  const ring = (cx, r) => Array.from({ length: 28 }, (_, i) => {
    const angle = (i / 28) * 2 * Math.PI;
    return project(cx, y + r * Math.cos(angle), z + r * Math.sin(angle));
  });
  const drum = (x0, x1, r, fill) => path(polygon(hull([...ring(x0, r), ...ring(x1, r)])), `fill="${fill}"`);
  let windings = '';
  for (let i = 1; i < 6; i++) windings += polygon(ring(x + 0.15 + i * 0.22, radius * 0.86)).replace('z', '');
  return drum(x + 1.5, x + 1.65, radius, shade(flange, 0.65))
    + drum(x + 0.15, x + 1.5, radius * 0.86, color)
    + `<g clip-path="url(#w${num(x, 1).replace(/\W/g, '_')})">${path(windings, `fill="none" stroke="${shade(color, 0.78)}" stroke-width="1.2"`)}</g>`
    + drum(x, x + 0.15, radius, flange)
    + path(polygon(ring(x, radius * 0.38)), `fill="#0f1217"`);
}

function drawToolhead() {
  const shell = { front: '#ff7a2f', side: '#c4501a', top: '#ffa062' };
  const metal = { front: '#8d97a8', side: '#666f7e', top: '#c3cbd6' };
  const p = project;
  const nozzle = polygon([p(-0.13, 0, 0), p(0.13, 0, 0), p(0.5, 0, 0.75), p(-0.5, 0, 0.75)]);
  const [fx, fy] = p(0, -1, 3.35);
  const fan = `matrix(${[...X, ...Z, fx, fy].map((v) => num(v, 3)).join()})`;
  return `<ellipse class="h" cx="4" cy="-3" rx="42" ry="18" fill="#05070a" fill-opacity=".2"/><ellipse class="h" rx="19" ry="10.5" fill="url(#hot)"/>`
    + path(nozzle, 'fill="#e8b04a"')
    + path(polygon([p(-0.13, 0, 0), p(-0.02, 0, 0), p(-0.18, 0, 0.75), p(-0.5, 0, 0.75)]), 'fill="#ffdf9a"')
    + box([-0.65, 0.65], [-0.45, 0.6], [0.75, 1.45], metal)
    + box([-0.4, 0.4], [-0.3, 0.4], [1.45, 2], { front: '#5a6373', side: '#444c59', top: '#5a6373' })
    + box([-1.5, 1.5], [-1, 1.2], [2, 4.7], shell)
    + `<g transform="${fan}"><circle r="1.1" fill="#1d222b"/><g class="r"><path d="M0 0L.9 .3A.95 .95 0 0 1 .5 .8zM0 0L-.7 .63A.95 .95 0 0 1-.95 .03zM0 0L-.18-.93A.95 .95 0 0 1 .43-.85z" fill="#98a3b5"/></g><circle r=".28" fill="#ff7a2f"/></g>`
    + box([-0.45, 0.45], [0, 0.8], [4.7, 5.2], metal);
}

export function render(calendar, { theme = 'light', palette = 'green' } = {}) {
  const colors = THEMES[theme];
  const filament = PALETTES[palette];
  if (!colors) throw new Error(`Unknown theme "${theme}".`);
  if (!filament) throw new Error(`Unknown palette "${palette}": use one of ${Object.keys(PALETTES).join(', ')}.`);

  const { x0, x1, y0, y1, rail, low, high } = FRAME;
  const plan = createPlan(calendar);
  const timeline = createTimeline(plan.duration);
  const { duration, printed, clear, layers } = plan;
  const { clips, model } = drawModel(plan, timeline);

  // Toolhead: the gantry moves along y, the head rides on it along x.
  const position = (axis, vector) => (point) => `transform:${shift([point[axis] * vector[0], point[axis] * vector[1]])}`;
  const track = (css) => [
    [0, css(plan.moves[0].from)],
    ...plan.moves.flatMap(({ start, end, from, to }) => [[start, css(from)], [end, css(to)]]),
    [duration, css(plan.moves.at(-1).to)],
  ];
  const gantryAt = position('y', Y);
  const headAt = position('x', X);

  // The filament tube is a unit curve stretched between the spools and the head.
  const anchor = project(FRAME.x0 + 14.75, FRAME.y1 + 1.5, high + 3.35);
  const tubeAt = ({ x, y }) => {
    const [tx, ty] = project(x, y + 0.4, 5.2 + HEIGHT);
    return `transform:${`translate(${num(anchor[0])}px,${num(anchor[1])}px)`} scale(${num(tx - anchor[0], 2)},${num(ty - anchor[1], 2)})`;
  };

  // The build plate drops by one layer at every change, then comes back up.
  const drop = (layer) => `transform:${shift([0, -layer * HEIGHT * Z[1]])}`;
  const last = layers.length - 1;
  const bedFrames = [[0, drop(0)]];
  layers.forEach(({ start }, layer) => {
    if (layer) bedFrames.push([start, drop(layer - 1)], [start + 0.25, drop(layer)]);
  });
  bedFrames.push([clear + 1.2, drop(last)], [duration, drop(0)]);

  // Plate change through the open rear: the finished plate leaves, a new one arrives.
  const slide = (y, opacity) => `opacity:${opacity};transform:${shift([y * Y[0], y * Y[1]])}`;
  const { loaded } = plan;
  const swap = [
    [0, slide(SLIDE, 0)], [loaded * 0.25, slide(SLIDE * 0.7, 1)], [loaded * 0.75, slide(0.8, 1)], [loaded * 0.95, slide(0, 1)],
    [clear, slide(0, 1)], [clear + 0.25, slide(0.8, 1)], [clear + 0.95, slide(SLIDE * 0.75, 1)], [clear + 1.2, slide(SLIDE, 0)], [duration, slide(SLIDE, 0)],
  ];

  // Filament color inside the tube follows the current layer.
  const feed = [[0, `stroke:${filament[0]}`]];
  layers.forEach(({ change }, layer) => {
    if (layer) feed.push([change - 0.05, `stroke:${filament[layer - 1]}`], [change + 0.05, `stroke:${filament[layer]}`]);
  });
  feed.push([clear, `stroke:${filament[last]}`], [clear + 0.01, `stroke:${filament[0]}`], [duration, `stroke:${filament[0]}`]);

  const primeLength = PRIME.to - PRIME.from;
  const primeName = timeline.add([[0, `stroke-dashoffset:${num(primeLength)}`], [plan.prime.start, `stroke-dashoffset:${num(primeLength)}`], [plan.prime.end, 'stroke-dashoffset:0'], [duration, 'stroke-dashoffset:0']]);

  const animate = (name) => `style="animation-name:${name}"`;

  // Display.
  const period = calendar.year ? `in ${calendar.year}` : 'in the last year';
  const total = `${number(calendar.total)} contribution${calendar.total === 1 ? '' : 's'} ${period}`;
  const panel = { x0: FRAME.x0 + 0.7, x1: FRAME.x1 - 0.7, z0: BODY.z0 + 0.35, z1: BODY.z1 - 0.3 };
  const fit = (content, dot, width) => Math.min(dot, width / textWidth(content));
  const left = panel.x0 + 0.6;
  const right = panel.x1 - 0.6;
  const line1 = panel.z1 - 0.42;
  const status = (content, dot, color) => onPanel(content, right, line1, dot, `stroke="${color}"`, 1);
  const name = `@${calendar.username}`;
  let display = onPanel(name, left, line1, fit(name, 0.205, 14.6), 'stroke="#fff"')
    + onPanel(total, left, line1 - 1.98, fit(total, 0.165, right - left), 'stroke="#a9b8cd"');
  layers.forEach(({ start }, layer) => {
    const end = layers[layer + 1]?.start ?? printed;
    const color = shade(filament[layer], layer ? 1.15 : 1.5);
    display += `<g class="o" ${animate(timeline.window(layer ? start : 0, end))}>${status(`Layer ${layer + 1}/${layers.length}`, 0.205, color)}</g>`;
  });
  const { best } = calendar;
  const doneColor = filament[3];
  if (best) {
    const date = `${MONTHS[Number(best.date.slice(5, 7)) - 1]} ${Number(best.date.slice(8))}`;
    const record = `Peak: ${number(best.count)} on ${date}`;
    display += `<g class="o" ${animate(timeline.window(printed, printed + DONE_SECONDS))}>${status('Done!', 0.205, doneColor)}</g>`
      + `<g ${animate(timeline.window(printed + DONE_SECONDS, clear))}>${status(record, fit(record, 0.205, 16.6), filament[4])}</g>`;
  } else {
    display += `<g ${animate(timeline.window(printed, clear))}>${status('Done!', 0.205, doneColor)}</g>`;
  }
  display += `<g class="o" ${animate(timeline.window(clear, duration))}>${status('Plate swap', 0.205, '#ffa062')}</g>`;
  const panelQuad = (x0, x1, z0, z1) => polygon([[x0, z0], [x1, z0], [x1, z1], [x0, z1]].map(([x, z]) => project(x, FRAME.y0, z)));

  const plastic = { front: colors.body, side: colors.bodySide, top: colors.bodyTop };
  const metal = { front: colors.frame, side: colors.frameSide, top: colors.frameTop };
    const post = (x, y) => box([x, x + rail], [y, y + rail], [BODY.z1, low], metal);

  const bedLines = [];
  for (let x = 0; x <= HALF_WEEKS; x += 3) bedLines.push(polygon([project(x, BED.y0 + 0.2, 0), project(x, BED.y1 - 0.2, 0)]).replace('z', ''));
  for (let y = 0; y <= DEPTH; y += 3) bedLines.push(polygon([project(BED.x0 + 0.2, y, 0), project(BED.x1 - 0.2, y, 0)]).replace('z', ''));

  const spoolX = (index) => x0 + 2.4 + index * 2.25;
  const spool = { y: y1 + 1.7, z: 7.7 };
  const shelf = { x0: spoolX(0) - 0.6, x1: spoolX(4) + 3.5, z0: high + 1.35, z1: high + 2.65 };
  const spools = filament.map((color, index) => drawSpool(spoolX(index), spool.y, spool.z, color, colors.flange)).reverse().join('');
  const orange = solid('#ff7a2f');
  const onShelf = (content, x, align) => {
    const dot = 0.145;
    return text(content, project(x, y1 - rail, shelf.z1 - 0.12), X.map((v) => v * dot), Z.map((v) => -v * dot), 'stroke="#fff"', align);
  };
  // A lamp in front of the spool that feeds the nozzle.
  const lampAt = (index) => `transform:${shift(project(spoolX(index) + 0.8, y1 - rail + 0.45, shelf.z1))}`;
  const lampFrames = [[0, lampAt(0)]];
  layers.forEach(({ change }, layer) => {
    if (layer) lampFrames.push([change - 0.01, lampAt(layer - 1)], [change, lampAt(layer)]);
  });
  lampFrames.push([clear, lampAt(last)], [clear + 0.01, lampAt(0)], [duration, lampAt(0)]);
  const legs = [shelf.x0 + 0.5, shelf.x1 - 1.2].map((x) => box([x, x + 0.7], [y1 - rail, y1], [high, shelf.z0], metal)).join('');
  const rack = legs
    + box([shelf.x0, shelf.x1], [y1 - rail, y1 + 3], [shelf.z0, shelf.z1], { ...metal, front: '#1a202b' })
    + spools
    + box([shelf.x0 + 0.3, shelf.x1 - 0.15], [y1 - 0.05, y1 + 0.3], [shelf.z1, shelf.z1 + 0.3], orange)
    + box([shelf.x1 - 1.25, shelf.x1 - 0.15], [y1 + 0.3, y1 + 2.1], [shelf.z1, shelf.z1 + 0.9], orange)
    + onShelf('Less', shelf.x0 + 0.4, 0) + onShelf('More', shelf.x1 - 0.4, 1)
    + `<ellipse id="a" rx="6.5" ry="4.6" fill="#fff" stroke="#1a202b" stroke-width="3.5"/>`;

  const [minX] = project(x0 - 0.8, y1 + 0.8, 0);
  const [maxX] = project(x1 + 0.8, y0 - 0.8, 0);
  const [, minY] = project(x1, y1, high);
  const [, maxY] = project(x0 - 0.8, y0 - 0.8, BODY.z0);
  const view = { x: minX - 4, y: Math.min(minY, project(spoolX(4), spool.y, spool.z)[1] - 1.75 * SCALE) - 6, right: maxX + 4, bottom: maxY + 4 };
  const size = { width: Math.round(view.right - view.x), height: Math.round(view.bottom - view.y) };

  const floor = [0.2, 0.5, 0.8].map((grow) => path(polygon([[x0 - grow, y0 - grow], [x1 + grow, y0 - grow], [x1 + grow, y1 + grow], [x0 - grow, y1 + grow]].map(([x, y]) => project(x, y, BODY.z0))), `fill="${colors.shadow}" opacity="${colors.shadowOpacity}"`)).join('');

  const primeStart = project(PRIME.x, PRIME.from, 0.1);

  const title = `${calendar.username}'s contributions ${period}, 3D printed`;
  const description = `${total}.${best ? ` Busiest day: ${best.date}, with ${number(best.count)}.` : ''} A 3D printer lays the calendar down layer by layer: the taller and brighter a day, the more contributions it had.`;

  const levels = filament.map((color, level) =>
    `.t${level}{stroke:url(#t${level})}.f${level}{stroke:${shade(color, 0.62)}}.s${level}{stroke:${shade(color, 0.45)}}`).join('');

  // Three extrusion lines on every tile.
  const beads = filament.map((color, level) =>
    `<linearGradient id="t${level}" gradientUnits="userSpaceOnUse" x2="0" y2="${num(1 / 3, 4)}" spreadMethod="repeat"><stop stop-color="${shade(color, 0.86)}"/><stop offset=".35" stop-color="${color}"/><stop offset=".75" stop-color="${shade(color, 1.08)}"/><stop offset="1" stop-color="${shade(color, 0.86)}"/></linearGradient>`).join('');

  const moving = {
    bed: timeline.add(bedFrames),
    model: timeline.add(swap),
    gantry: timeline.add(track(gantryAt)),
    head: timeline.add(track(headAt)),
    tube: timeline.add(track(tubeAt)),
    feed: timeline.add(feed),
    lamp: timeline.add(lampFrames),
    heat: timeline.add([[0, 'opacity:0'], [plan.loaded, 'opacity:0'], [plan.loaded + 0.3, 'opacity:1'], [printed, 'opacity:1'], [printed + 0.4, 'opacity:0'], [duration, 'opacity:0']]),
    progress: timeline.add([[0, 'stroke-dashoffset:1'], [printed, 'stroke-dashoffset:0'], [clear, 'stroke-dashoffset:0'], [clear + 0.4, 'stroke-dashoffset:1'], [duration, 'stroke-dashoffset:1']]),
  };
  if (best) {
    const frames = [[0, 'opacity:0'], [printed + DONE_SECONDS, 'opacity:0']];
    for (let pulse = 0; pulse < 5; pulse++) {
      const at = printed + DONE_SECONDS + pulse * 1.2;
      frames.push([at + 0.35, 'opacity:1'], [at + 0.8, 'opacity:1'], [at + 1.2, pulse < 4 ? 'opacity:.15' : 'opacity:1']);
    }
    frames.push([duration, 'opacity:1']);
    moving.best = timeline.add(frames);
  }
  const skew = layers.length > 1 ? layers[1].start * START_SKEW : 0;

  const css = `:root{--label:${colors.label}}`
    + `.x{fill:none;stroke-width:1.02}`
    + `.t,.f,.s{fill:none}.t{transform:${TOP.matrix};stroke-width:${1 - 2 * INSET}}.f{transform:${FRONT.matrix};stroke-width:${HEIGHT}}.s{transform:${SIDE.matrix};stroke-width:${HEIGHT}}`
    + `.t.p{stroke:${shade(filament[0], 0.62)};stroke-width:1}${levels}`
    // The tube is stretched, so its width cannot scale by itself: vw follows the size of the image.
    + `.o,.h{opacity:0}.l{fill:none;stroke:#cfd7e2;stroke-opacity:.6;stroke-width:.85vw;vector-effect:non-scaling-stroke}#e{stroke-opacity:1;stroke-width:.4vw}`
    + `#g{${gantryAt(PURGE)}}#n{${headAt(PURGE)}}#u{${tubeAt(PURGE)}}#b{${drop(last)}}#e{stroke:${filament[last]}}#a{${lampAt(last)}}`
    + `@media (prefers-reduced-motion:no-preference){`
    + `[style],#g,#n,#u,#b,#m,#e,#a,#y,.h,#q{animation:${num(duration, 2)}s linear -${num(skew, 2)}s infinite}`
    + `#b{animation-name:${moving.bed}}#m{animation-name:${moving.model}}#g{animation-name:${moving.gantry}}#n{animation-name:${moving.head}}`
    + `#u{animation-name:${moving.tube}}#e{animation-name:${moving.feed}}#a{animation-name:${moving.lamp}}.h{animation-name:${moving.heat}}#q{animation-name:${moving.progress}}${best ? `#y{animation-name:${moving.best}}` : ''}`
    + `.r{animation:r .5s linear infinite}@keyframes r{to{transform:rotate(360deg)}}${timeline.css}}`;

  const windingClips = filament.map((_, index) => {
    const x = spoolX(index);
    const ring = (cx) => Array.from({ length: 28 }, (_, i) => project(cx, spool.y + 1.5 * Math.cos((i / 14) * Math.PI), spool.z + 1.5 * Math.sin((i / 14) * Math.PI)));
    return `<clipPath id="w${num(x, 1).replace(/\W/g, '_')}"><path d="${polygon(hull([...ring(x + 0.15), ...ring(x + 1.5)]))}"/></clipPath>`;
  }).join('');

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${num(view.x)} ${num(view.y)} ${size.width} ${size.height}" width="${size.width}" height="${size.height}" role="img" aria-labelledby="title desc">`
    + `<title id="title">${escapeXml(title)}</title><desc id="desc">${escapeXml(description)}</desc>`
    + `<style>${css}</style>`
    + `<defs><radialGradient id="hot"><stop stop-color="#fff3c4"/><stop offset=".25" stop-color="#ffb13d" stop-opacity=".85"/><stop offset="1" stop-color="#ff5a1f" stop-opacity="0"/></radialGradient>${beads}${windingClips}${clips}</defs>`
    + floor
    + box([x0, x1], [y0, y1], [BODY.z0, BODY.z1], plastic)
    + path(panelQuad(panel.x0, panel.x1, panel.z0, panel.z1), 'fill="#0e131b"')
    + path(panelQuad(panel.x0, panel.x1, panel.z0, panel.z0 + 0.22), 'fill="#2a3342"')
    + `<path id="q" d="M${[project(panel.x0, y0, panel.z0 + 0.11), project(panel.x1, y0, panel.z0 + 0.11)].map((point) => point.map((v) => num(v)).join(' ')).join('L')}" pathLength="1" fill="none" stroke="${filament[2]}" stroke-width="3.4" stroke-dasharray="1 1"/>`
    + display
    + post(x1 - rail, y1 - rail) + post(x0, y1 - rail)
    + `<g id="b">${box([BED.x0 + 0.1, BED.x1 - 0.1], [BED.y0 + 0.3, BED.y1 - 0.1], [-0.5, -0.14], { front: '#11141a', side: '#11141a', top: '#15181e' })}`
    + heatingTrace()
    + `<g id="m">${box([BED.x0, BED.x1], [BED.y0, BED.y1], [-0.14, 0], { front: colors.bedEdge, side: colors.bedEdge, top: colors.bed })}`
    + path(bedLines.join(''), `fill="none" stroke="${colors.bedLine}" stroke-width=".8"`)
    + monthLabels(calendar)
    + `<path d="M${primeStart.map((v) => num(v)).join(' ')}l${[Y[0] * primeLength, Y[1] * primeLength].map((v) => num(v)).join(' ')}" pathLength="${num(primeLength)}" stroke-dasharray="${num(primeLength)}" fill="none" stroke="${filament[0]}" stroke-width="4" ${animate(primeName)}/>`
    + `${model}${best ? bestMarker(best) : ''}</g></g>`
    + box([x0, x1], [y1 - rail, y1], [low, high], metal)
    + rack
    + box([x0, x0 + rail], [y0, y1], [low, high], metal)
    + box([x1 - rail, x1], [y0, y1], [low, high], metal)
    + post(x1 - rail, y0) + post(x0, y0)
    + `<g id="u"><path class="l" d="M0 0C.45 0 1 .1 1 1"/><path class="l" id="e" d="M0 0C.45 0 1 .1 1 1"/></g>`
    + `<g id="g">`
    + box([x0 + 0.2, x1 - 0.2], [1.2, 2], [high + 0.05, high + 0.75], metal)
    + box([x1 - rail - 0.2, x1 + 0.2], [0.8, 2.4], [high, high + 0.9], orange)
    + box([x0 - 0.2, x0 + rail + 0.2], [0.8, 2.4], [high, high + 0.9], orange)
    + `<g id="n"><g transform="translate(0 ${num(HEIGHT * Z[1])})">${drawToolhead()}</g></g></g>`
    + `</svg>\n`;
  return { svg, plan, size };
}
