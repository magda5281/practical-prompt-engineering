## Practical Prompt Engineering Course
This is a companion repository for the [Practical Prompt Engineering](https://frontendmasters.com/courses/prompt-engineering/) course on Frontend Masters.
[![Frontend Masters](https://static.frontendmasters.com/assets/brand/logos/full.png)](https://frontendmasters.com/courses/prompt-engineering/)

### About this Repo

This repo contains the final code for the **Prompt Library** application build in the course. The `reference-project` branch is the application demonstrated at the beginning of the course. The commits on the `main` branch are the progress checks while for the application build during the course.

### Prompt metadata

Each newly saved prompt records its model name, creation and update timestamps, and an estimated token range. Metadata appears on the prompt card; prompts are sorted newest-first by creation time (rating sort uses creation time to break ties). Older saved prompts remain available and show that their metadata was not recorded.

The browser API is available as `window.PromptMetadata`:

- `trackModel(modelName, content)` creates metadata using the current time and a non-code token estimate.
- `updateTimestamps(metadata)` returns a copy with a refreshed `updatedAt` value.
- `estimateTokens(text, isCode)` returns `{ min, max, confidence }`; code estimates use a 1.3 multiplier, and confidence is classified from the upper estimate.

All data remains in browser local storage. Token estimates are heuristic ranges, not model tokenizer output.

### Import and export

Use **Export** in the library toolbar to download a JSON backup. Exports use the
`prompt-library-export-<timestamp>.json` filename and contain:

- `version`: export format version (`1`)
- `exportedAt`: ISO 8601 export timestamp
- `stats`: prompt count, average of rated prompts (or `null`), and most-used model (or `null`)
- `prompts`: complete prompt records, including ratings, notes, and available metadata

Use **Import** to select a version 1 JSON export. The file is validated before
changes are applied. Choose to merge or replace the library; during a merge,
each matching prompt ID can keep the existing record or use the imported one.
If applying an import fails after storage is written, the app restores the
previous local data and reports whether recovery succeeded. All processing is
local to the browser.

### Using the workspace custom agents in VS Code

This workspace includes four custom agents in `.github/agents/`:

- **Code reviewer** — reviews code for security, performance, and correctness.
- **Beginner documentation writer** — writes and improves beginner-friendly documentation.
- **Systematic debugger** — investigates failures step by step and verifies fixes.
- **Solutions architect** — plans system designs with scalability and reliability in mind.

To use one, open **Chat** in VS Code, choose the agent from the agent picker, and describe what you need. For example: “Review my changes for security and performance issues” or “Help me find the cause of this failing test.”

If an agent does not appear in the picker, make sure VS Code has this workspace open, then reload the window.