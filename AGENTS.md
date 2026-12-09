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
