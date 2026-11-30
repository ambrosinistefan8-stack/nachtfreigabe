# Nachtfreigabe

Nachtfreigabe helps a club check whether photos from an event are ready for its website. Each photo has a list of people and a recorded response for each. Missing replies keep the release on hold. A refusal takes precedence. A change clears the earlier release so the organiser can review it again.

## Try it

Open the [jury demo](https://ambrosinistefan8-stack.github.io/nachtfreigabe/). The four example photos and names are fictional. No sign-in is required.

1. Select **Before the start**. One reply is pending, so the release control is unavailable.
2. Set the pending reply to **Consent given** and record the release. Reload to check the saved timestamp.
3. Change that reply to **Declined**. The photo is dimmed, the previous release clears and the **Blocked** filter includes it.
4. Use **Add a photo** with a sample image. The app checks whether the browser can read the file and shows its format, dimensions and size. List the people yourself and record their replies.
5. Expand **Hologram timeline** and move the time slider from 18:30 to 19:05. The layered photo cards, selected photo and consent panel update together. The view uses the browser’s reduced-motion setting.

The app stores added images and records in this browser using IndexedDB. It does not send them to the website or publish photos. The organiser identifies the people, checks the intended use and records the responses. The app does not identify people or infer whether they agreed.

## Run locally

Serve this folder with any static web server. For example, run `python -m http.server 8000 --bind 127.0.0.1` and open `http://127.0.0.1:8000/` in a current browser. No package installation or backend is needed.

## Kiroween 2026

This is an independent solo project for **Costume Contest**. The night palette and the shadow over blocked images distinguish photos awaiting attention from those ready for release. Text labels and disabled controls carry the same information on their own. The hologram view adds CSS perspective and changes selection along an event timeline. Its time labels are sample event times for the demo and the recorded add time for an imported photo.

The fictional photo sheet at `assets/demo-photos.jpg` was generated with OpenAI’s built-in image generation tool. The prompt specified four edge-to-edge documentary photos of a fictional Swiss autumn running club at dusk, with adults seen from behind or in the distance, no recognisable faces, and no signage, numbers or brands.

Kiro CLI helped implement the guarded release and withdrawal logic in the Free plan. The requirements and contribution are in [the root Kiro spec](.kiro/specs/photo-release/requirements.md). The browser interface and local photo import were developed and verified as part of this entry.
