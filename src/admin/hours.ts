/** Weekly schedule <-> OSM opening_hours (the subset the panel can edit: plain weekdays and time windows). */
export type Win = [from: string, to: string];
export type Week = Win[][]; // index 0 = Monday ... 6 = Sunday
export const DAY_CODES = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'] as const;
export const emptyWeek = (): Week => [[], [], [], [], [], [], []];
const TIME = /^([01]?\d|2[0-4]):([0-5]\d)$/;
const pad = (t: string) => (t.length === 4 ? '0' + t : t);
const byStart = (a: Win, b: Win) => a[0].localeCompare(b[0]);

/** Returns the week, or null when the text uses syntax the panel cannot edit (months, holidays, weeks, conditions). */
export function parseWeek(osm: string): Week | null {
  const text = osm.trim();
  const week = emptyWeek();
  if (!text || text === 'off') return week;
  if (text === '24/7') return week.map(() => [['00:00', '24:00']] as Win[]);
  for (const rule of text.split(';').map(r => r.trim()).filter(Boolean)) {
    const m = /^([A-Za-z,\- ]+?)\s+((?:\d{1,2}:\d{2}-\d{1,2}:\d{2})(?:\s*,\s*\d{1,2}:\d{2}-\d{1,2}:\d{2})*)$/.exec(rule);
    if (!m) return null;
    const days: number[] = [];
    for (const part of m[1].split(',').map(x => x.trim())) {
      const r = /^([A-Z][a-z])(?:-([A-Z][a-z]))?$/.exec(part);
      if (!r) return null;
      const a = DAY_CODES.indexOf(r[1] as typeof DAY_CODES[number]), b = r[2] ? DAY_CODES.indexOf(r[2] as typeof DAY_CODES[number]) : a;
      if (a < 0 || b < 0) return null;
      for (let d = a; ; d = (d + 1) % 7) { days.push(d); if (d === b) break; if (days.length > 14) return null; }
    }
    const wins: Win[] = [];
    for (const span of m[2].split(',')) {
      const [from, to] = span.trim().split('-');
      if (!TIME.test(from) || !TIME.test(to)) return null;
      wins.push([pad(from), pad(to)]);
    }
    for (const d of days) week[d] = wins.map(w => [...w] as Win);
  }
  return week.map(day => [...day].sort(byStart));
}
const dayList = (days: number[]) => {
  const parts: string[] = [];
  for (let i = 0; i < days.length;) {
    let j = i;
    while (j + 1 < days.length && days[j + 1] === days[j] + 1) j++;
    parts.push(j - i >= 2 ? `${DAY_CODES[days[i]]}-${DAY_CODES[days[j]]}` : days.slice(i, j + 1).map(d => DAY_CODES[d]).join(','));
    i = j + 1;
  }
  return parts.join(',');
};
/** '' when no day is open. Equal days are grouped: `Mo-Fr 09:00-14:00; Sa 10:00-12:00`. */
export function buildOsm(week: Week): string {
  const groups = new Map<string, number[]>();
  week.forEach((day, d) => {
    const wins = day.filter(w => TIME.test(w[0]) && TIME.test(w[1]) && w[0] < w[1]).sort(byStart);
    if (!wins.length) return;
    const key = wins.map(w => `${pad(w[0])}-${pad(w[1])}`).join(',');
    groups.set(key, [...(groups.get(key) ?? []), d]);
  });
  return [...groups].map(([key, days]) => `${dayList(days)} ${key}`).join('; ');
}
export const isOpenAny = (week: Week) => week.some(d => d.length > 0);
const trimZero = (t: string) => t.replace(/^0(\d:)/, '$1');
/** Lines like `Mo-Fr: 9:00-14:00` for a preview; `names` are the 7 day names in order. */
export function summarize(week: Week, names: string[], joiner = ' · '): { days: string; text: string }[] {
  const groups = new Map<string, number[]>();
  week.forEach((day, d) => { if (day.length) { const key = day.map(w => `${trimZero(w[0])}–${trimZero(w[1])}`).join(joiner); groups.set(key, [...(groups.get(key) ?? []), d]); } });
  return [...groups].map(([text, days]) => {
    const label: string[] = [];
    for (let i = 0; i < days.length;) {
      let j = i;
      while (j + 1 < days.length && days[j + 1] === days[j] + 1) j++;
      label.push(j - i >= 2 ? `${names[days[i]]}–${names[days[j]]}` : days.slice(i, j + 1).map(d => names[d]).join(', '));
      i = j + 1;
    }
    return { days: label.join(', '), text };
  });
}
