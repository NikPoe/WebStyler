(() => {
  const styles = [
    ['editorial', 'Editorial', 'Expressive type and bold layouts', '#e7cc9d'],
    ['minimal', 'Minimal', 'Clean hierarchy and quiet detail', '#d2dad0'],
    ['cinematic', 'Cinematic', 'Deep tones and dramatic imagery', '#677d91'],
    ['organic', 'Organic', 'Warm surfaces and softer shapes', '#a8ab78'],
    ['brutalist', 'Neo-brutalist', 'Hard edges and punchy contrast', '#e9e872'],
    ['luxury', 'Luxury', 'Refined type and generous space', '#baa398']
  ];
  const modelSource = /\.(?:html?|css|js|mjs|jsx|tsx|ts|svg)$/i;
  const editable = /\.(?:html?|css|js|mjs|jsx|tsx|ts|svg|txt|md|json|xml)$/i;
  const publicFile = /\.(?:html?|css|js|mjs|jsx|tsx|ts|svg|txt|md|json|xml|png|jpe?g|gif|webp|avif|ico|woff2?|ttf|otf|mp4|webm|mp3|wav)$/i;
  const binaryTypes = {
    png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp',
    avif: 'image/avif', ico: 'image/x-icon', woff: 'font/woff', woff2: 'font/woff2', ttf: 'font/ttf',
    otf: 'font/otf', mp4: 'video/mp4', webm: 'video/webm', mp3: 'audio/mpeg', wav: 'audio/wav'
  };
  const embeddedMedia = /data:((?:image|font|audio|video)\/[a-z\d.+-]+|application\/(?:font-woff2?|x-font-ttf|vnd\.ms-fontobject))(?:;[a-z\d-]+=[a-z\d.+-]+)*;base64,[a-z\d+/=\r\n\t ]+/gi;
  const protectedPart = (part) => part.startsWith('.') || ['node_modules', 'vendor', 'dist', '__macosx'].includes(part.toLowerCase()) ||
    /^(?:credentials|secrets?)(?:\.|$)|^package-lock\.json$/i.test(part);
  const cleanPath = (path) => typeof path === 'string' && path.length < 230 && !/[\\:?#\u0000-\u001f]/.test(path) &&
    path.split('/').every((part) => part && !protectedPart(part));

  let root;
  let files = new Map();
  let originalFiles = new Map();
  let project = '';
  let entry = '';
  let selected = '';
  let style = 'editorial';
  let direction = 80;
  let proposal = null;
  let prior = null;
  let working = false;
  let version = 'draft';
  let reviewPath = '';
  let timer;
  let saveTimer;
  let viewURLs = [];
  let editorPanel = 'preview';
  let finishMode = false;
  let pendingRun = null;
  let selectedProvider = 'Claude Code';
  let previewWidth = 'desktop';
  let compareRun = 0;
  let tune = { accent: '#b4552d', accentOn: false, radius: 0, motion: 'expressive', type: 'auto' };
  let storage;
  let restoring = true;
  const $ = (selector) => root.querySelector(selector);
  function note(message, error = false) {
    const node = $('#fe-status');
    node.textContent = message;
    node.dataset.error = String(error);
  }
  function textFile(path, value) { return { path, text: value }; }
  const displayProvider = (label) => label || 'Claude Code';
  function updateModel(settings) {
    selectedProvider = settings.providers.find((item) => item.id === settings.provider)?.label || 'Claude Code';
    updateControls();
  }
  function applyTune(next) {
    tune = { ...tune, ...next };
    $('#fe-accent').value = tune.accent;
    $('#fe-accent-on').checked = Boolean(tune.accentOn);
    $('#fe-motion').value = tune.motion;
    $('#fe-type').value = tune.type;
    $('#fe-radius').value = tune.radius;
    $('#fe-radius-value').value = tune.radius + ' px';
  }

  // Keep the large binary contents of inline media in the browser. The agent
  // works with ordinary asset paths, and its proposal is restored before use.
  function prepareSource(runId) {
    const dataToPath = new Map();
    const media = new Map();
    const mediaExt = { jpeg: 'jpg', 'svg+xml': 'svg', 'x-icon': 'ico', 'x-font-ttf': 'ttf', 'font-woff': 'woff', 'font-woff2': 'woff2' };
    const source = [...files.values()].filter((file) => modelSource.test(file.path) && 'text' in file)
      .map(({ path, text }) => ({
        path,
        content: text.replace(embeddedMedia, (match, mime) => {
          const original = match.trimEnd();
          if (!dataToPath.has(original)) {
            const subtype = mime.toLowerCase().split('/')[1];
            const extension = mediaExt[subtype] || subtype.replace(/[^a-z0-9]/g, '') || 'bin';
            const asset = 'webstyler-embedded-' + runId + '-' + (media.size + 1) + '.' + extension;
            dataToPath.set(original, asset);
            media.set(asset, original);
          }
          return dataToPath.get(original) + match.slice(original.length);
        })
      }));
    return { source, media };
  }
  function restoreEmbedded(result, runId, media) {
    if (!media.size) return result;
    const placeholder = new RegExp('webstyler-embedded-' + runId + '-[0-9]+\\.[a-z0-9]+', 'g');
    return { ...result, files: result.files.map((file) => ({
      ...file, content: file.content.replace(placeholder, (path) => media.get(path) ?? path)
    })) };
  }
  const sourceForReview = (text = '') => text.replace(embeddedMedia, (_match, mime) => '[embedded ' + mime + ']');

  function openStorage() {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open('webstyler-folder-editor', 1);
      request.onupgradeneeded = () => request.result.createObjectStore('projects');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }
  function saveState() {
    if (!storage || restoring || !files.size) return;
    const tx = storage.transaction('projects', 'readwrite');
    tx.onerror = () => { $('#fe-storage').textContent = 'Browser storage is full. Export a ZIP to keep the draft.'; };
    tx.objectStore('projects').put({
      files, originalFiles, project, entry, selected, style, direction, proposal, prior, version, previewWidth, finishMode, finishVersion: 2, pendingRun, tune,
      goal: $('#fe-goal').value
    }, 'latest');
  }
  // Sliders and the goal field change quickly. Save once the pointer rests.
  function scheduleSave() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(saveState, 250);
  }
  async function restoreState() {
    try {
      storage = await openStorage();
      const saved = await new Promise((resolve, reject) => {
        const request = storage.transaction('projects').objectStore('projects').get('latest');
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      if (!files.size && saved?.files instanceof Map && saved.originalFiles instanceof Map) {
        ({ files, originalFiles, project, entry, selected, style, direction, proposal, prior, version, previewWidth } = saved);
        pendingRun = saved.pendingRun?.id ? saved.pendingRun : null;
        const interruptedReview = proposal?.qualityPass === 'preview' && !pendingRun;
        if (interruptedReview) proposal.qualityPass = 'skipped';
        $('#fe-goal').value = saved.goal || '';
        $('#fe-strength').value = direction;
        $('#fe-value').value = direction + '%';
        // Drafts saved before the new default keep the old two-call mode.
        finishMode = saved.finishVersion === 2 && saved.finishMode === true;
        $('#fe-finish').checked = finishMode;
        if (saved.tune) applyTune(saved.tune);
        refresh();
        note(interruptedReview ? 'The first draft was restored. The polish pass is no longer connected after reload.' :
          proposal?.files.length ? 'Saved proposal restored.' : 'Saved website draft restored.');
      }
    } catch { $('#fe-storage').textContent = 'Browser storage is unavailable. Export a ZIP to keep the draft.'; }
    finally { restoring = false; saveState(); }
    if (pendingRun && entry) void monitorRun(pendingRun);
  }
  function mount(node) {
    if (root === node && node.querySelector('.fe-studio')) return;
    root = node;
    root.innerHTML = `
      <div class="fe-studio">
        <div class="intro fe-intro">
          <div><div class="eyebrow">WEBSITE EDITOR</div><h1>Website redesign<span>.</span></h1><p>Open your website folder, choose a design direction, and review the result.</p></div>
          <div class="fe-buttons">
            <input type="file" id="fe-upload" webkitdirectory multiple class="fe-picker-input">
            <input type="file" id="fe-files-upload" multiple class="fe-picker-input" accept=".zip,.html,.htm,.css,.js,.mjs,.ts,.jsx,.tsx,.svg,.json,.txt,.md,.xml,.png,.jpg,.jpeg,.gif,.webp,.avif,.ico,.woff,.woff2,.ttf,.otf,.mp4,.webm,.mp3,.wav">
            <button type="button" class="button" data-fe="example">Load working example</button>
            <label class="button fe-picker" for="fe-upload">Open folder</label>
            <label class="button primary fe-picker" for="fe-files-upload">Upload files or ZIP ↑</label>
          </div>
        </div>
          <div class="fe-status" id="fe-status" role="status" aria-live="polite">Ready to open a website.</div><p id="fe-storage" class="fe-storage"></p>
        <div class="fe-grid">
          <section class="panel fe-work" aria-label="Website editor">
            <header class="fe-toolbar"><div><h2 id="fe-name">Website canvas</h2><p id="fe-count">No folder opened</p></div>
              <div class="segmented" role="group" aria-label="Editor tab"><button type="button" data-fe-panel="preview">Preview</button><button type="button" data-fe-panel="code">Code</button><button type="button" data-fe-panel="review">Review</button></div></header>
            <div class="fe-body">
              <div class="fe-preview">
                <div class="fe-clear"><div class="fe-grid-mark" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h7l2 2h9v12H3z"/><path d="M3 11h18"/></svg></div><h3 id="fe-empty-title">Open a website to begin</h3><p id="fe-empty-copy">Drop an HTML file, site files, or a ZIP here. You can also use the example.</p><label class="button primary fe-picker" for="fe-files-upload">Choose files</label></div>
                <div class="fe-browser" hidden><div class="fe-browser-bar"><select id="fe-entry" aria-label="Page to preview"></select><div class="segmented" role="group" aria-label="Version"><button type="button" data-fe-version="original">Original</button><button type="button" data-fe-version="draft">Draft</button><button type="button" data-fe-version="proposal">Proposal</button><button type="button" data-fe-version="compare">Compare</button></div><div class="segmented" role="group" aria-label="Preview width"><button type="button" data-fe-width="desktop" aria-label="Desktop">▱</button><button type="button" data-fe-width="phone" aria-label="Phone">▯</button></div></div>
                <div class="fe-result" hidden><div><strong>Redesign ready</strong><small id="fe-result-files"></small></div><div class="fe-buttons"><button type="button" class="button" data-fe-panel="review">Review files</button><button type="button" class="button primary" data-fe="apply">Apply design</button></div></div>
                <div class="fe-compare-note" hidden><span id="fe-compare-message" role="status"></span><button type="button" class="button" data-fe="retry" hidden>Try a stronger redesign</button></div>
                <div class="fe-frame-wrap">
                  <div class="fe-frame-prev" hidden><span class="fe-frame-label">Before redesign</span><iframe title="Before redesign" sandbox="allow-same-origin" referrerpolicy="no-referrer"></iframe></div>
                  <div class="fe-frame-main"><span class="fe-frame-label" id="fe-frame-label" hidden>Model proposal</span><iframe title="Website preview" sandbox="allow-same-origin" referrerpolicy="no-referrer"></iframe></div>
                </div></div>
              </div>
              <div class="fe-code" hidden><aside><div class="fe-files" aria-label="Source files"></div><div class="fe-code-actions"><label class="button fe-picker" for="fe-files-upload">Upload files</label><button type="button" class="button" data-fe="add">New file</button></div>
                <form id="fe-new-file" class="fe-new-file" hidden><label for="fe-new-path">File path</label><input id="fe-new-path" type="text" required maxlength="229" placeholder="about.html"><button class="button" type="submit">Create file</button></form></aside>
                <div class="fe-edit"><div class="fe-edit-bar"><label id="fe-editor-label" for="fe-editor">Select a source file</label><div class="fe-buttons"><button type="button" class="button" data-fe="save-code">Save code</button><button type="button" class="button primary" data-fe="preview-code">Save &amp; preview</button></div></div>
                <textarea id="fe-editor" spellcheck="false" autocomplete="off" autocapitalize="off" wrap="off" aria-describedby="fe-editor-help"></textarea><p id="fe-editor-help">Edits are saved to the draft. Ctrl+S opens the updated preview.</p></div></div>
              <div class="fe-review" hidden><h3 id="fe-review-title">Model proposal</h3><p id="fe-summary">Run a redesign to review its changes here.</p><ul class="fe-changed" hidden></ul><details class="fe-source-review" hidden><summary>Show source changes</summary><select id="fe-review-path" aria-label="Changed file"></select><div class="fe-diff"><div><h4>Before</h4><pre id="fe-before"></pre></div><div><h4>Proposed</h4><pre id="fe-after"></pre></div></div></details><div class="fe-buttons"><button type="button" class="button" data-fe-panel="preview">Back to preview</button><button type="button" class="button primary" data-fe="apply" hidden>Apply proposal</button><button type="button" class="button" data-fe="discard" hidden>Discard</button></div></div>
            </div>
            <footer class="fe-footer"><button type="button" class="button" data-fe="restore" disabled>Undo model changes</button><button type="button" class="button" data-fe="export" disabled>Export website ZIP ↓</button></footer>
          </section>
          <aside class="panel fe-inspector" aria-label="Design direction">
            <header class="fe-toolbar"><div><h2>Design direction</h2><p id="fe-provider">Claude Code</p></div><button type="button" class="button fe-model-button" data-fe="model-settings">Model connection</button></header>
            <div class="fe-options"><div class="fe-styles"></div><label class="fe-range" for="fe-strength"><span>Redesign intensity <output id="fe-value">80%</output></span><input id="fe-strength" type="range" min="0" max="100" value="80"><span class="fe-scale"><small>Refine</small><small>Rebuild</small></span></label>
              <div class="fe-tune"><h3>Design details</h3>
                <label class="fe-wide">Accent colour<span class="fe-accent"><input type="color" id="fe-accent" value="#b4552d" aria-label="Accent colour"><input type="checkbox" id="fe-accent-on"> <span class="fe-muted">Apply this accent</span></span></label>
                <label>Motion<select id="fe-motion"><option value="quiet">Quiet</option><option value="expressive" selected>Expressive</option></select></label>
                <label>Type pairing<select id="fe-type"><option value="auto">Match the style</option><option value="editorial">Editorial serif</option><option value="grotesk">Grotesk display</option><option value="humanist">Humanist sans</option><option value="mono">Mono accents</option></select></label>
                <label class="fe-wide">Corner radius <span class="fe-range"><output id="fe-radius-value">0 px</output></span><input id="fe-radius" type="range" min="0" max="28" value="0"></label>
              </div>
              <label for="fe-goal">What should the model keep or change?</label><textarea id="fe-goal" maxlength="1800" rows="4" placeholder="Keep the booking form and make the services easier to find."></textarea>
              <label for="fe-finish" class="fe-finish"><input id="fe-finish" type="checkbox"><span><b>Polish pass</b><small>A second model call reviews and refines the draft. Better finish, but slower.</small></span></label>
              <button type="button" class="button primary fe-run" data-fe="run" disabled>Redesign with Claude Code ↗</button>
              <p class="fe-muted" id="fe-provider-notice"></p>
            </div>
          </aside>
        </div>
      </div>`;
    $('.fe-styles').replaceChildren(...styles.map(([key, title, caption, color]) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.dataset.feStyle = key;
      button.innerHTML = '<i aria-hidden="true"></i><span><b></b><small></small></span>';
      button.querySelector('i').style.background = color;
      button.querySelector('b').textContent = title;
      button.querySelector('small').textContent = caption;
      return button;
    }));
    root.onclick = onClick;
    for (const [selector, type] of [['#fe-upload', 'folder'], ['#fe-files-upload', 'files']]) {
      $(selector).onchange = (event) => {
        const upload = [...event.target.files];
        event.target.value = '';
        receiveUpload(upload, type);
      };
    }
    const drop = $('.fe-body');
    drop.ondragover = (event) => {
      if (!event.dataTransfer.types.includes('Files')) return;
      event.preventDefault();
      drop.dataset.drop = 'true';
    };
    drop.ondragleave = (event) => { if (!drop.contains(event.relatedTarget)) delete drop.dataset.drop; };
    drop.ondrop = (event) => {
      event.preventDefault();
      delete drop.dataset.drop;
      receiveUpload([...event.dataTransfer.files], 'files');
    };
    $('#fe-strength').oninput = (event) => {
      direction = Number(event.target.value);
      $('#fe-value').value = direction + '%';
      scheduleSave();
    };
    $('#fe-goal').oninput = scheduleSave;
    $('#fe-entry').onchange = (event) => { entry = event.target.value; renderPreview(); saveState(); };
    $('#fe-review-path').onchange = (event) => { reviewPath = event.target.value; renderReview(); };
    $('#fe-finish').onchange = (event) => { finishMode = event.target.checked; saveState(); };
    $('#fe-accent').oninput = (event) => { tune.accent = event.target.value; tune.accentOn = true; $('#fe-accent-on').checked = true; scheduleSave(); };
    $('#fe-accent-on').onchange = (event) => { tune.accentOn = event.target.checked; scheduleSave(); };
    $('#fe-motion').onchange = (event) => { tune.motion = event.target.value; scheduleSave(); };
    $('#fe-type').onchange = (event) => { tune.type = event.target.value; scheduleSave(); };
    $('#fe-radius').oninput = (event) => { tune.radius = Number(event.target.value); $('#fe-radius-value').value = tune.radius + ' px'; scheduleSave(); };
    $('#fe-editor').oninput = () => updateCode(false);
    $('#fe-editor').onkeydown = (event) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
        event.preventDefault();
        updateCode(true);
      }
    };
    $('#fe-new-file').onsubmit = (event) => {
      event.preventDefault();
      const path = $('#fe-new-path').value.trim();
      if (!cleanPath(path) || !editable.test(path) || [...files.keys()].some((key) => key.toLowerCase() === path.toLowerCase())) {
        note('Choose a new supported file path, such as about.html or css/theme.css.', true);
        return;
      }
      files.set(path, textFile(path, '')); selected = path;
      if (!entry && /\.html?$/i.test(path)) { entry = path; project ||= 'Website'; }
      if (proposal) proposal = null;
      version = 'draft';
      if (pendingRun) pendingRun.invalidated = true;
      $('#fe-new-file').hidden = true;
      $('#fe-new-path').value = '';
      refresh();
      $('#fe-editor').focus();
    };
    refresh();
    restoreState();
    WebStylerModels.load().then(updateModel).catch(() => {});
  }

  function updateCode(showPreview, announce = false) {
    let file = files.get(selected);
    if (typeof file?.text !== 'string') return;
    const text = $('#fe-editor').value;
    if (text !== file.text) {
      files.set(selected, textFile(selected, text));
      if (pendingRun) pendingRun.invalidated = true;
      proposal = null;
      reviewPath = '';
      renderReview();
    }
    version = 'draft';
    if (showPreview && /\.html?$/i.test(selected)) entry = selected;
    if (showPreview && entry) { editorPanel = 'preview'; refresh(); }
    else { updateControls(); clearTimeout(timer); timer = setTimeout(saveState, 150); }
    if (announce || showPreview) {
      saveState();
      note(entry ? 'Saved ' + selected + ' to the draft.' : 'Saved ' + selected + '. Add an HTML file for a preview.');
    } else $('#fe-editor-help').textContent = 'Editing the draft. Ctrl+S applies the code and opens its preview.';
  }

  const maxBytes = 40000000;
  const maxFiles = 450;

  async function receiveUpload(upload, type) {
    if (!upload.length) return;
    if (working) { note('Wait for the current redesign before opening more files.', true); return; }
    try {
      const archive = upload.find((file) => /\.zip$/i.test(file.name));
      if (archive && upload.length !== 1) throw new Error('Choose one ZIP at a time, or select individual site files.');
      const replace = type === 'folder' || Boolean(archive);
      const { batch, name } = archive ? await openZip(archive) : await openFiles(upload, type);
      if (replace) installFolder(batch, name);
      else mergeFiles(batch);
    } catch (error) { note(error.message, true); }
  }
  async function addFile(batch, path, file) {
    if (!cleanPath(path) || !publicFile.test(path)) return;
    if ([...batch.keys()].some((key) => key.toLowerCase() === path.toLowerCase())) throw new Error('Two files have the same path: ' + path);
    const type = binaryTypes[path.split('.').at(-1).toLowerCase()];
    batch.set(path, editable.test(path) ? textFile(path, await file.text()) :
      { path, blob: new Blob([file], { type: type || 'application/octet-stream' }) });
  }
  async function openFiles(upload, type) {
    const batch = new Map();
    const directory = upload[0].webkitRelativePath.split('/')[0] || 'Website';
    let bytes = 0;
    for (const file of upload) {
      const path = type === 'folder' ? file.webkitRelativePath.split('/').slice(1).join('/') || file.name : file.name;
      if (!cleanPath(path) || !publicFile.test(path)) continue;
      bytes += file.size;
      if (batch.size >= maxFiles || bytes > maxBytes) throw new Error('Choose fewer or smaller files (up to 450 and 40 MB).');
      await addFile(batch, path, file);
    }
    return { batch, name: directory };
  }
  async function openZip(file) {
    if (file.size > maxBytes) throw new Error('Choose a ZIP under 40 MB.');
    const buffer = await file.arrayBuffer();
    const data = new DataView(buffer);
    const text = new TextDecoder('utf-8', { fatal: true });
    const bad = () => new Error('This ZIP could not be opened. Use a standard, unencrypted ZIP or upload the extracted files.');
    let tail = data.byteLength - 22;
    while (tail >= Math.max(0, data.byteLength - 65557) &&
      (data.getUint32(tail, true) !== 0x06054b50 || tail + 22 + data.getUint16(tail + 20, true) !== data.byteLength)) tail--;
    if (tail < Math.max(0, data.byteLength - 65557) || data.getUint16(tail + 4, true) || data.getUint16(tail + 6, true)) throw bad();
    const count = data.getUint16(tail + 10, true);
    let cursor = data.getUint32(tail + 16, true);
    if (count > 1600 || cursor > tail) throw bad();
    const candidates = [];
    for (let index = 0; index < count; index++) {
      if (cursor + 46 > tail || data.getUint32(cursor, true) !== 0x02014b50) throw bad();
      const nameSize = data.getUint16(cursor + 28, true);
      const end = cursor + 46 + nameSize + data.getUint16(cursor + 30, true) + data.getUint16(cursor + 32, true);
      if (end > tail) throw bad();
      let path;
      try { path = text.decode(new Uint8Array(buffer, cursor + 46, nameSize)); } catch { throw bad(); }
      if (cleanPath(path) && publicFile.test(path)) candidates.push({
        path, method: data.getUint16(cursor + 10, true), flags: data.getUint16(cursor + 8, true),
        packed: data.getUint32(cursor + 20, true), size: data.getUint32(cursor + 24, true), offset: data.getUint32(cursor + 42, true)
      });
      cursor = end;
    }
    if (candidates.length > maxFiles || candidates.reduce((sum, item) => sum + item.size, 0) > maxBytes) throw new Error('The extracted website must be under 450 files and 40 MB.');
    const first = candidates[0]?.path.split('/')[0];
    const prefix = first && candidates.every((item) => item.path.startsWith(first + '/')) ? first + '/' : '';
    const batch = new Map();
    for (const item of candidates) {
      if ((item.flags & 1) || ![0, 8].includes(item.method) || item.offset + 30 > tail || data.getUint32(item.offset, true) !== 0x04034b50) throw bad();
      const start = item.offset + 30 + data.getUint16(item.offset + 26, true) + data.getUint16(item.offset + 28, true);
      if (start + item.packed > tail) throw bad();
      const bytes = new Uint8Array(buffer, start, item.packed);
      let contents = new Blob([bytes]);
      if (item.method === 8) {
        try {
          const reader = contents.stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
          const parts = [];
          let length = 0;
          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            length += value.byteLength;
            if (length > item.size) { await reader.cancel(); throw bad(); }
            parts.push(value);
          }
          contents = new Blob(parts);
        } catch { throw bad(); }
      }
      if (contents.size !== item.size) throw bad();
      await addFile(batch, item.path.slice(prefix.length), contents);
    }
    return { batch, name: file.name.replace(/\.zip$/i, '') };
  }
  function mergeFiles(batch) {
    if (!batch.size) throw new Error('No supported website files were selected. Try an HTML file, CSS, JavaScript, an image, or a ZIP.');
    const merged = new Map(files);
    const baseline = new Map(originalFiles);
    for (const [path, file] of batch) {
      const previous = [...merged.keys()].find((key) => key.toLowerCase() === path.toLowerCase());
      const target = previous || path;
      merged.set(target, { ...file, path: target });
      if (!baseline.has(target)) baseline.set(target, { ...file, path: target });
    }
    if (merged.size > maxFiles || [...merged.values()].reduce((sum, item) =>
      sum + (item.blob?.size ?? new Blob([item.text]).size), 0) > maxBytes) throw new Error('The combined project must be under 450 files and 40 MB.');
    files = merged;
    originalFiles = baseline;
    project ||= batch.size === 1 ? batch.keys().next().value : 'Website files';
    const firstHtml = [...files.keys()].filter((path) => /\.html?$/i.test(path)).sort((a, b) => a.length - b.length)[0];
    entry ||= firstHtml ?? '';
    if (!selected) selected = entry || [...files.values()].find((file) => 'text' in file)?.path || '';
    proposal = null;
    version = 'draft';
    editorPanel = 'preview';
    refresh();
    note(entry ? 'Added ' + batch.size + (batch.size === 1 ? ' file. The website preview is ready.' : ' files. The website preview is ready.') :
      'Files added. Upload an HTML page to open the website preview.');
  }
  function installFolder(batch, name) {
    const html = [...batch.keys()].filter((path) => /\.html?$/i.test(path)).sort((a, b) => a.length - b.length);
    if (!html.length) throw new Error('This folder needs an HTML page. For an app built with a framework, open its static export.');
    files = batch;
    originalFiles = new Map([...batch].map(([key, value]) => [key, { ...value }]));
    project = name;
    [entry] = html;
    entry = html.find((path) => /^index\.html?$/i.test(path)) ?? entry;
    selected = entry;
    proposal = null; prior = null; version = 'draft'; editorPanel = 'preview';
    refresh();
    note('Folder opened. Choose a style and design details, then run the redesign.');
  }
  async function loadExample() {
    const photo = await fetch('residence.webp').then((r) => { if (!r.ok) throw new Error('Example image did not load.'); return r.blob(); });
    installFolder(new Map([
      ['index.html', textFile('index.html', '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Forma Studio</title><link rel="stylesheet" href="style.css"></head><body><header><a href="index.html">Forma Studio</a><nav aria-label="Main"><a href="#work">Work</a><a href="contact.html">Contact</a></nav></header><main><section class="hero"><div><p>ARCHITECTURE &amp; INTERIORS</p><h1>Spaces to live in.</h1><p>Homes shaped by place, light and the way people live.</p><a class="action" href="#work">Explore our work</a></div><img src="residence.webp" alt="Concrete residence among olive trees"></section><section id="work"><h2>Selected work</h2><p>Olive House uses its existing trees to shape the courtyard.</p><a class="action" href="contact.html">Discuss a project</a></section></main><footer><a href="contact.html">Contact Forma Studio</a></footer></body></html>')],
      ['contact.html', textFile('contact.html', '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Contact · Forma Studio</title><link rel="stylesheet" href="style.css"></head><body><header><a href="index.html">Forma Studio</a><nav><a href="index.html#work">Work</a></nav></header><main><section><h1>Tell us about your site.</h1><p>Start with your location and the kind of space you need.</p><details><summary>What should I include?</summary><p>Share your location, project goals and desired timeline.</p></details><p><a class="action" href="index.html">Back to homepage</a></p></section></main></body></html>')],
      ['style.css', textFile('style.css', '*{box-sizing:border-box}body{margin:0;background:#f1ebdf;color:#252720;font:16px/1.6 system-ui,sans-serif}header,section,footer{padding:clamp(24px,6vw,74px)}header{display:flex;justify-content:space-between;align-items:center;padding-block:18px;border-bottom:1px solid #bdb8ac;font-weight:700}nav{display:flex;gap:14px}a{color:inherit}h1,h2{font-family:Georgia,serif;line-height:1.04;font-weight:500;letter-spacing:-.05em;margin:.25em 0}h1{font-size:clamp(46px,8vw,91px)}h2{font-size:clamp(36px,6vw,65px)}.hero{display:grid;grid-template-columns:1fr 1fr;gap:5vw;align-items:center}.hero img{width:100%;aspect-ratio:1.25;object-fit:cover}.action{display:inline-block;background:#282c22;color:white;padding:10px 15px;text-decoration:none}.action:hover{text-decoration:underline}#work,footer{border-top:1px solid #bdb8ac}@media(max-width:580px){.hero{grid-template-columns:1fr}}')],
      ['residence.webp', { path: 'residence.webp', blob: photo }]
    ]), 'Forma Studio example');
  }

  const previewBase = 'https://webstyler-preview.invalid/';
  function localURL(raw, basePath) {
    try {
      const url = new URL(raw, previewBase + basePath);
      if (url.origin !== new URL(previewBase).origin) return null;
      return { path: decodeURIComponent(url.pathname.slice(1)), hash: url.hash };
    } catch { return null; }
  }
  const objectURL = (blob) => {
    const url = URL.createObjectURL(blob);
    viewURLs.push(url);
    return url;
  };
  function previewSignature(frame) {
    const doc = frame.contentDocument;
    const window = frame.contentWindow;
    if (!doc?.body || !window) return '';
    const props = ['display', 'backgroundColor', 'color', 'fontFamily', 'fontSize', 'fontWeight',
      'textAlign', 'gridTemplateColumns', 'borderRadius', 'borderColor', 'borderStyle', 'objectFit', 'boxShadow', 'opacity'];
    const elements = [doc.body, ...doc.body.querySelectorAll('header,nav,main,section,article,footer,h1,h2,h3,p,a,button,img')].slice(0, 100);
    return JSON.stringify(elements.flatMap((element) => {
      const bounds = element.getBoundingClientRect();
      const style = window.getComputedStyle(element);
      if (!bounds.width || !bounds.height || style.visibility === 'hidden') return [];
      const geometry = [bounds.x + window.scrollX, bounds.y + window.scrollY, bounds.width, bounds.height].map(Math.round);
      return [[element.tagName, geometry, props.map((property) => style[property]),
        element.matches('h1,h2,h3,p,a,button') ? element.textContent.trim().replace(/\s+/g, ' ').slice(0, 120) : '']];
    }));
  }
  function renderPreview(hash = '') {
    if (!entry || editorPanel !== 'preview') return;
    for (const url of viewURLs) URL.revokeObjectURL(url);
    viewURLs = [];
    const compare = version === 'compare' && Boolean(proposal?.files.length);
    const sequence = ++compareRun;
    const mainFrame = $('.fe-frame-main iframe');
    const beforeFrame = $('.fe-frame-prev iframe');
    $('.fe-frame-wrap').dataset.width = previewWidth;
    $('.fe-frame-wrap').dataset.compare = String(compare);
    $('.fe-frame-prev').hidden = !compare;
    $('#fe-frame-label').hidden = !compare;
    $('.fe-compare-note').hidden = !compare;
    $('[data-fe="retry"]').hidden = true;
    const active = version === 'original' ? originalFiles : files;
    const draft = new Map(active);
    if ((version === 'proposal' || compare) && proposal) for (const edit of proposal.files) draft.set(edit.path, textFile(edit.path, edit.content));
    if (!compare) {
      beforeFrame.onload = null;
      beforeFrame.removeAttribute('srcdoc');
      renderFrame(mainFrame, draft, hash);
      return;
    }
    const signatures = new Map();
    $('#fe-compare-message').textContent = 'Comparing the rendered pages…';
    function loaded(key, frame) {
      if (sequence !== compareRun) return;
      signatures.set(key, previewSignature(frame));
      if (signatures.size < 2) return;
      const changed = signatures.get('before') !== signatures.get('after');
      $('#fe-compare-message').textContent = changed
        ? 'The rendered layout, text or styling differs on this page.'
        : 'No visible difference detected on this page. Try another page or request a stronger redesign.';
      $('[data-fe="retry"]').hidden = changed || working;
    }
    renderFrame(beforeFrame, files, hash, () => loaded('before', beforeFrame));
    renderFrame(mainFrame, draft, hash, () => loaded('after', mainFrame));
  }
  function renderFrame(frame, draft, hash, afterLoad) {
    const file = draft.get(entry);
    frame.onload = null;
    if (typeof file?.text !== 'string') {
      frame.onload = afterLoad || null;
      frame.srcdoc = '<p>This page was added after the original import.</p>';
      return;
    }
    const doc = new DOMParser().parseFromString(file.text, 'text/html');
    const rewritten = new Map();
    function asset(raw, from) {
      if (viewURLs.includes(raw)) return raw;
      if (/^data:(?:image\/(?:png|jpe?g|gif|webp|avif|svg\+xml|x-icon)|font\/woff2?);base64,[a-z0-9+/=\r\n\t ]+$/i.test(raw)) return raw.replace(/\s/g, '');
      const reference = localURL(raw, from);
      if (!reference) return '';
      const match = draft.get(reference.path);
      if (!match) return '';
      if (!rewritten.has(reference.path)) {
        const blob = match.blob ?? (/\.svg$/i.test(match.path) ? new Blob([match.text], { type: 'image/svg+xml' }) : null);
        if (!blob) return '';
        rewritten.set(reference.path, objectURL(blob));
      }
      return rewritten.get(reference.path);
    }
    function css(source, path, seen = new Set([path])) {
      return source.replace(/@import\s+(?:url\(\s*)?["']?([^"')\s;]+)["']?\s*\)?[^;]*;/gi, (_, value) => {
        const ref = localURL(value, path);
        if (!ref || seen.has(ref.path) || seen.size > 12 || !/\.css$/i.test(ref.path)) return '';
        const target = draft.get(ref.path);
        return target ? css(target.text, ref.path, new Set([...seen, ref.path])) : '';
      }).replace(/url\(\s*(?:"([^"]*)"|'([^']*)'|([^)]*))\s*\)/gi, (_, double, single, bare) =>
        'url("' + asset((double ?? single ?? bare).trim(), path) + '")');
    }
    for (const node of doc.querySelectorAll('script,base,iframe,frame,object,embed,meta[http-equiv],link:not([rel=stylesheet])')) node.remove();
    for (const link of doc.querySelectorAll('link[rel=stylesheet]')) {
      const ref = localURL(link.getAttribute('href'), entry);
      const target = ref && draft.get(ref.path);
      if (target?.text && /\.css$/i.test(ref.path)) {
        const styleNode = doc.createElement('style');
        styleNode.dataset.resolved = '';
        styleNode.textContent = css(target.text, ref.path).replace(/<\/style/gi, '<\\/style');
        styleNode.media = link.media;
        link.replaceWith(styleNode);
      } else link.remove();
    }
    for (const styleNode of doc.querySelectorAll('style:not([data-resolved])')) {
      styleNode.textContent = css(styleNode.textContent, entry).replace(/<\/style/gi, '<\\/style');
    }
    for (const node of doc.querySelectorAll('*')) {
      for (const attribute of [...node.attributes]) if (/^on/i.test(attribute.name) || ['srcset', 'ping', 'action', 'formaction', 'target'].includes(attribute.name)) node.removeAttribute(attribute.name);
      for (const key of ['src', 'poster']) if (node.hasAttribute(key)) {
        const found = asset(node.getAttribute(key), entry);
        if (found) node.setAttribute(key, found); else node.removeAttribute(key);
      }
      if (node.hasAttribute('style')) node.setAttribute('style', css(node.getAttribute('style'), entry));
    }
    const safe = doc.createElement('meta');
    safe.httpEquiv = 'Content-Security-Policy';
    safe.content = "default-src 'none'; script-src 'none'; img-src blob: data:; style-src 'unsafe-inline'; font-src blob: data:; media-src blob: data:; connect-src 'none'; form-action 'none'; base-uri 'none'";
    doc.head.prepend(safe);
    frame.onload = () => {
      const preview = frame.contentDocument;
      if (!preview) return;
      function jump(fragment) {
        try {
          const target = preview.getElementById(decodeURIComponent(fragment.replace(/^#/, '')));
          if (target) target.scrollIntoView();
        } catch { /* An invalid fragment has no preview target. */ }
      }
      if (hash) jump(hash);
      preview.addEventListener('click', (event) => {
        const link = event.target.closest('a[href], area[href]');
        if (!link) return;
        event.preventDefault();
        const raw = link.getAttribute('href');
        const reference = localURL(raw, entry);
        if (reference && reference.path === entry && reference.hash) jump(reference.hash);
        else if (reference && draft.has(reference.path) && /\.html?$/i.test(reference.path)) {
          entry = reference.path; $('#fe-entry').value = entry; renderPreview(reference.hash); saveState();
        } else note('This link opens outside the isolated preview.');
      });
      preview.addEventListener('submit', (event) => { event.preventDefault(); note('Form submitted in preview. No message was sent.'); });
      afterLoad?.();
    };
    frame.srcdoc = '<!doctype html>' + doc.documentElement.outerHTML;
  }

  function updateControls() {
    for (const button of root.querySelectorAll('[data-fe-style]')) button.setAttribute('aria-pressed', String(button.dataset.feStyle === style));
    for (const button of root.querySelectorAll('[data-fe-panel]')) button.setAttribute('aria-pressed', String(button.dataset.fePanel === editorPanel));
    for (const button of root.querySelectorAll('[data-fe-version]')) {
      button.setAttribute('aria-pressed', String(button.dataset.feVersion === version));
      button.disabled = ['proposal', 'compare'].includes(button.dataset.feVersion) && !proposal?.files.length;
    }
    $('[data-fe="run"]').disabled = !entry || working;
    $('[data-fe="run"]').textContent = working ? 'Claude Code is redesigning…' : 'Redesign with Claude Code ↗';
    $('#fe-provider').textContent = selectedProvider === 'Claude Code' ? 'Claude Code' : 'Claude Code · ' + selectedProvider;
    $('#fe-provider-notice').textContent = selectedProvider === 'Claude Code'
      ? 'Claude Code uses your signed-in account. Imported scripts stay inactive in the preview.'
      : 'Claude Code sends the editable source to ' + displayProvider(selectedProvider) + ' only when you start a run. Imported scripts stay inactive in the preview.';
    $('[data-fe="export"]').disabled = !entry;
    $('[data-fe="restore"]').disabled = !prior || working;
    const hasSource = typeof files.get(selected)?.text === 'string';
    $('[data-fe="save-code"]').disabled = !hasSource;
    $('[data-fe="preview-code"]').disabled = !hasSource;
  }
  function refresh() {
    $('#fe-name').textContent = project || 'Website canvas';
    $('#fe-count').textContent = files.size ? files.size + ' project files' : 'No folder opened';
    $('.fe-preview').hidden = editorPanel !== 'preview';
    $('.fe-code').hidden = editorPanel !== 'code';
    $('.fe-review').hidden = editorPanel !== 'review';
    $('.fe-browser').hidden = !entry;
    $('.fe-clear').hidden = Boolean(entry);
    $('#fe-empty-title').textContent = files.size ? 'Add an HTML page to preview' : 'Open a website to begin';
    $('#fe-empty-copy').textContent = files.size ? 'Your other files are already available under Code.' : 'Drop an HTML file, site files, or a ZIP here. You can also use the example.';
    $('#fe-entry').replaceChildren(...[...files.keys()].filter((path) => /\.html?$/i.test(path)).map((path) => new Option(path, path)));
    $('#fe-entry').value = entry;
    $('.fe-files').replaceChildren(...[...files.values()].filter((file) => 'text' in file).map((file) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.dataset.feFile = file.path;
      button.textContent = file.path;
      button.setAttribute('aria-pressed', String(file.path === selected));
      return button;
    }));
    const file = files.get(selected);
    $('#fe-editor-label').textContent = file?.path || 'Select a source file';
    $('#fe-editor').disabled = typeof file?.text !== 'string';
    $('#fe-editor').value = file?.text ?? '';
    $('#fe-editor-help').textContent = file ? 'Changes go into the draft. Ctrl+S opens the updated preview.' : 'Open an HTML or CSS file, or create a new file.';
    renderReview();
    updateControls();
    renderPreview();
    saveState();
  }
  function renderReview() {
    if (proposal && !proposal.files.some((edit) => edit.path === reviewPath)) reviewPath = proposal.files[0]?.path ?? '';
    const label = displayProvider(proposal?.providerLabel || 'Claude Code');
    const proposalLabel = label === 'Claude Code' ? 'Claude Code proposal' : 'Claude Code proposal · ' + label;
    $('#fe-review-title').textContent = proposal ? proposalLabel : 'Model proposal';
    $('#fe-frame-label').textContent = proposalLabel;
    $('#fe-summary').textContent = proposal?.summary ?? 'Run a redesign to review its changes here.';
    const edited = proposal?.files.find((file) => file.path === reviewPath);
    $('#fe-review-path').replaceChildren(...(proposal?.files ?? []).map((file) => new Option(file.path, file.path)));
    $('#fe-review-path').value = reviewPath;
    $('.fe-result').hidden = !edited;
    $('.fe-result strong').textContent = proposal?.qualityPass === 'preview' ? 'First ' + label + ' draft · review in progress' : label + ' redesign ready';
    $('#fe-result-files').textContent = edited ? proposal.files.length + (proposal.files.length === 1 ? ' file changed' : ' files changed') : '';
    const changed = $('.fe-changed');
    changed.hidden = !edited;
    changed.replaceChildren(...(proposal?.files ?? []).map((file) => {
      const item = document.createElement('li');
      item.textContent = file.path;
      return item;
    }));
    const details = $('.fe-source-review');
    details.hidden = !edited;
    if (!edited) details.open = false;
    $('#fe-before').textContent = sourceForReview(files.get(reviewPath)?.text);
    $('#fe-after').textContent = sourceForReview(edited?.content);
    for (const button of root.querySelectorAll('[data-fe="apply"]')) button.hidden = !edited || proposal?.qualityPass === 'preview';
    $('[data-fe="discard"]').hidden = !proposal || proposal.qualityPass === 'preview';
  }
  async function runRedesign(stronger = false) {
    if (!entry || working) return;
    working = true;
    const runEntry = entry;
    const withReview = finishMode;
    const runId = crypto.randomUUID();
    updateControls();
    note(selectedProvider === 'Claude Code' ? 'Claude Code is starting the redesign…' : 'Claude Code is sending the website to ' + displayProvider(selectedProvider) + '…');
    try {
      const session = await fetch('/api/editor-session', { signal: AbortSignal.timeout(10000) }).then((res) => res.json());
      const { source, media } = prepareSource(runId);
      const sourceNames = new Set(source.map((file) => file.path));
      if (source.reduce((size, file) => size + file.content.length, 0) > 190000) {
        throw new Error('The editable code exceeds 190,000 characters, even after removing embedded media. Open a smaller website folder.');
      }
      const directionForRun = stronger ? Math.max(direction, 92) : direction;
      const userGoal = $('#fe-goal').value;
      const goal = stronger
        ? 'The earlier proposal did not visibly change ' + entry + '. Rebuild this page’s composition with a visibly different hero, section layout and hierarchy. Keep existing facts, destinations and functions. ' + userGoal.slice(0, 1500)
        : userGoal;
      const progressHeaders = { 'X-WebStyler-Session': session.token, 'X-WebStyler-Run': runId };
      const design = { radius: tune.radius, motion: tune.motion, type: tune.type, ...(tune.accentOn ? { accent: tune.accent } : {}) };
      const payload = JSON.stringify({ entry: runEntry, style, intensity: directionForRun, goal, finish: withReview, design,
        files: source, assets: [...media.keys(), ...[...files.keys()].filter((path) => !sourceNames.has(path))] });
      if (new Blob([payload]).size > 900000) throw new Error('The editable code is too large to submit. Open a smaller website folder.');
      const run = { id: runId, withReview, started: Date.now(), invalidated: false, providerLabel: selectedProvider };
      pendingRun = run;
      saveState();
      const response = await fetch('/api/redesign', {
        method: 'POST', headers: { 'Content-Type': 'application/json', ...progressHeaders },
        signal: AbortSignal.timeout(12000),
        body: payload
      });
      const acknowledgement = await response.json();
      if (!response.ok || acknowledgement.runId !== runId) throw new Error(acknowledgement.error || 'WebStyler did not accept the redesign.');
      run.providerLabel = acknowledgement.providerLabel || run.providerLabel;
      saveState();
      await monitorRun(run, session.token, media);
    } catch (error) {
      if (pendingRun && error.name === 'TimeoutError') {
        await monitorRun(pendingRun);
        return;
      }
      pendingRun = null;
      working = false;
      updateControls();
      saveState();
      note(error.message, true);
    }
  }
  async function monitorRun(run, sessionToken, media = prepareSource(run.id).media) {
    working = true;
    updateControls();
    let previewOpened = proposal?.qualityPass === 'preview';
    try {
      const token = sessionToken ?? (await fetch('/api/editor-session', { signal: AbortSignal.timeout(10000) }).then((res) => res.json())).token;
      let outages = 0;
      while (Date.now() - run.started < 525000) {
        let response;
        try {
          response = await fetch('/api/redesign-progress', {
            headers: { 'X-WebStyler-Session': token, 'X-WebStyler-Run': run.id, 'X-WebStyler-Have-Draft': previewOpened ? '1' : '0' },
            signal: AbortSignal.timeout(8500)
          });
        } catch {
          outages++;
          if (outages >= 3) throw new Error('Lost contact with the local WebStyler server. Reload to reconnect to this redesign.');
          await new Promise((resolve) => setTimeout(resolve, 2000));
          continue;
        }
        outages = 0;
        const status = await response.json();
        if (!response.ok || status.phase === 'failed') {
          pendingRun = null;
          throw new Error(status.error || 'The coding backend could not complete this redesign.');
        }
        if (status.phase === 'finished') {
          pendingRun = null;
          if (run.invalidated) {
            note('Your code edits were saved while the backend was running. Start a new redesign to use those edits.');
            return;
          }
          proposal = restoreEmbedded(status.result, run.id, media);
          $('.fe-source-review').open = false;
          if (editorPanel !== 'code') editorPanel = proposal.files.length ? 'preview' : 'review';
          version = proposal.files.length ? 'compare' : 'draft';
          const extra = proposal.qualityPass === 'reviewed' ? ' The polish pass is complete.' :
            proposal.qualityPass === 'skipped' ? ' The first draft is ready; the polish pass did not finish.' : '';
          const label = displayProvider(proposal.providerLabel || run.providerLabel || 'Claude Code');
          const actor = label === 'Claude Code' ? 'Claude Code' : 'Claude Code with ' + label;
          note(proposal.files.length ? actor + ' proposed changes to ' + proposal.files.length + (proposal.files.length === 1 ? ' file.' : ' files.') + extra :
            actor + ' returned no changes. Try a higher intensity or describe what should look different.', !proposal.files.length);
          refresh();
          return;
        }
        if (!run.invalidated && !previewOpened && status.intermediate?.files.length) {
          previewOpened = true;
          proposal = restoreEmbedded(status.intermediate, run.id, media);
          version = 'compare';
          if (editorPanel !== 'code') editorPanel = 'preview';
          refresh();
        }
        const seconds = Math.floor((Date.now() - run.started) / 1000);
        const label = displayProvider(status.providerLabel || run.providerLabel || 'Claude Code');
        const actor = label === 'Claude Code' ? 'Claude Code' : 'Claude Code with ' + label;
        const message = status.phase === 'review' ? 'Pass 2 of 2 · First draft ready. ' + actor + ' is refining it.' :
          (run.withReview ? 'Pass 1 of 2 · ' : '') + actor + ' is creating the design.';
        note(message + ' ' + seconds + ' s elapsed.');
        await new Promise((resolve) => setTimeout(resolve, 2000));
      }
      pendingRun = null;
      throw new Error('The redesign did not finish in time. Try a smaller folder or turn the polish pass off.');
    } catch (error) {
      if (!pendingRun && proposal?.qualityPass === 'preview') { proposal.qualityPass = 'skipped'; renderReview(); }
      note(error.message, true);
    } finally { working = false; updateControls(); saveState(); }
  }

  // The shared ZIP writer keeps exports dependency-free.
  async function exportZip() {
    const entries = [...files.values()].map((file) => 'text' in file
      ? { path: file.path, text: file.text }
      : { path: file.path, blob: file.blob });
    const blob = await WebStylerZip.write(entries);
    WebStylerZip.download(blob, (project.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'website') + '-webstyler.zip');
  }
  async function onClick(event) {
    const button = event.target.closest('button');
    if (!button) return;
    const { fe: action, feStyle, feVersion, feWidth, fePanel, feFile } = button.dataset;
    if (feStyle) { style = feStyle; updateControls(); saveState(); return; }
    if (feVersion) { version = feVersion; updateControls(); renderPreview(); saveState(); return; }
    if (feWidth) { previewWidth = feWidth; renderPreview(); saveState(); return; }
    if (fePanel) {
      if (fePanel === 'code' && entry && (!selected || editorPanel === 'preview')) selected = entry;
      if (editorPanel === 'code' && fePanel === 'preview' && typeof files.get(selected)?.text === 'string') { updateCode(true); return; }
      editorPanel = fePanel; refresh();
      if (fePanel === 'code' && !$('#fe-editor').disabled) $('#fe-editor').focus();
      return;
    }
    if (feFile) { selected = feFile; refresh(); return; }
    if (action === 'example' && !working && (!entry || confirm('Replace the currently open draft with the example?'))) {
      try { await loadExample(); } catch (error) { note(error.message, true); }
    }
    if (action === 'run') await runRedesign();
    if (action === 'model-settings') await WebStylerModels.open((settings) => {
      updateModel(settings);
      note(selectedProvider === 'Claude Code' ? 'Model connection saved. Claude Code uses your signed-in account.' : 'Model connection saved. Claude Code uses ' + selectedProvider + '.');
    });
    if (action === 'retry') await runRedesign(true);
    if (action === 'add') { $('#fe-new-file').hidden = false; $('#fe-new-path').focus(); }
    if (action === 'save-code') updateCode(false, true);
    if (action === 'preview-code') updateCode(true);
    if (action === 'discard') { proposal = null; version = 'draft'; refresh(); note('Proposal discarded.'); }
    if (action === 'apply' && proposal && proposal.qualityPass !== 'preview') {
      prior = new Map([...files].map(([key, value]) => [key, { ...value }]));
      for (const file of proposal.files) files.set(file.path, textFile(file.path, file.content));
      proposal = null; version = 'draft'; editorPanel = 'preview'; refresh(); note('Proposal applied to the open draft.');
    }
    if (action === 'restore' && prior) {
      files = prior; prior = null; proposal = null; version = 'draft'; refresh(); note('Earlier draft restored.');
    }
    if (action === 'export') {
      try { await exportZip(); note('Website ZIP exported.'); } catch { note('Could not export the website.', true); }
    }
  }
  globalThis.WebStylerFolderEditor = { mount };
})();
