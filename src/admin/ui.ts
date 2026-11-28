import { t, getLang, LANGS } from './i18n';
import { ui } from './icons';
import { state, statusOf, type Role, type Status } from './store';

export const esc = (v: unknown) => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
export type Handler = (el: HTMLElement, e: Event) => void;
/** Click and input handlers by name, referenced from markup as data-act / data-in (event delegation, no per-element listeners). */
export const acts: Record<string, Handler> = {};
export const ins: Record<string, Handler> = {};

export const pill = (status: Status) => `<span class="ap-pill ap-pill--${status}">${esc(t('status.' + status))}</span>`;
export const switchBtn = (on: boolean, label: string, act: string, data = '', cls = '') =>
  `<button type="button" role="switch" aria-checked="${on}" aria-label="${esc(label)}" class="ap-switch ${cls}" data-act="${act}" ${data}><span class="ap-switch-track"><span class="ap-switch-knob"></span></span></button>`;

let toastTimer = 0;
export function toast(message: string) {
  // Lives on <body>, outside the re-rendered root, so a message survives the render that follows an action.
  let el = document.getElementById('ap-toast');
  if (!el) { el = document.createElement('div'); el.id = 'ap-toast'; el.className = 'ap-toast'; el.setAttribute('role', 'status'); el.setAttribute('aria-live', 'polite'); document.body.append(el); }
  el.textContent = message;
  el.classList.add('is-on');
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => el.classList.remove('is-on'), 4200);
}

export const pendingCount = () => Object.values(state.overrides).filter(o => o.pending).length;
export const ROLES: Role[] = ['equipo', 'entidad', 'admin'];
const nameOf = (id: string) => state.byId.get(id)?.properties.name ?? '';

function nav(role: Role, route: string): string {
  const item = (href: string, key: string, icon: string, on: boolean, badge = 0) =>
    `<a href="${href}" class="ap-nav-item" ${on ? 'aria-current="page"' : ''}>${ui(icon, 20)}<span>${esc(t(key))}</span>${badge ? `<span class="ap-badge">${badge}</span>` : ''}</a>`;
  if (role === 'entidad') {
    return item('#/entidad', 'nav.home', 'building', route === 'entidad') + item('#/editar/' + encodeURIComponent(state.entityId), 'nav.myCard', 'pencil', route === 'editar');
  }
  return item('#/entidades', 'nav.entities', 'building', route === 'entidades' || route === 'editar') +
    item('#/revision', 'nav.pending', 'inbox', route === 'revision', pendingCount()) +
    item('#/usuarios', 'nav.users', 'users', route === 'usuarios');
}

/** Page frame: sidebar, demo bar, content. */
export function shell(route: string, content: string): string {
  const role = state.role;
  const initials = role === 'equipo' ? 'EA' : role === 'admin' ? 'AA' : 'EN';
  const roleLabel = role === 'entidad' ? t('role.entidadOf', { name: nameOf(state.entityId) }) : t('role.' + role);
  const roles = ROLES.map(r => `<button type="button" aria-pressed="${state.role === r}" data-act="role" data-v="${r}" class="ap-seg-btn">${esc(t('role.' + r))}</button>`).join('');
  const langs = LANGS.map(([code, name]) => `<option value="${code}" ${code === getLang() ? 'selected' : ''}>${esc(name)}</option>`).join('');
  const entities = role === 'entidad'
    ? `<label class="ap-field-inline"><span>${esc(t('demo.entity'))}</span><select data-in="entity" class="ap-select ap-select--sm">${state.places.map(p => `<option value="${esc(p.properties.id)}" ${p.properties.id === state.entityId ? 'selected' : ''}>${esc(p.properties.name)}</option>`).join('')}</select></label>` : '';
  return `<div class="ap">
<aside class="ap-side">
<div class="ap-brand"><img src="/arrels-logo.png" alt="Arrels Fundació" height="40"><span>${esc(t('brand.panel'))}</span></div>
<nav aria-label="${esc(t('nav.label'))}" class="ap-nav">${nav(role, route)}</nav>
<div class="ap-user"><span class="ap-avatar" aria-hidden="true">${initials}</span><div class="ap-user-text"><span class="ap-user-name">${esc(t('user.demo'))}</span><span class="ap-user-role">${esc(roleLabel)}</span></div></div>
</aside>
<main class="ap-main" id="main">
<div class="ap-demo" role="region" aria-label="${esc(t('demo.label'))}">
<div class="ap-demo-row"><span class="ap-demo-tag">${esc(t('demo.tag'))}</span><span class="ap-demo-text">${esc(t('demo.text'))}</span></div>
<div class="ap-demo-row">
<span class="ap-demo-label">${esc(t('demo.viewAs'))}</span>
<div role="group" aria-label="${esc(t('demo.role'))}" class="ap-seg">${roles}</div>
${entities}
<label class="ap-field-inline"><span>${esc(t('demo.language'))}</span><select data-in="lang" class="ap-select ap-select--sm" aria-label="${esc(t('demo.language'))}">${langs}</select></label>
</div>
<div class="ap-demo-row ap-demo-tools">
<button type="button" class="ap-btn ap-btn--small" data-act="export">${ui('download', 16)}${esc(t('demo.export'))}</button>
<button type="button" class="ap-btn ap-btn--small" data-act="import">${ui('upload', 16)}${esc(t('demo.import'))}</button>
<button type="button" class="ap-btn ap-btn--small" data-act="reset">${ui('reset', 16)}${esc(t('demo.reset'))}</button>
<input type="file" id="ap-import" accept="application/json,.json" hidden>
<a class="ap-link ap-demo-app" href="/" target="_blank" rel="noopener">${esc(t('demo.openApp'))}${ui('external', 14)}</a>
</div>
</div>
<div class="ap-page">${content}</div>
</main>
</div>`;
}
export const backLink = (href: string, label: string) => `<a href="${href}" class="ap-back">${ui('back', 18, '#8A2003', 'flip')}${esc(label)}</a>`;
export { statusOf };
