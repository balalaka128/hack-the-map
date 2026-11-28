// "Other resources" section (family, disability): small entry that loads the screen only when it is opened.
// Route: #resources (hub), #resources/family, #resources/disability. The screen itself lives in resources-view.ts.
import type { Language } from './config';

export interface ResourcesEntryOptions {
  getLanguage: () => Language;
  t: (key: string) => string;
  onTab: (id: 'home' | 'map' | 'saved' | 'sheet') => void;
}
export const resourcesRoute = (hash: string) => /^#resources(\/(family|disability))?$/.test(hash);

/** Link for the home screen. */
export function resourcesLink(t: (key: string) => string): HTMLAnchorElement {
  const a = document.createElement('a');
  a.className = 'home-staff'; a.href = '#resources'; a.textContent = t('resHomeLink');
  return a;
}

export function createResourcesEntry(o: ResourcesEntryOptions) {
  let active = false;
  let view: Promise<typeof import('./resources-view')> | null = null;
  return {
    update(hash: string): boolean {
      const next = resourcesRoute(hash);
      if (next !== active) {
        active = next;
        if (active) window.scrollTo(0, 0);
        document.body.classList.toggle('resources-active', active);
        document.body.classList.toggle('sheet-active', active);
      }
      if (!active) return false;
      view ??= import('./resources-view');
      void view.then(m => { if (active && window.location.hash === hash) m.drawResources(hash, o); });
      return true;
    }
  };
}
