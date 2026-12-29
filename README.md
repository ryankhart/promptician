<h1 align="center"><img src="assets/promptician/promptician-web-icon-192x192.png" width="42" alt="" /> Promptician</h1>

<p align="center"><strong>Run your coding agents from your desk or your pocket.</strong></p>

<p align="center">
  Start a task with Claude Code or Codex on Windows. Answer questions and review results on Android.
</p>

<p align="center">
  Download for <a href="#windows"><strong>Windows</strong></a> ·
  <a href="#android"><strong>Android</strong></a> ·
  <a href="./.github/readme/FEATURES.md">Features</a>
</p>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: light)" srcset="./.github/readme/fork/hero-light.png">
    <img alt="Promptician on Windows showing two active tasks and a recipe search waiting for input" src="./.github/readme/fork/hero-dark.png" width="71%">
  </picture>
  <img alt="Example mobile ballot for the recipe search with Redis selected" src="./.github/readme/fork/phone-ballot.png" width="26%">
  <br>
  <sub>The recipe project needs a decision. In this example phone ballot, Done adds Redis to your draft.</sub>
</p>

## Why Promptician?

- **One inbox for your agents.** Open [Needs you](./.github/readme/FEATURES.md#needs-you) to find questions, approvals and unread results across projects.
- **Less typing.** Combine suggested replies, pick options in a ballot or let autocomplete finish a sentence. You review the draft before sending.
- **Work one-handed.** [On Android](./.github/readme/FEATURES.md#android), dictate a reply, share a screen recording or check a home screen widget.
- **Pick up where you left off.** [Summarize a quiet thread](./.github/readme/FEATURES.md#summarize-thread) or jump back to the prompt that started a change.
- **Listen while you work.** [Read aloud](./.github/readme/FEATURES.md#read-aloud) can highlight each word and scroll with the speaker.
- **Bring in another agent.** Opt in to [Astra routing](./.github/readme/FEATURES.md#automatic-routing-with-astra) to let agents share tasks across your signed-in providers. Check what gets shared and how usage limits work before enabling it.

## See it in action

**Build a follow-up.** Pick several next steps, then tap any one again to remove it.

<p align="center">
  <img src="./.github/readme/fork/next-prompt-buttons.gif" width="760" alt="Two suggested actions become one editable message">
</p>

**Answer a ballot.** Choose what you want and press **Done**. You can still edit your answer before pressing **Send**.

<p align="center">
  <img src="./.github/readme/fork/ballot.gif" width="755" alt="Selected choices appear in the message box as a list">
</p>

**Find an earlier prompt.** On desktop, use the marks beside the conversation to move between requests. On Android, [drag along the prompt rail](./.github/readme/FEATURES.md#jump-between-your-prompts) to preview them.

<p align="center">
  <img src="./.github/readme/fork/prompt-jump.gif" width="760" alt="Moving between earlier requests in a desktop conversation">
</p>

## Get started

### Windows

**Already using MT Code?** Promptician replaces it and keeps your projects, threads and settings in `~/.mt`. The official T3 Code app can stay installed alongside Promptician.

The Windows installer is unsigned. Desktop updates install automatically and restart the app, interrupting active runs.

1. Open the [latest release](https://github.com/ryankhart/promptician/releases/latest) and download `Promptician-<version>-x64.exe` for Windows x64.
2. Install and sign in to at least one coding agent on that PC. For [Claude Code](https://claude.com/product/claude-code), run `claude`. For [Codex CLI](https://developers.openai.com/codex/cli), run `codex login`. See [other agents](./.github/readme/FEATURES.md#agent-setup).
3. Open Promptician, choose a project and start a thread. You use your existing provider accounts.

### Android

The phone connects to your computer. Leave Promptician running on the PC.

1. Download and sideload `Promptician-<version>.apk` from [GitHub Releases](https://github.com/ryankhart/promptician/releases). If the newest release only has Windows files, use the most recent one with an APK.
2. On the PC, open **Settings → Sharing & access**. Enable **Network access** before starting work, since this restarts the app.
3. With both devices on the same local or private network, create a one-time pairing link and use it to connect the Android app. See [remote access](./docs/user/remote-access.md#pair-over-a-lan-or-private-network) for other setups.

## How the forks fit together

- [T3 Code](https://github.com/pingdotgg/t3code) provides the shared interface for coding agents, projects and threads.
- [MT Code](https://github.com/munimtechnologies/mtcode#mt-code-vs-t3-code) builds on T3 Code with Computer Use, realtime voice and a plugin marketplace.
- **Promptician** builds on MT Code with the workflows above. This fork publishes Windows x64 and Android builds.

## Documentation

- [Full feature guide](./.github/readme/FEATURES.md) · [Android](./.github/readme/FEATURES.md#android) · [Voice](./.github/readme/FEATURES.md#read-aloud) · [Astra](./.github/readme/FEATURES.md#automatic-routing-with-astra)
- [User guides](./docs/user) · [Upgrading older installations](./FORK.md#upgrading-from-a-build-named-t3-code) · [How releases work](./FORK.md#how-updates-work)
- [Build from source](./docs/operations/00_development.md) · [Architecture](./docs/internals/01_architecture.md)

## Credits and support

Promptician is an independent, one-person fork. It is not affiliated with, endorsed by or maintained by T3 Tools, Inc. or Munim Technologies. Thanks to both teams for making their work available.

[Report problems here](https://github.com/ryankhart/promptician/issues). Support is best effort. Please confirm an issue also occurs in an upstream build before reporting it there.

[Apache 2.0](./LICENSE) with T3 Code portions under [MIT](./LICENSE-MIT). See [NOTICE](./NOTICE).
