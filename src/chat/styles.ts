export const CHAT_STYLES = `
.cstat{display:flex;align-items:center;gap:8px;margin:0 0 14px;color:var(--fd-muted);font-size:13px}
.cstat i{width:8px;height:8px;border-radius:50%;background:var(--fd-border);flex:none}
.cstat.on i{background:#12b76a}
.convs{display:grid;gap:8px;margin-top:14px;list-style:none;padding:0}
.conv{display:flex;gap:10px;align-items:flex-start;width:100%;padding:12px;border:1px solid var(--fd-border);border-radius:calc(12px*var(--fd-rs));background:var(--fd-surface);text-align:start}
.conv:hover{border-color:var(--fd-brand)}
.conv .tx{flex:1;min-width:0}
.conv strong{display:block;font-size:14px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.conv .pv{display:block;color:var(--fd-muted);font-size:13px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;margin-top:2px}
.conv time{font-size:11.5px;color:var(--fd-muted);white-space:nowrap}
.conv.unread strong{font-weight:750}
.cnt{display:inline-flex;min-width:20px;height:20px;padding:0 6px;border-radius:999px;background:var(--fd-accent);color:var(--fd-accent-fg);font-size:11.5px;font-weight:700;align-items:center;justify-content:center;margin-top:4px}
.thread{display:flex;flex-direction:column;height:100%;min-height:0}
.thread .cstat{margin:0;padding:8px 16px;border-bottom:1px solid var(--fd-border)}
.log{flex:1;overflow:auto;padding:12px 16px;display:flex;flex-direction:column;gap:6px;overscroll-behavior:contain}
.log .more{align-self:center;font-size:12px;color:var(--fd-muted);padding:4px}
.msg{max-width:82%;display:flex;flex-direction:column;align-items:flex-start}
.msg.me{align-self:flex-end;align-items:flex-end}
.msg .who{font-size:11.5px;color:var(--fd-muted);margin:6px 4px 2px}
.bub{padding:8px 12px;border-radius:calc(16px*var(--fd-rs));background:var(--fd-surface);border:1px solid var(--fd-border);white-space:pre-wrap;overflow-wrap:anywhere;font-size:14px}
.msg.me .bub{background:var(--fd-brand);color:var(--fd-on-brand);border-color:transparent;border-end-end-radius:calc(6px*var(--fd-rs))}
.msg:not(.me) .bub{border-end-start-radius:calc(6px*var(--fd-rs))}
.fd[data-theme=dark][data-brand=dark] .msg.me .bub{background:var(--fd-accent);color:var(--fd-on-accent)}
.msg .meta{font-size:11px;color:var(--fd-muted);margin:2px 4px 0;display:flex;gap:6px;align-items:center}
.acts{display:flex;flex-direction:column;gap:6px;margin-top:6px;align-self:stretch}
.act{display:flex;align-items:center;gap:8px;min-height:40px;padding:8px 12px;border:1px solid var(--fd-border);border-radius:calc(12px*var(--fd-rs));background:var(--fd-bg);color:var(--fd-brand);font:inherit;font-size:14px;font-weight:600;text-align:start;cursor:pointer}
.act span{flex:1;min-width:0}
.act .ic svg{width:18px;height:18px}
.act:hover{background:var(--fd-surface)}
.act:focus-visible{outline:2px solid var(--fd-accent);outline-offset:2px}
.fd[data-theme=dark] .act{color:var(--fd-fg)}
.msg.failed .bub{opacity:.7}
.msg .meta .lnk{font-size:11px;padding:0;color:var(--fd-danger)}
.att{display:flex;flex-wrap:wrap;gap:6px;margin-top:4px}
.att img{display:block;width:auto;height:auto;object-fit:cover;max-width:200px;max-height:180px;border-radius:calc(10px*var(--fd-rs));border:1px solid var(--fd-border);background:var(--fd-surface)}
.att a.file{display:inline-flex;align-items:center;gap:6px;padding:6px 10px;border-radius:calc(10px*var(--fd-rs));border:1px solid var(--fd-border);background:var(--fd-bg);color:var(--fd-fg);font-size:13px;text-decoration:none;max-width:220px}
.att a.file span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.sys{align-self:center;max-width:90%;text-align:center;font-size:12.5px;color:var(--fd-muted);background:var(--fd-surface);border-radius:calc(10px*var(--fd-rs));padding:6px 10px;margin:6px 0}
.typing{font-size:12px;color:var(--fd-muted);padding:0 16px 4px;min-height:18px}
.closed{margin:0 16px 8px;font-size:12.5px;color:var(--fd-muted);background:var(--fd-surface);border-radius:calc(10px*var(--fd-rs));padding:8px 10px}
.composer{border-top:1px solid var(--fd-border);padding:8px 8px 8px 8px;display:flex;flex-direction:column;gap:6px}
.composer .row{display:flex;align-items:flex-end;gap:6px}
.composer textarea{flex:1;min-height:40px;max-height:140px;resize:none;overflow-y:hidden;padding:9px 12px;border-radius:calc(12px*var(--fd-rs))}
.composer .send{width:40px;height:40px;border-radius:calc(12px*var(--fd-rs));border:0;background:var(--fd-brand);color:var(--fd-on-brand);display:inline-flex;align-items:center;justify-content:center;flex:none}
.composer .send[disabled]{opacity:.5;cursor:default}
.fd[data-theme=dark][data-brand=dark] .composer .send{background:var(--fd-accent);color:var(--fd-on-accent)}
.chips{display:flex;flex-wrap:wrap;gap:6px}
.chip{display:inline-flex;align-items:center;gap:4px;max-width:200px;padding:4px 4px 4px 10px;padding-inline:10px 4px;border-radius:999px;background:var(--fd-surface);border:1px solid var(--fd-border);font-size:12.5px}
.chip span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.chip.busy{opacity:.65}
.chip.err{border-color:var(--fd-danger);color:var(--fd-danger)}
.chip .ib{width:24px;height:24px}
.composer .err{font-size:12.5px;color:var(--fd-danger);padding:0 4px}
`;
