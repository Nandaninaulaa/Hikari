# Browser preview (no native app)

Most Hikari UI work can be done in a normal browser. The desktop package is a Vite + React app; you do **not** need to build or launch Tauri for the preview.

From the repository root, install the workspace dependencies and start the desktop dev server:

```bash
pnpm install
pnpm -F desktop dev
```

Use the Node and pnpm versions listed in [`CONTRIBUTING.md`](../CONTRIBUTING.md). Vite serves the app at <http://localhost:1420> (port 1420 is strict, so the server exits if that port is already in use).

## Open a window

Each Hikari window is selected by the URL hash. Open each URL in its own browser tab to work with several windows at once, like the native app. The route is read when the page loads, so reload after changing the hash.

| URL | What you can work on in the browser |
| --- | --- |
| `http://localhost:1420/#/stage` | The default character stage. It renders the selected character; double-click the stage to play the built-in mock turn without a running core. |
| `http://localhost:1420/#/studio` | Character Studio: search and select character packs, inspect character details, and preview supported models. Importing a model from a file or folder requires the native Hikari app. |
| `http://localhost:1420/#/chat` | Chat transcript and composer. Typed messages are echoed locally; use `window.hikariChat(...)` to supply a sample conversation (see below). A browser preview does not generate a real assistant reply. |
| `http://localhost:1420/#/settings` | General, Providers, Performance, and About settings pages. Provider status, memory meters, version information, autostart, and provider-key state use development stand-ins; no real Keychain entry or API key is read. |
| `http://localhost:1420/#/memory` | Memories browser with sample records and a stand-in core. Search, filtering, editing, and deleting can be tried without the Python core. Add `?core=manual` to inject replies yourself, or `?core=offline` to see the disconnected state. |
| `http://localhost:1420/#/voicelab` | Voice Lab flow for consent, recording, training, evaluation, and A/B comparison. The stand-in core supplies a demo voice and synthetic hums; it does not train or reproduce a real voice. |
| `http://localhost:1420/#/activity` | Activity audit timeline. In the browser, records are held in `localStorage` and shared between tabs with `BroadcastChannel`; pair this with a `#/confirm` tab to see decisions arrive live. Export downloads a file; Show in Finder is app-only. |
| `http://localhost:1420/#/confirm` | The action-confirmation window. It starts with “Nothing is waiting for your OK.” Inject a `tool.request` from the console to exercise the dialog (example below). |
| `http://localhost:1420/#/onboarding` | First-run flow: Welcome, Your Character, Permissions, Her Brain, Talking, and All Set. Permission states are simulated in the browser; macOS permission prompts are not shown. |
| `http://localhost:1420/#/tuner` | **Development only.** Animation tuner for character states, gestures, emotions, visemes, posture, and layer parameters. It needs a character pack with a usable model; changed tuning values are stored in browser `localStorage`. |
| `http://localhost:1420/#/rigtest` | **Development only.** Low-level renderer/rig diagnostic that loads a model through the Cubism runtime without the native app. It is a diagnostic route, not a normal Hikari window. |

The same route list is implemented in `apps/desktop/src/main.tsx`. The `tuner` and `rigtest` routes are only mounted in a development build.

## What browser preview does (and does not) replace

- **No Tauri or Rust commands run.** Native window management, Finder integration, file/folder pickers, macOS permissions, and Keychain access are unavailable. For example, Studio's Import actions tell you to use the Hikari app.
- **Settings uses sample values.** Provider statuses and system-memory figures are synthetic; provider-key state is a fake in-memory map. Do not enter real secrets into a preview.
- **Memory and Voice Lab have stand-in cores.** `#/memory` and `#/voicelab` respond with sample data. Memory also supports `?core=manual` and `?core=offline` for testing the connected/manual and disconnected UI states.
- **The core bridge is local to the tab.** `window.hikariCore.inject(...)` sends an event to listeners in the current browser tab; it does not contact the Python core. `window.hikariCore.sent` records messages sent by panels in that tab.
- **Activity is a browser-only audit log.** It is backed by `localStorage` and a `BroadcastChannel`, so use tabs on the same origin to test the Activity/Confirm interaction. Browser storage can be cleared with the site's data.
- **Onboarding permissions are mocked.** The UI can be driven through the permission states, but no operating-system permission changes occur.

## Console helpers (development build only)

Open DevTools on the tab for the relevant route. These globals are installed by the page's development modules; they are not part of a production build. Refresh the page after opening a new route if a helper is undefined.

### `window.hikariCore.inject(type, payload, turnId?)`

This injects a protocol event into the local core bridge, as if the core had sent it. For example, open `#/memory?core=manual` and paste this into that tab's console to supply a one-row result:

```js
window.hikariCore.inject("memory.results", {
  items: [
    {
      id: "preview-memory-1",
      kind: "fact",
      namespace: localStorage.getItem("hikari.character") || "hiyori",
      text: "This memory was added from the browser console.",
      confidence: 0.95,
      importance: 0.8,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    },
  ],
  total: 1,
});
```

For the confirmation window, open `#/confirm` and inject an action request. The `act` tier asks for confirmation:

```js
window.hikariCore.inject("tool.request", {
  callId: `preview-${Date.now()}`,
  tool: "browser.open",
  tier: "act",
  summary: "Open a preview action",
  args: { url: "https://example.com" },
});
```

After clicking Allow or Deny, inspect the local messages sent by that window:

```js
window.hikariCore.sent.at(-1)
```

It should show a `tool.confirm` message with the decision. These messages remain in the current tab only.

### `window.hikariChat(events)`

On `#/chat`, this appends transcript events. A first `her` event creates a bubble; subsequent `her` events with the same `turnId` and `append: true` stream into that bubble; `end` marks the turn complete.

```js
window.hikariChat([
  { kind: "user", text: "Hey, Hikari!", via: "text" },
  { kind: "her", text: "Hello!", turnId: "preview-turn" },
  { kind: "her", text: " What shall we work on?", turnId: "preview-turn", append: true },
  { kind: "end", text: "", turnId: "preview-turn" },
]);
```

### `window.hikariMemory.failNext`

On the default `#/memory` route (stand-in core mode), set this before editing or deleting a memory. The next write fails deliberately, letting you check that the UI rolls the optimistic change back:

```js
window.hikariMemory.failNext = true;
```

Do not use `?core=manual` or `?core=offline` for this example; those modes do not create the fake memory core.

### `window.hikariPanic()`

On `#/confirm`, this simulates the panic hotkey. First inject a pending `tool.request` using the example above, then run:

```js
window.hikariPanic();
```

The waiting request is denied and the panic is recorded in the browser Activity log. Open `#/activity` in another tab on the same origin to watch it appear.

### `window.hikariPermissions`

On `#/onboarding`, use this helper to set or inspect the browser's mock permission report. The IDs are `microphone`, `accessibility`, and `screenRecording`; statuses are `granted`, `notDetermined`, `denied`, `restricted`, or `unsupported`.

```js
window.hikariPermissions.set("microphone", "denied");
window.hikariPermissions.get();
```

The Permissions step refreshes its report periodically, so the displayed status updates shortly after the call.

## Troubleshooting

- **The page does not open at port 1420:** check whether another process is using that port; Vite is configured with `strictPort` and will not silently choose another one.
- **A console helper is `undefined`:** make sure the server was started with `pnpm -F desktop dev`, open the helper's route, and run the command in that route's DevTools console. Helpers are development-only and page-specific.
- **A native-only action is unavailable:** that is expected in a browser. Use the native app only when you are specifically working on Tauri integration, operating-system permissions, file pickers, or native window behavior.
