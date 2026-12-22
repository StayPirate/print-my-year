import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createCalendar, dateRange, fetchCalendar } from '../src/calendar.js';

const now = new Date('2026-06-15T10:00:00Z');
const reply = (body, status = 200) => async () => new Response(JSON.stringify(body), { status });

test('date ranges', () => {
  assert.deepEqual(dateRange('', now), {});
  assert.deepEqual(dateRange('2024', now), { from: '2024-01-01T00:00:00Z', to: '2024-12-31T23:59:59.000Z' });
  assert.equal(dateRange('2026', now).to, now.toISOString());
  for (const year of ['2027', '1999', 'last', '2024.5']) assert.throws(() => dateRange(year, now), /Invalid year/);
});

test('reads and places the days', async () => {
  let request;
  const calendar = await fetchCalendar({
    username: 'octocat',
    token: 'secret',
    fetch: async (url, options) => {
      request = { url, ...options };
      return reply({
        data: { user: { login: 'Octocat', contributionsCollection: { contributionCalendar: { totalContributions: 9, weeks: [
          { contributionDays: [{ date: '2025-01-03', contributionCount: 0, contributionLevel: 'NONE' }, { date: '2025-01-04', contributionCount: 2, contributionLevel: 'FIRST_QUARTILE' }] },
          { contributionDays: [{ date: '2025-01-05', contributionCount: 7, contributionLevel: 'FOURTH_QUARTILE' }] },
        ] } } } },
      })();
    },
  });
  assert.equal(request.url, 'https://api.github.com/graphql');
  assert.equal(request.headers.authorization, 'Bearer secret');
  assert.equal(calendar.username, 'Octocat');
  assert.equal(calendar.total, 9);
  assert.equal(calendar.weeks, 2);
  assert.deepEqual(calendar.days.map(({ week, weekday, level }) => [week, weekday, level]), [[0, 5, 0], [0, 6, 1], [1, 0, 4]]);
  assert.equal(calendar.best.date, '2025-01-05');
});

test('explains what went wrong', async () => {
  const base = { username: 'octocat', token: 'secret' };
  await assert.rejects(fetchCalendar({ ...base, username: 'no spaces' }), /Invalid GitHub username/);
  await assert.rejects(fetchCalendar({ ...base, token: '' }), /No token/);
  await assert.rejects(fetchCalendar({ ...base, fetch: reply({}, 502) }), /502/);
  await assert.rejects(fetchCalendar({ ...base, fetch: reply({ data: { user: null }, errors: [{ message: 'Could not resolve' }] }) }), /Could not resolve/);
  assert.throws(() => createCalendar({ username: 'octocat', days: [] }), /empty calendar/);
});
