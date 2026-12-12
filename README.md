# WebStyler

## Run locally

Install Node.js, then run `npm start` in this repository. Open [WebStyler on localhost](http://localhost:8080). The server binds to the local machine and requires no npm dependencies.

The Style Lab compares the original and the redesign. Choose presets, mix styles, set independent heading and body fonts, adjust spacing, and export your design tokens as CSS. When a web font is selected, the CSS includes its Google Fonts import.

The **Design brief** exports a JSON snapshot of the user's goals, scope, protected values, and preview tokens. Projects and scan examples are local frontend features. Model selection and integration belong to the separate model project.

## Website Editor with Codex

Open `/#editor` and choose **Upload files or ZIP**, **Open folder**, or **Load working example**. You can also drop files onto the canvas. Individual uploads add to the open draft. A ZIP or folder opens a separate website and preserves relative paths. For a framework site, choose its static export. Choose a style, set redesign intensity, and tell Codex what to preserve.

The local server uses the signed-in Codex CLI. Run `codex login` if needed. If Node cannot find the executable, set `WEBSTYLER_CODEX` to its absolute path before running `npm start`.

Clicking **Redesign with Codex** sends supported source files and asset names to the signed-in model. The adapter runs Codex with a structured output schema, the pinned Taste guidance, and no shell tools. The proposed website opens in Preview as soon as Codex returns. Use Review for the changed file list and expand **Show source changes** to see replacement text. Apply or discard the proposal, then export the open draft as a ZIP. Imported scripts and external requests are disabled in the preview; export preserves the original scripts. The folder on disk stays intact.

**Compare** shows the last draft and the new Codex proposal side by side. Choose **Codex** to open the result at full width. The editor saves the last website and any completed proposal in the current browser.

Use **Save & preview** or **Ctrl+S** in **Code** to open the saved draft. **New file** accepts a relative path, so you can create another page or stylesheet without leaving the editor. Edits made while Codex is running are kept, and a proposal based on the old draft is discarded.

**Second design pass** is enabled by default. Codex first sets the art direction and rewrites the site. WebStyler shows the first draft as soon as it arrives, while another Codex call reviews the source for navigation, composition, responsive layout and accessibility. The editor polls the local job and reconnects after a reload while the same local server is running. If the second pass fails, WebStyler keeps and labels the first proposal. Turn off the second pass for faster iteration.

Base64 images and fonts embedded in source stay in the browser. Codex receives temporary filenames for them, and the editor restores the original media when displaying or exporting its proposal.

### Model connection

The Website Editor supports Codex CLI, Ollama, OpenAI API and Anthropic API through the same redesign flow. Open **Model connection**, choose a provider, and enter a model name. **Save and test** checks the selected provider and lists visible models without sending source files. For Ollama, start the local server and install a model first. The selected model must support structured JSON output. Cloud providers require their own API key.

Connection settings and keys entered in the editor apply to the current local server session. To keep defaults across restarts, copy `.env.example` to `.env` and fill in the values you need. The server also reads an existing `backend/.env` from the backend branch when present. Startup environment variables take precedence. Hosted endpoints use the official provider URLs by default; only trusted endpoints should be configured using `OPENAI_BASE_URL` or `ANTHROPIC_BASE_URL`.

The provider options and connection workflow were adapted from `origin/test-backend` at commit `2a6783b`. This server handles the requests on port 8080.

## Redesign Studio

Open `/#redesign` to edit the Forma Studio starter. Add, reorder, hide, or remove sections, edit the navigation and page copy, change section layouts, and replace section images. The Design tab controls palette overrides, typography, spacing and corners. Edits are saved in the current browser and undoable during the session. Use Original and Draft to compare the starter and your current page.

**Export HTML** produces a self-contained static page with embedded images and optional Google Fonts. **Master prompt** combines the actual draft structure with the user's goals, audience, site scope, and constraints. The Markdown export guides an external agent through inspection, art direction, implementation, browser verification, and review of the authorized source project. It references the pinned Taste Skill version. Use the existing external MCP host to supply the prompt, optional HTML preview, and authorized project access.

## Taste Skill

The design brief uses a browser-side profile based on [Leonxlnx/taste-skill](https://github.com/Leonxlnx/taste-skill). The offline references and MIT license are in `vendor/taste-skill`, pinned to `952435f63acece7d2fcb4b4d3c1786c1c43603e0`.
