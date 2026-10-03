export const UI_STYLES = `
:host { all: initial; }
* { box-sizing: border-box; }
.ui {
  --bg: #ffffff; --bg-soft: #f4f6f8; --line: #dde3e9; --text: #17212b; --muted: #5a6b7b;
  --accent: #2563c9; --accent-soft: #e8f0fc; --accent-text: #1d4f9f; --ok: #157a52; --warn-bg: #fff5d6; --warn: #6f4d00;
  --ins: #d5f3e3; --del: #ffe0e0; --del-text: #8d3434; --shadow: 0 14px 44px rgba(10, 20, 35, .22);
  font: 14px/1.45 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; color: var(--text);
}
@media (prefers-color-scheme: dark) {
  .ui {
    --bg: #1b232c; --bg-soft: #232d38; --line: #34414f; --text: #e8edf2; --muted: #a3b1bf;
    --accent: #5b9bf5; --accent-soft: #24364d; --accent-text: #b9d4fb; --ok: #3fbf8a; --warn-bg: #3b3115; --warn: #f3d27a;
    --ins: #1f4a36; --del: #4d2426; --del-text: #ffb4b4; --shadow: 0 14px 44px rgba(0, 0, 0, .5);
  }
}
button { font: inherit; border: 0; border-radius: 8px; padding: 7px 11px; cursor: pointer; color: inherit; background: var(--bg-soft); }
button:hover:not(:disabled) { filter: brightness(.96); }
button:disabled { opacity: .45; cursor: not-allowed; }
button:focus-visible, input:focus-visible, textarea:focus-visible, summary:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.launcher {
  position: fixed; pointer-events: auto; display: flex; align-items: center; gap: 6px;
  background: var(--accent); color: #fff; border-radius: 999px; padding: 7px 13px 7px 10px;
  box-shadow: 0 6px 20px rgba(20, 50, 100, .35); font-weight: 600; font-size: 13px; white-space: nowrap;
}
.launcher.idle { background: var(--bg); color: var(--accent-text); border: 1px solid var(--line); box-shadow: 0 4px 14px rgba(0,0,0,.15); padding: 6px 10px; }
.launcher .spark { font-size: 15px; line-height: 1; }
.panel {
  position: fixed; pointer-events: auto; width: min(460px, calc(100vw - 24px)); max-height: min(78vh, 720px);
  background: var(--bg); border: 1px solid var(--line); border-radius: 14px; box-shadow: var(--shadow);
  display: flex; flex-direction: column; overflow: hidden;
}
.head { display: flex; align-items: center; gap: 8px; padding: 10px 12px; border-bottom: 1px solid var(--line); }
.head h2 { font-size: 14px; margin: 0; flex: 1; }
.chip { font-size: 12px; color: var(--muted); background: var(--bg-soft); border-radius: 999px; padding: 2px 9px; max-width: 210px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.chip.local { color: var(--ok); }
.icon-button { background: transparent; padding: 4px 8px; color: var(--muted); }
.body { padding: 10px 12px 12px; overflow: auto; display: flex; flex-direction: column; gap: 10px; }
details.original summary { cursor: pointer; color: var(--muted); font-size: 12.5px; }
.original-text { white-space: pre-wrap; overflow-wrap: anywhere; max-height: 110px; overflow: auto; margin: 6px 0 0; padding: 8px; background: var(--bg-soft); border-radius: 8px; font-size: 13px; }
.warning { background: var(--warn-bg); color: var(--warn); padding: 8px 10px; border-radius: 8px; font-size: 13px; }
.ask { display: flex; gap: 6px; }
.ask input, .manual textarea { flex: 1; font: inherit; color: var(--text); background: var(--bg); border: 1px solid var(--line); border-radius: 8px; padding: 7px 10px; min-width: 0; }
.manual textarea { width: 100%; min-height: 80px; resize: vertical; }
.ask button { background: var(--accent); color: #fff; }
.group-label { font-size: 11.5px; text-transform: uppercase; letter-spacing: .05em; color: var(--muted); margin: 2px 0 4px; }
.recipes { display: flex; flex-wrap: wrap; gap: 6px; }
.recipes button { background: var(--accent-soft); color: var(--accent-text); font-size: 13px; padding: 6px 10px; }
.recipes button.active { outline: 2px solid var(--accent); }
details.analyses summary { cursor: pointer; font-size: 12.5px; color: var(--muted); }
details.analyses .recipes { margin-top: 6px; }
.status { min-height: 18px; color: var(--muted); font-size: 12.5px; }
.status.error { color: var(--del-text); }
.result[hidden] { display: none; }
.tabs { display: flex; gap: 4px; margin-bottom: 6px; }
.tabs button { background: transparent; color: var(--muted); padding: 4px 9px; font-size: 12.5px; }
.tabs button[aria-selected="true"] { background: var(--bg-soft); color: var(--text); font-weight: 600; }
.output { white-space: pre-wrap; overflow-wrap: anywhere; border: 1px solid var(--line); border-radius: 8px; padding: 9px 10px; max-height: 260px; overflow: auto; background: var(--bg); min-height: 44px; }
.output ins { background: var(--ins); text-decoration: none; border-radius: 3px; }
.output del { background: var(--del); color: var(--del-text); border-radius: 3px; }
.actions { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
.actions .apply { background: var(--ok); color: #fff; font-weight: 600; }
.actions .spacer { flex: 1; }
.hint { font-size: 12px; color: var(--muted); }
.toast {
  position: fixed; left: 50%; bottom: 22px; transform: translateX(-50%); pointer-events: auto; max-width: min(560px, calc(100vw - 24px));
  background: #16202b; color: #fff; border-radius: 10px; padding: 10px 14px; box-shadow: 0 6px 20px rgba(0,0,0,.3); font-size: 13px;
}
`;
