<h1 align="center">Promptician</h1>

<p align="center">
  A desktop and Android app for Claude Code, Codex and other coding agents. An unofficial fork of T3 Code and MT Code that adds next-prompt buttons, ballots, prompt-to-prompt jumps, Edge read-aloud voices and a tidier sidebar.
</p>

<p align="center">
  <sub>Not affiliated with, endorsed by, or maintained by T3 Tools, Inc. or Munim Technologies.</sub>
</p>

<p align="center">
  <a aria-label="Latest release" href="https://github.com/ryankhart/promptician/releases/latest">
    <img alt="Latest release" src="https://img.shields.io/github/v/release/ryankhart/promptician?style=flat-square&label=Version&labelColor=000000&color=0066CC" />
  </a>
  <a aria-label="License" href="./LICENSE">
    <img alt="License: Apache-2.0" src="https://img.shields.io/badge/License-Apache%202.0-success.svg?style=flat-square&color=33CC12" />
  </a>
</p>

<p align="center">
  <a href="https://github.com/ryankhart/promptician/releases/latest"><b>Download for Windows / Android</b></a>
&ensp;•&ensp;
  <a href="#whats-new-in-this-fork">What's new</a>
&ensp;•&ensp;
  <a href="./FORK.md">How this fork works</a>
&ensp;•&ensp;
  <a href="https://github.com/munimtechnologies/mtcode#readme">MT Code</a>
&ensp;•&ensp;
  <a href="https://github.com/pingdotgg/t3code#readme">T3 Code</a>
</p>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./.github/readme/fork/hero-dark.png">
    <source media="(prefers-color-scheme: light)" srcset="./.github/readme/fork/hero-light.png">
    <img alt="Promptician with a finished agent run, next-prompt buttons above the message box, Settle, Snooze and Pin buttons in the thread header, and the Working, Snoozed and Settled shelves in a card at the bottom of the sidebar" src="./.github/readme/fork/hero-dark.png" width="900">
  </picture>
</p>

## What this is

It's built in three layers:

1. **[T3 Code](https://github.com/pingdotgg/t3code)**, the original app by Theo and the T3 team.
2. **[MT Code](https://github.com/munimtechnologies/mtcode)**, Munim Technologies' fork of T3 Code. It adds a lot on top (Computer Use, realtime voice, a plugin marketplace and more) and merges T3 Code regularly. See [everything MT Code adds](https://github.com/munimtechnologies/mtcode#mt-code-vs-t3-code).
3. **This fork**: the features below, kept as a short stack of commits on top of each MT Code release and rebuilt automatically.

You get everything T3 Code and MT Code do, plus the extras here. The app goes by Promptician and has its own icon, an indigo tile with a P and a typing cursor, on Windows, in the browser tab and on the phone. The name also shows in its pop-ups and messages, on the Codex sign-in page, in the `t3` command's help and on the Chrome extension it adds. MCP server sign-in pages show it too, unless you gave that server a client ID of your own. Underneath it's MT Code's build, so it shares MT Code's settings folder (`~/.mt`) and an existing MT Code install upgrades in place.

## What's new in this fork

### Check where a push goes

Open the thread’s Details panel on desktop or tap **•••** on your phone.
The Git section shows the default push remote and, for GitHub.com, the
owner, repository and visibility. **Unknown** means visibility could not
be verified. Multiple push URLs also show Unknown. The host uses its
GitHub CLI account and caches a successful lookup for one minute.

### Adjust reasoning on Android

Tap **−** or **+** beside the model name to move one level at a time. The
choices come from the selected model, including Max and Persistent when
available. Tap the name for favorites and full settings. **Usage limits**
appears beside the model when available. Use **+** beside the text field
to attach files or photos.

On mobile, pick a recording up to 4 GB with **Photo or video** and send it with your request. Keep the app open during upload. Large videos retry interrupted chunks. The server keeps the original and uses FFmpeg and the installed speech model to index narration and screen changes for MP4, MOV, MKV and WebM. A video-capable agent can review overlapping sections and revisit earlier moments. If indexing is unavailable, the original still reaches the agent.

When you start a thread with a recording, the agent can get to work while the temporary title stays in place. Promptician waits for transcription to finish, then uses your narration and any typed message to name the thread. If you rename it yourself, your title stays.

### Android home screen widgets

Long-press the home screen and open **Widgets → Promptician**. **Subscription Limits** lets you select and order the limits your accounts report. **Needs Your Attention** filters requests and unread results by project and environment. **System Monitor** follows one computer, even when you switch computers in the app. Add a second copy to watch another PC.

Open Promptician to refresh the readings. Choose **Settings → Appearance → Widget defaults** to set the theme and layout for all widgets, or override either setting when configuring a widget.

### Take turns with local Android emulators

On Windows, the Device panel can use Emulator Turns to queue a local Android emulator before starting or attaching to it. Install the queue at `~/Projects/emulator-turns`, create the empty file `~/.emulator-turns/promptician.enabled`, and restart the server. Shutting down the device returns the turn. Closing the panel alone leaves it running. Agents can use the same emulator name to open the panel, take screenshots and close the panel, even after Android assigns a serial number.

### Answer questions while reading earlier messages

On desktop and Android, the agent's question scrolls with the chat. Once it's out of view, tap **Answer** to open it where you're reading. Scroll the conversation again to minimize it. Your choices and draft answer stay with the question.

On Android, scroll to the end of a long question to see the full **Submit answers** button below the custom answer field.

### Next-prompt buttons

After a run, up to four buttons float above the message box with likely next messages. Click one to add it to your message, click another to add that too, and click again to take one back out. Nothing is sent until you press Send.

<p align="center">
  <img alt="Clicking next-prompt buttons adds each line to the message box, and clicking one again removes it" src="./.github/readme/fork/next-prompt-buttons.gif" width="760">
</p>

- An agent can end its reply with a fenced `options` block, one next message per line. The app hides the block and shows the lines as buttons, instead of a multiple-choice pop-up that covers half the window.
- With the Labs **Suggest next prompt** switch on, the provider's own guess and a small model's picks show up too, including skills and slash commands (a slash command goes first, where it runs).
- **Tab** takes the first suggestion you haven't picked yet, **Escape** hides them.

### Grey text finishes your prompt

Pause while typing a message and grey text after the cursor suggests how to finish it, the way a phone keyboard or code editor does. Press **Tab** or click it to take it (on the phone, tap it), **Escape** to hide it, or just keep typing: matching letters eat into it, anything else clears it.

- It asks the same small model that names your threads, with the thread's last message and reply as context, once per pause. Expect it a few seconds after you stop.
- Switch it off in **Settings > Labs > Complete prompts as you type**. The phone shows it on Android only.

### Catch me up

Tap **Catch me up** at the bottom of a chat, even when you've read everything. The thread title model recaps the current goal, decisions that still matter, where you left off and anything waiting on you.

- It uses the latest available compaction summary and subsequent messages, or saved messages when the provider supplies no summary. Very long chats may only fit in part.
- Only you see the brief. It doesn't start a turn or change the conversation. Close it with **×**.
- If the small model can't answer (a provider that's signed out, say), the brief says so in plain words instead, with a **Try again** link.
- Switch it off in **Settings > Labs > Catch me up**. It's on the phone too.

### Ballots: pick from a page, straight into your message

When an agent shows you choices as an inline page, selected toggle buttons have an inner outline. Tap **Done** to put your picks into that thread's message box. Review the text and press **Send** yourself.

<p align="center">
  <img alt="Ticking choices on an inline page and pressing Done fills the message box with the picked items as a list" src="./.github/readme/fork/ballot.gif" width="755">
</p>

Selections and comments in standard ballot fields save automatically on this device. Switch threads or open the ballot full screen and your answers follow you. Only Done adds text to your message. Ballot answers, citations, next-prompt suggestions and template prompts each get a blank line between them and the rest of your draft. Use **Resume** above the message box to open the first unanswered question, or Done if you’ve answered them all. If several ballots are unfinished, choose one from the list. Sending its answers removes that shortcut and keeps the saved fields. Custom widgets can save JSON with `window.t3Ballot.save(value)` and restore it from the `t3-ballot-restored` event’s `detail`. Older custom widgets may reset.

For agent authors: an `html_render` page calls `t3Compose(text)`, which only adds text, only after a real click, and only to the thread the page is in.

### Jump between your prompts

On Android, chat text fades out above the buttons as you scroll. The buttons stay clear of suggested replies and the message box.

Two round arrow buttons sit at the right edge of a chat, level with **Scroll to end**. **↑ Previous prompt** first goes back to the message that started the reply you're reading, then one message earlier per click. **↓ Next prompt** goes one message later. Long replies no longer mean scrolling to find where you were.

<p align="center">
  <img alt="Clicking the up arrow scrolls back through a chat one prompt at a time, then the down arrow walks forward again" src="./.github/readme/fork/prompt-jump.gif" width="759">
</p>

Above the first loaded prompt, ↑ goes to the very top, where **Load earlier turns** appears when there's more history. ↑ hides at the top of the chat and ↓ at the last prompt; each keeps its place when the other hides.

### A violet default theme

The default theme carries the purple chat header into Send and selected threads. Dark mode keeps the reading area nearly black. Light mode uses pale lavender selections. You can still choose another theme in Settings → Appearance.

### Every thread action in the thread header

Settle, Snooze and Pin buttons sit at the top of the open thread and show when they're on. **⋯** holds every action from the thread's sidebar menu (rename, regenerate title, new thread on this branch, filter the sidebar by this project, archive, copy and the rest) plus **Find in thread**, so closing the sidebar loses nothing. An unsent draft's ⋯ matches its sidebar row too. If Snooze is greyed out, hover it to see why.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./.github/readme/fork/header-dark.png">
    <source media="(prefers-color-scheme: light)" srcset="./.github/readme/fork/header-light.png">
    <img alt="The thread header with Settle, Snooze and Pin buttons, and its ⋯ menu open: Find in thread, New thread on master, Pin, Settle, Snooze, Rename, Regenerate title, Mark unread, Filter by weather-dashboard, Auto-settle behavior, Copy, Project settings, Archive and Delete" src="./.github/readme/fork/header-dark.png" width="760">
  </picture>
</p>

### Titles shimmer while they regenerate

Ask for a new title and the old one shimmers until the new one lands. Renaming a thread or regenerating its title keeps its place in the sidebar, even when pinned.

<p align="center">
  <img alt="Right-clicking a thread, choosing Regenerate title, the title shimmering, then changing to a new one" src="./.github/readme/fork/title-regenerate.gif" width="414">
</p>

### Working, Snoozed and Settled docked in one tray

Working, Snoozed and Settled threads sit together in one raised card at the bottom of the sidebar, with small uppercase headers, so a long thread list no longer runs straight into them. Each running thread gets a thin blue bar on its left edge.

<p align="center">
  <img alt="The sidebar's Working, Snoozed and Settled shelves in the dark and light themes, with blue bars beside running threads" src="./.github/readme/fork/sidebar-tray.png" width="528">
</p>

### Needs you: one list of everything waiting on you

An inbox button with a count sits at the top of the sidebar, next to the project filter. Click it for every thread waiting on you, across all projects whatever the filter shows: questions, approvals and guest requests first, then failed runs and usage limits, then finished runs you haven't opened, the longest-waiting first in each group. Each line shows why it waits, its project and for how long; click one to open it. Settled and snoozed threads never show, and the thread you have open leaves the list straight away. Turn it off in **Settings → Workspace → Needs you button**. The Android app has the same button in the thread list bar, before search (**Settings → Workspace → Needs you button**).

### Stuck threads say Stalled

A thread that still says Working but whose agent hasn't done anything new (no message, tool call or other step) for 10 minutes now says **Stalled** with a warning triangle, and its timer counts how long it has been quiet. The Working header in the tray shows how many are stalled, so you see it even with the shelf folded. The flag goes away as soon as the agent does something or the run ends. Threads waiting on your answer or approval, or on their subagents, never count. One command that runs longer than the limit counts as quiet even while it prints output, because that output isn't saved until the command ends, so a long build can show Stalled too. Change the 10 minutes or turn it off in **Settings → Threads → Stalled threads**. The Android app flags the same threads in its list, and its Working shelf header shows the same stalled count.

### Six thread list layouts

On Android phones, the thread list and each chat scroll under a straight, full-width header edge.

Lots of pinned threads can push the rest of the list off screen. **Settings → Workspace → Thread list layout** offers six ways to lay out the sidebar, each with a small sketch, and each device keeps its own pick: **One list** (the usual list, still the default), **Clearer list** (pinned threads in a tinted band you can fold, scrolling independently in up to 40% of the list so Threads stays visible), **Stacked boxes** (pinned, the rest, and Working/Snoozed/Settled in their own scrolling boxes; drag the borders to resize them and double-click a border to reset it), **Tabs** (Pinned · Threads · Shelves, with counts), **Pinned chips** (pinned threads as small chips above the list, limited to a set number of lines), and **Pinned drawer** (like the phone: pinned threads leave the list and open in a panel from the pin button that takes the sidebar toggle's place, with a badge for pinned threads that need you). Pinned and Threads both put recent updates first. Pinning a conversation brings it to the top of Pinned, and new activity moves it up again. The Android phone app has the same six in **Settings → Workspace → Thread list layout** (Pinned drawer stays its default; drag a box border to resize, double-tap it to reset); iPhone and tablets keep today's list.

### Edge voices for read aloud, and how much work a run took

Read aloud (**Settings → Voice → Read aloud**) gets one more choice, **Edge voices**: Microsoft Edge's free natural voices, made on your PC, with each word highlighted as it is read. Pick a language and voice there. It needs [`edge-tts`](https://github.com/rany2/edge-tts) on the PC (`uv tool install edge-tts`). A collapsed run shows how many steps it took. Turn on **Show skills when steps are collapsed** in Chat settings to see the skills the agent opened. Select a skill to read its current instructions without expanding the steps. This is off by default.

### Markdown frontmatter as a table

The `---` properties block at the top of a Markdown file shows as a neat table in the file preview instead of raw text.

<p align="center">
  <img alt="The same Markdown file as raw source on the left and as a rendered preview with a properties table on the right" src="./.github/readme/fork/frontmatter-table.png" width="672">
</p>

### And more

| Feature                                              | What it does                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Unified Settings layout**                          | Desktop, web and Android Settings now share the same five groups (**Preferences**, **Agents**, **Code**, **Connections**, **System**), with dedicated **Workspace** and **Notifications** pages, tabbed **Extensions**, **Browser & devices** and **Computer & capture** views on desktop/web, a pinned sidebar search bar, and scope pickers shown only where project or environment scope applies.                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| **Chrome extensions in the built-in browser**        | Add extensions from the Chrome Web Store with the toolbar's Extensions button. Toolbar ones such as Bitwarden get their own button with their popup. Each browser profile has its own, and they update themselves.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| **Settle a thread that's asking a question**         | Settling used to fail while the agent waited on a multiple-choice question. Now Settle dismisses the question, stops that run and settles, from any entry point (sidebar, header, shortcut, phone). Approvals still block Settle.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| **New thread button setting**                        | **Settings → General → New thread button**: "No project" makes New thread start a scratch thread straight away instead of opening the project picker. Shift+click still starts in the current project.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| **Tab bar options**                                  | The tabs along the top of the window are optional: **Settings → Workspace → Navigation → Tab bar** turns them off, and the top bar shows the project and thread title instead (the sidebar still lists every thread). Right-click any tab and choose **Hide tab bar** to do the same from there, with an Undo. While the bar is on, **New thread tab** hides the + tab and **Tab limit** (5, 10 or 20) closes the least recently used tabs when a new one opens past the limit; pinned tabs and the current thread stay open.                                                                                                                                                                                                                                                                                                                           |
| **Start at my last prompt**                          | A prompt you send stays at the top of the chat while the reply is written below it, and a chat you open or come back to shows your last prompt at the top, so you read the reply from its start instead of scrolling up from the bottom. **Scroll to end** follows the reply again. On by default; turn it off under **Settings → Chat → Activity**.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| **Left-aligned chat and custom width**               | The **Chat layout** button at the top of a thread keeps the chat at the left edge of its pane instead of the middle, so it stays put when the browser or another side panel opens or closes. Its slider sets how wide the chat can grow, anywhere between and beyond the Comfortable, Wide and Full presets. Both are also under **Settings → Workspace**.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| **Side panel on top in tall windows**                | On a vertical monitor, or any window at least 768 px wide and at least as tall as it is wide, the browser, files and other side panel tabs open in a full-width strip across the top of the window, and the thread list and chat move down below it. Drag its bottom edge to resize it. **Settings → Workspace → Side panel in tall windows** picks top, bottom or keep on right, and how tall and narrow a window has to be before it switches.                                                                                                                                                                                                                                                                                                                                                                                                        |
| **Search Google for selected text**                  | Right-click selected text and choose **Search Google for "…"** to look it up in your default browser.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| **Scenario and lorebook links open in Story Writer** | Clicking a link to a NovelAI `.scenario` or `.lorebook` file in a chat opens it with the app Windows has for that type (Story Writer, which imports it in Edge) instead of showing its text in the files panel. Only when the chat's computer is this one; from the phone or another computer it still opens in the files panel. Ctrl+click and the right-click menu still open it in your editor.                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| **Machine load in the thread header**                | The CPU, RAM, GPU and VRAM use of the computer the thread runs on sit in the thread header, right of the title, so on another device you see your PC's load. CPU and GPU are 10-second averages, updated every 5 seconds; a number turns amber at 85% and red at 95%. Hover for each one's last 2 minutes. GPU and VRAM need an NVIDIA card; a narrower window shows only the bars, and a narrow one only the busiest reading.                                                                                                                                                                                                                                                                                                                                                                                                                          |
| **Changed words in diffs**                           | In a `diff` code block in chat, when a line was edited, the exact words that were removed or added get a stronger red or green background, so a one-word change in a long paragraph stands out. Lines that were only added or only removed keep their plain colors. For Markdown and text files (named in the diff's `--- a/file.md` / `+++ b/file.md` header), each edited line shows once instead of twice: the removed words struck through in red sit right next to the added words in green, so long paragraphs aren't repeated. The **Diff panel** shows Markdown and text files this way too; the button beside a file's name switches that file back to the usual diff and again to one line.                                                                                                                                                   |
| **Agents know if you're at the computer**            | A prompt you send from the app carries a short note that the agent reads and the chat doesn't show: whether you sent it from the computer the agent runs on or from another device, such as your phone. The server decides this from where the connection comes from, so a client can't claim it. An agent can then hold back from things that would get in your way while you're at that computer (stealing focus, restarting apps) and just go ahead when you're away. Slash commands, scheduled tasks and messages from other agents don't get the note.                                                                                                                                                                                                                                                                                             |
| **For agents sections folded**                       | A reply split into a **For agents** part (full detail for other agents) and a **For Ryan** part shows the For agents part folded shut once the reply finishes, so you read the short part first. Click the **For agents** row to unfold it. The heading can be any level and may carry bold or emoji; the fold ends at the For Ryan heading or the next heading of the same or higher level. Copying the message still copies everything.                                                                                                                                                                                                                                                                                                                                                                                                               |
| **Auto worktree**                                    | Off by default. Turn it on under **Settings → Worktrees → Auto worktree** (on the phone too: Settings › Worktrees), and pick the model it uses there (or leave it on the text generation model). A new thread's workspace button then reads **Auto**: when you send the first message, a model reads it along with the project's unsettled threads and starts the thread in the current checkout or a new worktree. So a feature you start while another chat edits the project folder gets its own worktree, and a quick question stays in the checkout. Picking Current checkout or New worktree yourself still wins; pick Auto in the same menu to hand it back. On the phone, the workspace button steps through Auto, current checkout and new worktree. If the model fails or takes over 15 seconds, the thread starts in your default workspace. |

Auto worktree now shows **Choosing where to work…** while it decides. The outcome stays under your first message; open **Details** to see why it chose the project folder or a new worktree, or why it kept the default after a failed choice. Worktree creation is announced only after the choice.

### On your phone (Android)

The same features come to the Android app: next-prompt buttons (tap to add, tap again to remove), `options` blocks as buttons, ballots filling the message box (swipe back to the top of a long page and keep going to scroll the chat), Previous / Next prompt buttons, the New thread button setting, step counts, shimmering titles, frontmatter tables, changed words in diffs (one-line edits for Markdown files), folded For agents sections, the Catch me up button, and Edge voices for read aloud. Tap a ballot screenshot to zoom in the full-screen viewer. Returning to the ballot keeps the screenshot fitted to its frame. Plus these phone-only additions:

| Feature                           | What it does                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| --------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Choose a project one-handed**   | When Compose asks for a project, the sheet opens with **No project** at the bottom and your most recently active project just above it. Scroll through older projects without moving Search or Add. Drag the handle up for more room or down to shrink the sheet.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| **Settle from the thread**        | A checkmark in the open thread's header settles it and goes back to the list, with Undo for 10 seconds. On a settled thread the checkmark un-settles it. The header's ⋮ menu holds Files, Git and Terminal plus every action the thread's list row offers, in the same order.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| **Android thread header**         | On phones, the title wraps across two lines. Tap it to read the full title and thread details. Tap outside the dialog or press **OK** to close it. Tap the project above it for the machine, files, Git and terminal. Thread actions stay in ⋮.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| **Pinned threads sidebar**        | Pinned threads leave the top of the thread list for their own sidebar. Swipe right on the list, or tap the pin button left of the logo, to slide it in from the left; tap the strip beside it, swipe it back left, or press Back to return to the list. A number on the pin button counts the pinned threads waiting on you: a finished run you haven't opened, a question, approval or request, or a failure. Pinned threads still show up in search results.                                                                                                                                                                                                                                                                                                                                                          |
| **Working drawer on Android**     | Tap Working at the bottom of the thread list to open it halfway. Drag the handle up for the full list or down to hide it. Go back from a working thread to see just that row above the bottom controls, with your usual highlight. Tabs and Stacked boxes keep their separate shelves.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| **Back to where you were**        | Back keeps your place in the list. The thread you just left pulses three times in your theme’s accent color over 2.25 seconds if it’s visible. In **Settings → Workspace**, choose the number of pulses, speed, and rounded or edge-to-edge fill. Choose **Off** to stop highlighting, or enable **Scroll to the last thread** to follow a thread that moved.                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| **Threads already caught up**     | While the app is open, it keeps your 30 most recently active unsettled threads in sync, so opening one shows its latest messages straight away instead of "Syncing messages…". It stops when you switch to another app; notifications cover that.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| **Model name always shown**       | The model button in the message box shows the model's name (such as Opus 5.5) next to its icon even when the box isn't focused, so you can tell at a glance which model the next message goes to.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| **Scheduled tasks in the thread** | A thread with scheduled tasks ends with one line, such as "Next tomorrow 8:00 AM · Check the overnight run · +4". It is part of the chat, so it shows only at the bottom and takes no room above the message box. Tap it for a sheet listing that thread's tasks, soonest first, each with a pause switch and **Run now**; editing and deleting stay in **Settings → Scheduled tasks**. Threads without scheduled tasks look as before.                                                                                                                                                                                                                                                                                                                                                                                 |
| **Bottom pill**                   | The scroll-to-end arrow is a pill labelled **Bottom**, so it can't be mixed up with the ↓ Next prompt button beside it.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| **Start at my last prompt**       | Opening a chat shows your last prompt at the top, and a prompt you send stays there while the reply is written below it. **Bottom** follows the reply again. On by default; turn it off under **Settings → Chat → Reading replies**.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| **Start without a project**       | A new thread's heading has an "or start without a project" link under it, as on desktop: one tap instead of two.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| **Share into a thread**           | In any app, tap **Share** and pick Promptician to send a link, text or photo to it. A screen lists your recent threads, with **No project** and your projects below for a new thread; type to search. Picking a thread puts what you shared in its message box (photos attached) and opens it; nothing is sent until you press Send. If the phone isn't connected to your PC, the screen says so.                                                                                                                                                                                                                                                                                                                                                                                                                       |
| **Quicker thread filters**        | The filter button above the thread list shows every environment and project in its first menu, so filtering takes two taps instead of three. On Android, look for the project icons. When filtering, tap the funnel twice in the same spot to choose **Show all threads** and clear both filters.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| **Android's digital assistant**   | Pick Promptician under Android's **Default apps → Digital assistant app**. Then the assistant gesture (such as holding the side button) starts a live voice call in Focus in a new No project thread. If no connected PC offers No project threads, it opens the new-thread screen instead.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| **GPT-Live voice**                | Start a call in a thread with your ChatGPT Pro sign-in through Codex. On Android, a new project chat set to create a worktree asks before starting voice in the current checkout. Send a message first to create the worktree. Wait for the ready chime before speaking. On Android, the lowest call volume or zero media volume silences GPT Live without muting your mic. Use Focus to talk hands-free, Dock to keep working or Transcript to follow the conversation. Switch views without reconnecting. Voice and chat can tell which app and operating system sent your request, even when your phone connects to a Windows PC. New threads take their title from your first spoken request. Voice never falls back to a paid API key. Spoken work requests require the same Codex connection in the thread.       |
| **Voice briefings**               | Off by default; turn it on under **Settings → Voice → Voice briefings**. The phone then says out loud when a thread finishes or needs you ("Fix the login page finished.", or "… is asking you something:" and the question), in your Read aloud voice, even with the screen off. It stays quiet during calls, on silent or vibrate, in Do not disturb, and for the thread you have open. While the app is on screen it then listens briefly and puts what you say in that thread's message box; turn on **Send my spoken answer** to have a clear answer (two or more words, empty message box, a finished or failed thread) sent instead, and it says "Sent" or "Left as a draft". A notification with a **Turn off** button shows while it is on.                                                                    |
| **Dictation style**               | On Android, on-device dictation shows new words in the voice bar as you speak by default. Choose **Settings → Voice → When I finish** to hide the preview. Options include quick fixes on the phone (join sentences split by pauses, question marks only for questions, remove "um" and "uh"); and an AI cleanup on your PC when you finish that re-punctuates with the whole recording as context, with switches for grammar, stutters, changes of mind (kept by default, so your thinking shows), lists, paragraphs, spoken commands, code words, tighter wording and your own instructions. The checkmark skips the cleanup; talk mode skips it on its own.                                                                                                                                                          |
| **Machine load**                  | A gauge button in the thread header opens a sheet with the PC's CPU, RAM, GPU and VRAM use; the gauge turns amber or red while one runs hot. A new thread shows the same four as tiles under its heading, with no tap needed.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| **Pause media during dictation**  | On Android, starting the microphone asks other apps to pause. When you stop or cancel, they can resume while Promptician processes your words. Each app decides whether to resume.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| **Feel when to talk**             | On Android, the phone gives one firm buzz when dictation (or talk mode) starts listening, so you know to start talking, and two short buzzes when it stops listening.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| **Send after the cleanup**        | While you dictate, the bar shows two buttons with words on them. **Review** stops and puts the cleaned-up words in the message box for you to read or add to. **Send** stops and sends the cleaned-up text as soon as it is ready (the bar then says "Cleaning up, then sending"). While it says "Cleaning up", the left button reads **Skip cleanup** and keeps your raw words. After tapping Send you can go back to the list or switch apps; it still sends, even for a new conversation. On the PC, the Send button (or Enter) already works this way while you dictate.                                                                                                                                                                                                                                            |
| **Notifications**                 | The phone buzzes when an agent finishes, fails, asks a question or needs approval, even with the app closed, and tapping the notification opens that thread. A run that leaves its thread settled, like a scheduled check that found nothing and settled itself, sends no finished alert. A reminder lists every thread that has waited on you for a while (2 hours unless you change it); opening a thread restarts its wait, and settled, snoozed and archived threads never remind. Turn it on in **Settings → Notifications**, which also has the reminder time and a test button. Alerts, finished and reminders are separate Android notification categories, so each can be silenced on its own. The PC sends them through Google's Firebase with a key you add once ([FORK.md](./FORK.md#phone-notifications)). |
| **Updates itself**                | On Wi-Fi (any connection Android doesn't call metered) the app downloads the newest release, checks it, and installs it when you leave the app. If Android needs a tap, it asks when you come back. Allow "Install unknown apps" for it once, when it asks. To update now, tap **Settings → Check for updates**, then **Update to …**: it downloads (on any connection) and installs, then reopens, or shows an "Updated" notification to tap when Android doesn't allow that.                                                                                                                                                                                                                                                                                                                                          |

**Codex weekly resets.** With phone notifications enabled, the running PC app checks every five minutes and sends an alert with your remaining allowance when it detects a weekly reset.

Talk mode and voice briefings speak through a small speech service on the paired PC (port 3776 over Tailscale), which can start reading a reply while it is still being written. It works over a direct Tailscale connection, not a relay. Details in [FORK.md](./FORK.md#phone-app).

### Fixes

**Thread notifications** in Settings → Notifications has one menu for silent system alerts, alerts with sound, sound alone, a chime when another thread finishes, or Off. Use **Test** to try your choice. System alerts appear while the app is in the background. Choose which events to include and whether to show thread names and previews. In-app notifications have their own switch.

- **Dictate a quote comment on Android.** Open a quote in your draft, tap the microphone in **Comment**, then tap the checkmark to review the text. Tap × to cancel. Nothing sends automatically.
- **Settle stays in place on the phone.** The machine load gauge keeps its spot in the thread header and stays dimmed until readings arrive.
- **Phone app no longer crashes after pairing.** MT Code's computer-task code needs `crypto.getRandomValues`, which the phone's JavaScript engine lacks; this build supplies it.
- **Settling a waiting question can't send the agent a blank answer.** Stop withdraws the question properly instead of answering it empty.
- **Copy buttons work in inline pages on the phone.**
- **Long dictations on Android no longer cut off.** A dictation of a few minutes used to stop with "Speech recognition fell behind capture." Now you can talk up to the 5-minute limit even when the phone's speech recognition runs slower than you talk; it keeps transcribing the rest after you stop.
- **Links point at this fork.** If the desktop app fails to start, its "Download and reinstall" and "File a bug report" links go to this repository, so reinstalling can't swap in MT Code and switch your updates to MT Code's releases. If you choose to file a report from **Triage an issue** in the command palette, it goes to this repository's issues. The phone set-up QR code and the **Android** button in **Settings → About** lead to this fork's releases, where the APK is, instead of the official T3 Code app's store page.

### Automatic routing with Astra

Set `astraRouting` to `true` in the server's settings to opt in. This allows GPT-6.3 Astra to share task context and repository access with your signed-in Claude and Google accounts. The same server handles desktop and phone requests. Keep paid overages disabled with each provider if you need a hard spending cap.

Astra decides when a helper would be useful. For automatic requests (`delegate_task` with only `model: "auto"` in the target), the server prefers Opus 5.5 for implementation and review, and Gemini 4 Neon for design, research and tests. The child title shows the reason. Automatic research helpers share the parent folder, including uncommitted files, and are instructed to leave it unchanged. They can work outside Git repositories. Other automatic helpers get separate Git worktrees based on the parent commit. Commit any changes they need first. Explicit model selections keep their usual behavior.

Astra compares weekly usage with the fraction of each subscription week that has passed. It favors a helper more than 5 percentage points behind pace. More than 5 points ahead, a helper is eligible on about one in four requests. More than 10 points ahead, it pauses until time catches up. A timed weekly allowance can run down to its last whole percent. Other limits, including sessions and weeks without a reset clock, keep a 20% reserve. Astra skips missing usage, readings over 15 minutes old and limits awaiting refresh after reset. If neither qualifies, Astra is instructed to work locally. The router only considers the built-in subscription accounts.

For spare capacity, approve a recurring scheduled task by prefixing its title with `[spare] ` and choosing its model. Each scheduled occurrence requires at least 50% remaining on that model. Otherwise the scheduler records the reason and tries the next slot. Use a self-contained task that can safely repeat, such as checking new changes for missing tests. Manual runs, one-off schedules and webhooks keep their normal behavior.

## Download

Get the newest release from **[GitHub Releases](https://github.com/ryankhart/promptician/releases/latest)**:

- **Windows** (x64): `Promptician-<version>-x64.exe`
- **Android**: `Promptician-<version>.apk`, sideloaded. A new release gets its APK about half an hour after it appears; if the newest one has none yet, take the newest release that lists a `Promptician-<version>.apk` from [the releases page](https://github.com/ryankhart/promptician/releases). It installs as a separate app named "Promptician", next to the official T3 Code app, and pairs with the desktop app like the official one does.

There are no macOS or Linux builds. The Windows installer is unsigned: if SmartScreen warns, choose **More info → Run anyway**.

The desktop app updates itself from this repository's releases. It checks 15 seconds after it starts and then every 4 hours. Heads-up: when it finds a new release, it downloads it, then installs it and restarts by itself, which stops any agent runs in progress.

Because it uses MT Code's app identity and data folder, it replaces MT Code rather than installing beside it. Your MT Code threads, settings and projects carry over. It does install beside official T3 Code, which uses `~/.t3`.

Updating from a build before 0.1.6804, when the program file was still `T3 Code.exe`? A Windows Firewall rule that names the old file stops applying, so a phone can lose its connection, and a taskbar pin may need re-pinning: see [Upgrading from a build named T3 Code](./FORK.md#upgrading-from-a-build-named-t3-code).

## Before you start

The app drives agents you already have. Install and sign in to at least one provider CLI:

- Claude: install [Claude Code](https://claude.com/product/claude-code) and run `claude`
- Codex: install [Codex CLI](https://developers.openai.com/codex/cli) and run `codex login`
- Cursor: install [Cursor CLI](https://cursor.com/cli) and run `agent login`
- Grok Build: install [Grok Build CLI](https://x.ai/cli) and run `grok login`
- OpenCode: install [OpenCode](https://opencode.ai) and run `opencode auth login`
- Kiro, Pi, Muse Code, fx and Antigravity work too; see [MT Code's setup list](https://github.com/munimtechnologies/mtcode#before-you-start).

Your existing subscriptions are used directly. Nothing here sells anything, adds accounts, or sends your work anywhere except to the providers you use.

## How it stays up to date

Every four hours a GitHub Actions pipeline checks for a new MT Code release. When there is one, it re-applies this fork's commits on top, runs the tests for the files those commits touch, builds the Windows installer, checks each fork feature is inside it, and only then publishes a release. If anything fails up to that point, nothing is published and installed copies stay as they are. The Android APK is built next from the same commit and attached to that release about half an hour later. If the Android build or its checks fail, the Windows release stays and has no APK; the phone app keeps the version it has, and the newest APK is on the last release that lists one. When MT Code or T3 Code ships its own version of a fork feature, the fork's copy is dropped.

The full explanation, including branches and version numbers, is in [FORK.md](./FORK.md).

## Documentation

- What MT Code adds over T3 Code, and its docs list: [MT Code's README](https://github.com/munimtechnologies/mtcode#readme)
- T3 Code itself: [T3 Code's README](https://github.com/pingdotgg/t3code#readme) and [docs](https://github.com/pingdotgg/t3code/tree/main/docs)
- User guides shipped with this build: [docs/user](./docs/user) (remote access, keyboard shortcuts, permission modes, and more)
- How this fork is built and released: [FORK.md](./FORK.md)
- Building from source: start at [docs/internals/overview.md](./docs/internals/overview.md)

## Reporting problems

This is a one-person fork, public in case the features help someone else; there's no support promise. Problems with a feature listed above belong in [this repository's issues](https://github.com/ryankhart/promptician/issues). Please don't report this fork's problems to [MT Code](https://github.com/munimtechnologies/mtcode/issues) or [T3 Code](https://github.com/pingdotgg/t3code/issues); check first that the problem also happens in their own builds.

## Credits

All the hard work is [T3 Code](https://github.com/pingdotgg/t3code)'s and [MT Code](https://github.com/munimtechnologies/mtcode)'s. This fork exists because both are truly open. Licensed like MT Code: [Apache 2.0](./LICENSE), with T3 Code's parts under [MIT](./LICENSE-MIT); see [NOTICE](./NOTICE).
