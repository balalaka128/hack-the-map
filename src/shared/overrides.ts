/**
 * Demo storage that links the admin panel (admin.html) and the user app.
 *
 * One schema, one localStorage key. The panel writes it; the app reads it, applies the public part to the
 * place cards and re-reads it when another tab changes it (`storage` event). There is no server and no login:
 * everything stays in this browser. Private notes and internal contact fields are stored here too, but
 * `applyOverrides` never copies them to a place, so they cannot appear in the app.
 */
import type { Need, Place } from '../types';

export const OVERRIDES_KEY = 'htm-overrides-v1';

/** The ten service types of the panel (designer's Admin-Editar). */
export const PANEL_SERVICES = ['dormir', 'dia', 'alimentacion', 'higiene', 'empleo', 'consigna', 'asesoramiento', 'adicciones', 'sanitaria', 'otros'] as const;
export type PanelService = typeof PANEL_SERVICES[number];
/** App category of each panel service (`null`: no map category, kept for the record only). */
export const SERVICE_CATEGORY: Record<PanelService, string | null> = {
  dormir: 'sleep', dia: 'rest', alimentacion: 'food', higiene: 'hygiene', empleo: 'info',
  consigna: 'storage', asesoramiento: 'info', adicciones: 'health', sanitaria: 'health', otros: null
};
/** First panel service that stands for an app category (used to pre-fill the form from the guide data). */
export const CATEGORY_SERVICE: Record<string, PanelService> = {
  sleep: 'dormir', rest: 'dia', food: 'alimentacion', hygiene: 'higiene', storage: 'consigna', health: 'sanitaria', info: 'asesoramiento'
};
const MANAGED_CATEGORIES = new Set(Object.keys(CATEGORY_SERVICE));
const needOf = (category: string) => (category === 'info' ? 'papers' : category);
const MANAGED_NEEDS = new Set([...MANAGED_CATEGORIES].map(needOf));

export const isPanelService = (v: unknown): v is PanelService => typeof v === 'string' && (PANEL_SERVICES as readonly string[]).includes(v);

/** What a person edits in the panel and what the app can show. */
export interface Fields {
  /** OSM opening_hours for the whole place (`Mo-Fr 09:00-14:00`), empty = keep the guide data. */
  hours: string;
  /** Optional own hours per service, same syntax. */
  serviceHours?: Partial<Record<PanelService, string>>;
  services: PanelService[];
  note: string;
  /** true: the note is shown in the app. false: it stays in the panel. */
  notePublic: boolean;
}
export interface Stamped extends Fields { at: string }
export type JsonValue = string | number | boolean | null | JsonValue[] | { [key: string]: JsonValue };

export interface PlaceOverride extends Fields {
  id: string;
  updatedAt: string;
  /** true: the fields above are live and the app applies them. */
  published: boolean;
  editedBy?: 'equipo' | 'entidad';
  /** Saved but not published. */
  draft?: Stamped;
  /** Sent by the entity and waiting for the Arrels team. The app keeps showing the live version. */
  pending?: Stamped;
  /** Message of the team when a change was returned. */
  reviewMessage?: string;
  /** Panel-only extras (conditions, extra addresses, internal contact notes). Never applied to the app. */
  panel?: { [key: string]: JsonValue };
}
export type Overrides = Record<string, PlaceOverride>;

const LIMITS = { id: 200, hours: 600, note: 2000, panel: 20000, entries: 2000 };
const isoOk = (v: unknown): v is string => typeof v === 'string' && v.length <= 40 && !Number.isNaN(Date.parse(v));
const clean = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : '');

function cleanFields(raw: unknown): Fields | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const f: Fields = {
    hours: clean(r.hours, LIMITS.hours),
    services: Array.isArray(r.services) ? [...new Set(r.services.filter(isPanelService))] : [],
    note: clean(r.note, LIMITS.note),
    notePublic: r.notePublic === true
  };
  if (r.serviceHours && typeof r.serviceHours === 'object') {
    const sh: Partial<Record<PanelService, string>> = {};
    for (const [k, v] of Object.entries(r.serviceHours as Record<string, unknown>)) if (isPanelService(k) && typeof v === 'string' && v) sh[k] = v.slice(0, LIMITS.hours);
    if (Object.keys(sh).length) f.serviceHours = sh;
  }
  return f;
}
function cleanStamped(raw: unknown): Stamped | undefined {
  const f = cleanFields(raw);
  const at = (raw as { at?: unknown } | null)?.at;
  return f && isoOk(at) ? { ...f, at } : undefined;
}
function cleanOverride(key: string, raw: unknown): PlaceOverride | null {
  const f = cleanFields(raw);
  if (!f) return null;
  const r = raw as Record<string, unknown>;
  const id = typeof r.id === 'string' && r.id ? r.id.slice(0, LIMITS.id) : key.slice(0, LIMITS.id);
  if (!id) return null;
  const o: PlaceOverride = { ...f, id, updatedAt: isoOk(r.updatedAt) ? r.updatedAt : new Date(0).toISOString(), published: r.published === true };
  if (r.editedBy === 'equipo' || r.editedBy === 'entidad') o.editedBy = r.editedBy;
  const draft = cleanStamped(r.draft); if (draft) o.draft = draft;
  const pending = cleanStamped(r.pending); if (pending) o.pending = pending;
  if (typeof r.reviewMessage === 'string' && r.reviewMessage) o.reviewMessage = r.reviewMessage.slice(0, LIMITS.note);
  if (r.panel && typeof r.panel === 'object' && !Array.isArray(r.panel)) {
    try { const text = JSON.stringify(r.panel); if (text.length <= LIMITS.panel) o.panel = JSON.parse(text) as { [key: string]: JsonValue }; } catch { /* not plain JSON: dropped */ }
  }
  return o;
}
/** Validates untrusted data (storage or an imported file). Never throws; bad entries are skipped. */
export function sanitizeOverrides(raw: unknown): Overrides {
  const source = raw && typeof raw === 'object' && 'overrides' in (raw as object) ? (raw as { overrides: unknown }).overrides : raw;
  const out: Overrides = Object.create(null);
  if (!source || typeof source !== 'object' || Array.isArray(source)) return out;
  let n = 0;
  for (const [key, value] of Object.entries(source as Record<string, unknown>)) {
    if (n >= LIMITS.entries) break;
    const o = cleanOverride(key, value);
    if (o) { out[o.id] = o; n++; }
  }
  return out;
}

type Store = Pick<Storage, 'getItem' | 'setItem'>;
export function loadOverrides(storage?: Store | null): Overrides {
  try {
    const text = (storage ?? localStorage).getItem(OVERRIDES_KEY);
    return text ? sanitizeOverrides(JSON.parse(text)) : Object.create(null);
  } catch { return Object.create(null); }
}
/** Returns false when the browser refuses to store (private mode, quota). */
export function saveOverrides(all: Overrides, storage?: Store | null): boolean {
  try { (storage ?? localStorage).setItem(OVERRIDES_KEY, JSON.stringify(all)); return true; } catch { return false; }
}
/** Calls `listener` when another tab changes the overrides. Returns the unsubscribe function. */
export function subscribeOverrides(listener: (all: Overrides) => void, target: Pick<Window, 'addEventListener' | 'removeEventListener'> = window): () => void {
  const handler = (event: Event) => {
    const e = event as StorageEvent;
    if (e.key === null || e.key === OVERRIDES_KEY) listener(loadOverrides());
  };
  target.addEventListener('storage', handler);
  return () => target.removeEventListener('storage', handler);
}

export const exportOverrides = (all: Overrides) => JSON.stringify({ version: 1, kind: 'htm-overrides-v1', overrides: all }, null, 2);
/** Parses an exported file. Throws on anything that is not our format. */
export function importOverrides(text: string): Overrides {
  if (text.length > 5_000_000) throw new Error('file too large');
  const data = JSON.parse(text);
  if (!data || typeof data !== 'object' || (data.kind !== 'htm-overrides-v1' && !('overrides' in data))) throw new Error('not an overrides file');
  return sanitizeOverrides(data);
}

// ---- applying overrides to the places of the app ----

/** App categories that a list of panel services stands for, in order, without repeats. */
export function categoriesOf(services: readonly PanelService[]): string[] {
  return [...new Set(services.map(s => SERVICE_CATEGORY[s]).filter((c): c is string => Boolean(c)))];
}

/** Returns the place as the app should show it. Only public data of a published override is applied. */
export function applyOverride(place: Place, ov: PlaceOverride | undefined): Place {
  if (!ov || !ov.published) return place;
  const p = { ...place.properties };
  const cats = categoriesOf(ov.services);
  if (ov.services.length && cats.length) {
    const kept = (p.categories ?? [p.category]).filter(c => !MANAGED_CATEGORIES.has(c));
    p.categories = [...cats, ...kept];
    p.category = p.categories[0];
    p.needs = [...new Set([...cats.map(needOf), ...p.needs.filter(n => !MANAGED_NEEDS.has(n))])] as Need[];
    if (p.need_hours) p.need_hours = Object.fromEntries(Object.entries(p.need_hours).filter(([n]) => p.needs.includes(n as Need))) as typeof p.need_hours;
  }
  const hoursOf = (category: string): string => {
    const own = ov.services.find(s => SERVICE_CATEGORY[s] === category && ov.serviceHours?.[s]);
    return (own && ov.serviceHours?.[own]) || ov.hours;
  };
  const own = Object.values(ov.serviceHours ?? {}).find(Boolean);
  if (ov.hours || own) {
    const next: NonNullable<typeof p.need_hours> = {};
    for (const need of p.needs) {
      const category = need === 'papers' ? 'info' : need;
      const value = MANAGED_NEEDS.has(need) ? hoursOf(category) || p.need_hours?.[need] : p.need_hours?.[need];
      if (value) next[need] = value;
    }
    p.need_hours = next;
    p.opening_hours = ov.hours || own || '';
    p.hours_text = p.opening_hours;
    p.hours_status = p.opening_hours ? 'manual' : 'unknown';
    delete p.appointment_hours;
  }
  // Public note only. A private note never reaches the place.
  if (ov.notePublic && ov.note.trim()) p.notes = ov.note.trim();
  if (ov.updatedAt) p.updated_at = ov.updatedAt.slice(0, 10);
  return { ...place, properties: p };
}
/** Keeps array extras such as the `skipped` counter of parsed data. */
export function applyOverrides<T extends Place[]>(places: T, all: Overrides): T {
  if (!Object.keys(all).length) return places;
  const changed = places.map(p => (all[p.properties.id]?.published ? applyOverride(p, all[p.properties.id]) : p));
  return Object.assign(changed, { skipped: (places as { skipped?: number }).skipped ?? 0 }) as unknown as T;
}

/** Fields shown when an override does not exist yet: what the guide data says today. */
export function baseFields(place: Place): Fields {
  const p = place.properties;
  const services: PanelService[] = [];
  for (const c of p.categories ?? [p.category]) { const s = CATEGORY_SERVICE[c]; if (s && !services.includes(s)) services.push(s); }
  const serviceHours: Partial<Record<PanelService, string>> = {};
  for (const [need, value] of Object.entries(p.need_hours ?? {})) {
    const s = CATEGORY_SERVICE[need === 'papers' ? 'info' : need];
    const text = [value].flat()[0];
    if (s && text && !serviceHours[s]) serviceHours[s] = text;
  }
  const hours = p.hours_status === 'unknown' ? '' : p.opening_hours ?? '';
  const f: Fields = { hours, services, note: '', notePublic: false };
  if (Object.keys(serviceHours).length) f.serviceHours = serviceHours;
  return f;
}
