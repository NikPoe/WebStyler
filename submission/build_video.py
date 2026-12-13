"""Build the WebStyler demo video: slides + neural voiceover -> MP4.

Voice: Microsoft Edge neural TTS (package `edge-tts`), no API key.
Frames: submission/frames/s1..s9.png (rendered from slides.html by Chrome).
"""
import asyncio
import json
import subprocess
import sys
from pathlib import Path

import edge_tts
import imageio_ffmpeg

VOICE = sys.argv[1] if len(sys.argv) > 1 else "en-US-AndrewMultilingualNeural"
RATE = "-4%"

ROOT = Path(__file__).resolve().parent
FRAMES = ROOT / "frames"
TMP = ROOT / "tmp"
FFMPEG = imageio_ffmpeg.get_ffmpeg_exe()

SCRIPT = [
    "WebStyler is a local workspace for static websites. It redesigns a site, rates it, and fixes what it finds, all on your own computer.",
    "You get three tools in one place: a website editor, a website scanner and a bug finder. The app runs on your computer only.",
    "In the editor, open a folder or upload a ZIP file. Choose a style and a redesign intensity, then add design details like an accent colour and a type pairing. The Claude Code command line tool returns complete files. You review the changes, then export the result as a ZIP file. The folder on disk is never changed.",
    "The scanner reads your HTML, CSS and JavaScript. It gives a score from zero to one hundred in seven areas, such as accessibility, SEO and speed. Every finding shows the file, the line and a suggested fix. The scan is static and never runs page code.",
    "The bug finder shows the same findings as a list. Filter by severity, then fix them with Claude Code. Every change appears before you use it, and you download the patched site when you are happy.",
    "Your source stays on your machine. It leaves only when you start a redesign or a fix. Base64 images and fonts stay in the browser, and imported source is treated as data, never as instructions.",
    "Claude Code is the coding backend. Use your Claude subscription, OpenRouter, or an OpenAI or Anthropic style endpoint. Local models work too, with Ollama or LM Studio.",
    "The design prompt asks for one concept, a real type system and a restrained palette. It rejects the generic generated look: violet gradients, three equal icon cards and fake logos.",
    "Start it with npm start, then open localhost port 8080. It needs Node.js only. Nothing else.",
]

LEAD = 0.7   # silence before the voice on each slide (s)
TAIL = 0.9   # silence after the voice on each slide (s)


def ff(args):
    subprocess.run([FFMPEG, "-y", "-hide_banner", "-loglevel", "error", *args], check=True)


def duration(path):
    out = subprocess.run(
        [FFMPEG, "-i", str(path)], capture_output=True, text=True
    ).stderr
    for line in out.splitlines():
        if "Duration:" in line:
            clock = line.split("Duration:")[1].split(",")[0].strip()
            h, m, s = clock.split(":")
            return int(h) * 3600 + int(m) * 60 + float(s)
    raise RuntimeError(f"no duration for {path}")


async def speak():
    TMP.mkdir(exist_ok=True)
    for index, text in enumerate(SCRIPT, start=1):
        target = TMP / f"voice{index}.mp3"
        if target.exists() and target.stat().st_size > 2000:
            print(f"voice {index}: kept", flush=True)
            continue
        for attempt in range(1, 5):
            try:
                communicate = edge_tts.Communicate(text, VOICE, rate=RATE)
                await communicate.save(str(target))
                print(f"voice {index}: {target.stat().st_size} bytes", flush=True)
                break
            except Exception as error:  # service hiccup or rate limit
                print(f"voice {index} attempt {attempt} failed: {error}", flush=True)
                if attempt == 4:
                    raise
                await asyncio.sleep(3 * attempt)
        await asyncio.sleep(1)


def main():
    asyncio.run(speak())

    silence_list = []
    total = 0.0
    for index in range(1, len(SCRIPT) + 1):
        padded = TMP / f"voice{index}.wav"
        ff([
            "-i", str(TMP / f"voice{index}.mp3"),
            "-af", f"adelay={int(LEAD * 1000)}|{int(LEAD * 1000)},apad=pad_dur={TAIL}",
            "-ar", "48000", "-ac", "2", str(padded),
        ])
        span = duration(padded)
        silence_list.append((padded, span))
        total += span
        print(f"slide {index}: {span:.2f}s", flush=True)

    concat_audio = TMP / "voice_concat.txt"
    concat_audio.write_text(
        "".join(f"file '{p.as_posix()}'\n" for p, _ in silence_list), encoding="utf-8"
    )
    voice = TMP / "voice.wav"
    ff(["-f", "concat", "-safe", "0", "-i", str(concat_audio), "-c", "copy", str(voice)])

    segments = []
    for index, (_, span) in enumerate(silence_list, start=1):
        frame = FRAMES / f"s{index}.png"
        segment = TMP / f"seg{index}.mp4"
        ff([
            "-loop", "1", "-framerate", "30", "-i", str(frame),
            "-t", f"{span:.3f}",
            "-vf", "scale=1920:1080:flags=lanczos,format=yuv420p",
            "-c:v", "libx264", "-preset", "veryfast", "-crf", "20",
            "-r", "30", "-pix_fmt", "yuv420p", str(segment),
        ])
        segments.append(segment)

    concat_video = TMP / "video_concat.txt"
    concat_video.write_text(
        "".join(f"file '{s.as_posix()}'\n" for s in segments), encoding="utf-8"
    )
    out = ROOT / "WebStyler-Demo.mp4"
    ff([
        "-f", "concat", "-safe", "0", "-i", str(concat_video),
        "-i", str(voice),
        "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-shortest",
        "-movflags", "+faststart", str(out),
    ])
    print(json.dumps({"out": str(out), "seconds": round(duration(out), 2)}), flush=True)


if __name__ == "__main__":
    main()
