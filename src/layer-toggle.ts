// Prominent switch for the "city open data" layer: Arrels only <-> Arrels + city. One component, two spots (home, map).
export interface LayerToggleOptions {
  t: (key: string, values?: Record<string, string | number>) => string;
  isOn: () => boolean;
  count: () => number;
  onChange: (on: boolean) => void;
}
const ICON = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M12 3 3 8l9 5 9-5-9-5Z"/><path d="m3 13 9 5 9-5"/></svg>';
export function createLayerToggles(o: LayerToggleOptions) {
  const buttons: HTMLButtonElement[] = [];
  function sync() {
    const on = o.isOn();
    for (const b of buttons) {
      b.setAttribute('aria-checked', String(on));
      b.classList.toggle('on', on);
      b.querySelector('.lt-name')!.textContent = o.t(on ? 'layerOn' : 'layerOff');
      b.querySelector('.lt-count')!.textContent = o.t('layerCount', { n: o.count() });
      b.title = o.t(on ? 'layerHintOn' : 'layerHint');
      b.setAttribute('aria-label', `${o.t(on ? 'layerOn' : 'layerOff')}, ${o.t('layerCount', { n: o.count() })}. ${o.t(on ? 'layerHintOn' : 'layerHint')}`);
    }
  }
  function make(place: 'home' | 'map'): HTMLButtonElement {
    const b = document.createElement('button');
    b.type = 'button'; b.className = `layer-toggle layer-toggle-${place}`; b.setAttribute('role', 'switch');
    const ic = document.createElement('span'); ic.className = 'lt-icon'; ic.innerHTML = ICON;
    const txt = document.createElement('span'); txt.className = 'lt-text';
    const n = document.createElement('span'); n.className = 'lt-name';
    const c = document.createElement('span'); c.className = 'lt-count';
    txt.append(n, c);
    const sw = document.createElement('span'); sw.className = 'lt-switch'; sw.setAttribute('aria-hidden', 'true');
    b.append(ic, txt, sw);
    b.onclick = () => { o.onChange(!o.isOn()); sync(); };
    buttons.push(b); sync();
    return b;
  }
  return { make, sync };
}
