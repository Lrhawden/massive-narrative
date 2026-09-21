# Collapsible dashboard panels

## Goal
Make every main box on the DM dashboard collapsible from a consistent icon in its top-right corner, matching the familiar expand/collapse behavior used for player dispatches.

## Changes
- Add one reusable dashboard panel header with an accessible chevron control and clear expanded/collapsed states.
- Apply it to turn controls, display controls, live scores, scoring caps, pending approvals, active effects, dispatch composer, queue, and dispatch management.
- Keep each panel open initially, preserve all current actions and data, and collapse only its body so the title remains visible.
- Ensure the compact headers and icon controls fit cleanly on phones and desktops.

## Validation
- Check every dashboard box can collapse and reopen independently.
- Confirm controls remain functional after reopening and no content shifts or overlaps.
- Verify the app builds cleanly and inspect the dashboard at desktop and mobile sizes.
