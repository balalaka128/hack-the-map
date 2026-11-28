import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import dict from '../i18n/x-admin.json';
import { PANEL_SERVICES } from '../shared/overrides';

const d = dict as Record<string, Record<string, string> | undefined>;
const holders = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort();

describe('admin strings', () => {
  it('es and en have the same keys and placeholders', () => {
    expect(Object.keys(d.en!).sort()).toEqual(Object.keys(d.es!).sort());
    for (const k of Object.keys(d.es!)) expect(holders(d.en![k]), k).toEqual(holders(d.es![k]));
  });
  it('every literal t(...) key used in the panel exists', () => {
    const files = readdirSync('src/admin').filter(f => f.endsWith('.ts') && !f.endsWith('.test.ts'));
    const used = new Set<string>();
    for (const f of files) for (const m of readFileSync(`src/admin/${f}`, 'utf8').matchAll(/\bt\(\s*(?:[^'"`()]*\?\s*)?'([\w.]+)'(?:\s*:\s*'([\w.]+)')?/g)) { used.add(m[1]); if (m[2]) used.add(m[2]); }
    expect(used.size).toBeGreaterThan(100);
    for (const key of used) if (!key.endsWith('.')) expect(d.es![key], key).toBeTypeOf('string');
  });
  it('dynamic key families are complete', () => {
    const need = [
      ...PANEL_SERVICES.map(s => 'svc.' + s), ...['publicada', 'revision', 'borrador', 'desactualizada'].map(s => 'status.' + s),
      ...['todas', 'publicada', 'revision', 'desactualizada', 'borrador'].map(s => 'tab.' + s), ...['equipo', 'entidad', 'admin'].map(s => 'role.' + s),
      ...['directo', 'derivacion', 'limite'].map(s => 'access.' + s), ...['no', 'educador', 'persona', 'canal'].map(s => 'cita.' + s),
      ...['si', 'no', 'fuera'].map(s => 'pets.' + s), ...['no', 'separado', 'exclusiva'].map(s => 'women.' + s), ...['igual', 'cambia'].map(s => 'summer.' + s),
      ...['alli', 'llevar', 'ambos'].map(s => 'eat.' + s), ...['desayuno', 'comida', 'merienda', 'cena'].map(s => 'meal.' + s),
      ...['none', 'sis', 'saier', 'cuesb'].map(s => 'ref.' + s), ...['any', 'equipo', 'entidad'].map(s => 'by.' + s),
      ...['entidades', 'editar', 'revision', 'entidad', 'usuarios'].map(s => 'title.' + s), 'users.activo', 'users.invitado'
    ];
    for (const key of need) expect(d.es![key], key).toBeTypeOf('string');
  });
});
