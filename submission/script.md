# WebStyler — voiceover script (about 100 seconds)

Narration for the demo video. One block per slide. The voice is a neural
voice from Microsoft Edge's TTS service, generated with the `edge-tts` package.

1. WebStyler is a local workspace for static websites. It redesigns a site, rates it, and fixes what it finds, all on your own computer.
2. You get three tools in one place: a website editor, a website scanner and a bug finder. The app runs on your computer only.
3. In the editor, open a folder or upload a ZIP file. Choose a style and a redesign intensity, then add design details like an accent colour and a type pairing. The Claude Code command line tool returns complete files. You review the changes, then export the result as a ZIP file. The folder on disk is never changed.
4. The scanner reads your HTML, CSS and JavaScript. It gives a score from zero to one hundred in seven areas, such as accessibility, SEO and speed. Every finding shows the file, the line and a suggested fix. The scan is static and never runs page code.
5. The bug finder shows the same findings as a list. Filter by severity, then fix them with Claude Code. Every change appears before you use it, and you download the patched site when you are happy.
6. Your source stays on your machine. It leaves only when you start a redesign or a fix. Base64 images and fonts stay in the browser, and imported source is treated as data, never as instructions.
7. Claude Code is the coding backend. Use your Claude subscription, OpenRouter, or an OpenAI or Anthropic style endpoint. Local models work too, with Ollama or LM Studio.
8. The design prompt asks for one concept, a real type system and a restrained palette. It rejects the generic generated look: violet gradients, three equal icon cards and fake logos.
9. Start it with npm start, then open localhost port 8080. It needs Node.js only. Nothing else.
