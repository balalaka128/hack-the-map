/** Demo admin panel (admin.html). Separate entry: not part of the app bundle or the offline precache. No real login. */
import './admin.css';
import { exportOverrides, importOverrides, subscribeOverrides } from '../shared/overrides';
import { initLang, isLang, setLang, t } from './i18n';
import { acts, esc, ins, toast, shell } from './ui';
import { clearOverrides, loadPlaces, refresh, replaceOverrides, setEntity, setRole, state, type Role } from './store';
import { bindRender, entidad, entidades, revision, usuarios } from './screens';
import { bindEditorRender, editor, startEditor } from './editor';

const root = document.getElementById('app')!;
interface Route { name: string; id: string; tab: string }
function parseRoute(): Route {
  const [name = '', id = '', tab = ''] = location.hash.replace(/^#\/?/, '').split('/');
  return { name, id: id ? decodeURIComponent(id) : '', tab };
}
const go = (hash: string) => history.replaceState(null, '', hash);
/** Each role only sees its own screens (a demo of the permissions; there is no real security here). */
function guard(r: Route): Route {
  const entity = state.role === 'entidad';
  if (entity) {
    if (r.name === 'editar') return r.id === state.entityId ? r : { name: 'editar', id: state.entityId, tab: '' };
    return { name: 'entidad', id: '', tab: '' };
  }
  if (r.name === 'entidad' || !['entidades', 'editar', 'revision', 'usuarios'].includes(r.name) || (r.name === 'editar' && !r.id)) return { name: 'entidades', id: '', tab: '' };
  return r;
}
let editKey = '', lastRoute = '';
const signature = (el: Element | null) => (el instanceof HTMLElement ? ['act', 'in', 'v', 'd', 'i', 'g', 'f'].map(k => el.dataset[k] ?? '').join('|') + '|' + el.id : '');
function render() {
  const r = guard(parseRoute());
  const wanted = `#/${r.name}${r.id ? '/' + encodeURIComponent(r.id) : ''}${r.tab ? '/' + r.tab : ''}`;
  if (location.hash !== wanted && !(r.name === 'entidades' && !location.hash)) go(wanted);
  if (r.name === 'editar') { const key = state.role + '|' + r.id + '|' + r.tab; if (key !== editKey) { editKey = key; startEditor(r.id, r.tab); } } else editKey = '';
  const before = signature(document.activeElement), top = window.scrollY;
  if (!state.loaded) root.innerHTML = shell(r.name, `<p class="ap-empty">${esc(t(state.failed ? 'load.failed' : 'load.loading'))}</p>`);
  else root.innerHTML = r.name === 'editar' ? editor() : r.name === 'revision' ? revision() : r.name === 'entidad' ? entidad() : r.name === 'usuarios' ? usuarios() : entidades();
  document.title = t('title.' + (r.name || 'entidades')) + ' · ' + t('title.app');
  if (before && before !== '|||||||') {
    const same = [...root.querySelectorAll<HTMLElement>('[data-act],[data-in],input,select,textarea')].find(el => signature(el) === before);
    same?.focus({ preventScroll: true });
  }
  const routeKey = r.name + '/' + r.id;
  window.scrollTo(0, routeKey === lastRoute ? top : 0);
  lastRoute = routeKey;
}
bindRender(render); bindEditorRender(render);

acts.role = el => { setRole(el.dataset.v as Role); editKey = ''; render(); };
acts.export = () => {
  const blob = new Blob([exportOverrides(state.overrides)], { type: 'application/json' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'htm-overrides-demo.json'; a.click();
  window.setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  toast(t('toast.exported', { n: Object.keys(state.overrides).length }));
};
acts.import = () => document.getElementById('ap-import')?.click();
acts.reset = () => { if (window.confirm(t('demo.resetConfirm'))) { clearOverrides(); editKey = ''; toast(t('toast.reset')); render(); } };
ins.lang = el => { const v = (el as HTMLSelectElement).value; if (isLang(v)) { setLang(v); render(); } };
ins.entity = el => { setEntity((el as HTMLSelectElement).value); editKey = ''; render(); };

root.addEventListener('click', e => {
  const el = (e.target as Element).closest<HTMLElement>('[data-act]');
  if (el && !(el as HTMLButtonElement).disabled) acts[el.dataset.act!]?.(el, e);
});
const onInput = (e: Event) => {
  const el = (e.target as Element).closest<HTMLElement>('[data-in]');
  if (el) ins[el.dataset.in!]?.(el, e);
};
root.addEventListener('input', onInput);
root.addEventListener('change', e => {
  const target = e.target as HTMLInputElement;
  if (target.id === 'ap-import') {
    const file = target.files?.[0];
    if (file) void file.text().then(text => {
      try { const all = importOverrides(text); replaceOverrides(all); editKey = ''; toast(t('toast.imported', { n: Object.keys(all).length })); render(); } catch { toast(t('toast.importFailed')); }
    });
    target.value = '';
    return;
  }
  onInput(e);
});
window.addEventListener('hashchange', render);
// A second panel tab (or the app) changed the shared storage.
subscribeOverrides(() => { refresh(); if (parseRoute().name !== 'editar') render(); });

initLang();
render();
void loadPlaces().then(() => { editKey = ''; render(); });
