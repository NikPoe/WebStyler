const byId = (id) => document.getElementById(id);
const icons = {
  forge: '<path d="M5 8l7-4 7 4-7 4zM5 12l7 4 7-4M5 16l7 4 7-4"/>',
  grid: '<rect x="4" y="4" width="6" height="6" rx="1"/><rect x="14" y="4" width="6" height="6" rx="1"/><rect x="4" y="14" width="6" height="6" rx="1"/><rect x="14" y="14" width="6" height="6" rx="1"/>',
  scan: '<path d="M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5m0-3h16"/>',
  layers: '<path d="m3 8 9-5 9 5-9 5zm0 4 9 5 9-5m-18 4 9 5 9-5"/>',
  bug: '<path d="M8 6a4 4 0 0 1 8 0v2H8zM6 10h12v4a6 6 0 0 1-12 0zM12 10v10M3 12h3m12 0h3M3 17h3m12 0h3"/>',
  folder: '<path d="M3 6h7l2 2h9v12H3z"/>',
  download: '<path d="M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4"/>',
  desktop: '<rect x="3" y="4" width="18" height="13" rx="2"/><path d="M8 21h8m-4-4v4"/>',
  tablet: '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M11 18h2"/>',
  mobile: '<rect x="7" y="3" width="10" height="18" rx="2"/><path d="M11 18h2"/>',
  split: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M12 5v14"/>',
  reset: '<path d="M3 11a9 9 0 1 1 2 7M3 5v6h6"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5M17.5 17.5 19 19M19 5l-1.5 1.5M6.5 17.5 5 19"/>',
  moon: '<path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z"/>'
};

function renderIcons(root = document) {
  for (const element of root.querySelectorAll('[data-icon]')) {
    element.innerHTML = '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round">' + icons[element.dataset.icon] + '</svg>';
  }
}

// Theme: the saved choice wins, then the operating system preference.
const themeKey = 'siteforge.theme';
const themeMeta = document.querySelector('meta[name=theme-color]');
function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  const button = byId('theme-toggle');
  const light = theme === 'light';
  button.setAttribute('aria-pressed', String(light));
  button.setAttribute('aria-label', light ? 'Switch to dark theme' : 'Switch to light theme');
  button.innerHTML = '<span data-icon="' + (light ? 'moon' : 'sun') + '"></span><span class="theme-label">' + (light ? 'Light' : 'Dark') + '</span>';
  themeMeta.content = light ? '#f2eee3' : '#121310';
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

const profiles = [
  { name: 'Editorial', paper: '#f4e9d8', ink: '#292018', accent: '#7d5139', font: 'Georgia, serif', size: 10, space: 28, weight: 500, inset: 5, radius: 0 },
  { name: 'Minimal', paper: '#f9f8f2', ink: '#20221d', accent: '#46573b', font: 'Arial, sans-serif', size: 8, space: 21, weight: 700, inset: 0, radius: 0 },
  { name: 'Neo-Brutalist', paper: '#e8ed76', ink: '#1e201a', accent: '#36300d', font: 'Arial Black, Arial, sans-serif', size: 9, space: 14, weight: 900, inset: 3, radius: 0 },
  { name: 'Luxury', paper: '#e8d8ba', ink: '#332919', accent: '#614620', font: 'Georgia, serif', size: 9, space: 31, weight: 400, inset: 8, radius: 2 },
  { name: 'Dark Cinematic', paper: '#24231f', ink: '#fff3de', accent: '#e8b47d', font: 'Georgia, serif', size: 9, space: 28, weight: 500, inset: 0, radius: 0 },
  { name: 'Organic', paper: '#dee3cd', ink: '#263328', accent: '#3e5b3e', font: 'Georgia, serif', size: 8, space: 25, weight: 600, inset: 5, radius: 14 }
];

const fonts = {
  auto: ['Follow preset', ''],
  'dm-sans': ['DM Sans', '"DM Sans", system-ui, sans-serif', 'DM+Sans:wght@400;500;600;700'],
  'space-grotesk': ['Space Grotesk', '"Space Grotesk", system-ui, sans-serif', 'Space+Grotesk:wght@400;500;600;700'],
  geo: ['Instrument Serif', '"Instrument Serif", Georgia, serif', 'Instrument+Serif:ital@0;1'],
  georgia: ['Georgia', 'Georgia, serif'],
  palatino: ['Palatino', '"Palatino Linotype", Palatino, Georgia, serif'],
  arial: ['Arial', 'Arial, sans-serif'],
  system: ['System UI', 'system-ui, sans-serif'],
  mono: ['Monospace', '"Courier New", monospace']
};
const defaultDesign = {
  base: 0, blend: 1, mix: 60, spacing: 100, accent: null,
  headingFont: 'auto', bodyFont: 'auto', 'type-size': 100, 'type-leading': 150
};
let design = { ...defaultDesign };
let tokens;
let noticeTimer;

function notify(message) {
  const notice = byId('notice');
  notice.hidden = false;
  notice.textContent = message;
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => { notice.hidden = true; }, 3200);
}

function sample(version) {
  return '<article class="screen" data-version="' + version + '">' +
    '<div class="screen-label"><i></i>' + (version === 'before' ? 'Before · Original' : 'After · Redesign') + '</div>' +
    '<div class="browser"><div class="browser-bar"><i></i><i></i><i></i>forma.studio</div>' +
    '<div class="sample ' + version + '"><div class="sample-top"><span>FORMA STUDIO</span><small>Work Studio</small></div>' +
    '<div class="sample-hero"><em>Architecture &amp; interiors</em><h3>Spaces to live in.</h3><p>Architecture shaped by place, light and the way we live.</p></div>' +
    '<img src="residence.webp" alt="Low concrete residence among olive trees"><div class="sample-footer">Selected work · 01</div></div></div></article>';
}

function mixColors(first, second, weight) {
  const a = first.slice(1).match(/../g);
  const b = second.slice(1).match(/../g);
  return '#' + a.map((channel, i) => Math.round(parseInt(channel, 16) * weight + parseInt(b[i], 16) * (1 - weight)).toString(16).padStart(2, '0')).join('');
}

function updateDesign() {
  const a = profiles[design.base];
  const b = profiles[design.blend];
  const weight = design.mix / 100;
  const scalar = (property) => a[property] * weight + b[property] * (1 - weight);
  tokens = {
    '--sample-ink': mixColors(a.ink, b.ink, weight),
    '--sample-accent': design.accent ?? mixColors(a.accent, b.accent, weight),
    '--paper': mixColors(a.paper, b.paper, weight),
    '--sample-font': fonts[design.headingFont][1] || (weight >= 0.5 ? a.font : b.font),
    '--sample-body-font': fonts[design.bodyFont][1] || 'Arial, sans-serif',
    '--sample-leading': (design['type-leading'] / 100).toFixed(2),
    '--sample-size': (scalar('size') * design['type-size'] / 100).toFixed(2) + 'cqw',
    '--sample-weight': String(Math.round(scalar('weight'))),
    '--sample-gap': (scalar('space') * design.spacing / 100).toFixed(1) + 'px',
    '--sample-inset': scalar('inset').toFixed(1) + '%',
    '--sample-radius': scalar('radius').toFixed(1) + 'px'
  };
  const preview = document.querySelector('.sample.after');
  for (const [name, value] of Object.entries(tokens)) preview.style.setProperty(name, value);
  for (const button of byId('presets').children) button.setAttribute('aria-pressed', Number(button.dataset.preset) === design.base);
  byId('blend').innerHTML = profiles.map((profile, i) => i === design.base ? '' :
    '<option value="' + i + '">' + profile.name + '</option>').join('');
  byId('blend').value = design.blend;
  byId('mix').value = design.mix;
  byId('spacing').value = design.spacing;
  byId('mix-value').value = design.mix + '% ' + a.name;
  byId('spacing-value').value = design.spacing + '%';
  byId('base-label').textContent = a.name;
  byId('blend-label').textContent = b.name;
  byId('ink').value = tokens['--sample-accent'];
  byId('ink-value').textContent = byId('ink').value.toUpperCase();
  byId('heading-font').value = design.headingFont;
  byId('body-font').value = design.bodyFont;
  byId('type-size').value = design['type-size'];
  byId('type-leading').value = design['type-leading'];
  byId('type-size-value').value = design['type-size'] + '%';
  byId('type-leading-value').value = tokens['--sample-leading'];
}

function download(filename, contents, type) {
  const url = URL.createObjectURL(new Blob([contents], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

byId('screens').innerHTML = sample('before') + sample('after');
for (const image of byId('screens').querySelectorAll('img')) {
  image.addEventListener('error', () => { image.hidden = true; });
  if (image.complete && !image.naturalWidth) image.hidden = true;
}

byId('presets').innerHTML = profiles.map((profile, i) =>
  '<button class="preset" type="button" data-preset="' + i + '"><span class="swatch" style="--swatch-a:' +
  profile.paper + ';--swatch-b:' + profile.accent + '"></span>' + profile.name + '</button>').join('');

byId('presets').addEventListener('click', (event) => {
  const button = event.target.closest('button');
  if (!button) return;
  const previous = design.base;
  design.base = Number(button.dataset.preset);
  if (design.base === design.blend) design.blend = previous;
  design.accent = null;
  updateDesign();
});
byId('blend').addEventListener('change', (event) => {
  design.blend = Number(event.target.value);
  updateDesign();
});
for (const key of ['mix', 'spacing', 'type-size', 'type-leading']) {
  byId(key).addEventListener('input', (event) => {
    design[key] = Number(event.target.value);
    updateDesign();
  });
}
for (const [id, key] of [['heading-font', 'headingFont'], ['body-font', 'bodyFont']]) {
  const select = byId(id);
  for (const [value, [label]] of Object.entries(fonts)) select.add(new Option(label, value));
  select.addEventListener('change', () => {
    design[key] = select.value;
    updateDesign();
  });
}
byId('ink').addEventListener('input', (event) => {
  design.accent = event.target.value;
  updateDesign();
});
byId('reset').addEventListener('click', () => {
  design = { ...defaultDesign };
  updateDesign();
  notify('Default design restored.');
});
byId('save').addEventListener('click', () => {
  const families = [...new Set([design.headingFont, design.bodyFont].map((id) => fonts[id][2]).filter(Boolean))];
  const fontImport = families.length ? '@import url("https://fonts.googleapis.com/css2?family=' + families.join('&family=') + '&display=swap");\n\n' : '';
  const css = fontImport + ':root {\n' + Object.entries(tokens).map(([name, value]) => '  ' + name + ': ' + value + ';').join('\n') + '\n}\n';
  download('forma-design-tokens.css', css, 'text/css');
  notify('Design tokens exported.');
});

byId('design-scope').addEventListener('change', (event) => {
  const visible = event.target.value === 'component';
  byId('component-label').hidden = !visible;
  byId('component-name').hidden = !visible;
  byId('component-name').required = visible;
});

byId('design-brief').addEventListener('submit', (event) => {
  event.preventDefault();
  try {
    const brief = WEBSTYLER_TASTE.makeBrief({
      goal: byId('design-goal').value,
      scope: byId('design-scope').value,
      component: byId('component-name').value,
      projectKind: byId('project-kind').value,
      locks: new FormData(event.currentTarget).getAll('lock'),
      previewTokens: tokens
    });
    download('webstyler-design-brief.json', JSON.stringify(brief, null, 2) + '\n', 'application/json');
    notify('Design brief exported.');
  } catch (error) {
    notify(error.message);
  }
});

for (const control of ['mode', 'device']) {
  const buttons = document.querySelectorAll('button[data-' + control + ']');
  for (const button of buttons) button.addEventListener('click', () => {
    const selection = button.dataset[control];
    byId('screens').dataset[control] = selection;
    for (const sibling of buttons) sibling.setAttribute('aria-pressed', sibling === button);
    if (control === 'device') byId('viewport-label').textContent = button.title + ' viewport';
    else for (const article of byId('screens').children) {
      article.hidden = selection !== 'compare' && selection !== article.dataset.version;
    }
  });
}

const routes = {
  overview: 'Overview',
  scanner: 'Website Scanner',
  bugs: 'Bug Finder',
  redesign: 'Redesign Studio',
  editor: 'Website Editor',
  'style-lab': 'Style Lab'
};
const page = byId('other-page');

function overviewPage() {
  const cards = [
    ['#editor', '01', 'Website Editor', 'Open a whole folder, choose a design direction and review every changed file before you apply it. Claude Code runs as the coding backend.'],
    ['#scanner', '02', 'Website Scanner', 'Rate the site in seven areas and see the real bugs with file and line.'],
    ['#bugs', '03', 'Bug Finder', 'Read each finding with evidence and a fix. Send the list to the coding backend and review the patch.'],
    ['#redesign', '04', 'Redesign Studio', 'Shape the full starter page with structure, palette, type and spacing controls.'],
    ['#style-lab', '05', 'Style Lab', 'Compare a before and after preview and export design tokens.'],
    ['#scanner', '06', 'How it works', 'Everything runs on this computer. Source leaves the machine only when you press a redesign or fix button.']
  ];
  return '<header class="intro"><div><div class="eyebrow"><span data-icon="grid"></span> WORKSPACE</div><h1>One workspace<span>.</span></h1>' +
    '<p>Open a folder, redesign it, rate it, find the bugs and fix them.</p></div><a class="button primary" href="#editor">Open a website</a></header>' +
    '<div class="scan-grid">' + cards.map(([href, index, title, copy]) =>
      '<a class="scan-card" href="' + href + '"><header><h3>' + title + '</h3><span class="scan-grade">' + index + '</span></header><p>' + copy + '</p></a>').join('') + '</div>';
}

function showRoute() {
  const requested = location.hash.slice(1);
  const name = Object.hasOwn(routes, requested) ? requested : 'editor';
  document.title = routes[name] + ' · Siteforge AI';
  byId('crumb').textContent = routes[name];
  for (const link of document.querySelectorAll('[data-route]')) {
    if (link.dataset.route === name) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
  byId('style-page').hidden = name !== 'style-lab';
  const redesign = byId('redesign-page');
  redesign.hidden = name !== 'redesign';
  const folderEditor = byId('folder-editor-page');
  folderEditor.hidden = name !== 'editor';
  const tool = name === 'scanner' || name === 'bugs';
  page.hidden = name === 'style-lab' || name === 'redesign' || name === 'editor';
  if (name === 'editor') WebStylerFolderEditor.mount(folderEditor);
  if (name === 'redesign') WebStylerStudio.mount(redesign);
  if (page.hidden) return;
  if (tool) { WebStylerScan.mount(page, { tab: name === 'bugs' ? 'bugs' : 'ratings' }); return; }
  if (name === 'overview') page.innerHTML = overviewPage();
  renderIcons(page);
}

renderIcons();
updateDesign();
showRoute();
window.addEventListener('hashchange', () => {
  showRoute();
  byId('workspace').focus();
});
