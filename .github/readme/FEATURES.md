# Promptician feature guide

[Back to Promptician](../../README.md) · [Download and pair](../../README.md#get-started)

Find what Promptician adds to MT Code. Use the headings below or search this page for a setting.

- [Write and answer prompts](#write-and-answer-prompts) · [Ballots](#ballots) · [Jump between prompts](#jump-between-your-prompts)
- [Manage threads](#manage-threads) · [Needs you](#needs-you) · [Thread layouts](#six-thread-list-layouts)
- [Android](#android) · [Share a recording](#share-a-recording) · [Read aloud](#read-aloud)
- [Workspace and tools](#workspace-and-tools) · [Automatic routing with Astra](#automatic-routing-with-astra)
- [Agent setup](#agent-setup) · [Troubleshooting](#troubleshooting)

## Write and answer prompts

### File links in sentences

On mobile, descriptive file links keep their wording and wrap with the sentence. Tap the linked words to open the file. Filenames and paths still appear as compact chips.

### Tables that fit the chat

Markdown tables wrap long cell text to fit the message width, leaving short columns compact. When there are too many columns to read comfortably, swipe sideways to see the rest.

### Next-prompt buttons

After a run, up to four buttons float above the message box with likely next messages. Click one to add it to your message, click another to add that too, and click again to take one back out. Nothing is sent until you press Send.

<p align="center">
  <img alt="Clicking next-prompt buttons adds each line to the message box, and clicking one again removes it" src="./fork/next-prompt-buttons.gif" width="760">
</p>

- An agent can end its reply with a fenced `options` block, one next message per line. The app hides the block and shows the lines as buttons, instead of a multiple-choice pop-up that covers half the window.
- With the Labs **Suggest next prompt** switch on, the provider's own guess and a small model's picks show up too, including skills and slash commands (a slash command goes first, where it runs).
- **Tab** takes the first suggestion you haven't picked yet, **Escape** hides them.

### Grey text finishes your prompt

Pause while typing a message and grey text after the cursor suggests how to finish it, the way a phone keyboard or code editor does. Press **Tab** or click it to take it (on the phone, tap it), **Escape** to hide it, or just keep typing: matching letters eat into it, anything else clears it.

- When a suggestion repeats your last sentence, you see only the new words.
- It asks the same small model that names your threads, with the thread's last message and reply as context, once per pause. Expect it a few seconds after you stop.
- Switch it off in **Settings > Labs > Complete prompts as you type**. The phone shows it on Android only.

### Answer questions while reading earlier messages

Selecting an answer by click, tap or number key keeps it editable. Use the composer to advance or submit when you’re ready.

On desktop and Android, the agent's question scrolls with the chat. Once it's out of view, tap **Answer** to open it where you're reading. Scroll the conversation again to minimize it. Your choices and draft answer stay with the question.

On mobile, long answers wrap so the checkmark stays visible at the end of the row. On Android, scroll to the end of a long question to see the full **Submit answers** button below the custom answer field.

### Ballots

When an agent shows you choices as an inline page, selected toggle buttons have an inner outline. Tap **Done** to put your picks into that thread's message box. Review the text and press **Send** yourself.

<p align="center">
  <img alt="Ticking choices on an inline page and pressing Done fills the message box with the picked items as a list" src="./fork/ballot.gif" width="755">
</p>

Selections and comments in standard ballot fields save automatically on this device. Switch threads or open the ballot full screen and your answers follow you. You can press Done without reselecting a saved choice. Done appends your answers to your draft and leaves it for you to send. Ballot answers, citations, next-prompt suggestions and template prompts each get a blank line between them and the rest of your draft.

**For custom ballots.** Custom widgets can save JSON with `window.t3Ballot.save(value)` and restore it from the `t3-ballot-restored` event’s `detail`. Older custom widgets may reset.

For agent authors: an `html_render` page calls `t3Compose(text)`, which only adds text, only after a real click, and only to the thread the page is in.

### Jump between your prompts

On Android, scroll a chat and a short column of marks appears at its right edge: up to eight nearby prompts, with the one you're reading highlighted, and a bar at the bottom for the latest response. Tap a mark to jump to that prompt. Or drag along the column: the chat follows, the phone ticks at each prompt and a bubble previews it. Hold the top mark, or the last mark above the bar, to keep moving through older or newer prompts. It fades about two seconds after you stop. To switch sides, open **Settings → Appearance → Prompt navigation**.

On desktop, the left margin shows the prompt marks and both arrows. Select a mark to jump directly, use the arrows to move one prompt at a time, or select the underlined arrow to return to the bottom.

### Quote a reply

While you draft a reply, a soft highlight in your theme’s color marks each passage you’ve quoted. Remove a quote to clear its mark. Sending or clearing the draft removes the highlights.

- **Cite & dictate.** Select text in a reply on desktop or mobile and choose **Cite & dictate**. On Android, **Cite** and **Cite & dictate** sit beside the highlighted line in light and dark themes. Tap **More** for Android’s selection menu. Pause as long as you need, then press **Done** to add your spoken comment to the draft without sending it. Both **Cite** and **Cite & dictate** separate the quote from surrounding paragraphs and leave no extra blank lines at the end.
- **Dictate a quote comment on Android.** Open a quote in your draft, tap the microphone in **Comment**, then tap the checkmark to review the text. Tap × to cancel. Nothing sends automatically.

## Manage threads

- **Settled worktrees** Promptician waits 10 minutes by default before cleaning up eligible worktrees, including unchanged ones. Unsettle during that window to cancel settled cleanup. The branch and chat stay available, and sending another prompt can recreate the checkout. Choose **Settings → Worktrees → Cleanup → Advanced → Delete settled worktrees** to change the delay or turn it off.

### Needs you

The inbox button at the top of the sidebar shows how many threads need you. Its badge shows the count up to 99, then **99+**. Click it for every thread waiting on you, across all projects whatever the filter shows: questions, approvals and guest requests first, then failed runs and usage limits, then finished runs you haven't opened, the longest-waiting first in each group. Each line shows why it waits, its project and for how long; click one to open it. Settled and snoozed threads never show, and the thread you have open leaves the list straight away. Turn it off in **Settings → Workspace → Needs you button**. The Android app has the same button in the thread list bar, before search (**Settings → Workspace → Needs you button**).

### Summarize thread

After more than three days of inactivity, tap **Summarize thread** at the bottom of a chat. The thread title model recaps the current goal, decisions that still matter, where you left off and anything waiting on you.

- It uses the latest available compaction summary and subsequent messages, or saved messages when the provider supplies no summary. Very long chats may only fit in part.
- Only you see the brief. It doesn't start a turn or change the conversation. Close it with **×**.
- If the small model can't answer (a provider that's signed out, say), the brief says so in plain words instead, with a **Try again** link.
- Change the delay (0–90 days) or switch it off in **Settings > Labs > Summarize thread**. It's on the phone too.

### Working, Snoozed and Settled docked in one tray

Working, Snoozed and Settled threads sit together in one raised card at the bottom of the sidebar, with small uppercase headers, so a long thread list no longer runs straight into them. Each running thread gets a thin blue bar on its left edge.

<p align="center">
  <img alt="The sidebar's Working, Snoozed and Settled shelves in the dark and light themes, with blue bars beside running threads" src="./fork/sidebar-tray.png" width="528">
</p>

### Stuck threads say Stalled

A thread that still says Working but whose agent hasn't done anything new (no message, tool call or other step) for 10 minutes now says **Stalled** with a warning triangle, and its timer counts how long it has been quiet. The Working header in the tray shows how many are stalled, so you see it even with the shelf folded. The flag goes away as soon as the agent does something or the run ends. Threads waiting on your answer or approval, or on their subagents, never count. One command that runs longer than the limit counts as quiet even while it prints output, because that output isn't saved until the command ends, so a long build can show Stalled too. Change the 10 minutes or turn it off in **Settings → Threads → Stalled threads**. The Android app flags the same threads in its list, and its Working shelf header shows the same stalled count.

### Six thread list layouts

On Android phones, the thread list and each chat scroll under a straight, full-width header edge.

In **Boxes**, the thread list scrolls independently so the Working shelf stays in view even with a long inbox.

Lots of pinned threads can push the rest of the list off screen. **Settings → Workspace → Thread list layout** offers six ways to lay out the sidebar, each with a small sketch, and each device keeps its own pick: **One list** (the usual list, still the default), **Clearer list** (pinned threads in a tinted band you can fold, scrolling independently in up to 40% of the list so Threads stays visible), **Stacked boxes** (pinned, the rest, and Working/Snoozed/Settled in their own scrolling boxes; drag the borders to resize them and double-click a border to reset it), **Tabs** (Pinned · Threads · Shelves, with counts), **Pinned chips** (pinned threads as small chips above the list, limited to a set number of lines), and **Pinned drawer** (like the phone: pinned threads leave the list and open in a panel from the pin button that takes the sidebar toggle's place, with a badge for pinned threads that need you). Pinned and Threads both put recent updates first. Pinning a conversation brings it to the top of Pinned, and new activity moves it up again. The Android phone app has the same six in **Settings → Workspace → Thread list layout** (Pinned drawer stays its default; drag a box border to resize, double-tap it to reset); iPhone and tablets keep today's list.

### Every thread action in the thread header

Settle, Snooze and Pin buttons sit at the top of the open thread and show when they're on. **⋯** holds every action from the thread's sidebar menu (rename, regenerate title, new thread on this branch, filter the sidebar by this project, archive, copy and the rest) plus **Find in thread**, so closing the sidebar loses nothing. An unsent draft's ⋯ matches its sidebar row too. If Snooze is greyed out, hover it to see why.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./fork/header-dark.png">
    <source media="(prefers-color-scheme: light)" srcset="./fork/header-light.png">
    <img alt="The thread header with Settle, Snooze and Pin buttons, and its ⋯ menu open: Find in thread, New thread on master, Pin, Settle, Snooze, Rename, Regenerate title, Mark unread, Filter by weather-dashboard, Auto-settle behavior, Copy, Project settings, Archive and Delete" src="./fork/header-dark.png" width="760">
  </picture>
</p>

### Titles shimmer while they regenerate

Ask for a new title and the old one shimmers until the new one lands. Renaming a thread or regenerating its title keeps its place in the sidebar, even when pinned.

<p align="center">
  <img alt="Right-clicking a thread, choosing Regenerate title, the title shimmering, then changing to a new one" src="./fork/title-regenerate.gif" width="414">
</p>

### Notifications

**Thread notifications** in Settings → Notifications has one menu for silent system alerts, alerts with sound, sound alone, a chime when another thread finishes, or Off. Use **Test** to try your choice. System alerts appear while the app is in the background. Choose which events to include and whether to show thread names and previews. In-app notifications have their own switch.

## Android

The same features come to the Android app: next-prompt buttons (tap to add, tap again to remove), `options` blocks as buttons, ballots filling the message box (swipe back to the top of a long page and keep going to scroll the chat), the [prompt rail](#jump-between-your-prompts), the New thread button setting, step counts, shimmering titles, frontmatter tables, changed words in diffs (one-line edits for Markdown files), collapsible technical details, the Summarize thread button, and Edge voices for read aloud. Tap a ballot screenshot to zoom in the full-screen viewer. Returning to the ballot keeps the screenshot fitted to its frame.

### Adjust reasoning on Android

Tap **−** or **+** beside the model name to move one level at a time. The
choices come from the selected model, including Max and Persistent when
available. Tap the name for favorites and full settings. **Usage limits**
appears beside the model when available. Use **+** beside the text field
to attach files or photos.

### Share a recording

On mobile, pick a recording up to 4 GB with **Photo or video** and send it with your request. Keep the app open during upload. Large videos retry interrupted chunks. The server keeps the original and uses FFmpeg and the installed speech model to index narration and screen changes for MP4, MOV, MKV and WebM. A video-capable agent can review overlapping sections and revisit earlier moments. If indexing is unavailable, the original still reaches the agent.

When you start a thread with a recording, the agent can get to work while the temporary title stays in place. Promptician waits for transcription to finish, then uses your narration and any typed message to name the thread. If you rename it yourself, your title stays.

### Android home screen widgets

Long-press the home screen and open **Widgets → Promptician**. **Subscription Limits** lets you select and order the limits your accounts report. **Needs Your Attention** filters requests and unread results by project and environment. **System Monitor** follows one computer, even when you switch computers in the app. Add a second copy to watch another PC.

Open Promptician to refresh the readings. Choose **Settings → Appearance → Widget defaults** to set the theme and layout for all widgets, or override either setting when configuring a widget.

### Threads and sharing

- **Choose a project one-handed** When Compose asks for a project, the sheet opens with **No project** at the bottom and your most recently active project just above it. Scroll through older projects without moving Search or Add. Drag the handle up for more room or down to shrink the sheet.
- **Settle from the thread** A checkmark in the open thread's header settles it and goes back to the list, with Undo for 10 seconds. On a settled thread the checkmark un-settles it. The header's ⋮ menu holds Files, Git and Terminal plus every action the thread's list row offers, in the same order.
- **Android thread header** On phones, the title wraps across two lines. Tap it to read the full title and thread details. Tap outside the dialog or press **OK** to close it. Tap the project above it for the machine, files, Git and terminal. Thread actions stay in ⋮.
- **Pinned threads sidebar** Pinned threads leave the top of the thread list for their own sidebar. Swipe right on the list, or tap the pin button left of the logo, to slide it in from the left; tap the strip beside it, swipe it back left, or press Back to return to the list. A number on the pin button counts the pinned threads waiting on you: a finished run you haven't opened, a question, approval or request, or a failure. Pinned threads still show up in search results.
- **Working drawer on Android** Tap Working at the bottom of the thread list to open it halfway. Swipe up anywhere in the drawer to expand it, then keep scrolling through working threads. Pull down past the first row to reveal your other chats. Go back from a working thread to see just that row above the bottom controls, with your usual highlight. Undo appears below Working and temporarily takes the place of any disk warning or update notice. Tabs and Stacked boxes keep their separate shelves.
- **Back to where you were** Back keeps your place in the list. The thread you just left pulses three times in your theme’s accent color over 2.25 seconds if it’s visible. In **Settings → Workspace**, choose the number of pulses, speed, and rounded or edge-to-edge fill. Choose **Off** to stop highlighting, or enable **Scroll to the last thread** to follow a thread that moved.
- **Threads already caught up** While the app is open, it keeps your 30 most recently active unsettled threads in sync, so opening one shows its latest messages straight away instead of "Syncing messages…". Only the chat you are reading gets foreground priority on your computer. Syncing stops when you switch to another app and notifications take over.
- **Model name always shown** The model button in the message box shows the model's name (such as Opus 5.5) next to its icon even when the box isn't focused, so you can tell at a glance which model the next message goes to.
- **Scheduled tasks in the thread** A thread with scheduled tasks ends with one line, such as "Next tomorrow 8:00 AM · Check the overnight run · +4". It is part of the chat, so it shows only at the bottom and takes no room above the message box. Tap it for a sheet listing that thread's tasks, soonest first, each with a pause switch and **Run now**; editing and deleting stay in **Settings → Scheduled tasks**. Threads without scheduled tasks look as before.
- **Bottom pill** The scroll-to-end arrow is a pill labelled **Bottom**, so it can't be mixed up with the ↓ Next prompt button beside it.
- **Start without a project** A new thread's heading has an "or start without a project" link under it, as on desktop: one tap instead of two.
- **Share into a thread** In any app, tap **Share** and pick Promptician to send a link, text or photo to it. A screen lists your recent threads, with **No project** and your projects below for a new thread; type to search. Picking a thread puts what you shared in its message box (photos attached) and opens it; nothing is sent until you press Send. If the phone isn't connected to your PC, the screen says so.
- **Quicker thread filters** The filter button above the thread list shows every environment and project in its first menu, so filtering takes two taps instead of three. On Android, look for the project icons. When filtering, tap the funnel twice in the same spot to choose **Show all threads** and clear both filters.

- **Machine load** A gauge button in the thread header opens a sheet with the PC's CPU, RAM, GPU and VRAM use; the gauge turns amber or red while one runs hot. A new thread shows the same four as tiles under its heading, with no tap needed.

### Voice and dictation

- **Android's digital assistant** Pick Promptician under Android's **Default apps → Digital assistant app**. Then the assistant gesture (such as holding the side button) starts a live voice call in Focus in a new No project thread. If no connected PC offers No project threads, it opens the new-thread screen instead.
- **GPT-Live voice** Start a call in a thread with your ChatGPT Pro sign-in through Codex. On Android, a new project chat set to create a worktree asks before starting voice in the current checkout. Send a message first to create the worktree. Wait for the ready chime before speaking. On Android, the lowest call volume or zero media volume silences GPT Live without muting your mic. Use Focus to talk hands-free, Dock to keep working or Transcript to follow the conversation. Switch views without reconnecting. Voice and chat can tell which app and operating system sent your request, even when your phone connects to a Windows PC. New threads take their title from your first spoken request. You can add a spoken correction while the agent works. Ask for progress or the latest answer, even after reconnecting. Repeating the same pending request will not send it twice. Voice never falls back to a paid API key. Spoken work requests require the same Codex connection in the thread.
- **Voice briefings** Off by default; turn it on under **Settings → Voice → Voice briefings**. The phone then says out loud when a thread finishes or needs you ("Fix the login page finished.", or "… is asking you something:" and the question), in your Read aloud voice, even with the screen off. It stays quiet during calls, on silent or vibrate, in Do not disturb, and for the thread you have open. While the app is on screen it then listens briefly and puts what you say in that thread's message box; turn on **Send my spoken answer** to have a clear answer (two or more words, empty message box, a finished or failed thread) sent instead, and it says "Sent" or "Left as a draft". A notification with a **Turn off** button shows while it is on.
- **Live desktop dictation** A soft chime means the microphone is ready. A lower chime means it stopped listening, including when you cancel or the microphone disconnects. With **Streaming transcription** enabled and a compatible speech model, words appear above the recording controls as you speak. Lighter words may still change. The waveform stays visible and the preview leaves your draft untouched until you finish.
- **Dictation style** On Android, starting dictation dismisses the keyboard in the prompt and quote comments. The recording bar stays on one row even with a multiline draft. In chat, on-device dictation shows your words above the controls as you speak by default. The preview grows to four lines, then scrolls to keep the newest words visible. Choose **Settings → Voice → When I finish** to hide the preview. Options include quick fixes on the phone (join sentences split by pauses, question marks only for questions, remove "um" and "uh"); and an AI cleanup on your PC when you finish that re-punctuates with the whole recording as context, with switches for grammar, stutters, changes of mind (kept by default, so your thinking shows), lists, paragraphs, spoken commands, code words, tighter wording and your own instructions. The checkmark skips the cleanup; talk mode skips it on its own.
- **Context-aware cleanup** In Voice settings, turn on AI transcript cleanup and then Context-aware cleanup. The cleanup model receives up to three short excerpts from this chat, the project and model names, and spelling hints. It can distinguish “ask Claude” from “the cat clawed the sofa” in one pass. Turn it off to keep chat excerpts private.
- **Pause media during dictation** On Android, starting the microphone asks other apps to pause. When you stop or cancel, they can resume while Promptician processes your words. Each app decides whether to resume.
- **Feel when to talk** On Android, the phone gives one firm buzz when dictation (or talk mode) starts listening, so you know to start talking, and two short buzzes when it stops listening.
- **Send after the cleanup** While you dictate, the bar shows two buttons with words on them. **Review** stops and puts the cleaned-up words in the message box for you to read or add to. **Send** stops and sends the cleaned-up text as soon as it is ready (the bar then says "Cleaning up, then sending"). While it says "Cleaning up", the left button reads **Skip cleanup** and keeps your raw words. After tapping Send you can go back to the list or switch apps; it still sends, even for a new conversation. On the PC, the Send button (or Enter) already works this way while you dictate.

Talk mode and voice briefings speak through a small speech service on the paired PC (port 3776 over Tailscale), which can start reading a reply while it is still being written. It works over a direct Tailscale connection, not a relay. Details in [FORK.md](../../FORK.md#phone-app).

### Alerts and updates

- **Notifications** The phone buzzes when an agent finishes, fails, asks a question or needs approval, even with the app closed, and tapping the notification opens that thread. A run that leaves its thread settled, like a scheduled check that found nothing and settled itself, sends no finished alert. A reminder lists every thread that has waited on you for a while (2 hours unless you change it); opening a thread restarts its wait, and settled, snoozed and archived threads never remind. Turn it on in **Settings → Notifications**, which also has the reminder time and a test button. Alerts, finished and reminders are separate Android notification categories, so each can be silenced on its own. The PC sends them through Google's Firebase with a key you add once ([FORK.md](../../FORK.md#phone-notifications)).
- **Updates itself** On Wi-Fi (any connection Android doesn't call metered) the app downloads the newest release, checks it, and installs it when you leave the app. If Android needs a tap, it asks when you come back. Allow "Install unknown apps" for it once, when it asks. To update now, tap **Settings → Check for updates**, then **Update to …**: it downloads (on any connection) and installs, then reopens, or shows an "Updated" notification to tap when Android doesn't allow that.

**Codex weekly resets.** With phone notifications enabled, the running PC app checks every five minutes and sends an alert with your remaining allowance when it detects a weekly reset.

## Read aloud

Read aloud skips emoji by default. Turn on **Settings → Voice → Read aloud → Read emoji aloud** on each device to hear their names.

**Rich Narration** lets an agent explain a table or chart in spoken prose while you follow the original graphic. On mobile, narrated table values are highlighted behind the matching cells so the text stays readable. Ask for **Presentation Mode** to narrate a whole reply. In Voice settings under Read aloud, choose literal reading, highlight only, phrase cards or a centered ticker. Adaptive placement uses spare desktop space when available. The playback menu replays a section in any version the agent supplied. Choices are saved on this device. Older replies read as before.

Read aloud follows the spoken words automatically. Scroll or select **Following** to look elsewhere while listening. **Follow along** brings you back. Each new reading follows again. Under **Settings → Voice → Read aloud → Scrolling style**, choose continuous scrolling (the default), one line at a time, or every few lines.

Read aloud (**Settings → Voice → Read aloud**) gets one more choice, **Edge voices**: Microsoft Edge's free natural voices, with each word highlighted as it is read. On Android 8 and later, holding a reply prepares a connection to Microsoft. Your phone sends text directly to Microsoft when you choose Read. If the connection fails before audio arrives, the app tries the same voice through your PC. Long replies start with a short passage so you can listen while the rest loads. Pick a language and voice there. Desktop playback, voice selection and the fallback need [`edge-tts`](https://github.com/rany2/edge-tts) on the PC (`uv tool install edge-tts`).

## Workspace and tools

### Find the chat behind a tool warning

In **Settings → Tools → Needs attention**, select the chat title to open the conversation that reported a startup failure. The row also shows the project when available. A failed start in one chat can appear here even when the tool works in another.

### Check where a push goes

Open the thread’s Details panel on desktop or tap **•••** on your phone.
The Git section shows the default push remote and, for GitHub.com, the
owner, repository and visibility. **Unknown** means visibility could not
be verified. Multiple push URLs also show Unknown. The host uses its
GitHub CLI account and caches a successful lookup for one minute.

### Take turns with local Android emulators

On Windows, the Device panel can use Emulator Turns to queue a local Android emulator before starting or attaching to it. Install the queue at `~/Projects/emulator-turns`, create the empty file `~/.emulator-turns/promptician.enabled`, and restart the server. Shutting down the device returns the turn. Closing the panel alone leaves it running. Agents can use the same emulator name to open the panel, take screenshots and close the panel, even after Android assigns a serial number.

### A violet default theme

The default theme carries the purple chat header into Send and selected threads. Dark mode keeps the reading area nearly black. Light mode uses pale lavender selections. You can still choose another theme in Settings → Appearance.

### Run details

Links to a skill’s `SKILL.md` show the skill folder name in a badge. Select it to open the original file.

A collapsed run shows how many steps it took. Turn on **Show skills when steps are collapsed** in Chat settings to see the skills the agent opened. Each skill starts on its own line beside **Skills**, with long names wrapping in the same column. Select a skill to read its current instructions without expanding the steps. This is off by default.

### Markdown frontmatter as a table

The `---` properties block at the top of a Markdown file shows as a neat table in the file preview instead of raw text.

<p align="center">
  <img alt="The same Markdown file as raw source on the left and as a rendered preview with a properties table on the right" src="./fork/frontmatter-table.png" width="672">
</p>

### Other settings and shortcuts

- **Desktop names in Sharing & access** New desktop sessions include the connecting computer’s hostname, for example `Promptician Desktop (workstation)`. A custom pairing label takes priority. Existing sessions keep their saved labels.
- **Unified Settings layout** Desktop, web and Android Settings now share the same five groups (**Preferences**, **Agents**, **Code**, **Connections**, **System**), with dedicated **Workspace** and **Notifications** pages, tabbed **Extensions**, **Browser & devices** and **Computer & capture** views on desktop/web, a pinned sidebar search bar, and scope pickers shown only where project or environment scope applies.
- **Chrome extensions in the built-in browser** Add extensions from the Chrome Web Store with the toolbar's Extensions button. Toolbar ones such as Bitwarden get their own button with their popup. Each browser profile has its own, and they update themselves.
- **Settle a thread that's asking a question** Settling used to fail while the agent waited on a multiple-choice question. Now Settle dismisses the question, stops that run and settles, from any entry point (sidebar, header, shortcut, phone). Approvals still block Settle.
- **File a chat after project creation** When authorized, a full-access agent in No project can request filing its own chat when registering a local folder. Filing waits for a successful idle turn. A restart, later work, a bound schedule or a changed destination can cancel it. The chat keeps its scratch folder and files. The next turn uses the new project settings with a fresh provider session. Use Move to project to change workspace manually.
- **New thread button setting** On desktop, the sidebar picker opens below New thread. No project comes first, followed by recently used projects. Search at the bottom or choose a project directly. You can change computers on the draft before sending. **Settings → General → New thread button**: "No project" makes New thread start a scratch thread straight away instead of opening the project picker. Shift+click still starts in the current project.
- **Tab bar options** The tabs along the top of the window are optional: **Settings → Workspace → Navigation → Tab bar** turns them off, and the top bar shows the project and thread title instead (the sidebar still lists every thread). Right-click any tab and choose **Hide tab bar** to do the same from there, with an Undo. While the bar is on, **New thread tab** hides the + tab and **Tab limit** (5, 10 or 20) closes the least recently used tabs when a new one opens past the limit; pinned tabs and the current thread stay open.
- **Left-aligned chat and custom width** The **Chat layout** button at the top of a thread keeps the chat at the left edge of its pane instead of the middle, so it stays put when the browser or another side panel opens or closes. Its slider sets how wide the chat can grow, anywhere between and beyond the Comfortable, Wide and Full presets. Both are also under **Settings → Workspace**.
- **Side panel on top in tall windows** On a vertical monitor, or any window at least 768 px wide and at least as tall as it is wide, the browser, files and other side panel tabs open in a full-width strip across the top of the window, and the thread list and chat move down below it. Drag its bottom edge to resize it. **Settings → Workspace → Side panel in tall windows** picks top, bottom or keep on right, and how tall and narrow a window has to be before it switches.
- **Search Google for selected text** Right-click selected text and choose **Search Google for "…"** to look it up in your default browser.
- **Scenario and lorebook links open in Story Writer** Clicking a link to a NovelAI `.scenario` or `.lorebook` file in a chat opens it with the app Windows has for that type (Story Writer, which imports it in Edge) instead of showing its text in the files panel. Only when the chat's computer is this one; from the phone or another computer it still opens in the files panel. Ctrl+click and the right-click menu still open it in your editor.
- **Machine load in the thread header** The CPU, RAM, GPU and VRAM use of the computer the thread runs on sit in the thread header, right of the title, so on another device you see your PC's load. CPU and GPU are 10-second averages, updated every 5 seconds; a number turns amber at 85% and red at 95%. Hover for each one's last 2 minutes. GPU and VRAM need an NVIDIA card; a narrower window shows only the bars, and a narrow one only the busiest reading.
- **Changed words in diffs** In a `diff` code block in chat, when a line was edited, the exact words that were removed or added get a stronger red or green background, so a one-word change in a long paragraph stands out. Lines that were only added or only removed keep their plain colors. For Markdown and text files (named in the diff's `--- a/file.md` / `+++ b/file.md` header), each edited line shows once instead of twice: the removed words struck through in red sit right next to the added words in green, so long paragraphs aren't repeated. The **Diff panel** shows Markdown and text files this way too; the button beside a file's name switches that file back to the usual diff and again to one line.
- **Agents know if you're at the computer** A prompt you send from the app carries a short note that the agent reads and the chat doesn't show: whether you sent it from the computer the agent runs on or from another device, such as your phone. The server decides this from where the connection comes from, so a client can't claim it. An agent can then hold back from things that would get in your way while you're at that computer (stealing focus, restarting apps) and just go ahead when you're away. Slash commands, scheduled tasks and messages from other agents don't get the note.
- **Collapsible technical details** Use **Summary** for the short answer and **Technical details** for the rest. When a reply finishes, click or tap **Technical details** to expand it or fold it again. **Summary** stays visible even under a deeper heading. A heading of the same or higher level also ends the fold. Older **For agents** sections still fold, with reader headings such as **For you** left visible. Copying the reply includes everything.
- **Auto worktree** Off by default. Turn it on under **Settings → Worktrees → Auto worktree** (on the phone too: Settings › Worktrees), and pick the model it uses there (or leave it on the text generation model). A new thread's workspace button then reads **Auto**: when you send the first message, a model reads it along with the project's unsettled threads and starts the thread in the current checkout or a new worktree. So a feature you start while another chat edits the project folder gets its own worktree, and a quick question stays in the checkout. Picking Current checkout or New worktree yourself still wins; pick Auto in the same menu to hand it back. On the phone, the workspace button steps through Auto, current checkout and new worktree. If the model fails or takes over 15 seconds, the thread starts in your default workspace.

On mobile, a new worktree can start as soon as Git identifies its base branch, while the full branch list loads in the background. A branch you picked stays selected.

Auto worktree now shows **Choosing where to work…** while it decides. The outcome stays under your first message; open **Details** to see why it chose the project folder or a new worktree, or why it kept the default after a failed choice. Worktree creation is announced only after the choice.

### Custom usage limits

In **Settings → Providers → Usage sources**, add an HTTP quota source to track a subscription in **Usage → Limits**. Each reported limit has its own progress bar, label and reset time when available. Switching between used and remaining changes the numbers and bars together. Custom sources only report usage and do not affect agent routing.

When NanoGPT reports a subscription reset through OpenCode, the chat shows the time and follows **Resume after usage limits** and **Snooze until limits reset**. For an older weekly input error with no saved reset, Promptician can display the date from a matching usage source. That date alone cannot schedule a retry or snooze the chat.

## Automatic routing with Astra

Set `astraRouting` to `true` in the server's settings to opt in. This allows GPT-6.3 Astra to share task context and repository access with your signed-in ChatGPT and Google accounts. The same server handles desktop and phone requests. Keep paid overages disabled with each provider if you need a hard spending cap.

Astra decides when a helper would be useful. For automatic requests (`delegate_task` with only `model: "auto"` in the target), the server prefers GPT-6.3 Astra for implementation and routine reviews, and Gemini 4 Neon for design, research and tests. This keeps routine coding on Codex and leaves Opus for deliberately selected high-value reviews. If the preferred subscription is unavailable or over budget, the other can step in. Opus is never an automatic fallback. The child title shows the reason. Automatic research helpers share the parent folder, including uncommitted files, and are instructed to leave it unchanged. They can work outside Git repositories. Other automatic helpers get separate Git worktrees based on the parent commit. Commit any changes they need first. Explicit model selections keep their usual behavior.

Astra compares weekly usage with the fraction of each subscription week that has passed. More than 5 points ahead, a helper is eligible on about one in four requests. More than 10 points ahead, it pauses until time catches up. A timed weekly allowance can run down to its last whole percent. Other limits, including sessions and weeks without a reset clock, keep a 20% reserve. Astra skips missing usage, readings over 15 minutes old and limits awaiting refresh after reset. If neither qualifies, Astra is instructed to work locally. The router only considers the built-in subscription accounts.

For spare capacity, approve a recurring scheduled task by prefixing its title with `[spare] ` and choosing its model. Each scheduled occurrence requires at least 50% remaining on that model. Otherwise the scheduler records the reason and tries the next slot. Use a self-contained task that can safely repeat, such as checking new changes for missing tests. Manual runs, one-off schedules and webhooks keep their normal behavior.

## Agent setup

The app drives agents you already have. Install and sign in to at least one provider CLI:

- Claude: install [Claude Code](https://claude.com/product/claude-code) and run `claude`
- Codex: install [Codex CLI](https://developers.openai.com/codex/cli) and run `codex login`
- Cursor: install [Cursor CLI](https://cursor.com/cli) and run `agent login`
- Grok Build: install [Grok Build CLI](https://x.ai/cli) and run `grok login`
- OpenCode: install [OpenCode](https://opencode.ai) and run `opencode auth login`
- Kiro, Pi, Muse Code, fx and Antigravity work too; see [MT Code's setup list](https://github.com/munimtechnologies/mtcode#before-you-start).

## Troubleshooting

If an agent process exits while a chat is waiting for a command, automatic continuation can pick up the unfinished turn. The agent gets the interrupted command list and instructions to check what already ran before repeating anything that changes state. Stopped chats stay stopped.

Use [the latest releases](https://github.com/ryankhart/promptician/releases) for installers and [report problems here](https://github.com/ryankhart/promptician/issues). See [how updates work](../../FORK.md#how-updates-work) and [upgrading older builds](../../FORK.md#upgrading-from-a-build-named-t3-code).

### Fixes in this fork

- **Settle stays in place on the phone.** The machine load gauge keeps its spot in the thread header and stays dimmed until readings arrive.
- **Phone app no longer crashes after pairing.** MT Code's computer-task code needs `crypto.getRandomValues`, which the phone's JavaScript engine lacks; this build supplies it.
- **Settling a waiting question can't send the agent a blank answer.** Stop withdraws the question properly instead of answering it empty.
- **Copy buttons work in inline pages on the phone.**
- **Long dictations on Android no longer cut off.** A dictation of a few minutes used to stop with "Speech recognition fell behind capture." You can keep talking even when the phone's speech recognition runs slower than you talk; it keeps transcribing the rest after you stop. Small delays while sending audio no longer add up over a long recording.
- **Links point at this fork.** If the desktop app fails to start, its "Download and reinstall" and "File a bug report" links go to this repository, so reinstalling can't swap in MT Code and switch your updates to MT Code's releases. If you choose to file a report from **Triage an issue** in the command palette, it goes to this repository's issues. The phone set-up QR code and the **Android** button in **Settings → About** lead to this fork's releases, where the APK is, instead of the official T3 Code app's store page.
