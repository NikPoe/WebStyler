(() => {
  async function call(path, data) {
    const session = await fetch('/api/editor-session', { signal: AbortSignal.timeout(6000) });
    if (!session.ok) throw new Error('Could not reach the local WebStyler server.');
    const { token } = await session.json();
    const response = await fetch(path, {
      ...(data ? { method: 'POST', body: JSON.stringify(data) } : {}),
      headers: { 'X-WebStyler-Session': token, ...(data ? { 'Content-Type': 'application/json' } : {}) },
      signal: AbortSignal.timeout(150000)
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || 'The model connection request failed.');
    return result;
  }
  const load = () => call('/api/model-settings');

  async function open(changed) {
    const dialog = document.createElement('dialog');
    dialog.className = 'fe-model-dialog';
    dialog.setAttribute('aria-labelledby', 'fe-model-title');
    dialog.innerHTML = `
      <header><div><h2 id="fe-model-title">Model connection</h2><p>Choose the model Claude Code uses. Claude Code stays the coding backend.</p></div>
        <button type="button" class="button" data-close>Close</button></header>
      <form class="fe-model-form" hidden>
        <label>Provider<select name="provider" required></select></label>
        <p data-provider-note></p>
        <label data-fields="base" hidden>Base URL<input name="baseUrl" type="url" maxlength="500" autocomplete="off" spellcheck="false" placeholder="https://api.example.com/v1"></label>
        <label data-fields="model">Model<input name="model" maxlength="200" list="fe-known-models" autocomplete="off" placeholder="Type the exact model name"></label>
        <p data-model-note></p>
        <datalist id="fe-known-models"></datalist>
        <label data-fields="key" hidden>API key<input name="apiKey" type="password" maxlength="500" autocomplete="new-password" spellcheck="false"></label>
        <label class="fe-model-check" data-fields="clear" hidden><input name="clearKey" type="checkbox"> Forget the saved key</label>
        <div class="fe-buttons"><button type="submit" class="button primary">Save connection</button><button type="submit" value="test" class="button">Save and test</button></div>
      </form>
      <p class="fe-model-status" role="status">Loading model settings…</p>
    `;
    document.body.append(dialog);
    dialog.addEventListener('close', () => dialog.remove(), { once: true });
    dialog.querySelector('[data-close]').onclick = () => dialog.close();
    dialog.showModal();
    const status = dialog.querySelector('.fe-model-status');
    const form = dialog.querySelector('form');
    const { provider, model, baseUrl, apiKey, clearKey } = form.elements;
    const knownModels = dialog.querySelector('datalist');
    let settings;
    function showProvider() {
      const active = settings.providers.find((item) => item.id === provider.value);
      if (!active) return;
      model.value = active.model;
      baseUrl.value = active.baseUrl || '';
      apiKey.value = '';
      clearKey.checked = false;
      apiKey.placeholder = active.keySet ? 'Key configured · leave blank to keep it' : 'Paste your API key';
      knownModels.replaceChildren(...(active.models ?? []).map((id) => new Option(id, id)));
      dialog.querySelector('[data-model-note]').textContent = active.id === 'claude-code'
        ? 'sonnet, opus and haiku follow the newest Claude version. A full Claude model name also works.'
        : active.id === 'openrouter'
          ? 'Use an OpenRouter model ID, for example anthropic/claude-sonnet-4.5. Save and test lists the IDs your key can use.'
          : active.id === 'nvidia'
            ? 'Create the key at build.nvidia.com with the Public API Endpoints scope. Save and test checks the key and lists the models.'
            : active.local
            ? 'Use a model that is installed or loaded locally. Save and test lists the models this endpoint reports.'
            : 'Type the exact model ID. Save and test checks the key and lists the models this endpoint reports.';
      for (const [field, visible] of Object.entries({
        base: active.requiresBaseUrl, model: true, key: active.showKey, clear: active.keySet
      })) {
        const label = dialog.querySelector('[data-fields="' + field + '"]');
        label.hidden = !visible;
        label.querySelector('input').disabled = !visible;
      }
      dialog.querySelector('[data-provider-note]').textContent = active.mode === 'login'
        ? 'Claude Code is the coding backend. It uses the signed-in Claude Code CLI and the model below.'
        : active.local
          ? 'Claude Code is the coding backend. It sends the source only to this local endpoint when you start a run.'
          : 'Claude Code is the coding backend. It sends the source to ' + active.label +
            (active.mode === 'openai' ? ' through a local adapter on this computer' : '') +
            ' only when you start a run. The key stays on this computer and is sent only to this endpoint.';
    }
    try {
      settings = await load();
      const groups = new Map();
      for (const item of settings.providers) {
        if (!groups.has(item.group)) groups.set(item.group, []);
        groups.get(item.group).push(item);
      }
      provider.replaceChildren(...[...groups].map(([label, items]) => {
        const group = document.createElement('optgroup');
        group.label = label;
        group.append(...items.map((item) => new Option(item.label, item.id)));
        return group;
      }));
      provider.value = settings.provider;
      showProvider();
      status.textContent = '';
      form.hidden = false;
    } catch (error) {
      status.textContent = error.message;
      return;
    }
    provider.onchange = showProvider;
    form.onsubmit = async (event) => {
      event.preventDefault();
      const test = event.submitter?.value === 'test';
      if (!test && !model.value.trim()) {
        status.textContent = 'Enter a model name. Use Save and test to list the models this endpoint reports.';
        return;
      }
      const buttons = [...form.querySelectorAll('button')];
      for (const button of buttons) button.disabled = true;
      provider.disabled = true;
      status.textContent = test ? 'Saving and testing…' : 'Saving…';
      try {
        settings = await call('/api/model-settings', {
          provider: provider.value, model: model.value, baseUrl: baseUrl.value,
          apiKey: apiKey.value, clearKey: clearKey.checked
        });
        showProvider();
        changed(settings);
        if (test) {
          const result = await call('/api/model-test', {});
          const active = settings.providers.find((item) => item.id === provider.value);
          const choices = [...new Set([...result.models, ...(active?.models ?? [])])];
          knownModels.replaceChildren(...choices.map((id) => new Option(id, id)));
          status.textContent = result.label + ' is reachable. ' +
            (result.models.length ? result.models.length + ' models found. ' : '') +
            (result.note || 'Choose or type a model above, then save.');
        } else {
          status.textContent = 'Connection saved.';
          dialog.close();
        }
      } catch (error) { status.textContent = error.message; }
      finally { provider.disabled = false; for (const button of buttons) button.disabled = false; }
    };
  }
  globalThis.WebStylerModels = { open, load };
})();
