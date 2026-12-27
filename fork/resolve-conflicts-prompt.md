You are running inside a GitHub Actions job for a personal fork of T3 Code. A new MT Code release (MT Code is itself a fork of T3 Code) is being merged into the fork's `main`, and git stopped on a conflict. The last line of this prompt says what is being applied: either the merge of the release, or undoing one fork commit that the release replaces.

Your job: resolve the conflicts in the working tree, then stop. Do not run `git commit`, `git merge --continue`, `--abort` or `git reset`; the workflow does that.

1. Run `git status` and `git diff --name-only --diff-filter=U` to see the conflicted files. In a merge, "ours" (`HEAD`) is the fork and "theirs" (`MERGE_HEAD`) is the MT Code release; `git log --oneline MERGE_HEAD ^HEAD -- <file>` shows what upstream changed in a file, and `git log --oneline HEAD ^MERGE_HEAD -- <file>` shows the fork commits that touched it and why.
2. For each conflicted file, keep both sides' intent: the new upstream code is the base, and the fork's change is re-applied on top of it. Where upstream renamed, moved or rewrote something the fork touched, port the fork's change to the new shape instead of restoring the old code. If upstream already contains the same fix or feature, keep upstream's version. When undoing a fork commit, remove only that commit's change and keep later fork work that built on it working.
3. Remove every conflict marker. Keep formatting consistent with the surrounding code.
4. `git add` each resolved file. Don't stage anything else and don't commit.
5. If a file can't be resolved with confidence, leave it conflicted (don't `git add` it) and explain why in your final message. The workflow then stops and nothing is published, which is safer than a wrong guess.

Where the fork deliberately keeps its own version over an upstream feature, keep the fork's:

- Desktop dictation in `ChatComposer.tsx`: request partial text while recording and show committed and tentative words in the live preview. Keep the waveform and recording controls. Never insert partial words into the draft or show them in another chat.
- Android thread header (`AndroidThreadBar.android.tsx`, `AppBar.android.tsx`, `ThreadHeader.tsx`, `ThreadRouteScreen.tsx`): keep the fork's two-line title bar, its title tap and its one-tap Settle checkmark. Don't add upstream's tap-the-title Snooze/Settle menu (t3code #55040) on Android; the fork's ⋮ menu already has Settle and Snooze. Upstream's menu stays on iOS and in mobile-nitro.

Never delete tests to make things pass, never edit files under `.github/` except to resolve their conflict markers, and never print secrets or environment variables.
