// Entry point of the action.
import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fetchCalendar } from './calendar.js';
import { createClient, publish } from './publish.js';
import { render } from './render.js';

const { env } = process;
const input = (name) => (env[`INPUT_${name.toUpperCase()}`] ?? '').trim();
const append = (file, text) => file && appendFileSync(file, `${text}\n`);

export function embedSnippet({ repository, branch, username }) {
  const base = `https://raw.githubusercontent.com/${repository}/${branch}`;
  return `<a href="https://github.com/StayPirate/print-my-year">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="${base}/dark.svg">
    <img alt="${username}'s contributions, printed by a 3D printer" src="${base}/light.svg">
  </picture>
</a>`;
}

async function main() {
  const token = input('token');
  const username = input('username') || env.GITHUB_REPOSITORY_OWNER;
  const palette = input('palette') || 'green';
  const branch = input('branch');
  const repository = env.GITHUB_REPOSITORY;
  if (!username) throw new Error('The "username" input is empty.');

  const calendar = await fetchCalendar({ username, year: input('year'), token, apiUrl: env.GITHUB_GRAPHQL_URL });
  const active = calendar.days.filter((day) => day.count > 0).length;
  console.log(`Read ${calendar.days.length} days of @${calendar.username}, from ${calendar.days[0].date} to ${calendar.days.at(-1).date}: ${calendar.total} contributions on ${active} days.`);

  const folder = resolve(env.GITHUB_WORKSPACE ?? '.', input('path') || 'print-my-year');
  mkdirSync(folder, { recursive: true });
  const files = {};
  for (const theme of ['light', 'dark']) {
    const { svg, plan } = render(calendar, { theme, palette });
    files[`${theme}.svg`] = svg;
    writeFileSync(join(folder, `${theme}.svg`), svg);
    append(env.GITHUB_OUTPUT, `${theme}=${join(folder, `${theme}.svg`)}`);
    console.log(`Sliced ${theme}.svg: ${plan.layers.length} layers, ${plan.strokes.length} strokes, ${Math.round(plan.duration)} s per loop, ${Math.round(svg.length / 1024)} KB.`);
  }
  append(env.GITHUB_OUTPUT, `total=${calendar.total}`);

  if (!branch) {
    console.log(`No branch given: the files stay in ${folder}.`);
    return;
  }
  const changed = await publish({
    api: createClient({ token, apiUrl: env.GITHUB_API_URL }),
    repository,
    branch,
    files,
    message: `Print the contributions of ${calendar.username}`,
  });
  console.log(changed ? `Published to the branch "${branch}" of ${repository}.` : `The branch "${branch}" is already up to date.`);
  const snippet = embedSnippet({ repository, branch, username: calendar.username });
  console.log(`\nPaste this into your README:\n\n${snippet}\n`);
  append(env.GITHUB_STEP_SUMMARY, `### Your year is printed\n\n${snippet}\n\nPaste this into your README:\n\n\`\`\`html\n${snippet}\n\`\`\``);
}

if (env.GITHUB_ACTIONS && process.argv[1] === import.meta.filename) {
  main().catch((error) => {
    console.log(`::error title=Print My Year::${error.message.replace(/%/g, '%25').replace(/\r?\n/g, '%0A')}`);
    process.exitCode = 1;
  });
}
