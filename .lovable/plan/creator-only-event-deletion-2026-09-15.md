# Creator-only event deletion

## Goal
Let the staff member who created an event permanently delete it, while preventing other assigned staff from doing so.

## Changes
- Add a new database migration that replaces the broad event-delete rule with a creator-only rule.
- Add a transactional deletion function that verifies the signed-in user created the event, deletes the event and its related campaign records, and removes media files only when no other cloned event still references them.
- Show a delete action only for events created by the signed-in user.
- Require an explicit destructive confirmation naming the event before deletion.
- After success, clear cached event data, return to the event list when needed, and show confirmation.

## Verification
- Confirm a creator can delete an event and all related records are removed.
- Confirm assigned staff who did not create it cannot delete it, including a direct database request.
- Confirm media reused by a cloned event is retained.
- Check the event list on desktop and phone-sized screens, and confirm the app builds cleanly.

## Technical details
- Keep deletion server-authorized using `auth.uid()` and `events.created_by`; the interface is only a convenience, not the security boundary.
- Preserve cascade relationships already defined for event-owned records.
- Use existing alert-dialog and button styles for the confirmation flow.
