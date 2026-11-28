import type { Place } from '../types';
import {
  CATEGORY_SERVICE, baseFields, loadOverrides, saveOverrides, type Fields, type JsonValue, type PanelService, type PlaceOverride, type Overrides
} from '../shared/overrides';

export type Role = 'equipo' | 'entidad' | 'admin';
export type Status = 'publicada' | 'revision' | 'borrador' | 'desactualizada';
export const ROLE_KEY = 'htm-admin-role', ENTITY_KEY = 'htm-admin-entity';
const STALE_MS = 365 * 24 * 3600 * 1000;

export const state = {
  places: [] as Place[], byId: new Map<string, Place>(), overrides: {} as Overrides,
  role: 'equipo' as Role, entityId: '', loaded: false, failed: false
};
const get = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
const put = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* storage may be disabled */ } };

export async function loadPlaces(): Promise<void> {
  try {
    const response = await fetch('/data/arrels.geojson');
    if (!response.ok) throw new Error('HTTP error');
    const data = await response.json() as { features?: Place[] };
    // Only the Arrels guide data (built from the Excel by tools/arrels_bdd.py). No contacts or internal notes are in it.
    const places = (data.features ?? []).filter(f => f?.properties?.id && f.properties.name).map(f => ({
      ...f, properties: { ...f.properties, address: f.properties.address ?? '', district: f.properties.district ?? '', needs: f.properties.needs ?? [] }
    }));
    state.places = places.sort((a, b) => a.properties.name.localeCompare(b.properties.name));
    state.byId = new Map(places.map(p => [p.properties.id, p]));
    state.loaded = true;
  } catch { state.failed = true; }
  refresh();
  const savedRole = get(ROLE_KEY);
  state.role = savedRole === 'entidad' || savedRole === 'admin' ? savedRole : 'equipo';
  const saved = get(ENTITY_KEY);
  state.entityId = saved && state.byId.has(saved) ? saved : (state.places.find(p => /sant pau/i.test(p.properties.name)) ?? state.places[0])?.properties.id ?? '';
}
export function refresh() { state.overrides = loadOverrides(); }
export function setRole(role: Role) { state.role = role; put(ROLE_KEY, role); }
export function setEntity(id: string) { state.entityId = id; put(ENTITY_KEY, id); }

export function statusOf(ov: PlaceOverride | undefined): Status {
  if (!ov) return 'publicada';
  if (ov.pending) return 'revision';
  if (ov.draft) return 'borrador';
  return Date.now() - Date.parse(ov.updatedAt) > STALE_MS ? 'desactualizada' : 'publicada';
}
/** The version the app shows today: the live override, or the guide data. */
export function liveFields(place: Place, ov?: PlaceOverride): Fields {
  return ov?.published ? pick(ov) : baseFields(place);
}
export const pick = (f: Fields): Fields => ({ hours: f.hours, ...(f.serviceHours ? { serviceHours: { ...f.serviceHours } } : {}), services: [...f.services], note: f.note, notePublic: f.notePublic });
/** What the editor opens with: the proposal, else the draft, else the live version. */
export function editFields(place: Place, ov: PlaceOverride | undefined, role: Role): Fields {
  const source = role === 'entidad' ? (ov?.pending ?? ov?.draft) : (ov?.draft ?? ov?.pending);
  return pick(source ?? liveFields(place, ov));
}
export const servicesOfPlace = (place: Place, ov?: PlaceOverride): PanelService[] => {
  const f = ov?.pending && !ov.published ? ov.pending : liveFields(place, ov);
  return f.services.length ? f.services : (place.properties.categories ?? [place.properties.category]).map(c => CATEGORY_SERVICE[c]).filter(Boolean);
};

// ---- writes: always read the latest storage first (another panel tab may have written) ----
function commit(id: string, change: (current: PlaceOverride | undefined) => PlaceOverride | null): boolean {
  const all = loadOverrides();
  const next = change(all[id]);
  if (next) all[id] = next; else delete all[id];
  const ok = saveOverrides(all);
  state.overrides = all;
  return ok;
}
const now = () => new Date().toISOString();
function blank(id: string, place: Place): PlaceOverride {
  return { ...pick(baseFields(place)), id, updatedAt: now(), published: false };
}
export interface Panel { [key: string]: JsonValue }
const withPanel = (o: PlaceOverride, panel?: Panel): PlaceOverride => (panel ? { ...o, panel } : o);

export function saveDraft(place: Place, fields: Fields, panel: Panel, by: 'equipo' | 'entidad'): boolean {
  const id = place.properties.id;
  return commit(id, cur => withPanel({ ...(cur ?? blank(id, place)), editedBy: by, draft: { ...pick(fields), at: now() } }, panel));
}
export function publish(place: Place, fields: Fields, panel: Panel): boolean {
  const id = place.properties.id;
  return commit(id, cur => {
    const { draft: _d, pending: _p, ...rest } = cur ?? blank(id, place);
    return withPanel({ ...rest, ...pick(fields), published: true, updatedAt: now(), editedBy: 'equipo', reviewMessage: undefined }, panel);
  });
}
export function sendToReview(place: Place, fields: Fields, panel: Panel): boolean {
  const id = place.properties.id;
  return commit(id, cur => {
    const { draft: _d, ...rest } = cur ?? blank(id, place);
    return withPanel({ ...rest, editedBy: 'entidad', pending: { ...pick(fields), at: now() }, reviewMessage: undefined }, panel);
  });
}
export type ChangeKey = 'hours' | 'services' | 'note';
/** Applies the accepted parts of a proposal and publishes. */
export function approve(place: Place, include: Record<ChangeKey, boolean>): boolean {
  const id = place.properties.id;
  return commit(id, cur => {
    if (!cur?.pending) return cur ?? null;
    const live = liveFields(place, cur), p = cur.pending;
    const merged: Fields = {
      hours: include.hours ? p.hours : live.hours, serviceHours: include.hours ? p.serviceHours : live.serviceHours,
      services: include.services ? p.services : live.services,
      note: include.note ? p.note : live.note, notePublic: include.note ? p.notePublic : live.notePublic
    };
    const { pending: _p, draft: _d, ...rest } = cur;
    return { ...rest, ...pick(merged), published: true, updatedAt: now(), reviewMessage: undefined };
  });
}
export function giveBack(place: Place, message: string): boolean {
  const id = place.properties.id;
  return commit(id, cur => {
    if (!cur) return null;
    const { pending: _p, ...rest } = cur;
    return { ...rest, reviewMessage: message.trim().slice(0, 1000) || undefined };
  });
}
/** Demo helper: two entity proposals so the review screen has something to show. */
export function seedReview(): number {
  const names = [/sant pau/i, /metzineres|santa anna/i];
  const chosen = names.map(rx => state.places.find(p => rx.test(p.properties.name))).filter((p): p is Place => Boolean(p));
  for (const p of state.places) if (chosen.length < 2 && !chosen.includes(p)) chosen.push(p);
  chosen.slice(0, 2).forEach((place, i) => {
    const base = liveFields(place, state.overrides[place.properties.id]);
    const next: Fields = i === 0
      ? { ...base, hours: 'Mo-Fr 08:30-14:30', serviceHours: undefined, note: 'Ropero los martes y jueves por la tarde.', notePublic: true }
      : { ...base, hours: 'Mo-Sa 09:00-13:00', serviceHours: undefined, services: [...new Set([...base.services, 'higiene' as PanelService])], note: 'Pregunta en recepción por el espacio para mujeres.', notePublic: true };
    sendToReview(place, next, state.overrides[place.properties.id]?.panel ?? {});
  });
  return Math.min(2, chosen.length);
}
export function clearOverrides() { saveOverrides({}); state.overrides = {}; }
export function replaceOverrides(all: Overrides): boolean { const ok = saveOverrides(all); state.overrides = all; return ok; }
