import type { Need, Place } from './types';
import type { SheetDay } from './sheet';

export const needIcons: Record<Need, string> = {
  food: '🍽️', rest: '🪑', hygiene: '🚿', charge: '🔌', storage: '🔐',
  women: '♀', dog: '🐾', papers: '▤', health: '✚'
};

export interface RouteStep {
  need: Need;
  place: Place;
  /** Suggested arrival, HH:MM. */
  arrive: string;
  /** Opening window the arrival belongs to, HH:MM–HH:MM. */
  window: string;
  walkMinutes: number | null;
  address: string;
  /** False when no gap-free slot was left and the step overlaps the previous one. */
  fits: boolean;
}

/** Minutes a visit is planned to take. */
export const VISIT_MINUTES = 45;
export const WHATSAPP_LIMIT = 600;

const toMinutes = (clock: string) => {
  const [h, m] = clock.split(':').map(Number);
  return h * 60 + m;
};
export const toClock = (minutes: number) =>
  [Math.floor(minutes / 60) % 24, minutes % 60].map(n => String(n).padStart(2, '0')).join(':');
function parseWindow(window: string): [number, number] | null {
  const parts = window.split('–');
  if (parts.length !== 2) return null;
  const from = toMinutes(parts[0]);
  const to = toMinutes(parts[1]);
  return Number.isFinite(from) && Number.isFinite(to) && to > from ? [from, to] : null;
}

interface Option { need: Need; row: SheetDay['groups'][number]['rows'][number]; window: string; from: number; to: number }

/**
 * One list for one day, ordered by time. Each need gets its nearest open place
 * (the first row of buildSheet). Steps are placed one after another so that
 * visits do not overlap; a need without an open place that day is skipped.
 */
export function buildRoute(day: SheetDay): RouteStep[] {
  const pending = new Map<Need, Option[]>();
  for (const { need, rows } of day.groups) {
    const options: Option[] = [];
    // Nearest place first; the others are fallbacks when it leaves no free slot.
    for (const row of rows) {
      for (const window of row.windows) {
        const parsed = parseWindow(window);
        if (parsed) options.push({ need, row, window, from: parsed[0], to: parsed[1] });
      }
    }
    if (options.length) pending.set(need, options);
  }
  const steps: RouteStep[] = [];
  let cursor = 0;
  while (pending.size) {
    let best: { option: Option; arrive: number; fits: boolean; rank: number } | null = null;
    for (const [, options] of pending) {
      for (const option of options) {
        const arrive = Math.max(cursor, option.from);
        const fits = arrive + VISIT_MINUTES <= option.to;
        if (!fits) continue;
        const rank = day.groups.find(g => g.need === option.need)!.rows.indexOf(option.row);
        if (!best || arrive < best.arrive || (arrive === best.arrive && rank < best.rank)) best = { option, arrive, fits, rank };
      }
    }
    if (!best) {
      // Nothing fits after the cursor: keep the remaining needs, earliest window first, overlap allowed.
      const rest = [...pending.values()].map(options => [...options].sort((a, b) => a.from - b.from)[0])
        .sort((a, b) => a.from - b.from || a.to - b.to);
      const option = rest[0];
      best = { option, arrive: option.from, fits: false, rank: 0 };
    }
    const { option, arrive, fits } = best;
    const p = option.row.place.properties;
    steps.push({
      need: option.need, place: option.row.place, arrive: toClock(arrive), window: option.window,
      walkMinutes: option.row.walkMinutes, address: p.address, fits
    });
    pending.delete(option.need);
    cursor = Math.max(cursor, arrive + VISIT_MINUTES);
  }
  return steps;
}

export interface WhatsAppCopy { routeTitle: string }

/** Short plain-text card with emoji icons. At most WHATSAPP_LIMIT characters. */
export function buildWhatsAppText(steps: RouteStep[], copy: WhatsAppCopy, dateLabel: string, url: string): string {
  const compose = (list: RouteStep[], withAddress: boolean) => [
    `${copy.routeTitle} · ${dateLabel}`,
    ...list.map(s => `${needIcons[s.need]} ${s.arrive} ${s.place.properties.name}` +
      (withAddress && s.address ? `, ${s.address}` : '')),
    url
  ].join('\n');
  let list = steps;
  let text = compose(list, true);
  if (text.length > WHATSAPP_LIMIT) text = compose(list, false);
  while (text.length > WHATSAPP_LIMIT && list.length > 1) {
    list = list.slice(0, -1);
    text = compose(list, false);
  }
  return text;
}

export function whatsAppUrl(text: string): string {
  return 'https://wa.me/?text=' + encodeURIComponent(text);
}
