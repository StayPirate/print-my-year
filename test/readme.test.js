import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { embedSnippet } from '../src/main.js';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const readme = read('README.md');

test('the workflow in the README is the one this repository runs', () => {
  const [, block] = readme.match(/```yaml\n(.*?)```/s);
  assert.equal(block, read('.github/workflows/print-my-year.yml'));
});

test('the snippet in the README is the one the action writes', () => {
  const [, block] = readme.match(/```html\n(.*?)\n```/s);
  const snippet = embedSnippet({ repository: 'YOUR_NAME/YOUR_NAME', branch: 'print-my-year' });
  assert.equal(block, snippet);
});

test('the README documents every input', () => {
  const inputs = read('action.yml').match(/inputs:\n(.*?)\noutputs:/s)[1].match(/^ {2}\w+/gm);
  assert.equal(inputs.length, 6);
  for (const input of inputs) assert.ok(readme.includes(`| \`${input.trim()}\` |`), input);
});
