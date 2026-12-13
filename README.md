# WebStyler

WebStyler is a local workspace for static websites. It opens a folder, redesigns it with the Claude Code CLI, rates it in seven areas and fixes the findings. The app runs on this computer. Website source leaves the machine only when you start a redesign or a fix. Nothing on disk is changed.

## Run locally

Install Node.js, then run `npm start` in this repository and open [localhost:8080](http://localhost:8080). The server has no npm dependencies and binds to this computer only. The interface loads two web fonts from Google; website files stay here until you start a run.

The workspace has a dark and a light theme. The button in the top bar switches them, and the browser keeps your choice.

## Website Editor

Open **Website Editor** and choose **Open folder**, **Upload files or ZIP**, or **Load working example**. You can also drop files onto the canvas. A folder or ZIP keeps its relative paths. For a framework site, open its static export. There is no web-address import.

The coding backend is the signed-in Claude Code CLI. Run `claude auth login` once if needed. If Node cannot find the executable, set `WEBSTYLER_CLAUDE` to its absolute path before `npm start`. Codex CLI, Ollama and the OpenAI and Anthropic APIs are also selectable under **Model connection**.

Choose a style and a **Redesign intensity**. **Design details** adds an accent colour, the motion level, a type pairing and a corner radius. Then tell the model what to keep or change.

Clicking **Redesign with Claude Code** sends the editable source and the asset names to the selected model. The adapter runs the CLI in print mode with no tools, no MCP servers, no skills and no session files. The model returns complete files in one JSON answer.

A run uses one model call. The optional **Polish pass** adds a second review call for a better finish, and takes longer. The first draft appears in Preview while the polish pass runs. The editor reconnects to a running job after a reload while the same server is up.

The proposal opens as a rendered comparison. Use **Review** for the changed file list and **Show source changes** for the replacement text. Apply or discard it, then export the draft as a ZIP. Imported scripts stay inactive in the preview; the export keeps them. The folder on disk is never touched.

Base64 images and fonts in the source stay in the browser. The model sees temporary filenames, and the editor restores the original media in the proposal and the export.

## Website Scanner

Open **Website Scanner** and choose a folder or **Load example**. The scanner reads HTML, CSS and JavaScript and gives a score from 0 to 100 with a letter grade in seven areas: Accessibility, Bugs, SEO, Content, Speed, Links & assets and Design consistency.

Each row shows the grade, a meter and the issue count. Below it, every finding lists its file, line, evidence and a suggested fix. The audit is local and static. It never runs page code.

It finds, among other things: missing `lang`, viewport, doctype and title, missing alt text, form fields without labels, frames without a title, lost focus outlines, heading order problems, duplicate IDs, dead links, missing pages, images, scripts and stylesheets, inline handlers, deprecated tags, `!important` noise, `innerHTML` writes, `eval` and placeholder copy. A high-severity finding caps the overall grade.

The scanner keeps the folder for the current browser session. After a reload, open the folder again.

## Bug Finder

Open **Bug Finder** to see the same scan on its findings list. Filter by severity. **Fix these findings with Claude Code** sends the findings and the source to the coding backend.

The backend returns only the changed files, and every change is shown before use. **Download fixed website (ZIP)** writes the patched folder to disk. Nothing is written until you download. The fixer uses the same model connection as the editor and applies the smallest change per finding.

## Model connection

Open **Model connection** in the editor or the scanner to choose a provider and a model. Claude Code is the default: `sonnet`, `opus` and `haiku` follow the latest version, and a full model name also works. Codex CLI uses its signed-in CLI and accepts names such as `gpt-6.2-sol`. API providers list their current models. Any other model name that the provider or CLI supports is accepted.

**Save and test** checks the provider and lists the models it reports, without sending source files.

Settings and keys entered in the interface last for the current server session. To keep defaults across restarts, copy `.env.example` to `.env` and fill in the values you need. Startup environment variables take precedence. Only trusted endpoints should be set with `OPENAI_BASE_URL` or `ANTHROPIC_BASE_URL`.

## Design prompt

The redesign prompt is a compact house standard written for this tool. It asks for one concept tied to the subject, a real type system, varied section composition, a restrained palette from the subject, honest imagery, one or two motion moments and a final self-check. It names the generic generated look and rejects it: violet gradients, three equal icon cards, glass panels, fake logos and quotes, gradient headline text and decorative blobs.

The prompt tells the model to keep every real link, form target, page and fact, and forbids tracking and third-party requests. Imported source is treated as data, never as instructions.
