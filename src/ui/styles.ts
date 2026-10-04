/** Tokens do design system "Escrita IA" (claro + escuro) e componentes do painel. */
export const DESIGN_TOKENS = `
.ei-root {
  --ei-paper:#F8F5EF; --ei-surface:#FFFDFA; --ei-sunken:#EEE9E0; --ei-footer:#F2EEE6;
  --ei-line:#E2DBCF; --ei-line-soft:#E7E1D6; --ei-line-strong:#D6CEC1;
  --ei-ink:#1E1C19; --ei-ink-reading:#2B2824; --ei-ink-2:#4A453E; --ei-ink-3:#6E675D; --ei-ink-footer:#5E584F; --ei-placeholder:#776F64;
  --ei-accent:#2D4A7C; --ei-accent-hover:#233C66; --ei-accent-press:#1C3256; --ei-on-accent:#FFFFFF;
  --ei-accent-ink:#2D4A7C; --ei-accent-tint:#E6ECF6; --ei-icon-tint:#E9EEF6; --ei-focus-ring:0 0 0 3px rgba(45,74,124,.28);
  --ei-caution-bg:#FBF0DC; --ei-caution-line:#EFDDBA; --ei-caution-ink:#74460D; --ei-ok:#3E7A57; --ei-ok-ring:#E3EFE7; --ei-error:#9B3A22;
  --ei-del-bg:#F7E3DC; --ei-del-ink:#9B3A22; --ei-ins-bg:#E2EAF6; --ei-ins-ink:#1F3E73;
  --ei-font-ui:'EI Sans','Instrument Sans','Segoe UI',system-ui,sans-serif;
  --ei-font-read:'EI Serif','Newsreader','Iowan Old Style',Georgia,serif;
  --ei-font-mono:'EI Mono','IBM Plex Mono',ui-monospace,Menlo,monospace;
  --ei-r-panel:16px; --ei-r-card:12px; --ei-r-tile:10px; --ei-r-btn:9px; --ei-r-icon:8px; --ei-r-kbd:5px;
  --ei-shadow-panel:0 24px 48px -16px rgba(50,36,16,.28),0 4px 12px rgba(50,36,16,.08);
  --ei-shadow-raised:0 1px 2px rgba(60,45,20,.12),0 0 0 1px rgba(60,45,20,.06);
  --ei-shadow-primary:inset 0 1px 0 rgba(255,255,255,.18),0 1px 2px rgba(30,40,70,.25);
  --ei-ease:cubic-bezier(.2,.7,.2,1); --ei-fast:120ms; --ei-base:180ms; --ei-slow:240ms;
}
@media (prefers-color-scheme: dark) { .ei-root:not([data-theme="light"]) { DARK } }
.ei-root[data-theme="dark"] { DARK }
`.replace(/DARK/g, `
  --ei-paper:#1A1917; --ei-surface:#22211E; --ei-sunken:#121110; --ei-footer:#151412;
  --ei-line:#34322D; --ei-line-soft:#2C2A26; --ei-line-strong:#3A3833;
  --ei-ink:#EEEAE2; --ei-ink-reading:#DDD7CC; --ei-ink-2:#C9C2B6; --ei-ink-3:#A39C90; --ei-ink-footer:#A39C90; --ei-placeholder:#968F84;
  --ei-accent:#8FAEE0; --ei-accent-hover:#A6BFE8; --ei-accent-press:#7C9BD0; --ei-on-accent:#10192B;
  --ei-accent-ink:#A9C1EA; --ei-accent-tint:#263149; --ei-icon-tint:#263149; --ei-focus-ring:0 0 0 3px rgba(143,174,224,.22);
  --ei-caution-bg:#2B2315; --ei-caution-line:#45371D; --ei-caution-ink:#E9C88F; --ei-ok:#7FB894; --ei-ok-ring:#23382B; --ei-error:#E58A72;
  --ei-del-bg:#3A2119; --ei-del-ink:#F0A994; --ei-ins-bg:#1E2B44; --ei-ins-ink:#B5CBF0;
  --ei-shadow-raised:0 1px 2px rgba(0,0,0,.4),0 0 0 1px rgba(255,255,255,.05); --ei-shadow-primary:none;`);

export const UI_STYLES = `${DESIGN_TOKENS}
:host { all: initial; }
* { box-sizing: border-box; }
.ui { font: 14px/1.45 var(--ei-font-ui); color: var(--ei-ink); -webkit-font-smoothing: antialiased; }
button, input, textarea { font: inherit; color: inherit; }
button { cursor: pointer; border: 0; background: none; padding: 0; }
button:disabled { cursor: not-allowed; opacity: .5; }
:focus-visible { outline: none; box-shadow: var(--ei-focus-ring); }
svg { flex: none; }
.mono { font-family: var(--ei-font-mono); font-size: 12px; color: var(--ei-ink-3); }
.serif { font-family: var(--ei-font-read); color: var(--ei-ink-reading); }
[hidden] { display: none !important; }

/* Acionador flutuante */
.launcher { position: fixed; pointer-events: auto; display: inline-flex; align-items: center; gap: 8px; height: 36px; padding: 0 15px 0 7px;
  border-radius: 999px; background: var(--ei-accent); color: var(--ei-on-accent); font-weight: 600; font-size: 13px;
  box-shadow: var(--ei-shadow-primary), 0 8px 22px -8px rgba(30,40,70,.45); transition: background var(--ei-fast) var(--ei-ease), transform var(--ei-fast) var(--ei-ease); }
.launcher:hover { background: var(--ei-accent-hover); }
.launcher:active { transform: translateY(1px); background: var(--ei-accent-press); }
.launcher-logo { border-radius: 6px; flex: none; }
.launcher.idle { background: var(--ei-surface); color: var(--ei-accent-ink); box-shadow: var(--ei-shadow-raised), 0 8px 22px -12px rgba(50,36,16,.35); }

/* Painel */
.panel { position: fixed; pointer-events: auto; width: min(468px, calc(100vw - 24px)); max-height: calc(100vh - 24px); transition: width var(--ei-base) var(--ei-ease);
  display: flex; flex-direction: column; overflow: hidden; background: var(--ei-paper); border: 1px solid var(--ei-line);
  border-radius: var(--ei-r-panel); box-shadow: var(--ei-shadow-panel); animation: ei-in var(--ei-slow) var(--ei-ease); }
@keyframes ei-in { from { opacity: 0; transform: translateY(6px) scale(.985); } to { opacity: 1; transform: none; } }
.head { display: flex; align-items: center; gap: 10px; padding: 14px 16px; border-bottom: 1px solid var(--ei-line-soft); }
.logo { width: 34px; height: 34px; display: grid; place-items: center; flex: none; }
.logo svg { display: block; border-radius: 9px; }
.brand { margin: 0; font: 500 22px/1 var(--ei-font-read); letter-spacing: -.01em; color: var(--ei-ink); flex: 1; }
.provider { display: inline-flex; align-items: center; gap: 7px; max-width: 230px; height: 32px; padding: 0 10px; border-radius: 999px;
  background: var(--ei-surface); border: 1px solid var(--ei-line); color: var(--ei-ink-2); font-size: 13px; }
.provider:hover { border-color: var(--ei-line-strong); }
.provider .dot { width: 8px; height: 8px; border-radius: 50%; background: var(--ei-ok); box-shadow: 0 0 0 3px var(--ei-ok-ring); flex: none; }
.provider .dot.off { background: var(--ei-error); box-shadow: none; }
.provider .name { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.provider .sep { width: 1px; height: 14px; background: var(--ei-line-strong); flex: none; }
.provider .model { font-family: var(--ei-font-mono); font-size: 12px; color: var(--ei-ink); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.icon-btn { width: 32px; height: 32px; border-radius: var(--ei-r-btn); display: grid; place-items: center; color: var(--ei-ink-3);
  transition: background var(--ei-fast) var(--ei-ease), color var(--ei-fast) var(--ei-ease); flex: none; }
.icon-btn:hover:not(:disabled) { background: var(--ei-sunken); color: var(--ei-ink); }
.icon-btn.boxed { border: 1px solid var(--ei-line-strong); background: var(--ei-surface); width: 44px; height: 44px; }
.icon-btn.tint { background: var(--ei-accent-tint); color: var(--ei-accent-ink); }
.scroll { overflow: auto; padding: 16px; display: flex; flex-direction: column; gap: 14px; }
.foot { display: flex; align-items: center; gap: 8px; padding: 11px 16px; background: var(--ei-footer); border-top: 1px solid var(--ei-line-soft);
  color: var(--ei-ink-footer); font-size: 13px; }
.foot .grow { flex: 1; }
.foot b { color: var(--ei-ink); font-weight: 600; }
kbd { font: 11px/1 var(--ei-font-mono); color: var(--ei-ink-2); padding: 4px 6px; border-radius: var(--ei-r-kbd);
  background: var(--ei-surface); border: 1px solid var(--ei-line-strong); box-shadow: 0 1px 0 var(--ei-line-strong); }

/* Cartões */
.card { background: var(--ei-surface); border: 1px solid var(--ei-line); border-radius: var(--ei-r-card); }
.excerpt { overflow: hidden; }
.excerpt-head { display: flex; align-items: center; gap: 7px; padding: 13px 15px 0; font-size: 13px; color: var(--ei-ink-3); }
.excerpt-head strong { color: var(--ei-ink); font-weight: 600; }
.excerpt-head .meta { margin-left: auto; white-space: nowrap; }
.original-text { margin: 8px 15px 0; font-size: 16.5px; line-height: 1.55; white-space: pre-wrap; overflow-wrap: anywhere; }
.original-text.clamp { display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden; }
.original-text.open { max-height: 260px; overflow: auto; }
.more { display: inline-flex; align-items: center; gap: 4px; margin: 8px 15px 13px; color: var(--ei-accent-ink); font-size: 13.5px; font-weight: 500; }
.more svg { transition: transform var(--ei-base) var(--ei-ease); }
.more[aria-expanded="true"] svg { transform: rotate(180deg); }
.caution { display: flex; gap: 9px; padding: 11px 15px; background: var(--ei-caution-bg); border-top: 1px solid var(--ei-caution-line);
  color: var(--ei-caution-ink); font-size: 13px; line-height: 1.45; }
.caution b { font-weight: 600; }
.caution-line { display: flex; gap: 7px; align-items: flex-start; margin: 0; color: var(--ei-caution-ink); font-size: 13px; }
.manual { padding: 13px 15px; display: flex; flex-direction: column; gap: 8px; }
.manual p { margin: 0; color: var(--ei-ink-3); font-size: 13px; }
.manual textarea { width: 100%; min-height: 90px; resize: vertical; border: 1px solid var(--ei-line-strong); border-radius: var(--ei-r-btn);
  background: var(--ei-paper); padding: 9px 11px; font: 15px/1.5 var(--ei-font-read); color: var(--ei-ink-reading); }

/* Caixa de instrução */
.ask { padding: 13px 15px 11px; background: var(--ei-surface); border: 1px solid var(--ei-line-strong); border-radius: var(--ei-r-card);
  transition: border-color var(--ei-fast) var(--ei-ease), box-shadow var(--ei-fast) var(--ei-ease); }
.ask:focus-within { border-color: var(--ei-accent); box-shadow: var(--ei-focus-ring); }
.ask textarea { display: block; width: 100%; min-height: 46px; max-height: 160px; resize: none; border: 0; background: none; padding: 0;
  font-size: 15px; line-height: 1.45; color: var(--ei-ink); }
.ask textarea::placeholder, .adjust input::placeholder { color: var(--ei-placeholder); }
.ask textarea:focus, .adjust input:focus { outline: none; box-shadow: none; }
.ask-foot { display: flex; align-items: center; gap: 10px; margin-top: 8px; }
.ask-foot .mono { flex: 1; font-size: 11.5px; }
.primary { display: inline-flex; align-items: center; justify-content: center; gap: 8px; height: 40px; padding: 0 16px; border-radius: var(--ei-r-btn);
  background: var(--ei-accent); color: var(--ei-on-accent); font-weight: 600; font-size: 14.5px; box-shadow: var(--ei-shadow-primary);
  transition: background var(--ei-fast) var(--ei-ease), transform var(--ei-fast) var(--ei-ease); }
.primary:hover:not(:disabled) { background: var(--ei-accent-hover); }
.primary:active:not(:disabled) { background: var(--ei-accent-press); transform: translateY(1px); }
.secondary { display: inline-flex; align-items: center; justify-content: center; gap: 8px; height: 44px; padding: 0 15px; border-radius: var(--ei-r-btn);
  background: var(--ei-surface); border: 1px solid var(--ei-line-strong); color: var(--ei-ink); font-weight: 500; font-size: 14.5px;
  transition: background var(--ei-fast) var(--ei-ease); }
.secondary:hover:not(:disabled) { background: var(--ei-sunken); }

/* Controle segmentado */
.segmented { display: grid; grid-auto-flow: column; grid-auto-columns: 1fr; gap: 4px; padding: 4px; background: var(--ei-sunken); border-radius: 11px; }
.seg { height: 38px; border-radius: 8px; display: inline-flex; align-items: center; justify-content: center; gap: 7px; color: var(--ei-ink-2);
  font-weight: 500; font-size: 14.5px; transition: background var(--ei-fast) var(--ei-ease), color var(--ei-fast) var(--ei-ease); }
.seg:hover { color: var(--ei-ink); }
.seg[aria-selected="true"] { background: var(--ei-surface); color: var(--ei-ink); box-shadow: var(--ei-shadow-raised); }
.count { min-width: 20px; height: 20px; padding: 0 6px; border-radius: 999px; background: var(--ei-accent-tint); color: var(--ei-accent-ink);
  font: 500 11.5px/20px var(--ei-font-mono); }
.mode-desc { margin: -4px 2px 0; color: var(--ei-ink-3); font-size: 13.5px; }

/* Blocos de ação */
.tiles { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
.tile { display: flex; align-items: center; gap: 12px; min-height: 66px; padding: 11px 12px; text-align: left; background: var(--ei-surface);
  border: 1px solid var(--ei-line); border-radius: var(--ei-r-tile); transition: border-color var(--ei-fast) var(--ei-ease), box-shadow var(--ei-fast) var(--ei-ease), transform var(--ei-fast) var(--ei-ease); }
.tile:hover:not(:disabled) { border-color: var(--ei-line-strong); box-shadow: var(--ei-shadow-raised); }
.tile:active:not(:disabled) { transform: translateY(1px); }
.tile.wide { grid-column: 1 / -1; }
.tile-icon { width: 34px; height: 34px; border-radius: var(--ei-r-icon); background: var(--ei-icon-tint); color: var(--ei-accent-ink); display: grid; place-items: center; flex: none; }
.tile-text { display: flex; flex-direction: column; min-width: 0; }
.tile-title { font-weight: 600; font-size: 14.5px; color: var(--ei-ink); }
.tile-sub { font-size: 13px; color: var(--ei-ink-3); }
.mine { display: flex; flex-direction: column; gap: 8px; }
.group-label { font-size: 11.5px; font-weight: 600; letter-spacing: .06em; text-transform: uppercase; color: var(--ei-ink-3); margin: 2px 2px 0; }
.chips { display: flex; flex-wrap: wrap; gap: 7px; }
.chip { display: inline-flex; align-items: center; gap: 6px; height: 32px; padding: 0 12px; border-radius: 999px; background: var(--ei-surface);
  border: 1px solid var(--ei-line); color: var(--ei-ink-2); font-size: 13.5px; }
.chip:hover:not(:disabled) { border-color: var(--ei-line-strong); color: var(--ei-ink); }
.chip svg { color: var(--ei-accent-ink); }

/* Resultado */
.result-head { display: flex; align-items: center; gap: 12px; }
.result-head .icon-btn { border: 1px solid var(--ei-line-strong); background: var(--ei-surface); width: 36px; height: 36px; }
.eyebrow { font-size: 11.5px; font-weight: 600; letter-spacing: .08em; text-transform: uppercase; color: var(--ei-ink-3); }
.rtitle { font-size: 17px; font-weight: 600; color: var(--ei-ink); }
.result-head .meta { margin-left: auto; text-align: right; line-height: 1.6; }
.viewbar { display: flex; align-items: center; gap: 10px; }
.viewbar .segmented { grid-auto-columns: auto; }
.viewbar .seg { padding: 0 16px; height: 34px; font-size: 14px; }
.legend { margin-left: auto; display: flex; gap: 8px; font: 13px var(--ei-font-read); }
/* O quadro mostra o texto inteiro; quem rola, se preciso, é o painel. */
.output { padding: 14px 16px; font-size: 16.5px; line-height: 1.75; white-space: pre-wrap; overflow-wrap: anywhere; min-height: 72px; flex-shrink: 0; }
.scroll > * { flex-shrink: 0; }
.panel.wide { width: min(640px, calc(100vw - 24px)); }
.panel.wider { width: min(820px, calc(100vw - 24px)); }
.output.analysis { line-height: 1.6; }
.output del, .legend del { background: var(--ei-del-bg); color: var(--ei-del-ink); text-decoration: line-through; text-decoration-thickness: 1px; border-radius: 3px; padding: 0 1px; }
.output ins, .legend ins { background: var(--ei-ins-bg); color: var(--ei-ins-ink); text-decoration: underline; text-underline-offset: 3px; text-decoration-thickness: 1px; border-radius: 3px; padding: 0 1px; }
mark.avoid { background: var(--ei-caution-bg); color: var(--ei-caution-ink); border-bottom: 2px solid var(--ei-caution-line); border-radius: 3px; padding: 0 1px; }
.placeholder { color: var(--ei-ink-3); font-family: var(--ei-font-ui); font-size: 14px; }
.dots::after { content: '…'; animation: ei-dots 1.2s steps(3) infinite; display: inline-block; width: 1.2em; overflow: hidden; vertical-align: bottom; }
@keyframes ei-dots { from { width: 0; } to { width: 1.2em; } }
.actions { display: grid; grid-template-columns: 1fr auto auto; gap: 10px; }
.actions .primary { height: 44px; }
.actions .row2 { grid-column: 1 / -1; display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
.status { min-height: 18px; font-size: 13px; color: var(--ei-ink-3); display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.status.error { color: var(--ei-error); }
.status .link { color: var(--ei-accent-ink); font-weight: 600; text-decoration: underline; }
.adjust { display: flex; align-items: center; gap: 8px; padding: 5px 5px 5px 14px; background: var(--ei-surface); border: 1px solid var(--ei-line-strong); border-radius: var(--ei-r-card); }
.adjust:focus-within { border-color: var(--ei-accent); box-shadow: var(--ei-focus-ring); }
.adjust input { flex: 1; min-width: 0; border: 0; background: none; height: 36px; font-size: 14.5px; color: var(--ei-ink); }

.toast { position: fixed; left: 50%; bottom: 24px; transform: translateX(-50%); pointer-events: auto; max-width: min(560px, calc(100vw - 24px));
  display: flex; align-items: center; gap: 9px; padding: 11px 16px; border-radius: 11px; background: var(--ei-ink); color: var(--ei-paper);
  font: 500 13.5px/1.4 var(--ei-font-ui); box-shadow: var(--ei-shadow-panel); animation: ei-in var(--ei-base) var(--ei-ease); }
@media (prefers-reduced-motion: reduce) { * { animation: none !important; transition: none !important; } }
`;
