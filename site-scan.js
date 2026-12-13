// Website scanner and bug fixer. It audits an opened folder and can send the
// findings to the configured coding backend for a reviewable patch.
(() => {
  const textFile = /\.(?:html?|css|js|mjs|jsx|tsx|ts|svg|txt|md|json|xml)$/i;
  const publicFile = /\.(?:html?|css|js|mjs|jsx|tsx|ts|svg|txt|md|json|xml|png|jpe?g|gif|webp|avif|ico|woff2?|ttf|otf|mp4|webm|mp3|wav)$/i;
  const fixable = /\.(?:html?|css|js|mjs|jsx|tsx|ts|svg)$/i;
  const protectedPart = (part) => part.startsWith('.') || ['node_modules', 'vendor', 'dist', '__macosx'].includes(part.toLowerCase()) ||
    /^(?:credentials|secrets?)(?:\.|$)|^package-lock\.json$/i.test(part);
  const cleanPath = (path) => typeof path === 'string' && path.length < 230 && !/[\\:?#\u0000-\u001f]/.test(path) &&
    path.split('/').every((part) => part && !protectedPart(part));
  const maxFiles = 450;
  const maxBytes = 40 * 1024 * 1024;
  let root = null;
  let view = 'ratings';
  let mode = 'scanner';
  let state = null;
  let filter = 'all';
  let fixing = false;
  let fixed = null;
  let statusText = '';
  let statusError = false;
  let providerLabel = 'Claude Code';

  const $ = (selector) => root.querySelector(selector);
  const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
  const showStatus = (message, error = false) => {
    statusText = message;
    statusError = error;
    const node = $('#scan-status');
    if (!node) return;
    node.textContent = message;
    node.dataset.error = String(error);
    node.hidden = false;
  };

  function scoreTone(score) { return score >= 85 ? 'good' : score >= 65 ? 'warn' : 'bad'; }

  function summary(result) {
    const counts = { high: 0, medium: 0, low: 0 };
    for (const item of result.findings) counts[item.severity]++;
    return counts;
  }

  function renderRatings(result) {
    const counts = summary(result);
    return '<div class="scan-summary"><div class="scan-total"><strong>' + result.overall + '</strong><span><b class="scan-grade">Grade ' + result.grade +
      '</b><small>' + result.stats.pages + (result.stats.pages === 1 ? ' page' : ' pages') + ' · ' + result.stats.images +
      (result.stats.images === 1 ? ' image · ' : ' images · ') + Math.round(result.stats.bytes / 1024) + ' KB of code</small></span></div><div class="scan-counts"><span><b>' +
      counts.high + '</b>High</span><span><b>' + counts.medium + '</b>Medium</span><span><b>' + counts.low + '</b>Low</span></div></div>' +
      '<div class="scan-ratings">' + result.ratings.map((rating) => '<article class="scan-rating" data-tone="' + scoreTone(rating.score) +
        '"><h3>' + esc(rating.label) + '</h3><p class="scan-rating-score"><b>' + rating.grade + '</b>' + rating.score + '<small>/100</small></p>' +
        '<div class="scan-meter" data-tone="' + scoreTone(rating.score) + '" role="img" aria-label="' + rating.score + ' out of 100"><i style="width:' +
        rating.score + '%"></i></div><p class="scan-rating-note">' + esc(rating.note) + (rating.count ? ' ' + rating.count + (rating.count === 1 ? ' issue.' : ' issues.') : ' No issues found.') +
        '</p></article>').join('') + '</div>';
  }

  function renderFindings(result) {
    const list = result.findings.filter((item) => filter === 'all' || item.severity === filter);
    const labels = { high: 'High', medium: 'Medium', low: 'Low' };
    const counts = summary(result);
    const filters = [['all', 'All ' + result.findings.length], ['high', 'High ' + counts.high], ['medium', 'Medium ' + counts.medium], ['low', 'Low ' + counts.low]]
      .map(([id, label]) => '<button type="button" data-filter="' + id + '" aria-pressed="' + (filter === id) + '">' + label + '</button>').join('');
    const findings = list.length ? '<div class="scan-findings">' + list.map((item) => '<details class="scan-finding" data-severity="' + item.severity +
      '"><summary><span class="scan-tag" data-severity="' + item.severity + '">' + labels[item.severity] + '</span><b>' + esc(item.title) +
      '</b><span class="scan-tag">' + esc(item.category) + '</span><span class="scan-file">' + esc(item.file) + ':' + item.line + '</span></summary>' +
      '<div class="scan-body"><p><b>What is wrong</b> ' + esc(item.evidence) + '</p><p><b>How to fix it</b> ' + esc(item.fix) + '</p></div></details>').join('') +
      '</div>' : '<p class="scan-empty">No issues in this filter.</p>';
    return '<div class="scan-toolbar"><div class="scan-filters" role="group" aria-label="Filter by severity">' + filters + '</div></div>' + findings;
  }

  function renderFix(result) {
    const provider = fixed?.providerLabel || providerLabel;
    if (fixed) {
      return '<section class="scan-fix"><h3>Patch ready · ' + esc(provider) + '</h3><p>' + esc(fixed.summary || 'The patch is ready to review.') +
        '</p><p><b>' + fixed.files.length + (fixed.files.length === 1 ? ' file' : ' files') + ' changed.</b> Review the new text, then download the corrected website.</p>' +
        '<div class="scan-diff">' + fixed.files.map((file) => '<details><summary>' + esc(file.path) + '</summary><pre>' + esc(file.content) + '</pre></details>').join('') +
        '</div><div class="fe-buttons"><button type="button" class="button primary" data-act="download">Download fixed website (ZIP)</button>' +
        '<button type="button" class="button" data-act="clear-fix">Discard patch</button></div></section>';
    }
    return '<section class="scan-fix"><h3>Fix these bugs with Claude Code</h3><p>Claude Code reads the findings and the source, then returns only the files it changed. It uses ' + esc(provider) + '. ' +
      'You review every change before you download the result. Nothing is written to your disk folder.</p>' +
      '<div class="fe-buttons"><button type="button" class="button primary" data-act="fix"' + (fixing || !result.findings.length ? ' disabled' : '') + '>' +
      (fixing ? 'Fixing…' : 'Fix ' + result.findings.length + (result.findings.length === 1 ? ' finding' : ' findings') + ' with Claude Code') + '</button>' +
      '<button type="button" class="button" data-act="model">Model connection</button></div></section>';
  }

  function render() {
    if (!root) return;
    const result = state?.result;
    const tabs = [['ratings', 'Ratings'], ['bugs', 'Bugs' + (result ? ' (' + result.findings.length + ')' : '')]].map(([id, label]) =>
      '<button type="button" data-view="' + id + '" aria-pressed="' + (view === id) + '">' + label + '</button>').join('');
    const content = !result ? '<section class="scan-drop"><h2>Open a website folder</h2><p>The scanner reads HTML, CSS and JavaScript and rates the site in seven areas. ' +
      'It never sends the source anywhere until you press Fix.</p><div class="fe-buttons"><label class="button primary fe-picker" for="scan-folder">Open folder</label>' +
      '<label class="button fe-picker" for="scan-files">Upload files</label><button type="button" class="button" data-act="example">Load example</button></div></section>' :
      '<div class="scan-tabs segmented" role="group" aria-label="Scanner view">' + tabs + '</div>' + '<div class="scan-view">' +
      (view === 'bugs' ? renderFindings(result) : renderRatings(result)) + (view === 'bugs' ? renderFix(result) : '') + '</div>';
    const intro = mode === 'bugs'
      ? ['BUG FINDER', 'Bugs and fixes', 'Open a folder, read every finding and send the list to the coding backend for a reviewable patch.']
      : ['LOCAL WEBSITE CHECK', 'Website scanner', 'Open a folder and get a rating in seven areas, a list of real bugs, and a reviewable fix.'];
    root.innerHTML = '<div class="scan-page"><div class="intro"><div><div class="eyebrow">' + intro[0] + '</div><h1>' + intro[1] + '<span>.</span></h1>' +
      '<p>' + intro[2] + '</p></div><div class="fe-buttons">' +
      '<input type="file" id="scan-folder" webkitdirectory multiple class="fe-picker-input"><input type="file" id="scan-files" multiple class="fe-picker-input" accept="' +
      '.html,.htm,.css,.js,.mjs,.ts,.jsx,.tsx,.svg,.json,.txt,.md,.xml,.png,.jpg,.jpeg,.gif,.webp,.avif,.ico,.woff,.woff2,.ttf,.otf,.mp4,.webm,.mp3,.wav">' +
      '<label class="button fe-picker" for="scan-folder">Open folder</label><label class="button fe-picker" for="scan-files">Upload files</label>' +
      '<button type="button" class="button" data-act="example">Load example</button></div></div>' +
      '<p class="fe-status" id="scan-status" role="status"' + (statusText ? '' : ' hidden') + '></p>' +
      (state ? '<p class="fe-muted">' + esc(state.name) + ' · ' + state.files.length + ' source files' + (state.entry ? ' · entry ' + esc(state.entry) : '') + '</p>' : '') +
      content + '</div>';
    const status = $('#scan-status');
    if (status && statusText) { status.textContent = statusText; status.dataset.error = String(statusError); status.hidden = false; }
    bind();
  }

  function bind() {
    $('#scan-folder').onchange = (event) => { const list = [...event.target.files]; event.target.value = ''; open(list, 'folder'); };
    $('#scan-files').onchange = (event) => { const list = [...event.target.files]; event.target.value = ''; open(list, 'files'); };
    for (const button of root.querySelectorAll('[data-view]')) button.onclick = () => { view = button.dataset.view; render(); };
    for (const button of root.querySelectorAll('[data-filter]')) button.onclick = () => { filter = button.dataset.filter; render(); };
    for (const button of root.querySelectorAll('[data-act]')) button.onclick = () => act(button.dataset.act);
  }

  async function act(action) {
    if (action === 'example') loadExample();
    if (action === 'fix') await runFix();
    if (action === 'model' && globalThis.WebStylerModels) {
      await WebStylerModels.open((settings) => {
        providerLabel = settings.providers.find((item) => item.id === settings.provider)?.label || providerLabel;
        render();
        showStatus(providerLabel === 'Claude Code' ? 'Model connection saved. Claude Code uses your signed-in account.' : 'Model connection saved. Claude Code uses ' + providerLabel + '.');
      });
    }
    if (action === 'clear-fix') { fixed = null; render(); }
    if (action === 'download' && fixed && state) {
      const edits = new Map(fixed.files.map((file) => [file.path, file.content]));
      const entries = [...state.raw.entries()].map(([path, file]) => edits.has(path) ? { path, text: edits.get(path) } : file);
      WebStylerZip.download(await WebStylerZip.write(entries), (state.name.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'website') + '-fixed.zip');
      showStatus('Downloaded the fixed website. Your folder on disk is unchanged.');
    }
  }

  async function open(list, kind) {
    if (!list.length) return;
    try {
      if (fixing) { showStatus('Wait for the current fix before you open another folder.', true); return; }
      const raw = new Map();
      let bytes = 0;
      for (const file of list) {
        const path = kind === 'folder' ? (file.webkitRelativePath.split('/').slice(1).join('/') || file.name) : file.name;
        if (!cleanPath(path) || !publicFile.test(path)) continue;
        if (raw.size >= maxFiles) throw new Error('Choose a folder with at most ' + maxFiles + ' files.');
        bytes += file.size;
        if (bytes > maxBytes) throw new Error('Choose a folder under 40 MB.');
        raw.set(path, textFile.test(path) ? { path, text: await file.text() } : { path, blob: file });
      }
      if (!raw.size) throw new Error('No website files were found. Open the folder that holds index.html.');
      const html = [...raw.keys()].filter((path) => /\.html?$/i.test(path)).sort((a, b) => a.length - b.length);
      if (!html.length) throw new Error('This folder has no HTML page. Open the folder that holds index.html.');
      const entry = html.find((path) => /^index\.html?$/i.test(path)) || html[0];
      const name = kind === 'folder' ? (list[0].webkitRelativePath.split('/')[0] || 'Website') : 'Uploaded files';
      state = {
        name, entry, raw,
        files: [...raw.values()].filter((file) => 'text' in file).map((file) => ({ path: file.path, text: file.text })),
        assets: [...raw.keys()]
      };
      state.result = WebStylerAudit.audit({ files: state.files, assets: state.assets });
      fixed = null;
      filter = 'all';
      view = mode === 'bugs' ? 'bugs' : 'ratings';
      showStatus(state.result.findings.length ? 'Scan ready: ' + state.result.findings.length + ' findings. Grade ' + state.result.grade + '.' :
        'Scan ready: no problems found. Grade ' + state.result.grade + '.', false);
      render();
    } catch (error) { showStatus(error.message, true); }
  }

  async function loadExample() {
    if (fixing) { showStatus('Wait for the current fix before you load the example.', true); return; }
    const raw = new Map([
      ['index.html', { path: 'index.html', text: '<!doctype html><html><head><meta charset="utf-8"><title>Studio</title><link rel="stylesheet" href="style.css"><script src="app.js"></script></head><body><header><a href="index.html">Studio</a><nav><a href="#work">Work</a><a href="contact.html">Contact</a></nav></header><main><section><p>ARCHITECTURE</p><h2>We build calm spaces</h2><p>Lorem ipsum dolor sit amet, consectetur adipiscing elit.</p><img src="hero.jpg"><a href="#">Read more</a></section><section id="work"><h4>Selected work</h4><p>Some of our recent houses.</p><button>Send</button><div id="card"></div><div id="card"></div></section><div style="color:red">New</div><div style="margin-top:8px">Info</div><div style="padding:8px">Notes</div><div style="border:1px solid red">Box</div><div style="font-size:12px">Small</div><div style="background:#eee">Panel</div><center>More</center></main><footer><a href="missing.html">Imprint</a></footer></body></html>' }],
      ['style.css', { path: 'style.css', text: 'body{margin:0;font-family:Arial,sans-serif;color:#222}h2{font-size:40px;outline:none}.card{background:#f4f4f4!important;padding:20px!important;border-radius:8px!important;box-shadow:0 1px 2px #0002!important;color:#333!important}.hero{background:url("assets/hero.png") center/cover}h4{font-size:12px}' }],
      ['app.js', { path: 'app.js', text: 'const output = document.querySelector("#card");\nconsole.log("ready");\nfunction render(text) { output.innerHTML = text; }\nrender("<p>Work</p>");' }]
    ]);
    state = {
      name: 'Example website', entry: 'index.html', raw,
      files: [...raw.values()].map((file) => ({ path: file.path, text: file.text })),
      assets: [...raw.keys()]
    };
    state.result = WebStylerAudit.audit({ files: state.files, assets: state.assets });
    view = mode === 'bugs' ? 'bugs' : 'ratings'; filter = 'all'; fixed = null;
    showStatus('Example loaded. It has real problems so you can see the ratings and the fix.', false);
    render();
  }

  async function runFix() {
    if (!state?.result?.findings.length) return;
    if (!state.entry) { showStatus('The fixer needs an HTML page in the folder. Add index.html first.', true); return; }
    fixing = true;
    fixed = null;
    render();
    showStatus('Sending the findings and source to the coding backend…', false);
    try {
      const session = await fetch('/api/editor-session', { signal: AbortSignal.timeout(10000) }).then((response) => response.json());
      const runId = crypto.randomUUID();
      const findings = state.result.findings.slice(0, 80).map(({ category, severity, title, file, line, evidence, fix }) =>
        ({ category, severity, title, file, line, evidence, fix }));
      // The server accepts source files only. A normal folder also contains
      // package.json, robots.txt or a README, and those must not reject the fix.
      const fixFiles = state.files.filter((file) => fixable.test(file.path)).map(({ path, text }) => ({ path, content: text }));
      if (!fixFiles.length) { showStatus('The fixer needs an HTML, CSS or JavaScript file. Open the folder that holds index.html.', true); return; }
      const response = await fetch('/api/fix', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-WebStyler-Session': session.token, 'X-WebStyler-Run': runId },
        body: JSON.stringify({ entry: state.entry, files: fixFiles, assets: state.assets, findings }),
        signal: AbortSignal.timeout(15000)
      });
      const accepted = await response.json();
      if (!response.ok || accepted.runId !== runId) throw new Error(accepted.error || 'WebStyler did not accept the fix request.');
      showStatus((accepted.providerLabel || 'Claude Code') === 'Claude Code' ? 'Claude Code is fixing the findings…' : 'Claude Code is fixing the findings with ' + accepted.providerLabel + '…');
      const deadline = Date.now() + 525000;
      let outages = 0;
      while (Date.now() < deadline) {
        await new Promise((resolve) => setTimeout(resolve, 2000));
        let progress;
        try {
          progress = await fetch('/api/redesign-progress', { headers: { 'X-WebStyler-Session': session.token, 'X-WebStyler-Run': runId }, signal: AbortSignal.timeout(9000) });
        } catch {
          if (++outages >= 3) throw new Error('Lost contact with the local server. Reload and try again.');
          continue;
        }
        outages = 0;
        const status = await progress.json();
        if (!progress.ok || status.phase === 'failed') throw new Error(status.error || 'The fix did not finish.');
        if (status.phase === 'finished') {
          fixed = status.result;
          fixed.providerLabel = accepted.providerLabel || 'Claude Code';
          showStatus(fixed.files.length ? fixed.files.length + (fixed.files.length === 1 ? ' file fixed.' : ' files fixed.') + ' Review it below.' :
            'The backend returned no changes for these findings.', !fixed.files.length);
          fixing = false;
          render();
          return;
        }
      }
      throw new Error('The fix did not finish in time. Try again with fewer files.');
    } catch (error) {
      showStatus(error.message, true);
    } finally { fixing = false; render(); }
  }

  async function loadProvider() {
    try {
      const session = await fetch('/api/editor-session', { signal: AbortSignal.timeout(8000) }).then((response) => response.json());
      const settings = await fetch('/api/model-settings', { headers: { 'X-WebStyler-Session': session.token }, signal: AbortSignal.timeout(8000) }).then((response) => response.json());
      const label = settings.providers?.find((item) => item.id === settings.provider)?.label;
      if (label && root) { providerLabel = label; render(); }
    } catch { /* Keep the default provider label. */ }
  }

  function mount(node, options = {}) {
    root = node;
    root.innerHTML = '';
    mode = options.tab === 'bugs' ? 'bugs' : 'scanner';
    view = options.tab === 'bugs' ? 'bugs' : 'ratings';
    render();
    loadProvider();
  }

  globalThis.WebStylerScan = { mount };
})();
