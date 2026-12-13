const byId = (id) => document.getElementById(id);
const icons = {
  mark: '<path d="M5 8l7-4 7 4-7 4zM5 12l7 4 7-4M5 16l7 4 7-4"/>',
  scan: '<path d="M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5m0-3h16"/>',
  bug: '<path d="M8 6a4 4 0 0 1 8 0v2H8zM6 10h12v4a6 6 0 0 1-12 0zM12 10v10M3 12h3m12 0h3M3 17h3m12 0h3"/>',
  folder: '<path d="M3 6h7l2 2h9v12H3z"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5M17.5 17.5 19 19M19 5l-1.5 1.5M6.5 17.5 5 19"/>',
  moon: '<path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z"/>'
};

function renderIcons(root = document) {
  for (const element of root.querySelectorAll('[data-icon]')) {
    element.innerHTML = '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round">' + icons[element.dataset.icon] + '</svg>';
  }
}

// Theme: the saved choice wins, then the operating system preference.
const themeKey = 'webstyler.theme';
const themeMeta = document.querySelector('meta[name=theme-color]');
function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  const button = byId('theme-toggle');
  const light = theme === 'light';
  button.setAttribute('aria-pressed', String(light));
  button.setAttribute('aria-label', light ? 'Switch to dark theme' : 'Switch to light theme');
  button.innerHTML = '<span data-icon="' + (light ? 'moon' : 'sun') + '"></span><span class="theme-label">' + (light ? 'Light' : 'Dark') + '</span>';
  themeMeta.content = light ? '#efe9dc' : '#13150f';
  renderIcons(button);
}
let theme = 'dark';
try {
  const saved = localStorage.getItem(themeKey);
  theme = saved === 'light' || saved === 'dark' ? saved : (matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark');
} catch { /* Storage can be blocked; keep the dark theme. */ }
applyTheme(theme);
byId('theme-toggle').addEventListener('click', () => {
  theme = theme === 'light' ? 'dark' : 'light';
  applyTheme(theme);
  try { localStorage.setItem(themeKey, theme); } catch { /* The choice stays for this session. */ }
});

const routes = {
  editor: 'Website Editor',
  scanner: 'Website Scanner',
  bugs: 'Bug Finder'
};
const page = byId('other-page');

function showRoute() {
  const requested = location.hash.slice(1);
  const name = Object.hasOwn(routes, requested) ? requested : 'editor';
  document.title = routes[name] + ' · WebStyler';
  byId('crumb').textContent = routes[name];
  for (const link of document.querySelectorAll('[data-route]')) {
    if (link.dataset.route === name) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
  byId('folder-editor-page').hidden = name !== 'editor';
  page.hidden = name === 'editor';
  if (name === 'editor') WebStylerFolderEditor.mount(byId('folder-editor-page'));
  if (page.hidden) return;
  WebStylerScan.mount(page, { tab: name === 'bugs' ? 'bugs' : 'ratings' });
}

renderIcons();
showRoute();
window.addEventListener('hashchange', () => {
  showRoute();
  byId('workspace').focus();
});
