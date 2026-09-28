# Media library display options

## What will change
- Add three Windows-style viewing choices to the Media tab: large tiles, compact thumbnails, and a details list.
- Keep placeholders first and make them visually distinct, so missing uploads are immediately obvious.
- Put every image and video preview inside a stable, predefined frame.
- Use a best-fill crop for visual media while keeping the source file unchanged.
- Keep caption, alt text, repair, upload, save, and delete controls available in every view.

## Technical details
- Store the selected view for the current browser so it remains consistent when returning to the Media tab.
- Adapt the media-card layout and preview sizing from the selected view rather than duplicating editing logic.
- Use semantic design tokens and the existing button controls, with accessible labels and tooltips for view icons.
- Verify the three layouts on desktop and mobile, including populated media and pending placeholders.
