<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->

- Media library previews use fixed aspect-ratio frames with `object-cover`; this makes mixed uploads scannable without modifying source files.
- Event media selectors share MediaPicker and mediaChoices helpers; callers own selection state and save payloads to keep presentation changes independent of persistence.
- Media downloads use signed storage URLs with attachment filenames and sequential delivery; filename/filter rules stay in a browser-independent helper for testing without loading files into memory.
- Stills are animated in the browser (canvas + MediaRecorder, MP4 preferred, WebM fallback) and saved as new media rows via uploadMedia; no paid or external video service. Effects are seeded so preview matches the recording.
- Vox voices use the open-source Kokoro model in a browser worker (code from jsdelivr, weights from Hugging Face, cached); 40k character comes from deterministic effects in voxDsp, with preset ids in voicePresets stored on senders.voice_preset (never rename ids). Sender queries fall back when that column is missing so senders keep working before migration 0039 runs.
