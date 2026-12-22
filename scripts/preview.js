// Renders every sample calendar to a folder, to try changes without calling GitHub:
//   node scripts/preview.js [folder]
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { render } from '../src/render.js';
import { samples } from '../test/samples.js';

const folder = process.argv[2] ?? 'preview';
mkdirSync(folder, { recursive: true });
for (const [name, create] of Object.entries(samples)) {
  for (const theme of ['light', 'dark']) {
    const { svg, plan, size } = render(create(), { theme });
    writeFileSync(join(folder, `${name}-${theme}.svg`), svg);
    console.log(`${name}-${theme}.svg  ${size.width}x${size.height}  ${(svg.length / 1024).toFixed(0)} KB  print ${plan.printed.toFixed(1)}s  loop ${plan.duration.toFixed(1)}s`);
  }
}
