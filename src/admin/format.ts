import type { Fields, PanelService } from '../shared/overrides';
import { dayName, t } from './i18n';
import { parseWeek, summarize } from './hours';

/** Hours that apply to one service (its own, else the place's, else any). */
export function hoursOf(f: Fields, svc?: PanelService): string {
  return (svc && f.serviceHours?.[svc]) || f.hours || Object.values(f.serviceHours ?? {}).find(Boolean) || '';
}
export function hoursLines(osm: string): string[] {
  if (!osm) return [];
  if (osm === 'off') return [t('hours.closed')];
  const week = parseWeek(osm);
  if (!week) return [osm];
  return summarize(week, [0, 1, 2, 3, 4, 5, 6].map(i => dayName(i, 'short'))).map(l => `${l.days}: ${l.text}`);
}
export const hoursText = (osm: string) => hoursLines(osm).join(' · ') || t('hours.none');
export const serviceNames = (list: readonly PanelService[]) => list.map(s => t('svc.' + s)).join(', ') || t('hours.none');
export const noteText = (f: Fields) => (f.note.trim() ? `${f.note.trim()} (${t(f.notePublic ? 'note.visible' : 'note.hidden')})` : t('hours.none'));
