// Small "For staff" link at the very bottom of the home screen. It opens the separate admin page (admin.html).
// Quiet on purpose: muted colour, small text, below everything a person on the street needs.
import './staff-link.css';

const ICON = 'M12 3l7 3v5c0 4.5-3 8-7 10c-4-2-7-5.5-7-10ZM9 10.5a3 3 0 1 0 6 0a3 3 0 1 0-6 0M7.5 17c1-2 2.6-3 4.5-3s3.5 1 4.5 3';

export function staffLink(t: (key: string) => string): HTMLAnchorElement {
  const a = document.createElement('a');
  a.className = 'home-staff'; a.href = '/admin.html';
  a.insertAdjacentHTML('afterbegin', `<svg class="ui" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="${ICON}"/></svg>`);
  const s = document.createElement('span'); s.textContent = t('staffLink'); a.append(s);
  return a;
}
