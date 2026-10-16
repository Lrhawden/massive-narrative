# Hero media, reveal mode and delay in the dispatch editor

## What changes for the DM
- Tapping **Edit** on a dispatch now shows, under Name and Text, the same "Lead image" block the composer has: current hero preview, a **Remove** control, the picker buttons, the Reveal dropdown and the "Hold for (ms)" field.
- Removing the hero sets the dispatch back to text-only and forces Reveal to "Image and text together".
- Reveal and delay are disabled when there is no hero (same rule as the composer).
- Picker includes placeholder slots (no file yet), labelled "awaiting upload".
- **Save** writes title, text, hero, reveal mode and delay together in one update. **Cancel** restores all five to their saved values.
- Creating a new dispatch works the same as it does today.

## Technical details
1. **New `src/components/event/HeroPicker.tsx`**: the block lifted out of PostComposer (lines ~298–378). It is controlled from outside:
   `{ media: MediaRow[] | undefined, hero, onHeroChange, revealMode, onRevealModeChange, revealDelay, onRevealDelayChange, idPrefix }`.
   - The Clear button calls `onHeroChange(null)` and `onRevealModeChange("instant")`.
   - The picker list is unchanged: excludes the current hero, shows up to 8. Placeholder rows (`isPlaceholder`) get an "· awaiting upload" suffix and muted styling. These rows already appear in the composer list today, so the composer only gains the label.
   - Preview uses the existing `HeroMedia`. When the hero is a placeholder it shows a framed "Awaiting upload — <caption>" box, since there is no file to load.
   - `idPrefix` keeps the reveal-delay input ID unique when several rows are open for editing.
2. **PostComposer**: replace the inline block with `<HeroPicker …>` connected to its existing state. Its insert payload, defaults and live preview stay as they are.
3. **DispatchesPanel `DispatchRow`**:
   - Call `useEventMedia(eventId)`.
   - Seed state from the post: `hero` = media row matching `post.hero_media_id` (resolved from the media list), `revealMode = post.reveal_mode ?? "instant"`, `revealDelay = String(post.reveal_delay_ms ?? 2500)`.
   - Save does one `.update({ title, body, hero_media_id: hero?.id ?? null, reveal_mode: hero ? revealMode : "instant", reveal_delay_ms: Number(revealDelay) || 2500 })`, the same rule as the composer insert.
   - Cancel resets all fields.
   - Invalidate `["posts", eventId]`. The live feeds already read `hero_media_id` from posts, so player feeds and the display pick up the change on their next refresh.
4. No database changes. The `posts` table already has `hero_media_id`, `reveal_mode` and `reveal_delay_ms`; the composer inserts them today.
