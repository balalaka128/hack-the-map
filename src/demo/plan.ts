// Prepared "eat, then shower" route for the room demo. Pure logic: the link parameter and the plan.
// The plan is not hard-coded: it is the normal "My day" planner (planDay) run for a fixed set of needs at a
// fixed morning hour, so the demo always shows real places that are open on the day it is opened.
import { minutesOfDay, planDay, type DayPlan } from '../route-plan';
import type { RouteStep } from '../route';
import type { Area, SheetLang } from '../sheet';
import type { Place } from '../types';

export const DEMO_IDS = ['eat-shower'] as const;
export type DemoId = typeof DEMO_IDS[number];
/** Areas tried in this order (el Raval, Barri Gòtic, Sant Pere, Barceloneta), then all the others. */
export const DEMO_AREAS = ['1', '2', '4', '3'];
/** Madrid hours tried for "now"; the first one that gives food and then a shower wins. */
export const DEMO_HOURS = [10, 9, 11, 8, 13, 15];

/** `?demo=eat-shower` -> the demo id; anything else -> null. */
export function parseDemo(search: string): DemoId | null {
  const value = new URLSearchParams(search).get('demo')?.trim().toLowerCase();
  return DEMO_IDS.find(id => id === value) ?? null;
}
/** Link the room QR code points to. */
export function demoLink(origin: string, id: DemoId = 'eat-shower'): string {
  return `${origin.replace(/\/+$/, '')}/?demo=${id}`;
}
/** `now` moved to the given Madrid wall-clock hour of the same Madrid day. */
export function atMadridHour(now: Date, hour: number): Date {
  return new Date(now.getTime() + (hour * 60 - minutesOfDay(now)) * 60000);
}
/** The two demo steps: a meal, then a shower after it. Null when the plan has no such pair. */
export function eatThenShower(steps: RouteStep[]): RouteStep[] | null {
  const food = steps.findIndex(s => s.need === 'food' && s.fits);
  if (food < 0) return null;
  const shower = steps.findIndex((s, i) => i > food && s.need === 'hygiene' && s.fits);
  return shower < 0 ? null : [steps[food], steps[shower]];
}
export interface DemoPlan { steps: RouteStep[]; plan: DayPlan; area: Area }

export function demoPlan(points: Place[], areas: Area[], lang: SheetLang, now = new Date()): DemoPlan | null {
  const order = [...DEMO_AREAS.map(c => areas.find(a => a.code === c)), ...areas].filter((a): a is Area => Boolean(a));
  const seen = new Set<string>();
  for (const area of order) {
    if (seen.has(area.code)) continue;
    seen.add(area.code);
    for (const hour of DEMO_HOURS) {
      const plan = planDay(points, area, ['food', 'hygiene'], lang, atMadridHour(now, hour));
      const steps = eatThenShower(plan.steps);
      if (steps) return { steps, plan, area };
    }
  }
  return null;
}
