const byId = (id) => document.getElementById(id);
const icons = {
  forge: '<path d="M5 8l7-4 7 4-7 4zM5 12l7 4 7-4M5 16l7 4 7-4"/>',
  grid: '<rect x="4" y="4" width="6" height="6" rx="1"/><rect x="14" y="4" width="6" height="6" rx="1"/><rect x="4" y="14" width="6" height="6" rx="1"/><rect x="14" y="14" width="6" height="6" rx="1"/>',
  scan: '<path d="M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5m0-3h16"/>',
  layers: '<path d="m3 8 9-5 9 5-9 5zm0 4 9 5 9-5m-18 4 9 5 9-5"/>',
  shield: '<path d="M12 22c5-2 8-5 8-10V5l-8-3-8 3v7c0 5 3 8 8 10zM9 12l2 2 4-4"/>',
  code: '<path d="m8 6-6 6 6 6m8-12 6 6-6 6m-2-15-4 18"/>',
  folder: '<path d="M3 6h7l2 2h9v12H3z"/>',
  file: '<path d="M6 3h8l4 4v14H6zm8 0v5h4M9 12h6m-6 4h6"/>',
  download: '<path d="M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4"/>',
  desktop: '<rect x="3" y="4" width="18" height="13" rx="2"/><path d="M8 21h8m-4-4v4"/>',
  tablet: '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M11 18h2"/>',
  mobile: '<rect x="7" y="3" width="10" height="18" rx="2"/><path d="M11 18h2"/>',
  split: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M12 5v14"/>',
  reset: '<path d="M3 11a9 9 0 1 1 2 7M3 5v6h6"/>'
};

function renderIcons(root = document) {
  for (const element of root.querySelectorAll('[data-icon]')) {
    element.innerHTML = '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round">' + icons[element.dataset.icon] + '</svg>';
  }
}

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

const findings = [
  { group: 'Accessibility', severity: 'High', title: 'Project image lacks alternative text', location: '/work · .project-card img', evidence: 'The image has no alt attribute.', action: 'Add a short description of the featured project.' },
  { group: 'Bug', severity: 'Medium', title: 'Contact link points to an old route', location: '/ · footer navigation', evidence: 'The demo footer links to /contact-old.', action: 'Point the footer link to /contact.' },
  { group: 'Security', severity: 'Low', title: 'Referrer Policy header omitted', location: '/ · response headers', evidence: 'The demo response does not set Referrer-Policy.', action: 'Set an explicit referrer policy that meets the site’s requirements.' }
];
const patch = '<span class="removed">- &lt;a href="/contact-old"&gt;Contact&lt;/a&gt;</span>\n<span class="added">+ &lt;a href="/contact"&gt;Contact&lt;/a&gt;</span>';
const routes = {
  overview: ['Overview', 'See the current project and available workflows.'],
  scanner: ['Website Scanner', 'Set up an authorized project and explore the example findings.'],
  projects: ['Projects', 'Manage the website addresses saved in this browser.'],
  findings: ['Security & Bugs', 'Review sample findings by category, location and severity.'],
  repair: ['AI Repair', 'Review an example change before approving it.'],
  reports: ['Reports', 'Export the sample findings and review state.'],
  redesign: ['Redesign Studio', ''],
  editor: ['Website Editor', ''],
  'style-lab': ['Style Lab', '']
};
const page = byId('other-page');
let approved = false;
let projectUrls = [];

try {
  const saved = JSON.parse(localStorage.getItem('siteforge.projectUrls') ?? '[]');
  if (Array.isArray(saved)) projectUrls = saved.filter((value) => typeof value === 'string');
} catch { /* The demo can run without browser storage. */ }

function renderFindings() {
  const group = byId('category').value;
  byId('results').innerHTML = findings.filter((item) => group === 'all' || group === item.group).map((item) =>
    '<details><summary><mark>' + item.severity + '</mark>' + item.title + '</summary>' +
    '<p><b>Location</b> · ' + item.location + '<br><b>Evidence</b> · ' + item.evidence +
    '<br><b>Recommendation</b> · ' + item.action + '</p></details>').join('');
}

function showRoute() {
  const requested = location.hash.slice(1);
  const name = Object.hasOwn(routes, requested) ? requested : 'editor';
  const [title, description] = routes[name];
  document.title = title + ' · Siteforge AI';
  byId('crumb').textContent = title;
  for (const link of document.querySelectorAll('[data-route]')) {
    if (link.dataset.route === name) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
  byId('style-page').hidden = name !== 'style-lab';
  const redesign = byId('redesign-page');
  redesign.hidden = name !== 'redesign';
  const folderEditor = byId('folder-editor-page');
  folderEditor.hidden = name !== 'editor';
  page.hidden = name === 'style-lab' || name === 'redesign' || name === 'editor';
  if (name === 'editor') WebStylerFolderEditor.mount(folderEditor);
  if (name === 'redesign') WebStylerStudio.mount(redesign);
  if (page.hidden) return;

  const views = {
    overview: '<div class="rs-overview-copy"><h2>Redesign your website.</h2><p>Open your website folder, choose a design direction, and review the files Codex proposes to change.</p><div class="row"><a class="button primary" href="#editor">Open Website Editor</a><a class="button" href="#redesign">Edit the starter</a></div></div><img src="residence.webp" alt="Concrete residence designed around existing olive trees">',
    scanner: '<h2>Open a local website</h2><p>The Website Editor accepts a folder containing HTML, CSS and assets.</p><div class="row"><a class="button primary" href="#editor">Open Website Editor</a></div><h2 class="scanner-address">Website address</h2><p>Save a project locally. Live website scans require the scan service.</p><form id="site-form"><label for="target">URL</label><input id="target" type="url" required placeholder="https://"><label><input type="checkbox" required> I am authorized to review this website.</label><div class="row"><button class="button">Save project</button><a class="button" href="#findings">Open sample results</a></div></form>',
    projects: '<h2>Projects in this browser</h2><p>Forma Studio · Demo project</p><ul id="project-urls"></ul><a class="button primary" href="#scanner">Add a project</a>',
    findings: '<h2>Sample findings</h2><p>These examples illustrate the result format for a future scan.</p><label for="category">Category</label><select id="category"><option value="all">All categories</option><option>Accessibility</option><option>Bug</option><option>Security</option></select><div id="results"></div>',
    repair: '<h2>Update the contact link</h2><p>Example change · footer.html</p><pre>' + patch + '</pre><p id="patch-state" role="status">' + (approved ? 'Approved in this demo session.' : 'Awaiting review · Tests unavailable in demo mode.') + '</p><button id="review-patch" class="button primary">' + (approved ? 'Undo demo approval' : 'Approve demo change') + '</button>',
    reports: '<h2>Forma Studio report</h2><p>Demo report · 3 sample findings</p><button id="report" class="button primary">Download report</button>'
  };
  page.innerHTML = '<header class="intro"><div><h1>' + title.replace('&', '&amp;') + '<span>.</span></h1><p>' + description + '</p></div></header>' +
    '<section class="panel utility' + (name === 'overview' ? ' rs-overview' : '') + '">' + views[name] + '</section>';

  if (name === 'findings') {
    byId('category').addEventListener('change', renderFindings);
    renderFindings();
  }
  if (name === 'projects') for (const address of projectUrls) {
    const item = document.createElement('li');
    item.textContent = address;
    byId('project-urls').append(item);
  }
  byId('site-form')?.addEventListener('submit', (event) => {
    event.preventDefault();
    const input = byId('target');
    let url;
    try { url = new URL(input.value); }
    catch { /* The same validation message applies to malformed addresses. */ }
    if (!url || !['http:', 'https:'].includes(url.protocol) || url.username || url.password) {
      input.setCustomValidity('Enter an HTTP or HTTPS address without credentials.');
      input.reportValidity();
      return;
    }
    if (!projectUrls.includes(url.href)) projectUrls.push(url.href);
    try { localStorage.setItem('siteforge.projectUrls', JSON.stringify(projectUrls)); }
    catch { notify('Project saved for this session. Browser storage is unavailable.'); }
    location.hash = 'projects';
  });
  byId('target')?.addEventListener('input', (event) => event.target.setCustomValidity(''));
  byId('review-patch')?.addEventListener('click', (event) => {
    approved = !approved;
    byId('patch-state').textContent = approved ? 'Approved in this demo session.' : 'Awaiting review · Tests unavailable in demo mode.';
    event.target.textContent = approved ? 'Undo demo approval' : 'Approve demo change';
  });
  byId('report')?.addEventListener('click', () => {
    const sections = findings.map((item) => [
      '## ' + item.title,
      item.group + ' · ' + item.severity,
      '- Location: ' + item.location,
      '- Evidence: ' + item.evidence,
      '- Recommendation: ' + item.action
    ].join('\n'));
    download('forma-demo-report.md', ['# Forma Studio · Demo report', 'Values are sample data.', ...sections,
      'Demo patch state: ' + (approved ? 'approved' : 'awaiting review')].join('\n\n'), 'text/markdown');
  });
}

renderIcons();
updateDesign();
showRoute();
window.addEventListener('hashchange', () => {
  showRoute();
  byId('workspace').focus();
});
