export const STYLES = `
:host{all:initial;display:contents}
.fd{--fd-brand:#14213D;--fd-on-brand:#fff;--fd-accent:#FF6B4A;--fd-ac-rgb:255,107,74;--fd-on-accent:#14213D;--fd-accent-fg:#fff;--fd-sh:20,33,61;--fd-rs:1;--fd-bg:#fff;--fd-fg:#14213D;--fd-muted:#5a6377;--fd-border:#e2e5ec;--fd-surface:#f5f6f9;--fd-danger:#b42318;--fd-danger-bg:#fdecea;--fd-shadow:0 18px 50px rgba(var(--fd-sh),.22),0 2px 8px rgba(var(--fd-sh),.12);font:14px/1.45 var(--fd-ff,) system-ui,-apple-system,"Segoe UI",Roboto,"Noto Sans",sans-serif;color:var(--fd-fg);-webkit-font-smoothing:antialiased;text-align:start}
.fd[data-theme=dark]{--fd-bg:#111a2e;--fd-fg:#eef1f7;--fd-muted:#a3abbe;--fd-border:#27324c;--fd-surface:#18223a;--fd-danger:#ffb4a8;--fd-danger-bg:#3b1d1d;--fd-shadow:0 18px 50px rgba(0,0,0,.5)}
*,*::before,*::after{box-sizing:border-box}
[hidden]{display:none!important}
button,input,textarea{font:inherit;color:inherit}
button{cursor:pointer;-webkit-tap-highlight-color:transparent}
:focus{outline:none}
:focus-visible{outline:2px solid var(--fd-accent);outline-offset:2px}
.ic{display:inline-flex;flex:none;line-height:0}
.fd[dir=rtl] .flip{transform:scaleX(-1)}
.sr{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap;border:0}
.launcher{position:fixed;bottom:20px;z-index:2147483000;width:56px;height:56px;border-radius:50%;border:0;background:var(--fd-brand);color:var(--fd-on-brand);display:flex;align-items:center;justify-content:center;box-shadow:0 6px 20px rgba(var(--fd-sh),.3)}
.launcher:hover{filter:brightness(1.08)}
.fd[data-pos=bottom-right] .launcher,.fd[data-pos=bottom-right] .panel{right:20px}
.fd[data-pos=bottom-left] .launcher,.fd[data-pos=bottom-left] .panel{left:20px}
.panel{position:fixed;bottom:88px;z-index:2147483001;width:380px;max-width:calc(100vw - 32px);height:600px;max-height:calc(100vh - 108px);background:var(--fd-bg);border:1px solid var(--fd-border);border-radius:calc(18px*var(--fd-rs));box-shadow:var(--fd-shadow);display:flex;flex-direction:column;overflow:hidden}
.fd[data-launcher=off] .panel{bottom:20px;max-height:calc(100vh - 40px)}
@media (prefers-reduced-motion:no-preference){.panel{animation:fd-in .18s ease-out}@keyframes fd-in{from{opacity:0;transform:translateY(8px) scale(.98)}to{opacity:1;transform:none}}}
.hd{display:flex;align-items:center;gap:8px;padding:12px 12px 12px 16px;padding-inline:16px 12px;border-bottom:1px solid var(--fd-border);min-height:58px}
.hd h2{flex:1;margin:0;font-size:16px;font-weight:650;line-height:1.3;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ib{width:36px;height:36px;border-radius:calc(10px*var(--fd-rs));border:0;background:transparent;display:inline-flex;align-items:center;justify-content:center;color:var(--fd-muted)}
.ib:hover{background:var(--fd-surface);color:var(--fd-fg)}
.hd .ib.back{margin-inline-start:-8px}
.bd{flex:1;overflow:auto;padding:16px;overscroll-behavior:contain}
.ft{padding:8px;text-align:center;font-size:11.5px;color:var(--fd-muted);border-top:1px solid var(--fd-border)}
.sub{margin:0 0 16px;color:var(--fd-muted)}
.cards{display:grid;gap:10px}
.card{display:flex;align-items:center;gap:12px;width:100%;padding:14px;border:1px solid var(--fd-border);border-radius:calc(14px*var(--fd-rs));background:var(--fd-surface);text-align:start}
.card:hover{border-color:var(--fd-brand)}
.fd[data-theme=dark] .card:hover{border-color:var(--fd-muted)}
.card .badge{width:40px;height:40px;border-radius:calc(12px*var(--fd-rs));display:flex;align-items:center;justify-content:center;background:rgba(var(--fd-ac-rgb),.14);color:var(--fd-accent)}
.card strong{display:block;font-size:14.5px;font-weight:650}
.card span.d{display:block;color:var(--fd-muted);font-size:13px;margin-top:2px}
.field{margin-bottom:14px}
.field>label,.lbl{display:block;font-size:13px;font-weight:600;margin-bottom:6px}
.in{display:block;width:100%;padding:10px 12px;border:1px solid var(--fd-border);border-radius:calc(10px*var(--fd-rs));background:var(--fd-bg);color:var(--fd-fg);font-size:14px}
.in::placeholder{color:var(--fd-muted);opacity:.8}
.in:focus{border-color:var(--fd-accent);box-shadow:0 0 0 3px rgba(var(--fd-ac-rgb),.2)}
.in[aria-invalid=true]{border-color:var(--fd-danger)}
textarea.in{min-height:116px;resize:vertical}
.hint{font-size:12.5px;color:var(--fd-danger);margin-top:6px}
.stars{display:flex;gap:4px;align-items:center}
.star{width:38px;height:38px;border:0;border-radius:calc(10px*var(--fd-rs));background:transparent;color:var(--fd-border);display:inline-flex;align-items:center;justify-content:center}
.star.on{color:var(--fd-accent)}
.star.on svg path{fill:currentColor}
.star:hover{background:var(--fd-surface)}
.stars output{margin-inline-start:8px;color:var(--fd-muted);font-size:13px}
.shot-add{display:flex;align-items:center;justify-content:center;gap:8px;width:100%;padding:12px;border:1.5px dashed var(--fd-border);border-radius:calc(12px*var(--fd-rs));background:transparent;color:var(--fd-fg);font-weight:600}
.shot-add:hover{border-color:var(--fd-accent)}
.shot-add[disabled]{opacity:.6;cursor:progress}
.shot{display:flex;gap:12px;align-items:center}
.shot canvas{width:96px;height:auto;max-height:120px;object-fit:cover;border-radius:calc(8px*var(--fd-rs));border:1px solid var(--fd-border);background:var(--fd-surface)}
.shot .acts{display:flex;flex-direction:column;gap:6px}
.lnk{border:0;background:none;padding:4px 0;color:var(--fd-fg);font-weight:600;text-decoration:underline;text-underline-offset:3px;text-align:start}
.note{font-size:12px;color:var(--fd-muted);margin:14px 0}
.btn{display:flex;align-items:center;justify-content:center;gap:8px;width:100%;height:46px;border:0;border-radius:calc(12px*var(--fd-rs));background:var(--fd-brand);color:var(--fd-on-brand);font-weight:650;font-size:15px}
.btn:hover{filter:brightness(1.1)}
.btn[disabled]{opacity:.65;cursor:progress}
.btn.sec{background:var(--fd-surface);color:var(--fd-fg);border:1px solid var(--fd-border)}
.fd[data-theme=dark][data-brand=dark] .btn:not(.sec){background:var(--fd-accent);color:var(--fd-on-accent)}
.alert{display:flex;gap:10px;align-items:flex-start;padding:10px 12px;border-radius:calc(10px*var(--fd-rs));background:var(--fd-danger-bg);color:var(--fd-danger);font-size:13.5px;margin-bottom:14px}
.alert .lnk{color:inherit;padding:0;margin-inline-start:auto;white-space:nowrap}
.alert.off{background:var(--fd-surface);color:var(--fd-fg)}
.done{display:flex;flex-direction:column;align-items:center;text-align:center;padding:36px 8px 12px}
.done .ok{width:64px;height:64px;border-radius:50%;background:var(--fd-accent);color:var(--fd-accent-fg);display:flex;align-items:center;justify-content:center;margin-bottom:18px}
.done .ok svg{width:30px;height:30px}
.done h3{margin:0 0 6px;font-size:19px}
.done p{margin:0 0 24px;color:var(--fd-muted)}
.panel.wide{width:min(960px,calc(100vw - 32px));height:min(760px,calc(100vh - 40px));max-height:calc(100vh - 40px);bottom:20px}
.lbadge{position:absolute;top:-2px;inset-inline-end:-2px;min-width:20px;height:20px;padding:0 5px;border-radius:999px;background:var(--fd-accent);color:var(--fd-accent-fg);font-size:11px;font-weight:700;line-height:20px;text-align:center;box-shadow:0 0 0 2px var(--fd-bg)}
.tabs{display:flex;gap:0;padding:6px 6px 0;border-bottom:1px solid var(--fd-border);overflow-x:auto;scrollbar-width:none;flex:none}
.tabs::-webkit-scrollbar{display:none}
.tab{position:relative;display:inline-flex;align-items:center;gap:5px;border:0;background:none;padding:8px 7px 10px;font-size:12.5px;font-weight:600;color:var(--fd-muted);white-space:nowrap;border-radius:calc(8px*var(--fd-rs)) calc(8px*var(--fd-rs)) 0 0}
.tab:hover{color:var(--fd-fg);background:var(--fd-surface)}
.tab[aria-selected=true]{color:var(--fd-fg)}
.tab[aria-selected=true]::after{content:"";position:absolute;inset-inline:8px;bottom:-1px;height:2px;border-radius:999px;background:var(--fd-accent)}
.tcnt{min-width:18px;height:18px;padding:0 5px;border-radius:999px;background:var(--fd-accent);color:var(--fd-accent-fg);font-size:11px;line-height:18px;text-align:center}
.tdot{width:7px;height:7px;border-radius:50%;background:var(--fd-accent)}
.bd.fill{padding:0;overflow:hidden;display:flex;flex-direction:column}
.bd.fill>*{flex:1;min-height:0}
.toast{position:fixed;bottom:88px;z-index:2147483001;width:340px;max-width:calc(100vw - 32px);background:var(--fd-bg);color:var(--fd-fg);border:1px solid var(--fd-border);border-radius:calc(14px*var(--fd-rs));box-shadow:var(--fd-shadow);padding:14px;display:flex;flex-direction:column;gap:10px}
.fd[data-pos=bottom-right] .toast{right:20px}
.fd[data-pos=bottom-left] .toast{left:20px}
.fd[data-launcher=off] .toast{bottom:20px}
.toast strong{display:block;font-size:14px}
.toast p{margin:4px 0 0;color:var(--fd-muted);font-size:13px;display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden}
.toast .acts{display:flex;gap:8px}
.btn.sm{height:36px;width:auto;padding:0 14px;font-size:13.5px;border-radius:calc(10px*var(--fd-rs))}
.loading{display:flex;justify-content:center;padding:28px 0}
.spin{width:22px;height:22px;border-radius:50%;border:2.5px solid var(--fd-border);border-top-color:var(--fd-accent);display:inline-block}
@media (prefers-reduced-motion:no-preference){.spin{animation:fd-spin .8s linear infinite}@keyframes fd-spin{to{transform:rotate(360deg)}}}
.empty{text-align:center;padding:28px 8px;color:var(--fd-muted)}
.empty strong{display:block;color:var(--fd-fg);font-size:15px;margin-bottom:4px}
.empty p{margin:0}
.srch{position:relative;margin-bottom:10px}
.srch .ic{position:absolute;top:50%;transform:translateY(-50%);inset-inline-start:11px;color:var(--fd-muted)}
.srch .in{padding-inline-start:38px}
.bar{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:12px}
.segs{display:inline-flex;padding:3px;border-radius:calc(10px*var(--fd-rs));background:var(--fd-surface);border:1px solid var(--fd-border)}
.seg{border:0;background:none;padding:6px 10px;border-radius:calc(7px*var(--fd-rs));font-size:12.5px;font-weight:600;color:var(--fd-muted)}
.seg[aria-pressed=true]{background:var(--fd-bg);color:var(--fd-fg);box-shadow:0 1px 2px rgba(var(--fd-sh),.12)}
.items{list-style:none;margin:0;padding:0;display:grid;gap:8px}
.item{display:flex;gap:10px;align-items:flex-start;padding:10px;border:1px solid var(--fd-border);border-radius:calc(12px*var(--fd-rs));background:var(--fd-surface)}
.vote{flex:none;width:48px;min-height:52px;border:1px solid var(--fd-border);border-radius:calc(10px*var(--fd-rs));background:var(--fd-bg);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:0;font-weight:700;font-size:13px;color:var(--fd-fg)}
.vote:hover{border-color:var(--fd-accent)}
.vote.on{border-color:var(--fd-accent);background:rgba(var(--fd-ac-rgb),.12);color:var(--fd-accent)}
.vote[aria-disabled=true]{cursor:default}
.itm{flex:1;min-width:0;border:0;background:none;padding:2px 0;text-align:start;display:flex;flex-direction:column;gap:4px}
.itm strong{font-size:14px;font-weight:650;overflow-wrap:anywhere}
.desc{color:var(--fd-muted);font-size:13px;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;overflow-wrap:anywhere}
.meta{display:flex;flex-wrap:wrap;align-items:center;gap:6px 10px;font-size:12px;color:var(--fd-muted)}
.chip{display:inline-flex;align-items:center;padding:2px 8px;border-radius:999px;background:var(--fd-bg);border:1px solid var(--fd-border);font-size:11.5px;font-weight:600;color:var(--fd-fg)}
.chip.mine{background:rgba(var(--fd-ac-rgb),.12);border-color:transparent;color:var(--fd-accent)}
.dhead{display:flex;gap:12px;align-items:flex-start;margin-bottom:12px}
.dtitle{margin:0 0 6px;font-size:17px;line-height:1.3;overflow-wrap:anywhere}
.dbody{white-space:pre-wrap;overflow-wrap:anywhere;margin:0 0 16px}
.comments h4{margin:0 0 8px;font-size:13px;color:var(--fd-muted);font-weight:650}
.cmt{padding:10px 12px;border-radius:calc(12px*var(--fd-rs));background:var(--fd-surface);margin-bottom:8px}
.cmt.team{border-inline-start:3px solid var(--fd-accent)}
.cmt p{margin:4px 0 0;white-space:pre-wrap;overflow-wrap:anywhere}
.cmt .meta strong{color:var(--fd-accent)}
.rcol{margin-bottom:18px}
.rcol h3{display:flex;align-items:center;gap:8px;margin:0 0 8px;font-size:14px}
.rcol h3 i{width:10px;height:10px;border-radius:calc(3px*var(--fd-rs));background:var(--fd-muted)}
.rcol.s-in_progress h3 i{background:#f79009}
.rcol.s-released h3 i{background:#12b76a}
.rcol h3 .cnt{margin-inline-start:auto;font-size:12px;color:var(--fd-muted);font-weight:600}
.rcol ul{list-style:none;margin:0;padding:0;display:grid;gap:8px}
.rcard{padding:10px 12px;border:1px solid var(--fd-border);border-radius:calc(12px*var(--fd-rs));background:var(--fd-surface);display:flex;flex-direction:column;gap:4px}
.rcard.hl{border-color:var(--fd-accent);box-shadow:0 0 0 3px rgba(var(--fd-ac-rgb),.18)}
.rcol .none{margin:0;color:var(--fd-muted)}
.entry{padding-bottom:16px;margin-bottom:16px;border-bottom:1px solid var(--fd-border)}
.entry:last-child{border-bottom:0}
.entry h3{margin:6px 0 8px;font-size:16px}
.md{overflow-wrap:anywhere}
.md>*:first-child{margin-top:0}
.md p,.md ul,.md ol,.md pre,.md blockquote{margin:0 0 10px}
.md h3,.md h4,.md h5,.md h6{margin:14px 0 6px;font-size:14.5px}
.md ul,.md ol{padding-inline-start:20px}
.md a{color:inherit;text-decoration:underline;text-underline-offset:2px}
.md code{font:12.5px/1.4 ui-monospace,SFMono-Regular,Menlo,monospace;background:var(--fd-surface);padding:1px 5px;border-radius:calc(5px*var(--fd-rs))}
.md pre{background:var(--fd-surface);padding:10px;border-radius:calc(10px*var(--fd-rs));overflow:auto}
.md pre code{padding:0;background:none}
.md blockquote{border-inline-start:3px solid var(--fd-border);padding-inline-start:10px;color:var(--fd-muted)}
.md hr{border:0;border-top:1px solid var(--fd-border);margin:12px 0}
.offer{display:flex;flex-direction:column;gap:6px;padding:14px;border-radius:calc(14px*var(--fd-rs));border:1px solid rgba(var(--fd-ac-rgb),.45);background:linear-gradient(180deg,rgba(var(--fd-ac-rgb),.12),rgba(var(--fd-ac-rgb),.03));max-width:320px}
.offer.done{opacity:.7}
.offer strong{font-size:15px}
.offer p{margin:0;color:var(--fd-muted);font-size:13.5px;overflow-wrap:anywhere}
.offer .onote{color:var(--fd-danger)}
.obadge{align-self:flex-start;padding:2px 8px;border-radius:999px;background:var(--fd-accent);color:var(--fd-accent-fg);font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:.03em}
.oacts{display:flex;flex-wrap:wrap;gap:8px;margin-top:4px}
.prefs{display:flex;align-items:flex-start;gap:12px;margin-top:16px;padding:12px;border:1px solid var(--fd-border);border-radius:calc(12px*var(--fd-rs))}
.prefs .tx{flex:1}
.prefs strong{display:block;font-size:13.5px}
.prefs p{margin:2px 0 0;font-size:12.5px;color:var(--fd-muted)}
.switch{flex:none;position:relative;width:44px;height:26px;border-radius:999px;border:0;background:var(--fd-border);padding:0}
.switch .knob{position:absolute;top:3px;inset-inline-start:3px;width:20px;height:20px;border-radius:50%;background:#fff;box-shadow:0 1px 3px rgba(0,0,0,.25);transition:inset-inline-start .15s}
.switch[aria-checked=true]{background:var(--fd-accent)}
.switch[aria-checked=true] .knob{inset-inline-start:21px}
.switch[disabled]{opacity:.5}
.opts{border:0;margin:0 0 14px;padding:0;display:grid;gap:8px}
.opt{display:flex;align-items:center;gap:10px;padding:12px;border:1px solid var(--fd-border);border-radius:calc(12px*var(--fd-rs));background:var(--fd-surface);cursor:pointer;font-weight:600}
.opt:has(input:checked){border-color:var(--fd-accent);background:rgba(var(--fd-ac-rgb),.1)}
.opt input{accent-color:var(--fd-accent);width:18px;height:18px;margin:0}
.tech .cards{margin-top:12px}
.mine{margin-top:18px}
.mine h3{margin:0 0 8px;font-size:13px;color:var(--fd-muted);font-weight:650}
.mine-list{list-style:none;margin:0;padding:0;display:grid;gap:6px}
.itm.row{width:100%;padding:10px 12px;border:1px solid var(--fd-border);border-radius:calc(12px*var(--fd-rs));background:var(--fd-surface)}
.itm.row:hover{border-color:var(--fd-brand)}
@media (max-width:520px){
.panel,.panel.wide{inset:0!important;width:100%;max-width:none;height:100%;max-height:none;border-radius:0;border:0}
.launcher{bottom:16px}
.toast{bottom:84px}
.fd[data-pos=bottom-right] .launcher{right:16px}
.fd[data-pos=bottom-left] .launcher{left:16px}
.in{font-size:16px}
}
@supports (height:100dvh){@media (max-width:520px){.panel,.panel.wide{height:100dvh}}}
`;
