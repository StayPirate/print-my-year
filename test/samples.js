// Deterministic calendars for the tests and for the local preview.
import { createCalendar } from '../src/calendar.js';

function daysOf(year) {
  const days = [];
  for (let time = Date.UTC(year, 0, 1); new Date(time).getUTCFullYear() === year; time += 86_400_000) {
    days.push(new Date(time).toISOString().slice(0, 10));
  }
  return days;
}

function random(seed) {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return state / 4294967296;
  };
}

function build(username, year, countOf) {
  const next = random(year);
  const counts = daysOf(year).map((date, index) => ({ date, count: countOf(index, new Date(`${date}T00:00:00Z`).getUTCDay(), next) }));
  const max = Math.max(...counts.map((day) => day.count));
  const days = counts.map((day) => ({ ...day, level: day.count && Math.min(4, Math.ceil((day.count / max) * 4)) }));
  return createCalendar({ username, year, days });
}

const typical = (index, weekday, next) => {
  const season = 0.55 + 0.45 * Math.sin(index / 23);
  const active = next() < (weekday % 6 ? 0.8 : 0.3) * season + 0.1;
  return active ? Math.ceil(next() ** 1.8 * 18 * season + 0.5) : 0;
};

export const samples = {
  typical: () => build('octocat', 2025, typical),
  empty: () => build('octocat', 2023, () => 0),
  sparse: () => build('octocat', 2025, (index) => ({ 40: 1, 41: 3, 200: 1, 333: 2 })[index] ?? 0),
  full: () => build('a-very-long-github-username-of-39-chars', 2025, (index, weekday, next) => 1 + Math.floor(next() * 140)),
  leap: () => build('octocat', 2024, typical),
  // A leap year that starts on a Saturday needs 54 columns, the most possible.
  leap54: () => build('octocat', 2028, typical),
};
