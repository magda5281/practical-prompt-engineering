# CLAUDE.md

## Project

Prompt Library: a client-only HTML, CSS, and JavaScript app for saving prompt titles and content in the browser's local storage.

## Running

No dependencies or build step are required. Open `index.html` in a browser or serve this folder with `python3 -m http.server`. Data is stored per origin, so `file://` and `localhost` do not share prompts.

## Architecture

- `index.html` contains the form, saved-prompt list, and card template.
- `styles.css` contains the responsive developer-themed interface.
- `script.js` loads, saves, displays, and deletes prompts using the `promptLibrary.items.v1` local-storage key.
- Prompt text is rendered with `textContent` to keep user content as text.
- Saved records use `{ id, title, content, metadata, rating, notes }`, where metadata is `{ model, createdAt, updatedAt, tokenEstimate }` and notes are `[{ id, text }]` (missing in older records, loaded as `[]`); `rating` is an integer 1-5, or 0 for unrated. Older records without metadata or `rating` remain usable and load without fabricated metadata.
- `window.PromptMetadata` exposes `trackModel`, `updateTimestamps`, and `estimateTokens`. Model names are validated up to 100 characters; timestamps must be canonical ISO 8601 strings. Token estimates use word count and character count with an optional code multiplier.
- Each card displays model, timestamps, and token estimate confidence. The toolbar sorts by creation time (or top rated, with creation time breaking ties) and filters by minimum rating; this is view-only state and is not persisted.
- Rating and note changes refresh `updatedAt` when metadata exists.
- Each card has a collapsible Notes section (add, inline edit/save/cancel, delete). Notes live on their prompt record in the same storage key, and storage failures show an inline error in that card. Expanded state is kept in memory across re-renders.
- The library toolbar exports validated version 1 JSON with a timestamp and statistics. Import validates the complete file, supports merge/replace, and resolves merge conflicts by prompt ID. Import writes retain an in-memory backup for rollback if persistence or rendering fails.
