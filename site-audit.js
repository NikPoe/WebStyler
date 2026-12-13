// Static audit for an opened website folder. It reads text only, never runs
// page code. The scanner and the bug fixer share these results.
(() => {
  const categories = [
    { id: 'accessibility', label: 'Accessibility', note: 'Alt text, labels, language and focus.' },
    { id: 'bugs', label: 'Bugs', note: 'Broken markup, duplicate IDs, dead references.' },
    { id: 'seo', label: 'SEO', note: 'Title, description, headings and indexing basics.' },
    { id: 'content', label: 'Content', note: 'Placeholder text, empty links and vague labels.' },
    { id: 'performance', label: 'Speed', note: 'Blocking scripts, page weight and layout jumps.' },
    { id: 'links', label: 'Links & assets', note: 'Internal links and files that do not exist.' },
    { id: 'design', label: 'Design consistency', note: 'Inline styles, deprecated tags and CSS noise.' }
  ];
  const htmlFile = /\.html?$/i;
  const cssFile = /\.css$/i;
  const jsFile = /\.(?:js|mjs|jsx|ts|tsx)$/i;
  const textFile = /\.(?:html?|css|js|mjs|jsx|tsx|ts|svg|txt|md|json|xml)$/i;
  const weights = { high: 14, medium: 7, low: 3 };
  const maxDeduction = 62;

  const lineAt = (text, index) => text.slice(0, Math.max(0, index)).split('\n').length;
  const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
  const attr = (raw, name) => {
    const match = raw.match(new RegExp('(?:^|\\s)' + name + '\\s*=\\s*(?:"([^"]*)"|\'([^\']*)\'|([^\\s"\'>]+))', 'i'));
    return match ? (match[1] ?? match[2] ?? match[3] ?? '') : null;
  };
  const hasAttr = (raw, name) => new RegExp('(?:^|\\s)' + name + '(?:\\s*=|\\s|$)', 'i').test(raw);
  const textOf = (html) => html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();

  function resolveReference(raw, from, known) {
    const value = String(raw ?? '').trim();
    if (!value || /^(?:[a-z]+:|\/\/|#|javascript:)/i.test(value) || value.startsWith('data:')) return null;
    const clean = value.split('#')[0].split('?')[0].replace(/^\.\//, '');
    if (!clean) return null;
    const base = from.includes('/') ? from.slice(0, from.lastIndexOf('/') + 1) : '';
    const parts = (clean.startsWith('/') ? clean.slice(1) : base + clean).split('/');
    const stack = [];
    for (const part of parts) {
      if (!part || part === '.') continue;
      if (part === '..') stack.pop();
      else stack.push(part);
    }
    const path = stack.join('/');
    // A bare slash names the folder index. A path without an extension is a
    // server route that a static folder cannot check.
    if (!path) return { path: 'index.html', exists: known.has('index.html') };
    if (!(stack.at(-1) ?? '').includes('.')) return null;
    return { path, exists: known.has(path.toLowerCase()) };
  }

  function audit(input) {
    const files = (input.files ?? []).filter((file) => typeof file.text === 'string' && textFile.test(file.path));
    const known = new Set((input.assets ?? []).map((path) => String(path).toLowerCase()));
    for (const file of files) known.add(file.path.toLowerCase());
    const findings = [];
    let counter = 0;
    const add = (category, severity, title, file, line, evidence, fix) => {
      findings.push({ id: 'f' + (++counter), category, severity, title, file, line: line ?? 1, evidence, fix });
    };

    const htmlFiles = files.filter((file) => htmlFile.test(file.path));
    const cssFiles = files.filter((file) => cssFile.test(file.path));
    const jsFiles = files.filter((file) => jsFile.test(file.path));
    let brokenReferences = 0;
    let blockingScripts = 0;
    let imagesMissingSize = 0;
    let images = 0;
    let linkCount = 0;
    const titles = new Map();
    let placeholderLinks = 0;

    for (const file of htmlFiles) {
      const html = file.text;
      if (!/^\s*<!doctype\s+html/i.test(html)) {
        add('bugs', 'low', 'The page has no HTML doctype', file.path, 1, 'The file does not start with <!doctype html>.', 'Add <!doctype html> as the first line.');
      }
      const documents = [...html.matchAll(/<([a-z][a-z0-9-]*)\b([^>]*)>/gi)].map((match) => ({
        name: match[1].toLowerCase(), raw: match[2], index: match.index
      }));
      const line = (entry) => lineAt(html, entry.index);
      const title = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
      const description = html.match(/<meta[^>]+name\s*=\s*["']description["'][^>]*>/i);
      const language = html.match(/<html\b([^>]*)>/i);
      const h1 = documents.filter((entry) => entry.name === 'h1');
      const headings = documents.filter((entry) => /^h[1-6]$/.test(entry.name));
      const viewport = documents.find((entry) => entry.name === 'meta' && /name\s*=\s*["']viewport["']/i.test(entry.raw));
      const ids = new Map();

      if (language && !attr(language[1], 'lang')) {
        add('accessibility', 'high', 'The page does not declare a language', file.path, lineAt(html, language.index), '<html> has no lang attribute.', 'Add lang="en" or the language of the page to the <html> tag.');
      }
      if (!title || !textOf(title[1])) {
        add('seo', 'high', 'The page has no title', file.path, 1, 'The <title> element is missing or empty.', 'Write a short title that names the page and the business.');
      } else {
        const value = textOf(title[1]);
        if (value.length < 15 || value.length > 65) {
          add('seo', 'low', 'The title length is outside the usual range', file.path, lineAt(html, title.index), 'The title has ' + value.length + ' characters.', 'Keep the title between 15 and 65 characters.');
        }
        const key = value.toLowerCase();
        if (titles.has(key)) add('seo', 'medium', 'Two pages share a title', file.path, lineAt(html, title.index), 'This title is also used by ' + titles.get(key) + '.', 'Give each page its own title.');
        else titles.set(key, file.path);
      }
      if (!description) {
        add('seo', 'medium', 'The page has no meta description', file.path, 1, 'No meta description was found.', 'Add a one-sentence summary for search results.');
      } else {
        const content = attr(description[0], 'content') ?? '';
        if (content.length > 170) add('seo', 'low', 'The meta description is long', file.path, lineAt(html, description.index), 'The description has ' + content.length + ' characters.', 'Keep it under 170 characters.');
      }
      if (!viewport) {
        add('accessibility', 'high', 'The page is not scaled for phones', file.path, 1, 'No viewport meta tag was found.', 'Add <meta name="viewport" content="width=device-width, initial-scale=1">.');
      }
      if (!h1.length) add('seo', 'medium', 'The page has no main heading', file.path, 1, 'No <h1> element was found.', 'Add one <h1> that states what the page offers.');
      if (h1.length > 1) add('seo', 'low', 'The page has more than one main heading', file.path, line(h1[1]), h1.length + ' <h1> elements were found.', 'Keep one <h1> and move the rest to <h2>.');
      for (let index = 1; index < headings.length; index++) {
        const previous = Number(headings[index - 1].name[1]);
        const current = Number(headings[index].name[1]);
        if (current - previous > 1) {
          add('accessibility', 'low', 'Heading levels skip', file.path, line(headings[index]), 'An <h' + previous + '> is followed by an <h' + current + '>.', 'Use the next heading level in order.');
          break;
        }
      }
      if (!documents.some((entry) => entry.name === 'main')) {
        add('accessibility', 'low', 'The page has no main landmark', file.path, 1, 'No <main> element was found.', 'Wrap the page content in <main>.');
      }

      for (const entry of documents) {
        if (entry.name === 'img') {
          images++;
          const src = attr(entry.raw, 'src');
          if (!hasAttr(entry.raw, 'alt')) {
            add('accessibility', 'high', 'An image has no alt text', file.path, line(entry), 'Image source: ' + (src || '(empty)') + '.', 'Add alt text that describes the image, or alt="" when it is decorative.');
          }
          if (!src) add('bugs', 'high', 'An image has no source', file.path, line(entry), '<img> has no src attribute.', 'Set a real image path or remove the element.');
          if (!hasAttr(entry.raw, 'width') || !hasAttr(entry.raw, 'height')) imagesMissingSize++;
          const reference = resolveReference(src, file.path, known);
          if (reference && !reference.exists) {
            brokenReferences++;
            add('links', 'high', 'Image file is missing: ' + String(src).slice(0, 80), file.path, line(entry), 'src="' + src + '" does not exist in the folder.', 'Add the file or correct the path.');
          }
        }
        if (entry.name === 'a') {
          linkCount++;
          const href = attr(entry.raw, 'href');
          const inner = html.slice(entry.index, html.indexOf('</a>', entry.index) + 4);
          if ((href === null || href === '' || href === '#') && !hasAttr(entry.raw, 'aria-label')) {
            placeholderLinks++;
            add('content', 'medium', 'A link goes nowhere', file.path, line(entry), 'The link text is "' + (textOf(inner) || 'empty').slice(0, 60) + '".', 'Point the link to a real page or use a button.');
          }
          if (attr(entry.raw, 'target') === '_blank' && !/noopener|noreferrer/i.test(attr(entry.raw, 'rel') ?? '')) {
            add('bugs', 'low', 'A new tab link has no rel=noopener', file.path, line(entry), 'target="_blank" appears without rel="noopener".', 'Add rel="noopener" to the link.');
          }
          const reference = resolveReference(href, file.path, known);
          if (reference && !reference.exists) {
            brokenReferences++;
            add('links', 'high', 'Linked page is missing: ' + String(href).slice(0, 80), file.path, line(entry), 'href="' + href + '" points to a missing page or asset.', 'Create the target file or correct the link.');
          }
        }
        if (entry.name === 'iframe' && !hasAttr(entry.raw, 'title')) {
          add('accessibility', 'medium', 'An iframe has no title', file.path, line(entry), 'An embedded frame has no title attribute.', 'Add a title that names the embedded content.');
        }
        if (entry.name === 'script' && attr(entry.raw, 'src')) {
          const headEnd = html.search(/<\/head>/i);
          const inHead = headEnd < 0 ? false : entry.index < headEnd;
          if (inHead && !hasAttr(entry.raw, 'defer') && !hasAttr(entry.raw, 'async') && !hasAttr(entry.raw, 'type')) {
            blockingScripts++;
            add('performance', 'low', 'A blocking script is in the head', file.path, line(entry), 'The script loads before the page is parsed.', 'Add defer, move the script to the end of the body, or use type="module".');
          }
          const reference = resolveReference(attr(entry.raw, 'src'), file.path, known);
          if (reference && !reference.exists) {
            brokenReferences++;
            add('links', 'high', 'Script file is missing: ' + String(attr(entry.raw, 'src')).slice(0, 80), file.path, line(entry), 'src="' + attr(entry.raw, 'src') + '" does not exist.', 'Add the file or remove the script tag.');
          }
        }
        if (entry.name === 'link' && /stylesheet/i.test(attr(entry.raw, 'rel') ?? '')) {
          const reference = resolveReference(attr(entry.raw, 'href'), file.path, known);
          if (reference && !reference.exists) {
            brokenReferences++;
            add('links', 'high', 'Stylesheet is missing: ' + String(attr(entry.raw, 'href')).slice(0, 80), file.path, line(entry), 'href="' + attr(entry.raw, 'href') + '" does not exist.', 'Add the file or correct the path.');
          }
        }
        if (['input', 'select', 'textarea'].includes(entry.name) && !['hidden', 'submit', 'button', 'image'].includes(attr(entry.raw, 'type') ?? '')) {
          const id = attr(entry.raw, 'id');
          const before = html.slice(0, entry.index).toLowerCase();
          const insideLabel = before.lastIndexOf('<label') > before.lastIndexOf('</label>');
          const labelled = insideLabel || (id && new RegExp('<label[^>]*for\\s*=\\s*["\']' + id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '["\']', 'i').test(html)) ||
            hasAttr(entry.raw, 'aria-label') || hasAttr(entry.raw, 'aria-labelledby');
          if (!labelled) add('accessibility', 'high', 'A form field has no label', file.path, line(entry), '<' + entry.name + '> has no label or aria-label.', 'Add a <label for="…"> that names the field.');
        }
        if (entry.name === 'button' && !hasAttr(entry.raw, 'type')) {
          add('bugs', 'low', 'A button has no type', file.path, line(entry), '<button> has no type attribute.', 'Add type="button" or type="submit".');
        }
        const idValue = attr(entry.raw, 'id');
        if (idValue) {
          if (ids.has(idValue)) add('bugs', 'medium', 'A page has duplicate IDs', file.path, line(entry), 'id="' + idValue + '" appears more than once.', 'Give each element a unique id.');
          ids.set(idValue, true);
        }
        if (/^on[a-z]+$/i.test(entry.raw.trim().split('=')[0] ?? '')) continue;
      }
      for (const match of html.matchAll(/\s(on[a-z]+)\s*=/gi)) {
        add('bugs', 'low', 'Inline event handler found', file.path, lineAt(html, match.index), 'The element uses ' + match[1] + ' in the markup.', 'Move the behavior into a script file.');
      }
      for (const [tag, label] of [['center', 'center'], ['font', 'font'], ['marquee', 'marquee'], ['blink', 'blink']]) {
        const found = documents.find((entry) => entry.name === tag);
        if (found) add('design', 'low', 'A deprecated tag is in use', file.path, line(found), '<' + label + '> is obsolete in HTML5.', 'Replace it with CSS layout and typography.');
      }
      const inlineStyles = [...html.matchAll(/\sstyle\s*=\s*["'][^"']+["']/gi)];
      if (inlineStyles.length > 6) {
        add('design', 'low', 'Many inline styles on one page', file.path, lineAt(html, inlineStyles[6].index), inlineStyles.length + ' style attributes were found.', 'Move presentational rules into the stylesheet.');
      }
      if (!/<meta[^>]+name\s*=\s*["']theme-color["']/i.test(html)) {
        add('design', 'low', 'No theme color is declared', file.path, 1, 'No theme-color meta tag was found.', 'Add a theme color that matches the brand.');
      }
    }

    for (const file of cssFiles) {
      const css = file.text;
      const important = [...css.matchAll(/!important/gi)];
      if (important.length > 5) add('design', 'low', '!important is used often', file.path, lineAt(css, important[5].index), important.length + ' uses of !important were found.', 'Remove overrides that fight the cascade.');
      if (css.length > 120000) add('performance', 'medium', 'A stylesheet is very large', file.path, 1, 'The file has ' + Math.round(css.length / 1024) + ' KB.', 'Split or purge the unused rules.');
      for (const match of css.matchAll(/url\(\s*(?:"([^"]*)"|'([^']*)'|([^)]*))\s*\)/gi)) {
        const raw = match[1] ?? match[2] ?? match[3] ?? '';
        const reference = resolveReference(raw, file.path, known);
        if (reference && !reference.exists) {
          brokenReferences++;
          add('links', 'medium', 'A CSS asset is missing', file.path, lineAt(css, match.index), 'url(' + raw + ') does not exist in the folder.', 'Add the asset or correct the path.');
        }
      }
      if (/\boutline\s*:\s*(?:none|0)\b/i.test(css)) {
        add('accessibility', 'medium', 'The focus outline is removed', file.path, lineAt(css, css.search(/\boutline\s*:\s*(?:none|0)\b/i)), 'A rule sets outline: none.', 'Draw a visible :focus-visible style instead of removing focus.');
      }
      const families = new Set([...css.matchAll(/font-family\s*:\s*([^;}]+)/gi)].map((match) => match[1].trim().toLowerCase()));
      if (families.size > 4) add('design', 'low', 'Many font families are declared', file.path, 1, families.size + ' different font stacks were found.', 'Limit the site to two or three families.');
    }

    for (const file of jsFiles) {
      const js = file.text;
      for (const match of js.matchAll(/\bconsole\.(?:log|debug)\(/g)) {
        add('content', 'low', 'Debug logging is left in the code', file.path, lineAt(js, match.index), 'A console call was found.', 'Remove the log or guard it behind a debug flag.');
        break;
      }
      const evalMatch = js.match(/\beval\s*\(|new\s+Function\s*\(/);
      if (evalMatch) add('bugs', 'high', 'Dynamic code execution is used', file.path, lineAt(js, js.indexOf(evalMatch[0])), 'eval or new Function runs a string as code.', 'Replace it with a direct function call or JSON.parse.');
      if (/\.innerHTML\s*=/.test(js)) add('bugs', 'medium', 'HTML is written through innerHTML', file.path, lineAt(js, js.indexOf('.innerHTML')), 'A value is assigned to innerHTML.', 'Use textContent for text, or build nodes safely.');
    }

    const lorem = files.find((file) => /lorem ipsum|dolor sit amet|your text here|placeholder text|TODO:/i.test(file.text) && htmlFile.test(file.path));
    if (lorem) add('content', 'medium', 'Placeholder copy is still on the page', lorem.path, lineAt(lorem.text, lorem.text.search(/lorem ipsum|dolor sit amet|your text here|placeholder text|TODO:/i)), 'The page contains filler text.', 'Replace it with real, specific copy.');

    const blocked = blockingScripts > 0 ? Math.min(24, blockingScripts * 6) : 0;
    const weight = files.reduce((sum, file) => sum + file.text.length, 0);
    const heavy = weight > 400000 ? 16 : weight > 200000 ? 8 : 0;
    const sizePenalty = Math.min(16, imagesMissingSize * 4);
    const performanceBase = 100 - blocked - heavy - sizePenalty;

    const ratings = categories.map((category) => {
      let score;
      if (category.id === 'performance') {
        const own = findings.filter((item) => item.category === 'performance');
        score = Math.min(performanceBase, 100 - Math.min(maxDeduction, own.reduce((sum, item) => sum + (weights[item.severity] ?? 3), 0)));
      } else {
        const list = findings.filter((item) => item.category === category.id);
        const raw = list.reduce((sum, item) => sum + (weights[item.severity] ?? 3), 0);
        score = 100 - Math.min(maxDeduction, raw);
      }
      score = clamp(Math.round(score), 5, 100);
      const grade = score >= 90 ? 'A' : score >= 80 ? 'B' : score >= 70 ? 'C' : score >= 60 ? 'D' : score >= 45 ? 'E' : 'F';
      return { ...category, score, grade, count: findings.filter((item) => item.category === category.id).length };
    });
    let overall = Math.round(ratings.reduce((sum, item) => sum + item.score, 0) / ratings.length);
    // A site with a broken reference or a missing alt text must not read as an A.
    const highs = findings.filter((item) => item.severity === 'high').length;
    if (highs) overall = Math.min(overall, highs >= 6 ? 69 : highs >= 3 ? 79 : 88);
    const stats = { pages: htmlFiles.length, textFiles: files.length, bytes: weight, images, links: linkCount,
      blockingScripts, imagesMissingSize, brokenReferences, placeholderLinks };
    const order = { high: 0, medium: 1, low: 2 };
    findings.sort((a, b) => (order[a.severity] - order[b.severity]) || a.title.localeCompare(b.title));
    return { overall, grade: overall >= 90 ? 'A' : overall >= 80 ? 'B' : overall >= 70 ? 'C' : overall >= 60 ? 'D' : overall >= 45 ? 'E' : 'F',
      ratings, findings, stats };
  }

  globalThis.WebStylerAudit = { audit };
})();
