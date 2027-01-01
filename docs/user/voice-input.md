# Voice input

## Live conversations

Start **GPT-Live** in an existing thread to talk while you follow the work. Sign in
to Codex with ChatGPT on the connected computer first. The call uses your plan's
voice access and stops if it isn't available. It won't switch to an API key.
Work you ask the thread's agent to do still uses that agent's provider and permissions.

Use **Focus** for a hands-free conversation, **Dock** to see the thread, or
**Transcript** to follow what was said. Switching views keeps the same call.
**Mute** turns off the microphone. **Interrupt** silences the current reply.
Ending the call leaves work already started in the thread running.

On Android, you can also start GPT-Live before sending a message. If the draft
is set to create a worktree, confirm to use the current checkout for this thread
or cancel and send a message first to create the worktree.

On Android, set Promptician as your digital assistant to start in Focus with
the assistant gesture. Stay in the app during a call.

## Dictation

Press the microphone or `mod+shift+d` on web or desktop. **Stop** lets you review the draft. **Send** finishes and submits immediately. Escape discards. Browser recording needs HTTPS or localhost. Use desktop for remote HTTP hosts.

Desktop shows committed and tentative words in the recording preview alongside the waveform and controls. Partial words stay out of the draft and the preview stays in the chat where you started recording.

Dictation also works in citation comments, diff and file annotations, PR comments and desktop browser annotations. Review the transcript before submitting it.

## Choose where audio goes

Open **Settings → Voice → Transcribe with** (**Transcribe on** on mobile).

- **On device**. Mobile defaults to local recognition on iOS 26+ or Android 12+ with compatible Google speech services. Keep Android open. macOS 26+ desktop also offers Apple Speech.
- **Connected environment**. Select the machine and download a model there. The host discards audio after transcription and won't silently switch hosts. M4A needs FFmpeg on the host's `PATH`.
- **Cloud**. Configure a key or [secret](./secrets.md) on the environment. It forwards audio to OpenAI, Grok, OpenRouter or ElevenLabs.

**Clean up transcripts** sends the transcript and surrounding draft to a [text generation model](./text-generation.md), even after local dictation. Leave it off to avoid that extra request.

## Send a recording

Enable **Raw audio** for compatible models. Recordings can upload as soon as attached, skip transcription and remain in sent messages. Other models still dictate. Codex needs a CLI connection for audio. [Antigravity](./providers-antigravity.md#skills-and-attachments) allows 20 MiB per audio file. Audio-capable ACP agents receive up to 10 MiB of WAV per message.

## Troubleshooting

Under **Settings → Voice → Advanced**, use **Test microphone** for local playback, check microphone priority and choose **Models → Use model** after downloading. Add unusual terms to your dictionary. To hide the microphone turn off both transcription and raw audio, or disable **Enable dictation** on mobile.
