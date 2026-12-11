# WebStyler

Open `index.html` in a browser to use the Style Lab. Changes apply to the demo preview. The typography controls set independent heading and body families, heading scale and body line height. CSS export includes the preview tokens and an external font import when DM Sans or Space Grotesk is selected.

Fill out **AI design brief** to export the user’s goal, scope, project type, preservation choices and token snapshot. Explicit locks for colors or typography can be compared through MCP. Content and brand locks require comparing the actual project and its proposed diff.

## MCP connection

Install Node.js and run `npm ci` in this repository. Add this stdio server in an MCP client using `node` as the command and the absolute path to `mcp-server.mjs` as its argument. Use the connected client to supply an authorized project and the exported JSON as the `briefJson` input of `prepare_redesign`.

- `prepare_redesign` rebuilds the constraints, ignores workflow policy from the uploaded JSON and returns the Taste resources and required review evidence.
- `check_locked_tokens` compares the proposed token map with the protected preview tokens. Missing protected tokens are reported as differences. It does not evaluate rendered typography or color contrast.
- The pinned upstream skill and selected reference documents are exposed at `webstyler://taste/…`, with their MIT license in `vendor/taste-skill`.

The adapter supplies context and checks. The host chooses the model and supplies project access, editing tools and the approval workflow. WebStyler’s browser frontend does not send the brief to a model or edit remote files.

### Upstream Taste Skill

Source: [Leonxlnx/taste-skill](https://github.com/Leonxlnx/taste-skill), pinned to `952435f63acece7d2fcb4b4d3c1786c1c43603e0`. The vendored documents are available offline. Use the full upstream checkout at that revision for the browser checker and finish gate described in `SKILL.md`. Record results from those scripts when run against a proposed site.
