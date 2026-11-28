/** The four list-like screens: Entidades, Revisión, Entidad (home of an entity) and Usuarios. */
import { PANEL_SERVICES, type Fields, type PanelService, type PlaceOverride } from '../shared/overrides';
import type { Place } from '../types';
import { t, formatDate } from './i18n';
import { ui, tile } from './icons';
import { acts, esc, ins, pill, switchBtn, toast, shell, backLink, statusOf } from './ui';
import { approve, giveBack, liveFields, seedReview, servicesOfPlace, state, type ChangeKey, type Status } from './store';
import { hoursOf, hoursText, noteText, serviceNames } from './format';

type Render = () => void;
let rerender: Render = () => {};
export const bindRender = (fn: Render) => { rerender = fn; };

const editHref = (id: string, tab = '') => `#/editar/${encodeURIComponent(id)}${tab ? '/' + tab : ''}`;
const appHref = (id: string) => `/#place=${encodeURIComponent(id)}`;
const head = (title: string, sub: string, action = '') => `<div class="ap-head"><div class="ap-head-text"><h1>${esc(title)}</h1><p class="ap-sub">${esc(sub)}</p></div>${action}</div>`;

// ---------------------------------------------------------------- Entidades
export const listUi = { q: '', svc: 'all', by: 'any', tab: 'todas', limit: 50 };
const norm = (v: string) => v.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
interface Row { place: Place; id: string; ov?: PlaceOverride; status: Status; services: PanelService[]; by: 'equipo' | 'entidad' }
function rows(): Row[] {
  const q = norm(listUi.q.trim());
  return state.places.map(place => {
    const id = place.properties.id, ov = state.overrides[id];
    return { place, id, ov, status: statusOf(ov), services: servicesOfPlace(place, ov), by: ov?.editedBy ?? 'equipo' } as Row;
  }).filter(r => (!q || norm(r.place.properties.name + ' ' + r.place.properties.address).includes(q)) &&
    (listUi.svc === 'all' || r.services.includes(listUi.svc as PanelService)) && (listUi.by === 'any' || r.by === listUi.by));
}
const TABS: [string, Status | 'todas'][] = [['todas', 'todas'], ['publicada', 'publicada'], ['revision', 'revision'], ['desactualizada', 'desactualizada'], ['borrador', 'borrador']];
function listRegion(): string {
  const all = rows();
  const count = (s: string) => s === 'todas' ? all.length : all.filter(r => r.status === s).length;
  const visible = listUi.tab === 'todas' ? all : all.filter(r => r.status === listUi.tab);
  const shown = visible.slice(0, listUi.limit);
  const tabs = TABS.map(([key]) => `<button type="button" role="tab" aria-selected="${listUi.tab === key}" data-act="list-tab" data-v="${key}" class="ap-tab">${esc(t('tab.' + key))}<span class="ap-count">${count(key)}</span></button>`).join('');
  const body = shown.map(r => `<tr>
<td data-label="${esc(t('col.entity'))}" class="ap-cell-main"><a href="${editHref(r.id)}" class="ap-entity-name">${esc(r.place.properties.name)}</a><span class="ap-muted">${esc(r.place.properties.address)}</span></td>
<td data-label="${esc(t('col.services'))}"><span class="ap-tiles">${r.services.slice(0, 7).map(s => `<span title="${esc(t('svc.' + s))}">${tile(s, 28)}<span class="ap-sr">${esc(t('svc.' + s))}</span></span>`).join('')}</span></td>
<td data-label="${esc(t('col.status'))}">${pill(r.status)}</td>
<td data-label="${esc(t('col.reviewed'))}">${r.ov ? esc(formatDate(r.ov.updatedAt)) : '—'}</td>
<td data-label="${esc(t('col.by'))}">${esc(t(r.by === 'entidad' ? 'by.entity' : 'by.team'))}</td>
<td class="ap-cell-act"><a href="${editHref(r.id)}" aria-label="${esc(t('act.editName', { name: r.place.properties.name }))}" class="ap-btn ap-btn--small">${ui('pencil', 16)}${esc(t('act.edit'))}</a></td></tr>`).join('');
  const more = visible.length > shown.length ? `<div class="ap-more"><button type="button" class="ap-btn" data-act="list-more">${esc(t('act.showMore', { n: visible.length - shown.length }))}</button></div>` : '';
  return `<div role="tablist" aria-label="${esc(t('list.statusTabs'))}" class="ap-tabs">${tabs}</div>
<div class="ap-table-wrap"><table class="ap-table ap-table--list"><thead><tr><th scope="col">${esc(t('col.entity'))}</th><th scope="col">${esc(t('col.services'))}</th><th scope="col">${esc(t('col.status'))}</th><th scope="col">${esc(t('col.reviewed'))}</th><th scope="col">${esc(t('col.by'))}</th><th scope="col"><span class="ap-sr">${esc(t('col.actions'))}</span></th></tr></thead><tbody>${body}</tbody></table></div>
${visible.length ? '' : `<p class="ap-empty">${esc(t('list.empty'))}</p>`}${more}`;
}
export function entidades(): string {
  const svcOptions = ['all', ...PANEL_SERVICES].map(s => `<option value="${s}" ${listUi.svc === s ? 'selected' : ''}>${esc(t(s === 'all' ? 'opt.all' : 'svc.' + s))}</option>`).join('');
  const byOptions = ['any', 'equipo', 'entidad'].map(s => `<option value="${s}" ${listUi.by === s ? 'selected' : ''}>${esc(t('by.' + s))}</option>`).join('');
  return shell('entidades', `<div class="ap-col">
${head(t('list.title'), t('list.sub', { n: state.places.length }), `<button type="button" class="ap-btn ap-btn--primary" data-act="new-entity">${ui('plus', 20, '#fff')}${esc(t('act.newEntity'))}</button>`)}
<div class="ap-filters">
<label class="ap-search">${ui('search', 20, '#5E5850')}<span class="ap-sr">${esc(t('list.searchLabel'))}</span><input type="search" value="${esc(listUi.q)}" placeholder="${esc(t('list.search'))}" data-in="list-q" autocomplete="off"></label>
<label class="ap-field"><span>${esc(t('list.service'))}</span><select class="ap-select" data-in="list-svc">${svcOptions}</select></label>
<label class="ap-field"><span>${esc(t('list.editedBy'))}</span><select class="ap-select" data-in="list-by">${byOptions}</select></label>
</div>
<div id="list-region">${listRegion()}</div>
<p class="ap-muted ap-foot">${esc(t('list.stale'))}</p>
</div>`);
}
const refreshList = () => { const el = document.getElementById('list-region'); if (el) el.innerHTML = listRegion(); };
ins['list-q'] = el => { listUi.q = (el as HTMLInputElement).value; listUi.limit = 50; refreshList(); };
ins['list-svc'] = el => { listUi.svc = (el as HTMLSelectElement).value; listUi.limit = 50; refreshList(); };
ins['list-by'] = el => { listUi.by = (el as HTMLSelectElement).value; listUi.limit = 50; refreshList(); };
acts['list-tab'] = el => { listUi.tab = el.dataset.v!; listUi.limit = 50; refreshList(); };
acts['list-more'] = () => { listUi.limit += 50; refreshList(); };
acts['new-entity'] = () => toast(t('toast.noNew'));

// ---------------------------------------------------------------- Revisión
export const revUi = { sel: '', off: {} as Record<string, boolean>, msg: '' };
interface Change { key: ChangeKey; field: string; service: string; before: string; after: string }
const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
export function changesOf(place: Place, ov: PlaceOverride): Change[] {
  const live = liveFields(place, ov), p = ov.pending as Fields;
  const out: Change[] = [];
  if (live.hours !== p.hours || !same(live.serviceHours, p.serviceHours)) out.push({ key: 'hours', field: t('chg.hours'), service: t('chg.hoursIn'), before: hoursText(hoursOf(live)), after: hoursText(hoursOf(p)) });
  if (!same([...live.services].sort(), [...p.services].sort())) out.push({ key: 'services', field: t('chg.services'), service: t('chg.servicesIn'), before: serviceNames(live.services), after: serviceNames(p.services) });
  if (live.note !== p.note || live.notePublic !== p.notePublic) out.push({ key: 'note', field: t('chg.note'), service: t('chg.noteIn'), before: noteText(live), after: noteText(p) });
  return out;
}
const pendingList = () => state.places.filter(p => state.overrides[p.properties.id]?.pending)
  .sort((a, b) => (state.overrides[b.properties.id].pending!.at).localeCompare(state.overrides[a.properties.id].pending!.at));
const included = (id: string, key: ChangeKey) => !revUi.off[id + ':' + key];
export function revision(): string {
  const list = pendingList();
  let content: string;
  if (!list.length) {
    content = `${head(t('rev.title'), t('rev.sub'))}<div class="ap-box ap-box--empty"><strong>${esc(t('rev.emptyTitle'))}</strong><span>${esc(t('rev.emptyText'))}</span><button type="button" class="ap-btn ap-btn--primary" data-act="seed-review">${esc(t('rev.seed'))}</button></div>`;
  } else {
    if (!list.some(p => p.properties.id === revUi.sel)) { revUi.sel = list[0].properties.id; revUi.msg = ''; }
    const place = list.find(p => p.properties.id === revUi.sel)!, id = place.properties.id, ov = state.overrides[id];
    const items = list.map(p => {
      const o = state.overrides[p.properties.id], n = changesOf(p, o).length, on = p.properties.id === id;
      return `<button type="button" class="ap-queue-item" aria-current="${on}" data-act="rev-pick" data-v="${esc(p.properties.id)}"><span class="ap-queue-name">${esc(p.properties.name)}</span><span class="ap-muted">${esc(t(n === 1 ? 'rev.change1' : 'rev.changeN', { n }))}</span><span class="ap-muted">${esc(t('rev.sentOn', { date: formatDate(o.pending!.at) }))}</span></button>`;
    }).join('');
    const changes = changesOf(place, ov);
    const rowsHtml = changes.map(c => `<tr>
<th scope="row" data-label="${esc(t('rev.colField'))}">${esc(c.field)}<span class="ap-muted ap-block">${esc(c.service)}</span></th>
<td data-label="${esc(t('rev.colNow'))}"><span class="ap-old">${esc(c.before)}</span></td>
<td data-label="${esc(t('rev.colNew'))}"><span class="ap-new">${esc(c.after)}</span></td>
<td data-label="${esc(t('rev.colInclude'))}">${switchBtn(included(id, c.key), t('rev.include', { field: c.field }), 'rev-toggle', `data-v="${c.key}"`, 'ap-switch--green')}</td></tr>`).join('');
    const n = changes.filter(c => included(id, c.key)).length;
    content = `${head(t('rev.title'), t('rev.sub'))}
<div class="ap-split">
<nav aria-label="${esc(t('rev.queue'))}" class="ap-queue">${items}</nav>
<section aria-labelledby="rev-title" class="ap-card">
<div class="ap-col ap-col--tight"><h2 id="rev-title" class="ap-h2">${esc(place.properties.name)}</h2><span class="ap-muted">${esc(t('rev.from', { date: formatDate(ov.pending!.at) }))}</span></div>
${changes.length ? '' : `<div class="ap-note">${ui('info', 20, '#7A4E00')}<span>${esc(t('rev.noDiff'))}</span></div>`}
<div class="ap-table-wrap"><table class="ap-table ap-table--diff"><thead><tr><th scope="col">${esc(t('rev.colField'))}</th><th scope="col">${esc(t('rev.colNow'))}</th><th scope="col">${esc(t('rev.colNew'))}</th><th scope="col">${esc(t('rev.colInclude'))}</th></tr></thead><tbody>${rowsHtml}</tbody></table></div>
<div class="ap-col ap-col--tight"><label for="rev-msg" class="ap-label">${esc(t('rev.msgLabel'))}</label><span id="rev-msg-hint" class="ap-muted">${esc(t('rev.msgHint'))}</span>
<textarea id="rev-msg" rows="3" aria-describedby="rev-msg-hint" placeholder="${esc(t('rev.msgPlaceholder'))}" class="ap-textarea" data-in="rev-msg">${esc(revUi.msg)}</textarea></div>
<div class="ap-actions">
<a class="ap-btn" href="${appHref(id)}" target="_blank" rel="noopener">${ui('external', 16)}${esc(t('act.viewInApp'))}</a>
<button type="button" class="ap-btn" data-act="rev-return">${esc(t('rev.return'))}</button>
<button type="button" class="ap-btn ap-btn--primary" data-act="rev-approve" ${n ? '' : 'disabled'}>${ui('check', 18, '#fff')}${esc(n === 0 ? t('rev.none') : t(n === 1 ? 'rev.approve1' : 'rev.approveN', { n }))}</button>
</div></section></div>`;
  }
  return shell('revision', `<div class="ap-col">${content}</div>`);
}
acts['rev-pick'] = el => { revUi.sel = el.dataset.v!; revUi.msg = ''; rerender(); };
acts['rev-toggle'] = el => { const k = revUi.sel + ':' + el.dataset.v; revUi.off[k] = !revUi.off[k]; rerender(); };
ins['rev-msg'] = el => { revUi.msg = (el as HTMLTextAreaElement).value; };
acts['rev-approve'] = () => {
  const place = state.byId.get(revUi.sel); if (!place) return;
  approve(place, { hours: included(revUi.sel, 'hours'), services: included(revUi.sel, 'services'), note: included(revUi.sel, 'note') });
  toast(t('toast.approved', { name: place.properties.name })); revUi.msg = ''; rerender();
};
acts['rev-return'] = () => {
  const place = state.byId.get(revUi.sel); if (!place) return;
  giveBack(place, revUi.msg); toast(t('toast.returned', { name: place.properties.name })); revUi.msg = ''; rerender();
};
acts['seed-review'] = () => { seedReview(); toast(t('toast.seeded')); rerender(); };

// ---------------------------------------------------------------- Entidad (home of an entity)
export function entidad(): string {
  const place = state.byId.get(state.entityId);
  if (!place) return shell('entidad', `<p class="ap-empty">${esc(t('list.empty'))}</p>`);
  const id = place.properties.id, ov = state.overrides[id], live = liveFields(place, ov);
  const n = ov?.pending ? changesOf(place, ov).length : 0;
  const banner = ov?.pending
    ? `<div class="ap-banner ap-banner--wait">${ui('inbox', 26, '#7A4E00')}<div class="ap-col ap-col--tight"><span class="ap-banner-title">${esc(t(n === 1 ? 'ent.pendingTitle1' : 'ent.pendingTitleN', { n }))}</span><span class="ap-banner-text">${esc(t('ent.pendingText', { date: formatDate(ov.pending.at) }))}</span><a href="${editHref(id)}" class="ap-link ap-link--big">${esc(t('ent.seeSent'))}</a></div></div>`
    : `<div class="ap-banner ap-banner--ok">${ui('check', 26, '#1D6B58')}<div class="ap-col ap-col--tight"><span class="ap-banner-title">${esc(t('ent.noPendingTitle'))}</span><span class="ap-banner-text">${esc(t('ent.noPendingText'))}</span></div></div>`;
  const services = servicesOfPlace(place, ov).map(s => `<div class="ap-svc-row">${tile(s, 40)}<div class="ap-svc-text"><span class="ap-svc-name">${esc(t('svc.' + s))}</span><span>${esc(hoursText(hoursOf(live, s)))}</span><span class="ap-muted">${esc(t('ent.reviewedOn', { date: ov ? formatDate(ov.updatedAt) : '—' }))}</span></div><a href="${editHref(id, s)}" aria-label="${esc(t('act.editName', { name: t('svc.' + s) }))}" class="ap-btn ap-btn--small">${ui('pencil', 16)}${esc(t('act.edit'))}</a></div>`).join('');
  const messages = ov?.reviewMessage
    ? `<div class="ap-msg"><span class="ap-svc-name">${esc(t('ent.fromTeam'))}</span><span>${esc(ov.reviewMessage)}</span></div>`
    : `<div class="ap-box ap-box--empty"><strong>${esc(t('ent.noMessages'))}</strong><span>${esc(t('ent.noMessagesText'))}</span></div>`;
  return shell('entidad', `<div class="ap-col"><h1 class="ap-h1">${esc(t('ent.hello', { name: place.properties.name }))}</h1>
${banner}
<div class="ap-two">
<section class="ap-card ap-card--grow"><h2 class="ap-h2">${esc(t('ent.services'))}</h2>${services}<a href="${editHref(id)}" class="ap-btn ap-btn--primary ap-self-start">${ui('pencil', 18, '#fff')}${esc(t('ent.update'))}</a></section>
<section class="ap-card"><h2 class="ap-h2">${esc(t('ent.messages'))}</h2>${messages}</section>
</div>
<div class="ap-box">${ui('info', 22, '#8A2003')}<p>${esc(t('ent.tip'))}</p></div>
<a href="${appHref(id)}" target="_blank" rel="noopener" class="ap-link ap-link--big ap-self-start">${ui('eye', 18, '#8A2003')}${esc(t('ent.viewInApp'))}</a></div>`);
}

// ---------------------------------------------------------------- Usuarios
const USERS: [string, string, 'admin' | 'equipo' | 'entidad', string, 'activo' | 'invitado'][] = [
  ['user.admin', '[correo]', 'admin', '—', 'activo'], ['user.team', '[correo]', 'equipo', '—', 'activo'],
  ['user.entity', '[correo]', 'entidad', 'Gimnàs Social de Sant Pau', 'activo'], ['user.entity', '[correo]', 'entidad', 'Metzineres', 'invitado']
];
const PERMS: [string, 0 | 1, 0 | 1, 0 | 1][] = [
  ['perm.create', 1, 1, 0], ['perm.editAny', 1, 1, 0], ['perm.editOwn', 0, 0, 1], ['perm.approve', 1, 1, 0],
  ['perm.publish', 1, 1, 0], ['perm.rename', 1, 1, 0], ['perm.internal', 1, 1, 0], ['perm.invite', 1, 0, 0]
];
export function usuarios(): string {
  const admin = state.role === 'admin';
  const users = USERS.map(u => `<tr><td data-label="${esc(t('col.name'))}" class="ap-strong">${esc(t(u[0]))}</td><td data-label="${esc(t('col.mail'))}">${esc(u[1])}</td>
<td data-label="${esc(t('col.role'))}"><span class="ap-role-cell"><span class="ap-strong">${esc(t('role.' + u[2]))}</span><button type="button" class="ap-btn ap-btn--small" data-act="demo-only" aria-label="${esc(t('users.changeRole', { name: t(u[0]) }))}">${esc(t('users.change'))}</button></span></td>
<td data-label="${esc(t('col.entityShort'))}">${esc(u[3])}</td><td data-label="${esc(t('col.status'))}"><span class="ap-pill ap-pill--${u[4] === 'activo' ? 'publicada' : 'revision'}">${esc(t('users.' + u[4]))}</span></td></tr>`).join('');
  const check = '<span class="ap-yes"><span class="ap-yes-dot">' + ui('check', 16, '#1D6B58') + '</span><span class="ap-sr">' + esc(t('perm.yes')) + '</span></span>';
  const no = '<span aria-hidden="true" class="ap-no">–</span><span class="ap-sr">' + esc(t('perm.no')) + '</span>';
  const perms = PERMS.map(p => `<tr><th scope="row" class="ap-perm-label">${esc(t(p[0]))}</th>${[p[1], p[2], p[3]].map((v, i) => `<td data-label="${esc(t('role.' + ['admin', 'equipo', 'entidad'][i]))}" class="ap-center">${v ? check : no}</td>`).join('')}</tr>`).join('');
  return shell('usuarios', `<div class="ap-col">
${head(t('users.title'), t('users.sub'), `<button type="button" class="ap-btn ap-btn--primary" data-act="demo-only" ${admin ? '' : 'disabled'} ${admin ? '' : `title="${esc(t('users.onlyAdmin'))}"`}>${ui('plus', 20, '#fff')}${esc(t('users.invite'))}</button>`)}
${admin ? '' : `<p class="ap-muted">${esc(t('users.onlyAdmin'))}</p>`}
<section class="ap-col ap-col--tight"><h2 class="ap-h2">${esc(t('users.users'))}</h2><div class="ap-table-wrap"><table class="ap-table ap-table--users"><thead><tr><th scope="col">${esc(t('col.name'))}</th><th scope="col">${esc(t('col.mail'))}</th><th scope="col">${esc(t('col.role'))}</th><th scope="col">${esc(t('col.entityShort'))}</th><th scope="col">${esc(t('col.status'))}</th></tr></thead><tbody>${users}</tbody></table></div></section>
<section class="ap-col ap-col--tight"><div class="ap-col ap-col--tight"><h2 class="ap-h2">${esc(t('users.whatCan'))}</h2><p class="ap-muted">${esc(t('users.whatCanText'))}</p></div>
<div class="ap-table-wrap"><table class="ap-table ap-table--perms"><thead><tr><th scope="col">${esc(t('users.permission'))}</th><th scope="col" class="ap-center">${esc(t('role.admin'))}</th><th scope="col" class="ap-center">${esc(t('role.equipo'))}</th><th scope="col" class="ap-center">${esc(t('role.entidad'))}</th></tr></thead><tbody>${perms}</tbody></table></div></section>
</div>`);
}
acts['demo-only'] = () => toast(t('toast.demoOnly'));
export { backLink };
