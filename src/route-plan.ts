// Pure logic of the "My day" panel. It feeds buildSheet and buildRoute (route.ts) and adds nothing to their rules,
// except that visits already in the past are left out, so the list starts from "now".
import { distance } from './data';
import { madridWall } from './hours';
import { buildRoute, type RouteStep } from './route';
import { buildSheet, encodeSheetHash, isoToday, type Area, type SheetDay, type SheetSelection } from './sheet';
import type { Coordinate, Need, Place } from './types';

export const ROUTE_NEEDS: Need[] = ['food', 'hygiene', 'rest'];
/** A window shorter than this after trimming is not worth walking to. */
export const MIN_USEFUL_MINUTES = 15;

export function nearestArea(areas: Area[], at: Coordinate): Area | null {
  let best: Area | null = null, bestDistance = Infinity;
  for (const area of areas) {
    const d = distance(at, area.centroid);
    if (d < bestDistance) { best = area; bestDistance = d; }
  }
  return best;
}

export const minutesOfDay = (now: Date): number => {
  const wall = madridWall(now);
  return wall.getUTCHours() * 60 + wall.getUTCMinutes();
};
const clock = (minutes: number) => `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
const parse = (value: string) => { const [h, m] = value.split(':').map(Number); return h * 60 + m; };

/** Cuts opening windows to start at "now" (rounded up to 5 minutes) and drops windows that are over or too short. */
export function trimWindow(window: string, nowMinutes: number): string | null {
  const parts = window.split('–');
  if (parts.length !== 2) return null;
  const to = parse(parts[1]);
  const from = Math.max(parse(parts[0]), Math.ceil(nowMinutes / 5) * 5);
  if (!Number.isFinite(from) || !Number.isFinite(to) || to - from < MIN_USEFUL_MINUTES) return null;
  return `${clock(from)}–${parts[1]}`;
}
export function trimDay(day: SheetDay, nowMinutes: number): SheetDay {
  return {
    ...day,
    groups: day.groups.map(({ need, rows }) => ({
      need,
      rows: rows.map(row => ({ ...row, windows: row.windows.map(w => trimWindow(w, nowMinutes)).filter((w): w is string => w !== null) }))
        .filter(row => row.windows.length > 0)
    }))
  };
}

export interface DayPlan { steps: RouteStep[]; selection: SheetSelection }
/** Today's route from now on for the chosen needs around an area. */
export function planDay(points: Place[], area: Area, needs: Need[], lang: SheetSelection['lang'], now = new Date()): DayPlan {
  const selection: SheetSelection = { lang, areaCode: area.code, needs: ROUTE_NEEDS.filter(n => needs.includes(n)), start: isoToday(now) };
  if (!selection.needs.length) return { steps: [], selection };
  const day = buildSheet(points, area, selection).days[0];
  return { steps: buildRoute(trimDay(day, minutesOfDay(now))), selection };
}

/** Link to the online 3-day sheet for the same choice (used by WhatsApp and the QR code). */
export function routeLink(selection: SheetSelection, base: string): string {
  const url = new URL(base);
  url.search = '';
  url.hash = encodeSheetHash(selection);
  return url.href;
}
