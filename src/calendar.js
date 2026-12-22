// Reads a contribution calendar from GitHub and normalizes it.
const LEVELS = {
  NONE: 0,
  FIRST_QUARTILE: 1,
  SECOND_QUARTILE: 2,
  THIRD_QUARTILE: 3,
  FOURTH_QUARTILE: 4,
};

const QUERY = `query ($login: String!, $from: DateTime, $to: DateTime) {
  user(login: $login) {
    login
    contributionsCollection(from: $from, to: $to) {
      contributionCalendar {
        totalContributions
        weeks { contributionDays { date contributionCount contributionLevel } }
      }
    }
  }
}`;

/** The `from` and `to` of a request; empty for the last 12 months. */
export function dateRange(year, now = new Date()) {
  if (!year) return {};
  const value = Number(year);
  if (!/^\d{4}$/.test(String(year)) || value < 2005 || value > now.getUTCFullYear()) {
    throw new Error(`Invalid year "${year}": use a year from 2005 to ${now.getUTCFullYear()}, or leave it empty for the last 12 months.`);
  }
  const end = new Date(`${value}-12-31T23:59:59Z`);
  return { from: `${value}-01-01T00:00:00Z`, to: (end < now ? end : now).toISOString() };
}

export async function fetchCalendar({ username, year, token, apiUrl = 'https://api.github.com/graphql', fetch = globalThis.fetch, now }) {
  if (!/^[a-z\d](?:[a-z\d]|[-_](?=[a-z\d])){0,38}$/i.test(username)) {
    throw new Error(`Invalid GitHub username "${username}".`);
  }
  if (!token) throw new Error('No token available: pass the "token" input or run inside GitHub Actions.');
  const response = await fetch(apiUrl, {
    method: 'POST',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json', 'user-agent': 'print-my-year' },
    body: JSON.stringify({ query: QUERY, variables: { login: username, ...dateRange(year, now) } }),
  });
  if (!response.ok) throw new Error(`GitHub answered ${response.status} ${response.statusText} while reading the calendar.`);
  const { data, errors } = await response.json();
  if (!data?.user) {
    throw new Error(errors?.length ? `GitHub could not read the calendar: ${errors.map((e) => e.message).join('; ')}` : `GitHub user "${username}" not found.`);
  }
  const { contributionCalendar } = data.user.contributionsCollection;
  const days = contributionCalendar.weeks.flatMap((week) => week.contributionDays).map((day) => ({
    date: day.date,
    count: day.contributionCount,
    level: LEVELS[day.contributionLevel] ?? 0,
  }));
  return createCalendar({ username: data.user.login, year, days, total: contributionCalendar.totalContributions });
}

/** Places days on the grid: `week` is the column, `weekday` the row (0 is Sunday). */
export function createCalendar({ username, year, days, total }) {
  if (!days.length) throw new Error('GitHub returned an empty calendar.');
  const sorted = [...days].sort((a, b) => a.date.localeCompare(b.date));
  const first = Date.parse(`${sorted[0].date}T00:00:00Z`);
  const offset = new Date(first).getUTCDay();
  const placed = sorted.map((day) => {
    const time = Date.parse(`${day.date}T00:00:00Z`);
    const slot = Math.round((time - first) / 86_400_000) + offset;
    return { ...day, week: Math.floor(slot / 7), weekday: slot % 7 };
  });
  return {
    username,
    year: year ? Number(year) : null,
    total: total ?? placed.reduce((sum, day) => sum + day.count, 0),
    weeks: placed.at(-1).week + 1,
    days: placed,
    // The most recent one wins a tie.
    best: placed.reduce((best, day) => (day.count > 0 && day.count >= (best?.count ?? 0) ? day : best), null),
  };
}
