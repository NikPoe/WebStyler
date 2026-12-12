# WebStyler

## Run locally

Install Node.js, then run `npm start` in this repository. Open [WebStyler on localhost](http://localhost:8080). The server binds to the local machine and needs no npm dependencies.

The workspace has a dark and a light theme. Use the button in the top bar to switch. The browser keeps your choice.

## Website Editor

Open `/#editor` and choose **Open folder**, **Upload files or ZIP**, or **Load working example**. You can also drop files onto the canvas. A folder or a ZIP opens a whole website and keeps its relative paths. For a framework site, choose its static export. There is no web-address import: WebStyler works on the files you open.

The coding backend is the signed-in Claude Code CLI. Run `claude auth login` if needed. If Node cannot find the executable, set `WEBSTYLER_CLAUDE` to its absolute path before `npm start`. The Codex CLI works too: run `codex login`, and set `WEBSTYLER_CODEX` when Node cannot find it.

Choose a style and **Redesign intensity**, then set the **Design details**: an accent colour, the motion level, the type pairing and a corner radius. These values go into the design prompt. Then tell the model what to keep or change.

Clicking **Redesign with Claude Code** sends the supported source files and the asset names to the selected model. The adapter runs the CLI in print mode with the pinned Taste guidance and without shell tools. The proposal opens in Preview as soon as it arrives. Use **Review** for the changed file list and **Show source changes** for the replacement text. Apply or discard the proposal, then export the draft as a ZIP. Imported scripts stay inactive in the preview; export keeps them. The folder on disk is never changed.

**Second design pass** is on by default. The first call sets the art direction and rewrites the site. WebStyler shows that draft while a second call reviews navigation, composition, responsive layout and accessibility. The editor polls the local job and reconnects after a reload while the same server runs. Turn the second pass off for faster iteration.

Base64 images and fonts embedded in source stay in the browser. The model sees temporary filenames, and the editor restores the original media in the proposal and the export.

## Website Scanner

Open `/#scanner`, then open a folder or load the example. The scanner reads HTML, CSS and JavaScript and gives a score from 0 to 100 with a letter grade in seven areas: Accessibility, Bugs, SEO, Content, Speed, Links & assets and Design consistency. Each card shows how many issues it found. Below the cards, the full list shows every issue with its file, line, evidence and a suggested fix.

The audit is local and static. It does not run page code. It finds, among other things: missing `lang`, viewport, doctype and title, missing alt text, form fields without labels, frames without a title, lost focus outlines, heading order problems, duplicate IDs, dead links, missing pages, images, scripts and stylesheets, inline handlers, deprecated tags, `!important` noise, `innerHTML` writes, `eval` and placeholder copy. A site with a high-severity finding cannot show an A grade.

The scanner keeps the folder for the current browser session. After a reload, open the folder again. It does not read the editor draft; open the same folder here.

## Bug Finder

Open `/#bugs` to open the scanner on the findings list. Use the severity filters to review the list. **Fix these findings with Claude Code** sends the findings and the source to the coding backend. The backend returns only the changed files, and every change is shown before you use it. **Download fixed website (ZIP)** writes the patched folder to your disk. Nothing is written until you download.

The fixer uses the same model connection as the editor. It applies the smallest change per finding and does not restyle the site.

### Model connection

Open **Model connection** in the editor or the scanner to choose a provider and a model. Claude Code is the default coding backend: it runs the signed-in CLI in print mode, and its model list offers `sonnet`, `opus` and `haiku`. Codex CLI runs the signed-in CLI with the chosen model: pick one from the list such as `gpt-6.2-sol`, or leave the field empty to use the model in your Codex config. The API providers list their current models such as `gpt-6.2-astra` and `claude-fable-5-2`. Every list accepts any other model name that the provider or CLI supports. **Save and test** checks the provider and lists the models it reports, without sending source files.

Connection settings and keys entered in the interface last for the current server session. To keep defaults across restarts, copy `.env.example` to `.env` and fill in the values you need. Startup environment variables take precedence. Hosted endpoints use the official provider URLs by default; only trusted endpoints should be configured with `OPENAI_BASE_URL` or `ANTHROPIC_BASE_URL`.

## Style Lab

The Style Lab compares the original and the redesign. Choose presets, mix styles, set independent heading and body fonts, adjust spacing, and export the design tokens as CSS. When a web font is selected, the CSS includes its Google Fonts import.

The **Design brief** exports a JSON snapshot of the goals, scope, protected values and preview tokens.

## Redesign Studio

Open `/#redesign` to edit the Forma Studio starter. Add, reorder, hide or remove sections, edit navigation and copy, change section layouts, and replace section images. The Design tab controls palette overrides, typography, spacing and corners. Edits are saved in the browser and can be undone during the session.

**Export HTML** produces a self-contained static page with embedded images and optional Google Fonts. **Master prompt** combines the draft structure with the goals, audience, scope and constraints.

## Taste Skill

The design prompts use a browser-side profile based on [Leonxlnx/taste-skill](https://github.com/Leonxlnx/taste-skill). The offline references and the MIT license are in `vendor/taste-skill`, pinned to `952435f63acece7d2fcb4b4d3c1786c1c43603e0`.
