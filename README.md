<div align="center">

<img src="assets/logo.svg" width="56" alt="lucianLabs">

# Lucian Statusline

**44 statuslines for Claude Code. They show how much of your 5-hour and weekly limits is left, and whether it will last until the reset.**

English · [한국어](README.ko.md) · [Live gallery](https://lucianlabs.dev/en/statusline/)

<img src="assets/demo-en.gif" width="900" alt="Twelve of the designs, one after another, under the Claude Code prompt">

</div>

## Install

Pick a number from the [gallery](https://lucianlabs.dev/en/statusline/) or from the [list below](#designs), then:

```bash
npx lucian-statusline 2
```

It appears in Claude Code within a few seconds. Run it again with another number to switch.

```bash
npx lucian-statusline preview       # draw all 44 in your own terminal
npx lucian-statusline preview 23 --state out
npx lucian-statusline uninstall     # go back to the statusline you had
```

The statusline speaks English or Korean. It follows your system language; `--lang en` or `--lang ko` sets it.

The earlier command, `npx github:Seokwoooo/lucian-statusline 2`, still works with npm 11 or older. npm 12 blocks installs from GitHub by default, so use the one above.

**You need** Node.js 18 or later, git, and a terminal with 24-bit colour. The limits come from Claude Code itself, which reports them for Claude subscriptions. Without them those fields show `--`.

## What it shows

- **5-hour and weekly limits:** how much is used and when each one resets.
- **A forecast:** from your last 30 minutes of use, where each limit will be at its reset. `at reset 41% ok` means you will be fine. If you are going to run out, it says when, and how long you will be blocked.
- **Context:** how full it is, and how often the session has been compacted.
- **Session:** model, effort, folder, git branch, uncommitted changes and elapsed time.

The forecast needs 10 minutes of data first, so a new install shows `forecast in 10m`.

## Designs

<details open><summary><b>Frames</b> · 2, 8–12</summary><br><img src="assets/frames-en.png" alt="Frames designs"></details>
<details><summary><b>Timeline</b> · 1, 6, 7, 13, 14</summary><br><img src="assets/timeline-en.png" alt="Timeline designs"></details>
<details><summary><b>Rows</b> · 3–5, 15–21</summary><br><img src="assets/rows-en.png" alt="Rows designs"></details>
<details><summary><b>Boxes</b> · 22–28</summary><br><img src="assets/boxes-en.png" alt="Boxes designs"></details>
<details><summary><b>Marks</b> · 29–34</summary><br><img src="assets/marks-en.png" alt="Marks designs"></details>
<details><summary><b>Simple</b> · 35–44</summary><br><img src="assets/simple-en.png" alt="Simple designs"></details>

The pictures are 80 columns wide or a little more. Designs use the extra room when your terminal is wider and drop details when it is narrower.

## How it works

The installer copies a few files to `~/.claude/lucian-statusline/` and sets `statusLine` in `~/.claude/settings.json`. Nothing else in your settings changes, and your previous statusline is saved for `uninstall`. `CLAUDE_CONFIG_DIR` is respected.

Claude Code runs the script once a second and passes it the session as JSON. The script reads that, `git status`, and the compact records in the session's transcript. It makes no network requests, uses no tokens and has no dependencies. What it remembers (usage samples, git state, compact counts) stays in `~/.claude/lucian-statusline/state/` on your machine.

| File | |
|---|---|
| [`lib/engine.en.js`](lib/engine.en.js), [`lib/engine.js`](lib/engine.js) | all 44 designs, in English and Korean |
| [`lib/statusline.js`](lib/statusline.js) | turns the session into numbers and a design into terminal text |
| [`bin/cli.js`](bin/cli.js) | install, preview, uninstall |

A design is one function that returns lines of `[text, colour, background, bold]`. To make your own, copy one in the engine, give it a new `id`, and add it to [`lib/designs.json`](lib/designs.json). `npm test` checks every design in every state and at five widths.

## License

[MIT](LICENSE). Made by [lucianLabs](https://lucianlabs.dev/en/). Not affiliated with Anthropic.
