// Shared by the browser export and the MCP adapter.
globalThis.WEBSTYLER_TASTE = (() => {
  const revision = '952435f63acece7d2fcb4b4d3c1786c1c43603e0';
  const source = 'https://github.com/Leonxlnx/taste-skill';
  const policy = Object.freeze({
    source,
    revision,
    skill: 'design-taste-frontend',
    references: ['SKILL.md', 'references/system.md', 'references/layout-v4.md', 'references/copy.md', 'references/copy-voice.md', 'references/motion.md', 'references/perf.md', 'references/gate.md'],
    checks: [
      { id: 'scope', evidence: 'List changed files and sections and map each change to the requested outcome.' },
      { id: 'preservation', evidence: 'Compare protected content, brand assets and opted-in preview tokens with the baseline.' },
      { id: 'layout', widths: [320, 390, 768, 1024, 1440], evidence: 'Check horizontal overflow, text clipping, layout and control visibility in the actual preview.' },
      { id: 'typography', evidence: 'Check loaded font, fallback, hierarchy and long text. Review line breaks and readability.' },
      { id: 'accessibility', evidence: 'Check contrast, keyboard focus, reduced motion and semantic controls.' },
      { id: 'review', evidence: 'Return a diff, before and after previews, and check results. List any check that could not run.' }
    ]
  });
  const lockNames = ['content', 'brand', 'typography', 'colors'];
  const tokenGroups = {
    typography: ['--sample-font', '--sample-body-font', '--sample-size', '--sample-weight', '--sample-leading'],
    colors: ['--paper', '--sample-ink', '--sample-accent'],
    composition: ['--sample-gap', '--sample-inset', '--sample-radius']
  };
  const tokenNames = Object.values(tokenGroups).flat();
  const projectKinds = ['auto', 'software', 'gaming', 'tech', 'product', 'service', 'place'];

  function makeBrief(input) {
    const goal = typeof input.goal === 'string' ? input.goal.trim() : '';
    if (!goal || goal.length > 2000) throw new Error('Describe the requested change in 1–2000 characters.');
    if (!['homepage', 'component', 'site'].includes(input.scope)) throw new Error('Choose a supported scope.');
    const component = typeof input.component === 'string' ? input.component.trim() : '';
    if (input.scope === 'component' && (!component || component.length > 120)) throw new Error('Name the component in 1–120 characters.');
    if (!Array.isArray(input.locks) || input.locks.some((key) => !lockNames.includes(key))) throw new Error('Unknown preservation option.');
    if (!projectKinds.includes(input.projectKind)) throw new Error('Choose a supported website type.');
    if (!input.previewTokens || tokenNames.some((token) => typeof input.previewTokens[token] !== 'string' || input.previewTokens[token].length > 160)) {
      throw new Error('The brief needs a complete preview token snapshot.');
    }
    const previewTokens = Object.fromEntries(tokenNames.map((name) => [name, input.previewTokens[name]]));
    const locks = [...new Set(input.locks)];
    return {
      schemaVersion: 1,
      goal,
      scope: input.scope,
      ...(input.scope === 'component' ? { component } : {}),
      projectKind: input.projectKind,
      locks,
      lockedTokens: Object.fromEntries(locks.flatMap((lock) => tokenGroups[lock] ?? [])
        .map((name) => [name, previewTokens[name]])),
      previewTokens,
      taste: { source, revision, skill: policy.skill, checks: policy.checks.map((check) => check.id) },
      workflow: { mode: 'proposal-only', requiresReview: true, publish: false }
    };
  }
  return Object.freeze({ makeBrief, policy });
})();
