# Nachtfreigabe photo review

A club organiser checks whether an event photo can be released on the club website. Start with four fictional photos and allow an organiser to add a photo from their own device. The organiser lists everybody pictured and records their answers.

## Acceptance cases

- A decline blocks release, even when someone else has yet to reply.
- An outstanding reply leaves the photo pending and disables release.
- All listed people must agree before the organiser can record a timestamp.
- Changing a reply clears the earlier release.
- The organiser can filter by status and reload the page without losing answers.
- An added photo is decoded locally. Its format, dimensions and size are displayed. The photo and answers stay in the browser.
- The optional hologram timeline changes the selected photo and its displayed time with arrow buttons or the range control. The ordinary details stay synced. Pointer tilt is disabled when the browser requests reduced motion.

## Kiro contribution on 30 November 2026

Kiro CLI in the Free plan drafted `photoStatus`, `recordRelease` and `changeDecision` from a short set of rules and fictional example values. The implementation was integrated into the browser app and tightened to reject malformed choices. The contributions are visible in `app.js`. The release and withdrawal cases were then verified through the browser.
