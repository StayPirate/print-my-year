import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { createPlan, LAYERS } from '../src/plan.js';
import { render } from '../src/render.js';
import { PALETTES } from '../src/themes.js';
import { samples } from './samples.js';

/** Minimal well-formedness check: every tag is closed in order, every attribute quoted. */
function parse(svg) {
  const stack = [];
  const elements = [];
  const rest = svg.replace(/<(\/?)([a-zA-Z]+)((?:\s+[\w:-]+="[^"<]*")*)\s*(\/?)>/g, (_, close, name, attributes, empty) => {
    if (close) assert.equal(stack.pop(), name);
    else {
      elements.push({ name, attributes: Object.fromEntries([...attributes.matchAll(/([\w:-]+)="([^"]*)"/g)].map((m) => [m[1], m[2]])) });
      if (!empty) stack.push(name);
    }
    return '';
  });
  assert.deepEqual(stack, []);
  assert.ok(!/[<>]/.test(rest), 'stray markup');
  return elements;
}

const cases = {
  empty: { days: 365, weeks: 53, layers: 1 },
  sparse: { days: 365, weeks: 53, layers: 5 },
  full: { days: 365, weeks: 53, layers: 5 },
  leap: { days: 366, weeks: 53, layers: 5 },
  leap54: { days: 366, weeks: 54, layers: 5 },
  typical: { days: 365, weeks: 53, layers: 5 },
};

for (const [name, expected] of Object.entries(cases)) {
  describe(`${name} year`, () => {
    const calendar = samples[name]();
    const plan = createPlan(calendar);

    test('has the expected shape', () => {
      assert.equal(calendar.days.length, expected.days);
      assert.equal(calendar.weeks, expected.weeks);
      assert.equal(plan.layers.length, expected.layers);
    });

    test('prints every day exactly up to its level', () => {
      const printed = Array.from({ length: LAYERS }, () => new Set());
      for (const { layer, y, cells } of plan.strokes) {
        for (const x of cells) {
          assert.ok(!printed[layer].has(`${x},${y}`), 'printed twice');
          printed[layer].add(`${x},${y}`);
        }
      }
      printed.forEach((cells, layer) => {
        assert.equal(cells.size, calendar.days.filter((day) => day.level >= layer).length);
      });
    });

    test('never prints in the air, and never moves two ways at once', () => {
      const below = new Set();
      for (const { layer, y, cells } of plan.strokes) {
        for (const x of cells) {
          if (layer) assert.ok(below.has(`${layer - 1},${x},${y}`));
          below.add(`${layer},${x},${y}`);
        }
      }
      plan.moves.forEach((move, i) => {
        assert.ok(move.end > move.start);
        if (i) {
          assert.ok(move.start >= plan.moves[i - 1].end - 1e-9);
          assert.deepEqual(move.from, plan.moves[i - 1].to);
        }
      });
    });

    test('the nozzle is over the material while it is deposited', () => {
      for (const stroke of plan.strokes) {
        const move = plan.moves.find(({ start }) => Math.abs(start - stroke.start) < 1e-9);
        assert.equal(move.from.x, stroke.reverse ? stroke.to : stroke.from);
        assert.equal(move.to.x, stroke.reverse ? stroke.from : stroke.to);
        assert.equal(move.to.y, stroke.y + 0.5);
        assert.ok(Math.abs(move.end - stroke.end) < 1e-9);
      }
    });

    for (const theme of ['light', 'dark']) {
      const { svg } = render(calendar, { theme });

      test(`${theme}: is a well-formed, reasonably small SVG`, () => {
        const [root] = parse(svg);
        assert.equal(root.name, 'svg');
        assert.equal(root.attributes.xmlns, 'http://www.w3.org/2000/svg');
        assert.ok(!/NaN|undefined|Infinity/.test(svg));
        assert.ok(svg.length < 220 * 1024, `${svg.length} bytes`);
      });

      test(`${theme}: has no scripts and no external resources`, () => {
        const allowed = new Set(['svg', 'title', 'desc', 'style', 'defs', 'radialGradient', 'linearGradient', 'stop', 'clipPath', 'path', 'g', 'ellipse', 'circle']);
        for (const { name: tag, attributes } of parse(svg)) {
          assert.ok(allowed.has(tag), `unexpected <${tag}>`);
          for (const attribute of Object.keys(attributes)) {
            assert.ok(!/^on|href|^src/i.test(attribute), `unexpected attribute ${attribute}`);
          }
        }
        for (const [, target] of svg.matchAll(/url\(([^)]*)\)/g)) assert.match(target, /^#/);
        assert.deepEqual(svg.match(/https?:[^"]*/g), ['http://www.w3.org/2000/svg']);
        assert.ok(!/@import|@font-face|font-family|javascript:|data:|<!|<\?/i.test(svg));
      });

      test(`${theme}: every local reference exists`, () => {
        const ids = parse(svg).map(({ attributes }) => attributes.id).filter(Boolean);
        assert.equal(new Set(ids).size, ids.length, 'duplicate id');
        for (const [, id] of svg.matchAll(/url\(#([^)]*)\)/g)) assert.ok(ids.includes(id), id);
        for (const [, animation] of svg.matchAll(/animation-name:(\w+)/g)) assert.ok(svg.includes(`@keyframes ${animation}{`), animation);
      });

      test(`${theme}: moves only when motion is welcome`, () => {
        const css = svg.match(/<style>(.*)<\/style>/s)[1];
        const [still] = css.split('@media (prefers-reduced-motion:no-preference){');
        assert.ok(still.length < css.length);
        assert.ok(!/animation|@keyframes|transition/.test(still));
        assert.ok(!/<animate|<set/.test(svg));
      });
    }
  });
}

test('the busiest day is announced, unless the year is empty', () => {
  assert.match(render(samples.sparse()).svg, /Busiest day: 2025-02-11, with 3\./);
  assert.ok(!render(samples.empty()).svg.includes('Busiest day'));
});

test('every palette renders, unknown options are rejected', () => {
  for (const palette of Object.keys(PALETTES)) assert.ok(render(samples.sparse(), { palette }).svg.includes(PALETTES[palette][4]));
  assert.throws(() => render(samples.sparse(), { palette: 'plaid' }), /Unknown palette/);
  assert.throws(() => render(samples.sparse(), { theme: 'sepia' }), /Unknown theme/);
});

test('user-provided text is escaped', () => {
  const calendar = { ...samples.sparse(), username: '<script>"x"' };
  assert.ok(!render(calendar).svg.includes('<script'));
});
