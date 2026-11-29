# This fork

Promptician is a personal, unofficial build of [T3 Code](https://github.com/pingdotgg/t3code) that combines three things:

1. **T3 Code** itself.
2. **[MT Code](https://github.com/munimtechnologies/mtcode)**, a fork of T3 Code that adds its own features and merges T3 Code regularly.
3. **This fork's own features and fixes**, kept as a short stack of commits on top.

The app is named Promptician and wears its own icon, a flag-shaped P with a typing cursor (until November 2026 it showed the name "T3 Code" and T3's icon). The icon's one source is [`assets/promptician/mark.svg`](assets/promptician/mark.svg). Internally it's MT Code's "munim" build, so it shares MT Code's settings folder (`~/.mt`) and Windows app identity, and an existing MT Code install upgrades in place.

### How the name gets in

The source still says "T3 Code", so a new MT Code release rebases without conflicts in hundreds of files. The build swaps the name in instead:

- **One rule set:** [`scripts/lib/product-name-swap.ts`](scripts/lib/product-name-swap.ts) swaps "T3 Code" and keeps what [`product-name-kept.json`](scripts/lib/product-name-kept.json) lists, each for a reason:
  - **The official builds' names** ("T3 Code (Alpha)", "(Nightly)" and so on): used to find those apps and their old data folders.
  - **The label a linked server gives its session** ("T3 Code · …") and the dialog that quotes it: the other side lists the session under that label.
  - **Markers the app wrote to disk** ("Written by T3 Code", "Added by T3 Code", `Name=T3 Code`): how it recognises its own `t3` command and shell lines later.
  - **A pattern anchored at the start** (`/^T3 Code (Desktop|Web|Mobile|restarted and …)$/` in [`storedProductName.ts`](packages/shared/src/storedProductName.ts)): how the clients recognise text an earlier build saved and that they show as stored, namely the label of a device paired before the rename ("T3 Code Mobile") and the restart notice in an old thread. They show these under the build's name; what is stored stays. The swap only reaches text in the bundle, so any other text saved under the old name still shows it.
  - **"T3 Code for GitHub":** the real name of the GitHub App that GitHub asks you to authorize.
  - **"the T3 Code team":** who receives connection traces and diagnostics when those are turned on. The account that signs in to T3 Connect is likewise called a T3 account.
  - **The `t3 update` command's messages:** that command installs T3 Code's own CLI release, so saying Promptician there would be untrue.
- **Web client and phone app:** [`apps/web/vite/productName.ts`](apps/web/vite/productName.ts) and [`apps/mobile/babel.config.js`](apps/mobile/babel.config.js) (when `T3CODE_APP_NAME` is set) apply it to all their text. The phone's home-screen widget also calls the app just "T3", so its files get that swapped too.
- **Server and desktop shell:** the same swap, in sentences only. A string that is just the name stays, because those are handed to other programs (client names given to providers, the git author of checkpoints).
- **Logo:** `T3Wordmark` (web and phone), the phone's loading screens and its notifications draw the Promptician mark in a build that isn't named T3 Code.
- **Chrome extension:** [`scripts/lib/chrome-extension-brand.ts`](scripts/lib/chrome-extension-brand.ts) gives the bundled extension this build's name, icon and tab-group title; its key and native-messaging hosts stay.

So new code must not compare against the literal "T3 Code" inside a sentence, and a new sentence needs nothing: it is swapped with the rest.

Kept on purpose, so existing installs keep their data, links and pairings: the repository address, the data folder `~/.mt`, the Windows app ID and install folder, the `mtcode://` link scheme, the Android package, the MCP server name `t3-code`, the `t3` command and `T3CODE_*` variables, and the name T3 Connect. Download, release, triage and issue links point at this repository.

Still showing T3 or MT Code: sentences outside the phone widget that say just "T3" (such as "the T3 home folder"; "T3" also means T3's team and account, so there is no blanket swap), other languages (a swapped sentence shows in English), the App icon setting's sky and artwork options, and the GitHub sign-in notice, which shows the T3 Code GitHub App's own name and icon because that is the app GitHub asks you to authorize. The Computer Use helper program (`munim-computer-use.exe`) is MT Code's own program, shipped as MT Code built it, so two of its messages name MT Code: a hint in one error, and the description of the optional Windows service for administrator prompts.

What an MCP client connects to keeps its identity (`t3-code`); only the name shown on a consent screen (`resource_name`, which the OAuth standard defines as text for display) follows the app's name.

### Upgrading from a build named T3 Code

The program file changed from `T3 Code.exe` to `Promptician.exe` in 0.1.6804. Two things can break, because Windows ties them to the program file's name:

- **Firewall rules.** A Windows Firewall rule that names the old program file does not carry over. If a phone connects over the network, add the same rule for `Promptician.exe` before updating, or the phone loses its connection until you do.
- **Taskbar pin.** On the one upgrade checked (0.1.6803 to 0.1.6804 on Windows 11) the Start menu, desktop and taskbar shortcuts all came out renamed and pointing at the new program. The installer has no step of its own for taskbar pins, so if yours stops working, unpin it and pin Promptician again.

## How updates work

The [Fork sync and build](.github/workflows/fork-build.yml) workflow runs every four hours:

1. If MT Code published a new `munim-v*` release, it re-applies this fork's commits on top of it. Commits listed in [`fork/now-in-mtcode.txt`](fork/now-in-mtcode.txt) are left out once the release contains the upstream commit that replaces them. A conflict in `README.md` always keeps this fork's version. Any other conflict is resolved by Claude Code (see [`fork/resolve-conflicts-prompt.md`](fork/resolve-conflicts-prompt.md)); if it can't, the run stops.
2. On a Windows runner it installs dependencies, runs the tests and typechecks for every file the fork's commits touch, and builds the installer.
3. It checks the installer ([`fork/check-installer.mjs`](fork/check-installer.mjs)): the program, all three of the running window's tiles and the web client (browser tab icons, and the name it installs under) are the fork's, each fork feature is inside and wording the fork replaces is not ([`fork/installer-markers.txt`](fork/installer-markers.txt)), and the bundled Chrome extension has the fork's name and icons. Then it publishes a GitHub release with the installer and `latest.yml`. Its notes ([`fork/release-notes.mjs`](fork/release-notes.mjs)) list one line per `feat`, `fix` or `perf` commit that is new since the previous release, taken from the commit subject, so write subjects a user would understand. When the MT Code base moved, they also list MT Code's own changes from its release notes.
4. Only then does the rebased branch replace `main`.
5. On a Linux runner it builds the phone app from the same commit, checks its package, signing key and version code (so it can replace the installed app), label, text, widget and every size of its launcher, themed, start-up and notification icons ([`fork/check-apk.mjs`](fork/check-apk.mjs)), and attaches `Promptician-<version>.apk` to that release, plus a copy under the old name `T3-Code-Fork-<version>.apk` so phones on a build from before the rename still update. If this step fails, the desktop release stays and the failure issue says the APK is missing.

The desktop app's update button reads this repository's releases, so one click installs a build that has already passed. If a step before publishing fails, nothing is published, installed copies stay where they are, and the workflow opens an issue labelled `fork-pipeline`.

Pushing a new commit to `main` also builds and publishes a release, unless nothing but docs changed since the last release (Markdown files at the top level, `docs/` and `.github/readme/`). Docs-only changes go out with the next build; run the workflow with **force_build** to release them sooner.

## Branches and versions

- `main` (default): the latest MT Code release plus this fork's commits.
- `main-next`: a rebased candidate that hasn't been published yet.
- There is no branch mirroring T3 Code or MT Code: the pipeline fetches MT Code's release tags straight from MT Code. (Until 2026-11-09 `main` was a stale copy of T3 Code's `main` and this fork's branch was called `custom`.)
- Release versions turn MT Code's `x.y.z` into `x.y.(z×100+n)`, where `n` counts rebuilds on that release. For example, MT Code 0.1.52 becomes 0.1.5200, the next rebuild 0.1.5201, and MT Code 0.1.53 becomes 0.1.5300. Each new version sorts above the last, so the updater always offers it.

## Phone app

The fork's desktop features, ported to the Android app (`apps/mobile`). It is sideloaded as a separate app named "Promptician" (the `preview` variant, package `com.t3tools.t3code.preview`), so it sits beside the official app.

- **Next-prompt buttons:** 2–4 buttons above the message box after a run. A reply's `options` block shows as buttons and is hidden from the reply. With the Labs "Suggest next prompt" switch on, the provider's prediction and the small model's picks show too. A tap adds it to the message, after a blank line when there is already text (a slash command goes first, where it runs), and a second tap takes it back out; it never sends. The buttons stay up while you type, so you can pick several.
- **Ballots fill the message box:** a ballot (an inline page where you mark choices) has a Done button that calls `t3Compose(text)` to append your picks to that thread's draft, only after a real tap (at most 4 requests and 20,000 characters per tap). It works inline and full screen. An inline ballot's frame grows to fit its page (up to 20,000 px tall), so dragging over it scrolls the chat instead of the ballot's inside, the part you tapped stays put when a pick makes the page grow, and a note field you tap stays in view between the top of the screen and the keyboard: the chat moves only as far as it needs to, instead of lifting by the whole keyboard height. That holds when the keyboard opens faster than the page reports the tap, and when it hides and comes back while the field keeps focus (switching to voice typing, Back); closing it leaves the chat where it was.
- **Move to project:** a thread started under No project can move into an existing project from its menu, also after Turn into project. It then works in the project's folder, and its conversation resumes there.
- **New thread button:** a setting (Settings > General) that makes New thread start a No project thread without the picker.
- **Start without a project:** a new thread's "What should we build in <project>?" heading has an "or start without a project" link under it, as on desktop, so switching to No project takes one tap instead of two.
- **Folded turns** show their step count, **titles shimmer** while they regenerate, and **Markdown frontmatter** shows as a table.
- **Settle from the thread (phone only):** a checkmark in the open thread's header settles it and goes back to the list. The list's Undo stays up 10 s (longer if Android's accessibility timeout asks for it), and Undo brings the row back and points it out. On a settled thread the checkmark is highlighted and un-settles it. To make room, the header's Files, Git and Terminal buttons move into one ⋮ menu on phones, which also has every action the thread's list row offers (rename, regenerate title, snooze, pin, archive, copy and the rest), in the same order and wording as desktop.
- **Read a cut-off title:** tapping a header's title area (not its buttons) scrolls each cut-off line, the title and the subtitle under it, through once as a marquee; lines that fit stay still. Each tap starts one lap; the native side ends it and the ellipsis comes back. It works in the open thread's header and other screens' headers with a plain title (not the phone's list tabs). The scroll is Compose's `basicMarquee`, added to @expo/ui's modifiers by `apps/mobile/modules/t3-text-marquee`.
- **Scheduled tasks in the thread:** the desktop thread panel's Automations section, on the phone. A thread with scheduled tasks bound to it ends its feed with one status line (next run and its task, plus a count of the others), drawn with the same footer lines as Snoozed and background work, so it scrolls with the messages. Tapping it opens a sheet of that thread's tasks, soonest run first, with a pause switch and Run now each; editing and deleting open Settings > Scheduled tasks. It reads the task list the phone already subscribes to, so the server is unchanged. Code: `apps/mobile/src/features/threads/ThreadScheduledTasksSheet.tsx` and `threadScheduledTasks.ts`.
- **Back to where you were:** going back from a thread scrolls the list so that thread's row is fully visible, then pulses its background once (about 1.5 s; with Reduce Motion, a still highlight). A thread that just went into the folded Settled shelf pulses the shelf header instead, only if it's already on screen. The shelf never opens by itself.
- **Start at my last prompt (Settings > General, on by default):** a thread opens with its last prompt at the top (placed like a jump to a message), and a sent prompt is anchored at the top, any prompt rather than only a thread's first, with end following off so the reply grows below it. **Bottom** drops that anchor and follows the reply again. A thread opened while its reply is still shorter than the screen follows that reply as before. Desktop has the same setting under Settings > Chat.
- **Previous / Next prompt:** round ↑ and ↓ buttons at the right edge (↓ just left of ↑), level with the **Bottom** pill (desktop: Scroll to end). ↑ first scrolls up to the prompt of the reply you're reading, then one prompt earlier per tap; ↓ goes one prompt later per tap. Above the first loaded prompt, ↑ goes to the very top, where Load earlier activity sits. ↑ hides at the top of the chat, ↓ at the last prompt; each keeps its spot when the other hides. On the desktop app too.
- **Digital assistant (Android):** the app can be picked under Android's Settings > Apps > Default apps > Digital assistant app (Settings > Voice in the app shows whether it is, and opens that screen). The assistant gesture, such as holding the side button, then opens a new thread without a project in talk mode (below). Using the gesture again starts over in another new thread. If the app had to be started, it waits up to 8 seconds for the connection; if no connected environment offers threads without a project, it opens the new-thread screen instead. Nothing happens unless the app is the chosen assistant. The code is in `apps/mobile/modules/t3-assistant` and `apps/mobile/src/features/assistant`.
- **Talk mode (phone app):** a spoken conversation in a thread, started by the assistant gesture. It listens, sends what was said after a 1.5-second pause, reads the reply to that message aloud with the read-aloud voice, then listens again. Reading starts at the reply's first finished sentence, while the agent is still writing (the PC server's live speech, `POST /speak/<id>`); if that text turns out to be progress before a tool call, it stops and reads the real answer, and if the live reading breaks off it reads the finished answer from the start. Replies are read aloud only over a direct Tailscale connection to the PC; over a relay it explains that and leaves what was said in the message box instead of sending it, and over a plain LAN address it sends but the reply can't be read aloud (the voice service listens only on Tailscale). Each spoken message carries a note, added as it is queued, asking the agent for one to three short spoken sentences; message views, find in thread, search results, queued messages, prompt recall, thread titles and scratch folder names leave the note out (`TALK_MODE_INSTRUCTION` in `packages/shared/src/composerContextReferences.ts`). A bar above the composer shows the step and stops talk mode. It also ends when nothing is said for 15 seconds, the agent's run stops or fails, 10 seconds pass without the message being picked up or queued behind a running turn (for example it was taken out of the queue), a reply is stopped or has nothing to say, something is typed while it answers, the thread is left, the app goes to the background, the agent asks a question or needs an approval, or a queued message is opened for editing. Code: `apps/mobile/src/features/talk-mode`, with pause detection in `apps/mobile/src/features/voice-input/endOfSpeech.ts`.
- **Dictation style (Settings > Voice):** Google's on-device speech engine ends a sentence at every pause and adds a question mark when the voice rises, so the app now tidies each transcript. Quick fixes run on the phone for every dictation (join sentences split by pauses, question marks only for real questions, remove filler sounds). When you finish, an AI cleanup sends the transcript to the PC's `/api/voice/post-process` (the PC's text-generation model) with instructions built from the switches (grammar, stutters, changes of mind, lists, paragraphs, spoken commands, code words, wording, extra instructions); the checkmark skips it, talk mode never uses it, and it falls back to the quick-fixed text without a PC. "As I speak" shows the words heard so far in the voice bar, from the Android module's `onLiveText` event (on-device transcription only). Code: `apps/mobile/src/features/voice-input/dictationStyle.ts` and `dictationPipeline.ts`.
- **Read aloud:** a speaker button on replies plays Microsoft Edge's natural voices. They are made by a small service on the paired PC (port 3776 over Tailscale), not by the phone, whose own voices are poor. Pick the voice in Settings > Voice. It works only over a direct (Tailscale) connection, not a relay.

Each release's APK is signed with the fork's own key, so it installs over the previous one; its version name is the release version and its Android version code comes from it (0.1.5301 becomes 105301). Over-the-air updates are off in these builds, because upstream's would replace the fork's features.

- **Updates itself:** at launch, and when you come back after 30 minutes or more away, the app checks this repository's latest release. On Wi-Fi (any network Android doesn't call metered), it downloads a newer APK, checks its SHA-256 against the release, and installs it the next time you leave the app, with no prompts; the next launch is the new version. Android needs "Install unknown apps" allowed for Promptician once, and the app asks for it the first time an update is ready. Only release builds do this, because the build sets `EXPO_PUBLIC_T3_APK_UPDATES_REPO`. If Android still wants a tap, its install screen opens when you return. The code is in `apps/mobile/modules/t3-apk-updater` and `apps/mobile/src/features/updates/apk-updates.ts`.

### Phone notifications

The phone is told when an agent finishes, fails, asks a question or needs approval, and reminded once about threads that have waited on you longer than the time set in **Settings → Notifications** (opening a thread restarts its wait). It works with the app closed and without T3 Connect.

Only Google's delivery service (Firebase Cloud Messaging) may wake a closed Android app, so the path is: PC server → Google → phone. The PC sends each notification's title and text to Google; nothing else leaves the PC. It needs a Firebase project of your own (free):

1. In the [Firebase console](https://console.firebase.google.com) create a project and add an Android app with the package name `com.t3tools.t3code.preview`.
2. Download that app's `google-services.json` and save its contents as the repository secret `ANDROID_GOOGLE_SERVICES_JSON`. The next phone build includes it; a build without it says notifications are unavailable.
3. Under Project settings → Service accounts, generate a private key. Save that JSON file on the PC as `~/.mt/userdata/secrets/fcm-service-account.bin`. It lets the PC send through your project, so keep it out of the repository. The server reads it the next time it sends; no restart is needed.
4. On the phone, turn on **Settings → Notifications → Device Notifications**, then tap **Send test notification**.

The server side is `apps/server/src/notifications` (`FcmSender.ts` signs in to Google with the key; `SelfHostedPushNotifications.ts` decides what to send and keeps the reminder timer). Its two tables, `fcm_push_devices` and `fcm_push_reminders`, are created at startup rather than by a numbered migration, because MT Code renumbers upstream's migrations into the next free id on every merge and a fork-owned id would collide. The phone shows the notifications natively (`apps/mobile/modules/t3-agent-notifications`), so they arrive without the app's JavaScript running.

The phone app needs `crypto.getRandomValues`, which Hermes lacks; `apps/mobile/src/lib/cryptoPolyfill.ts` provides it.

## Repository secrets

- `ANDROID_KEYSTORE_BASE64` and `ANDROID_KEYSTORE_PASSWORD`: the phone app's signing key (alias `t3codefork`). Keep the key: Android refuses an update signed with a different one.
- `ANDROID_GOOGLE_SERVICES_JSON` (optional): the Firebase client file that lets the phone app receive [notifications](#phone-notifications).
- `CLAUDE_CODE_OAUTH_TOKEN`: from `claude setup-token`, used only to resolve merge conflicts.
- `FORK_PUSH_TOKEN`: a fine-grained token for this repository with Contents and Workflows read/write. The built-in token can't push branches whose commits change `.github/workflows`, and every MT Code release does.

All other workflows inherited from T3 Code and MT Code are switched off by the pipeline.
