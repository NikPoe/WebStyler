(() => {
  async function call(path, data) {
    const session = await fetch('/api/editor-session', { signal: AbortSignal.timeout(6000) });
    if (!session.ok) throw new Error('Could not reach the local WebStyler server.');
    const { token } = await session.json();
    const response = await fetch(path, {
      ...(data ? { method: 'POST', body: JSON.stringify(data) } : {}),
      headers: { 'X-WebStyler-Session': token, ...(data ? { 'Content-Type': 'application/json' } : {}) },
      signal: AbortSignal.timeout(15000)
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
      <header><div><h2 id="fe-model-title">Model connection</h2><p>Choose the model that will receive your website source.</p></div>
        <button type="button" class="button" data-close>Close</button></header>
      <form class="fe-model-form" hidden>
        <label>Provider<select name="provider" required></select></label>
        <p data-provider-note></p>
        <label data-fields="ollama" hidden>Ollama address<input name="ollamaUrl" type="url" autocomplete="off"></label>
        <label data-fields="model" hidden>Model<input name="model" maxlength="200" list="fe-known-models" autocomplete="off" placeholder="Select or type a model"></label>
        <p data-model-note hidden></p>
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
    const { provider, model, ollamaUrl, apiKey, clearKey } = form.elements;
    const knownModels = dialog.querySelector('datalist');
    let settings;
    function showProvider() {
      const active = settings.providers.find((item) => item.id === provider.value);
      model.value = active.model;
      ollamaUrl.value = settings.ollamaUrl;
      apiKey.value = '';
      clearKey.checked = false;
      apiKey.placeholder = active.keySet ? 'Key configured · leave blank to keep it' : 'Paste your API key';
      knownModels.replaceChildren(...(active.models ?? []).map((id) => new Option(id, id)));
      const modelNote = dialog.querySelector('[data-model-note]');
      modelNote.hidden = false;
      model.placeholder = active.id === 'codex' ? 'Codex config default' : 'Select or type a model';
      modelNote.textContent = active.id === 'claude-code'
        ? 'Claude Code runs the selected model. sonnet, opus and haiku follow the latest version. A full model name also works.'
        : active.id === 'codex'
          ? 'Choose a Codex model such as gpt-6.2-sol or gpt-6.2-astra. Leave the field empty to use the model in your Codex config.'
          : active.id === 'ollama'
            ? 'Choose a model installed on this machine. Save and test lists the models Ollama reports.'
            : 'Choose a model from the list or type a name. Save and test lists the models your key can use.';
      for (const [field, visible] of Object.entries({
        ollama: active.id === 'ollama', model: true, key: active.requiresKey, clear: active.keySet
      })) {
        const label = dialog.querySelector('[data-fields="' + field + '"]');
        label.hidden = !visible;
        label.querySelector('input').disabled = !visible;
      }
      dialog.querySelector('[data-provider-note]').textContent = active.id === 'claude-code' ? 'Uses the signed-in Claude Code CLI on this computer as the coding backend.' :
        active.id === 'codex' ? 'Uses the signed-in Codex CLI on this computer as the coding backend. Choose the model below.' :
        active.id === 'ollama' ? 'Uses an installed Ollama model. The default endpoint is local.' :
          'Sends the editable source to ' + active.label + ' when you run a redesign. Keys entered here stay in server memory and are cleared on restart.';
    }
    try {
      settings = await load();
      provider.replaceChildren(...settings.providers.map((item) => new Option(item.label, item.id)));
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
      const buttons = [...form.querySelectorAll('button')];
      for (const button of buttons) button.disabled = true;
      provider.disabled = true;
      status.textContent = test ? 'Saving and testing…' : 'Saving…';
      try {
        settings = await call('/api/model-settings', {
          provider: provider.value, model: model.value, ollamaUrl: ollamaUrl.value,
          apiKey: apiKey.value, clearKey: clearKey.checked
        });
        showProvider();
        changed(settings);
        if (test) {
          const result = await call('/api/model-test', {});
          const choices = [...new Set([...result.models, ...(settings.providers.find((item) => item.id === provider.value)?.models ?? [])])];
          knownModels.replaceChildren(...choices.map((id) => new Option(id, id)));
          status.textContent = result.label + ' is reachable. ' +
            (result.models.length ? result.models.length + ' models found. Choose or type one above, then save.' :
              result.label === 'Ollama' ? 'No installed models were returned.' : '');
        } else {
          status.textContent = 'Connection saved.';
          dialog.close();
        }
      } catch (error) { apiKey.value = ''; status.textContent = error.message; }
      finally { provider.disabled = false; for (const button of buttons) button.disabled = false; }
    };
  }
  globalThis.WebStylerModels = { open, load };
})();
