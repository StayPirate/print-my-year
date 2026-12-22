// Loads an SVG the way a README does, inside <img>, in every engine Playwright offers:
//   node scripts/browsers.js light.svg output-folder
// Fails when an engine shows a still image, or moves although reduced motion is on.
import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import * as playwright from 'playwright';

const [file, folder = 'browsers'] = process.argv.slice(2);
const source = `data:image/svg+xml;base64,${readFileSync(file).toString('base64')}`;
mkdirSync(folder, { recursive: true });

// Emulated media features do not reach images, so each engine needs its own real switch.
const REDUCED = {
  chromium: { args: ['--force-prefers-reduced-motion'] },
  firefox: { firefoxUserPrefs: { 'ui.prefersReducedMotion': 1 } },
};

async function frames(engine, options, seconds, name) {
  const browser = await playwright[engine].launch(options);
  const page = await browser.newPage({ viewport: { width: 860, height: 680 }, reducedMotion: null });
  await page.setContent(`<body style="margin:8px"><img src="${source}" style="max-width:100%">`);
  const shots = [];
  let elapsed = 0;
  for (const second of seconds) {
    await page.waitForTimeout((second - elapsed) * 1000);
    elapsed = second;
    shots.push(await page.screenshot({ path: join(folder, `${engine}-${name}-${second}s.png`) }));
  }
  await browser.close();
  return shots;
}

let failed = false;
for (const engine of ['chromium', 'firefox', 'webkit']) {
  const moving = await frames(engine, {}, [2, 12, 33], 'motion');
  const animated = !moving[0].equals(moving[1]) && !moving[1].equals(moving[2]);
  let still = 'not checked';
  if (REDUCED[engine]) {
    const reduced = await frames(engine, REDUCED[engine], [1, 3], 'reduced');
    still = reduced[0].equals(reduced[1]);
  }
  console.log(`${engine}: animated=${animated} still with reduced motion=${still}`);
  if (!animated || still === false) failed = true;
}
process.exitCode = failed ? 1 : 0;
