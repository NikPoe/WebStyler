# WebStyler

## Run locally

Install Node.js, then run `npm start` in this repository. Open [WebStyler on localhost](http://localhost:8080). The server binds to the local machine and requires no npm dependencies.

The Style Lab compares the original and the redesign. Choose presets, mix styles, set independent heading and body fonts, adjust spacing, and export your design tokens as CSS. When a web font is selected, the CSS includes its Google Fonts import.

The **Design brief** exports a JSON snapshot of the user's goals, scope, protected values, and preview tokens. Projects and scan examples are local frontend features. Model selection and integration belong to the separate model project.

## Website Editor with Codex

Open `/#editor` and choose **Open website folder** or **Load working example**. Open a static website folder with at least one HTML page. For a framework site, open its static export. Choose a style, set redesign intensity, and give Codex any requirements to preserve.

The local server uses the signed-in Codex CLI. Run `codex login` if needed. If Node cannot find the executable, set `WEBSTYLER_CODEX` to its absolute path before running `npm start`.

Clicking **Redesign with Codex** sends supported source files and asset names to the signed-in model. The adapter runs Codex with a structured output schema, the pinned Taste guidance, and no shell tools. It returns replacements for imported source files as a proposal. Review the files or the proposal preview, apply or discard it, and export the open draft as a ZIP. Imported scripts and external requests are disabled in the preview; export preserves the original scripts. The folder on disk stays intact.

## Redesign Studio

Open `/#redesign` to edit the Forma Studio starter. Add, reorder, hide, or remove sections, edit the navigation and page copy, change section layouts, and replace section images. The Design tab controls palette overrides, typography, spacing and corners. Edits are saved in the current browser and undoable during the session. Use Original and Draft to compare the starter and your current page.

**Export HTML** produces a self-contained static page with embedded images and optional Google Fonts. **Master prompt** combines the actual draft structure with the user's goals, audience, site scope, and constraints. The Markdown export guides an external agent through inspection, art direction, implementation, browser verification, and review of the authorized source project. It references the pinned Taste Skill version. Use the existing external MCP host to supply the prompt, optional HTML preview, and authorized project access.

## Taste Skill

The design brief uses a browser-side profile based on [Leonxlnx/taste-skill](https://github.com/Leonxlnx/taste-skill). The offline references and MIT license are in `vendor/taste-skill`, pinned to `952435f63acece7d2fcb4b4d3c1786c1c43603e0`.
