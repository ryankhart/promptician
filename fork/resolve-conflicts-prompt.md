The first side is the fork. The second is the upstream release or a revert. Preserve later fork work when undoing an earlier change.

Where the fork deliberately keeps its own version over an upstream feature, keep the fork's:

- Desktop dictation in `ChatComposer.tsx`: request partial text while recording and show committed and tentative words in the live preview. Keep the waveform and recording controls. Never insert partial words into the draft or show them in another chat.
- Android thread header (`AndroidThreadBar.android.tsx`, `AppBar.android.tsx`, `ThreadHeader.tsx`, `ThreadRouteScreen.tsx`): keep the fork's two-line title bar, its title tap and its one-tap Settle checkmark. Don't add upstream's tap-the-title Snooze/Settle menu (t3code #55040) on Android; the fork's ⋮ menu already has Settle and Snooze. Upstream's menu stays on iOS and in mobile-nitro.

Never delete tests to make things pass, never edit files under `.github/` except to resolve their conflict markers, and never print secrets or environment variables.
