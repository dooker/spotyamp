// SpotyAmp: a classic desktop-media-player interface for the Spotify desktop app (Spicetify extension).
// https://github.com/dooker/spotyamp  ·  MIT License  ·  Copyright (c) 2026 Ingmar Ross
//
// Six windows drawn from scratch in CSS/canvas: main player, equalizer, playlist editor, media library,
// Now Playing, visualizer. Switch between SpotyAmp and normal Spotify with Ctrl+Alt+W, the top bar
// button in Spotify, or the close button on the main window.
(function SpotyAmp() {
  "use strict";
  const S = window.Spicetify;
  if (!S || !S.Player || !S.Player.origin || !S.Platform || !S.Platform.PlayerAPI || !S.Topbar || !S.GraphQL || !S.CosmosAsync) {
    setTimeout(SpotyAmp, 300);
    return;
  }
  const P = S.Platform;
  // The build: { date, commit, changelog }, written into the installed copy by "spotyamp install" / "spotyamp
  // reload" (date-based: the date of the commit it was built from). null in a copy installed by hand.
  const BUILD = null;
  const buildLabel = () => (BUILD ? BUILD.date + (BUILD.commit ? " (" + BUILD.commit + ")" : "") : "not stamped (installed by hand)");
  const REPO = "https://github.com/dooker/spotyamp", AUTHOR = "dooker";
  const LS = "spotyamp:";
  const store = {
    get: (k, d) => {
      try {
        const v = localStorage.getItem(LS + k);
        return v === null ? d : JSON.parse(v);
      } catch {
        return d;
      }
    },
    set: (k, v) => localStorage.setItem(LS + k, JSON.stringify(v)),
  };

  // ------------------------------------------------------------------ helpers
  const $ = (sel, root = document) => root.querySelector(sel);
  const h = (tag, attrs = {}, ...kids) => {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (k === "class") e.className = v;
      else if (k === "style" && typeof v === "object") Object.assign(e.style, v);
      else if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
      else if (v !== false && v != null) e.setAttribute(k, v === true ? "" : v);
    }
    for (const k of kids.flat()) if (k != null) e.append(k.nodeType ? k : document.createTextNode(k));
    return e;
  };
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const fmt = (ms) => {
    if (!isFinite(ms) || ms < 0) ms = 0;
    const s = Math.floor(ms / 1000);
    const hh = Math.floor(s / 3600);
    const mm = Math.floor((s % 3600) / 60);
    const ss = String(s % 60).padStart(2, "0");
    return hh ? `${hh}:${String(mm).padStart(2, "0")}:${ss}` : `${mm}:${ss}`;
  };
  const img = (u) => (!u ? "" : u.startsWith("spotify:image:") ? "https://i.scdn.co/image/" + u.slice(14) : u);
  const typeOf = (uri) => (uri || "").split(":")[1] || "";
  const durMs = (d) => (d == null ? 0 : typeof d === "number" ? d : d.milliseconds ?? d.totalMilliseconds ?? 0);
  const esc = (s) => String(s ?? "");
  const toast = (msg) => S.showNotification?.(msg);

  // ------------------------------------------------------------------ state
  const st = {
    mode: store.get("mode", "classic"),
    zoom: store.get("zoom", 2),
    vis: store.get("vis", "spectrum"),
    remaining: store.get("remaining", false),
    lyricTicker: store.get("lyricTicker", false),
    shown: { eq: true, pl: true, ml: true, np: true, vz: true, ...store.get("shown", {}), cn: false, ab: false },
    shade: store.get("shade", {}),
    layout: store.get("layout3", null),
    vzMode: store.get("vzMode", "bars") === "video" ? "bars" : store.get("vzMode", "bars"),
    npTab: store.get("npTab", "cover"),
    audio: null,
    audioUri: null,
    lyrics: null,
    lyricsUri: null,
    lastTrackUri: null,
    pl: { rows: [], ctxUri: null, sel: new Set(), anchor: -1, title: "" },
    ml: { view: store.get("mlView", "recent"), rows: [], crumb: [], sel: new Set(), anchor: -1, query: "", container: null },
    eqPresetName: store.get("eqPreset", "Flat"),
    dragging: null,
  };

  // ------------------------------------------------------------------ CSS
  const CSS = `
#sa-root{position:fixed;inset:0;z-index:2147483000;background:#0d0d16;
  background-image:radial-gradient(#1a1a28 1px,transparent 1px);background-size:4px 4px;
  font-family:Tahoma,Verdana,Arial,sans-serif;color:#d8d8e8;-webkit-font-smoothing:none;user-select:none;cursor:default;
  --face:#2a2a3e;--face2:#22223a;--lo:#14141f;--bl:#8a8aa8;--bd:#07070d;--lcd:#000;--g:#00e000;--g2:#7dff7d;--gd:#0f3d0f;
  --gold:#e0b84a;--sel:#0000c6;--btn1:#cfcfd8;--btn2:#8c8c9c;--ink:#14141e;--z:2}
#sa-root.sa-hidden{display:none}
#sa-root *{box-sizing:border-box}
#sa-drag{position:absolute;left:0;right:0;top:0;height:28px;-webkit-app-region:drag}
.sa-win{position:absolute;-webkit-app-region:no-drag;background:var(--face);
  box-shadow:inset 1px 1px 0 var(--bl),inset -1px -1px 0 var(--bd),0 0 0 1px #000,4px 4px 0 rgba(0,0,0,.35)}
.sa-win.sa-off{display:none}
/* every window is its own layer: what is inside one (the Media Library's sticky column header) never draws
   over another window. About is a dialog, above the other windows, and the Devices pop-up above About.
   MILKDROP's window full screen (the fallback when real full screen isn't available) covers all windows */
.sa-win{isolation:isolate}
.sa-win[data-win=ab]{z-index:10}
.sa-win[data-win=cn]{z-index:11}
.sa-win[data-win=vz].sa-md-full{z-index:20}
.sa-skin{position:absolute;left:0;top:0;width:275px;height:116px;zoom:var(--z);overflow:hidden}
.sa-shaded .sa-skin{height:14px}
/* ---------- title bars ---------- */
.sa-title{position:absolute;left:0;right:0;top:0;height:14px;display:flex;align-items:center;gap:3px;padding:0 3px;
  background:linear-gradient(#34344c,#1d1d2c);cursor:default}
.sa-title .sa-stripes{flex:1;height:7px;background:repeating-linear-gradient(to bottom,#7a6630 0 1px,transparent 1px 2px)}
.sa-win.sa-active .sa-title .sa-stripes{background:repeating-linear-gradient(to bottom,var(--gold) 0 1px,transparent 1px 2px)}
.sa-title .sa-name{font:bold 8px/8px Tahoma,Verdana,sans-serif;letter-spacing:1px;color:#9a8a5a;padding:0 2px;white-space:nowrap}
.sa-win.sa-active .sa-title .sa-name{color:#fff2c0}
.sa-tb{width:9px;height:9px;flex:none;background:linear-gradient(var(--btn1),var(--btn2));
  box-shadow:inset 1px 1px 0 #fff,inset -1px -1px 0 #4a4a58;display:grid;place-items:center;font:bold 7px/7px Arial;color:var(--ink)}
.sa-tb:active{box-shadow:inset 1px 1px 0 #4a4a58,inset -1px -1px 0 #fff}
.sa-logo{width:9px;height:9px;flex:none;background:
  linear-gradient(var(--gold),var(--gold)) 1px 5px/2px 3px no-repeat,
  linear-gradient(var(--gold),var(--gold)) 4px 2px/2px 6px no-repeat,
  linear-gradient(var(--gold),var(--gold)) 7px 4px/2px 4px no-repeat}
/* ---------- generic widgets ---------- */
.sa-lcd{position:absolute;background:var(--lcd);box-shadow:inset 1px 1px 0 var(--bd),inset -1px -1px 0 #3a3a52}
.sa-btn{position:absolute;background:linear-gradient(var(--btn1),var(--btn2));color:var(--ink);
  box-shadow:inset 1px 1px 0 #fff,inset -1px -1px 0 #3c3c48,0 0 0 1px #000;display:grid;place-items:center;
  font:bold 6px/6px Tahoma,Arial;letter-spacing:.5px}
.sa-btn:active,.sa-btn.sa-down{background:linear-gradient(var(--btn2),var(--btn1));box-shadow:inset 1px 1px 0 #3c3c48,inset -1px -1px 0 #fff,0 0 0 1px #000}
.sa-btn svg{width:9px;height:9px;fill:var(--ink)}
.sa-led{width:4px;height:3px;background:#1d3a1d;box-shadow:inset 0 0 0 .5px #000;display:inline-block;margin-right:2px;vertical-align:middle}
.sa-led.on{background:var(--g);box-shadow:0 0 2px var(--g)}
.sa-lbl{position:absolute;font:bold 6px/6px Tahoma,Arial;color:#8f8fae;letter-spacing:.5px}
.sa-lcdtxt{position:absolute;font:bold 7px/7px "Courier New",monospace;color:var(--g)}
.sa-lcdtxt.dim{color:var(--gd)}
/* sliders */
.sa-hslider{position:absolute;background:#0a0a14;box-shadow:inset 1px 1px 0 var(--bd),inset -1px -1px 0 #44445e}
.sa-hslider .fill{position:absolute;left:1px;top:3px;bottom:3px;background:linear-gradient(90deg,#1a8f1a,#c8c81a 70%,#d81a1a)}
.sa-seek .fill{background:repeating-linear-gradient(90deg,#00b000 0 2px,#004400 2px 3px);top:3px;bottom:3px}
.sa-thumb{position:absolute;top:0;height:100%;background:linear-gradient(var(--btn1),var(--btn2));
  box-shadow:inset 1px 1px 0 #fff,inset -1px -1px 0 #3c3c48,0 0 0 1px #000}
.sa-thumb::after{content:"";position:absolute;left:50%;top:25%;bottom:25%;width:1px;margin-left:-1px;background:#555;box-shadow:2px 0 0 #555,-2px 0 0 #555}
/* clutterbar */
.sa-clutter{position:absolute;left:10px;top:22px;width:8px;display:flex;flex-direction:column;gap:1px}
.sa-clutter div{height:7.4px;background:#14141f;color:#7f7fa0;font:bold 6px/7px Tahoma,Arial;text-align:center;box-shadow:inset -1px -1px 0 #3a3a52}
.sa-clutter div.on{color:var(--g);background:#0a1a0a}
.sa-clutter div:active{color:#fff}
/* ---------- playlist + media library (real px) ---------- */
.sa-pwin{min-width:220px;min-height:90px}
.sa-pwin .sa-title{zoom:var(--z);height:14px}
.sa-body{position:absolute;left:calc(6px * var(--z));right:calc(6px * var(--z));top:calc(16px * var(--z));bottom:calc(20px * var(--z))}
.sa-pwin.sa-shaded{height:calc(14px * var(--z))!important;min-height:0}
.sa-pwin.sa-shaded .sa-body,.sa-pwin.sa-shaded .sa-foot,.sa-pwin.sa-shaded .sa-grip{display:none}
.sa-list{position:absolute;inset:0;background:#000;overflow:auto;box-shadow:inset 1px 1px 0 var(--bd),inset -1px -1px 0 #3a3a52;
  font:12px/16px Arial,Helvetica,sans-serif;color:var(--g)}
.sa-row{display:flex;gap:8px;padding:0 6px;white-space:nowrap;height:16px;cursor:default}
.sa-row > .t{flex:1;overflow:hidden;text-overflow:ellipsis}
.sa-row > .d{flex:none;text-align:right;min-width:42px}
.sa-row.cur{color:#fff}
.sa-row.sel{background:var(--sel)}
.sa-row.q{color:#ffd860}
.sa-row.hdr{color:var(--gold);font-weight:bold;text-transform:uppercase;font-size:10px;letter-spacing:1px;border-top:1px solid #222}
.sa-row.dim{color:#3f9f3f}
.sa-foot{position:absolute;left:calc(6px*var(--z));right:calc(6px*var(--z));bottom:calc(3px*var(--z));height:calc(15px*var(--z));display:flex;gap:calc(2px*var(--z));align-items:center}
.sa-fbtn{height:100%;padding:0 calc(4px*var(--z));background:linear-gradient(var(--btn1),var(--btn2));color:var(--ink);
  box-shadow:inset 1px 1px 0 #fff,inset -1px -1px 0 #3c3c48,0 0 0 1px #000;display:grid;place-items:center;
  font:bold calc(6px*var(--z))/1 Tahoma,Arial;letter-spacing:.5px;white-space:nowrap}
.sa-fbtn:active{background:linear-gradient(var(--btn2),var(--btn1))}
.sa-flcd{height:100%;flex:1;min-width:40px;background:#000;color:var(--g);font:bold calc(6px*var(--z)) "Courier New",monospace;
  display:flex;align-items:center;justify-content:flex-end;padding:0 6px;box-shadow:inset 1px 1px 0 var(--bd),inset -1px -1px 0 #3a3a52;overflow:hidden;white-space:nowrap}
.sa-grip{position:absolute;right:0;bottom:0;width:calc(8px*var(--z));height:calc(8px*var(--z));cursor:nwse-resize;
  background:repeating-linear-gradient(135deg,transparent 0 2px,#7a7a96 2px 3px)}
.sa-list::-webkit-scrollbar{width:calc(8px*var(--z));background:#16162a}
.sa-list::-webkit-scrollbar-thumb{background:linear-gradient(90deg,var(--btn1),var(--btn2));box-shadow:inset 1px 1px 0 #fff,inset -1px -1px 0 #3c3c48}
/* media library layout */
.sa-ml-tree{position:absolute;left:0;top:0;bottom:0;width:190px;background:#000;overflow:auto;
  box-shadow:inset 1px 1px 0 var(--bd),inset -1px -1px 0 #3a3a52;font:12px/18px Arial;color:var(--g);padding:4px 0}
.sa-ml-tree .grp{color:var(--gold);font:bold 10px/18px Tahoma;letter-spacing:1px;padding:4px 8px 0;text-transform:uppercase}
.sa-ml-tree .it{padding:0 8px 0 16px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.sa-ml-tree .it:hover{background:#002200}
.sa-ml-tree .it.on{background:var(--sel);color:#fff}
.sa-ml-art{position:absolute;left:0;bottom:0;width:190px;height:190px;background:#000 center/cover no-repeat;
  box-shadow:inset 1px 1px 0 var(--bd),inset -1px -1px 0 #3a3a52, inset 0 0 0 2px #000}
.sa-ml-main{position:absolute;left:196px;right:0;top:0;bottom:0}
.sa-ml-bar{position:absolute;left:0;right:0;top:0;height:24px;display:flex;gap:4px;align-items:center}
.sa-ml-bar input{flex:1;height:22px;background:#000;border:none;color:var(--g);font:12px "Courier New",monospace;padding:0 6px;
  box-shadow:inset 1px 1px 0 var(--bd),inset -1px -1px 0 #3a3a52;outline:none;caret-color:var(--g);user-select:text}
.sa-ml-bar .crumb{flex:1;color:var(--gold);font:bold 11px Tahoma;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.sa-ml-bar .sa-fbtn{height:22px;font-size:10px;padding:0 8px}
.sa-ml-main .sa-list{top:28px}
.sa-cols{display:flex;gap:8px;padding:0 6px;height:18px;line-height:18px;background:linear-gradient(var(--btn1),var(--btn2));
  color:var(--ink);font:bold 10px/18px Tahoma;position:sticky;top:0;z-index:1}
.sa-row > .c2,.sa-cols > .c2{width:28%;overflow:hidden;text-overflow:ellipsis;flex:none}
.sa-row > .c3,.sa-cols > .c3{width:18%;overflow:hidden;text-overflow:ellipsis;flex:none;color:#3f9f3f}
.sa-cols > .c3{color:var(--ink)}
.sa-cols > .t{flex:1}
.sa-row.sel > .c3{color:#9f9fff}
.sa-lyr{padding:10px 14px;font:15px/24px Arial;color:#2f8f2f;white-space:normal}
.sa-lyr div{cursor:pointer}
.sa-lyr div.now{color:#fff;font-weight:bold}
.sa-lyr div:hover{color:var(--g2)}
.sa-np{padding:14px;display:flex;gap:16px;color:var(--g);font:13px/20px Arial;white-space:normal}
.sa-np img{width:220px;height:220px;flex:none;box-shadow:0 0 0 2px #222}
.sa-np b{color:#fff;font-size:16px}
.sa-np .k{color:var(--gold);font:bold 10px Tahoma;letter-spacing:1px;text-transform:uppercase;margin-top:8px}
.sa-msg{padding:10px;color:#3f9f3f;font:12px Arial;white-space:normal}
/* menus */
.sa-menu{position:fixed;z-index:2147483600;min-width:180px;background:#d4d4dc;color:#000;padding:2px;
  box-shadow:inset 1px 1px 0 #fff,inset -1px -1px 0 #44444e,0 0 0 1px #000,3px 3px 0 rgba(0,0,0,.5);font:12px/20px Tahoma,Arial}
.sa-menu div{padding:0 18px 0 22px;white-space:nowrap;position:relative}
.sa-menu div.chk::before{content:"\\2713";position:absolute;left:7px}
.sa-menu div:hover{background:#0a246a;color:#fff}
.sa-menu hr{border:none;border-top:1px solid #888;border-bottom:1px solid #fff;margin:3px 2px}
.sa-menu div.dis{color:#888;pointer-events:none}
/* main window specifics */
.sa-time{position:absolute;left:36px;top:26px;height:13px;display:flex;gap:2px;cursor:pointer}
.sa-time svg{width:9px;height:13px}
.sa-state{position:absolute;left:26px;top:28px;width:9px;height:9px}
.sa-state svg{width:9px;height:9px}
canvas.sa-px{position:absolute;image-rendering:pixelated}
.sa-eqsl{position:absolute;width:14px;height:63px}
.sa-eqsl .track{position:absolute;left:5px;width:4px;top:0;bottom:0;background:#08080f;box-shadow:inset 1px 1px 0 var(--bd),inset -1px -1px 0 #3a3a52}
.sa-eqsl .fill{position:absolute;left:5px;width:4px}
.sa-eqsl .knob{position:absolute;left:0;width:14px;height:11px;background:linear-gradient(var(--btn1),var(--btn2));
  box-shadow:inset 1px 1px 0 #fff,inset -1px -1px 0 #3c3c48,0 0 0 1px #000}
.sa-eqsl .knob::after{content:"";position:absolute;left:3px;right:3px;top:5px;height:1px;background:#555}
.sa-np-body{position:absolute;inset:0;background:#000;box-shadow:inset 1px 1px 0 var(--bd),inset -1px -1px 0 #3a3a52;overflow:hidden;display:flex;flex-direction:column}
.sa-np-cover{flex:1;min-height:0;background:#000 center/contain no-repeat;position:relative}
.sa-np-cover.hero{background-size:cover}
.sa-fbtn.off{color:#7a7a86;cursor:default}
.sa-fbtn.off .sa-led{opacity:.3}
.sa-np-canvas{position:absolute;inset:0;width:100%;height:100%;object-fit:contain;background:#000;display:none}
.sa-vz-video{position:absolute;inset:0;background:#000;display:none;overflow:hidden}
.sa-vz-video .VideoPlayer__container{width:100%!important;height:100%!important;display:grid!important;place-items:center}
#sa-root .sa-vz-video video{width:100%!important;height:100%!important;max-height:100%!important;min-height:0!important;aspect-ratio:auto!important;object-fit:contain!important;position:static!important;transform:none!important}
.sa-np-meta{padding:6px 10px 8px;font:bold 15px/19px Arial;color:#fff;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.sa-np-meta div+div{font:13px/17px Arial;color:var(--g)}
.sa-np-lyr{flex:1;overflow:auto;padding:30% 14px;font:bold 15px/24px Arial;color:#2a7a2a;text-align:center;scroll-behavior:smooth}
.sa-np-lyr div{cursor:pointer;padding:1px 0}
.sa-np-desc{flex:1;overflow:auto;padding:10px 14px;font:12px/17px Arial;color:#3fbf3f;user-select:text}
.sa-np-desc .h{font:bold 15px/19px Arial;color:#fff}
.sa-np-desc .s{color:var(--gold);margin:2px 0 8px;font-size:11px}
.sa-np-desc p{margin:0 0 8px}
.sa-np-desc .m{color:#2a7a2a;text-align:center;margin-top:30%}
.sa-fbtn.off{color:#7a7a86;cursor:default}
.sa-fbtn.off .sa-led{opacity:.3}
.sa-link{color:var(--gold);text-decoration:underline;cursor:pointer}
.sa-link:focus-visible{outline:1px dotted var(--gold);outline-offset:2px}
.sa-show{display:flex;gap:10px;padding:8px 6px;border-bottom:1px solid #222}
.sa-show img{width:84px;height:84px;object-fit:cover;flex:none}
.sa-show .i{min-width:0;flex:1}
.sa-show .n{color:#fff;font:bold 14px/18px Arial}
.sa-show .p{color:var(--gold);font-size:11px;margin:2px 0 4px}
.sa-show .d{color:#3fbf3f;font-size:11px;line-height:14px;max-height:42px;overflow:hidden;white-space:normal}
.sa-row > .c4,.sa-cols > .c4{width:12%;overflow:hidden;text-overflow:ellipsis;flex:none;text-align:right;color:#3f9f3f}
.sa-cols > .c4{color:var(--ink)}
.ep .sa-row > .c2,.ep .sa-cols > .c2{width:13%}
.ep .sa-row > .c3,.ep .sa-cols > .c3{width:9%;text-align:right}
.sa-row.played > .t{color:#3f9f3f}
.sa-row.na{color:#2a5a2a}
.sa-tag{margin-left:6px;padding:0 3px;font-size:9px;border:1px solid var(--gold);color:var(--gold);vertical-align:1px}
.sa-np-lyr div.now{color:#fff;font-size:18px;text-shadow:0 0 6px rgba(0,255,0,.5)}
.sa-np-lyr::-webkit-scrollbar{width:0}
.sa-tabs{position:absolute;left:calc(6px*var(--z));right:calc(6px*var(--z));top:calc(16px*var(--z));height:calc(11px*var(--z));display:flex;gap:calc(3px*var(--z));align-items:center}
.sa-tabs .sa-fbtn{font-size:calc(5.5px*var(--z))}
.sa-tabs .sp{flex:1}
.sa-synced{font:bold calc(5.5px*var(--z)) Tahoma;color:#2a4a2a;padding:0 4px;box-shadow:inset 1px 1px 0 var(--bd),inset -1px -1px 0 #3a3a52;background:#000;height:100%;display:grid;place-items:center}
.sa-synced.on{color:var(--g)}
.sa-win[data-win=np] .sa-body,.sa-win[data-win=vz] .sa-body{top:calc(29px*var(--z))}
.sa-win[data-win=vz] canvas{position:absolute;inset:0;width:100%;height:100%;background:#000;box-shadow:inset 1px 1px 0 var(--bd)}
.sa-win[data-win=vz] canvas.sa-md,.sa-md-osd{display:none}
.sa-win[data-win=vz].sa-md-on canvas.sa-md{display:block}
.sa-win[data-win=vz].sa-md-on .sa-md-osd,.sa-win[data-win=vz].sa-md-loading .sa-md-osd{display:block}
.sa-win[data-win=vz].sa-md-on .sa-body > canvas:first-child{visibility:hidden}
.sa-md-osd{position:absolute;inset:0;pointer-events:none;overflow:hidden;font:bold 13px Arial;color:#fff;text-shadow:1px 1px 0 #000,0 0 4px #000}
.sa-md-osd .name,.sa-md-osd .note{position:absolute;right:8px;top:6px;opacity:0}
.sa-md-osd .note{top:24px;color:#ffd860}
.sa-md-osd .fade{animation:sa-md-fade 3.5s ease-out forwards}
@keyframes sa-md-fade{0%,70%{opacity:1}100%{opacity:0}}
.sa-md-osd .info{position:absolute;left:8px;bottom:6px}
.sa-md-osd .msg{position:absolute;inset:0;display:grid;place-items:center;text-align:center;padding:20px;color:#3fbf3f;font:bold 12px "Courier New",monospace}
.sa-md-osd .title-anim{position:absolute;left:12%;right:12%;top:50%;text-align:center;font:bold 20px/26px Arial;animation:sa-md-title 5s ease-out forwards}
@keyframes sa-md-title{0%{transform:translateY(-50%) scale(.2);opacity:0}15%{opacity:1}70%{transform:translateY(-50%) scale(1.08);opacity:1}100%{transform:translateY(-50%) scale(1.2);opacity:0}}
.sa-md-osd .panel{position:absolute;left:10px;top:10px;bottom:10px;max-width:70%;background:rgba(0,0,0,.78);border:1px solid #3a3a52;padding:6px 10px;
  font:12px/17px Arial;pointer-events:auto;overflow:auto;text-shadow:none}
.sa-md-osd .panel .hd{color:var(--gold);font-weight:bold;margin-bottom:4px}
.sa-md-osd .panel b{display:inline-block;width:110px;color:#3fbf3f}
.sa-md-osd .panel.list div{cursor:pointer;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.sa-md-osd .panel.list div:hover{background:#1a1a2a}
.sa-md-osd .panel.list div.cur{color:#ffd860}
.sa-win[data-win=vz].sa-md-full .sa-body{position:fixed;inset:0;z-index:5;left:0;right:0;top:0;bottom:0}
.sa-body:fullscreen{background:#000}
/* playing-on bar (main window) */
.sa-cast{position:absolute;left:110px;top:49px;width:156px;height:9px;background:#000;cursor:pointer;overflow:hidden;white-space:nowrap;
  box-shadow:inset 1px 1px 0 var(--bd),inset -1px -1px 0 #3a3a52;font:bold 6px/9px Tahoma,Arial;letter-spacing:.5px;color:#3f6f3f;padding:0 3px}
.sa-cast:hover{color:var(--g2)}
.sa-cast.remote{background:#0b3a0b;color:var(--g2);box-shadow:inset 1px 1px 0 var(--bd),inset -1px -1px 0 #2a6a2a,0 0 3px rgba(0,224,0,.35)}
.sa-cast .dot{display:inline-block;width:3px;height:3px;margin-right:3px;vertical-align:1px;background:currentColor}
.sa-cast.remote .dot{background:var(--g);box-shadow:0 0 2px var(--g);animation:sa-pulse 1.2s steps(2) infinite}
@keyframes sa-pulse{50%{opacity:.25}}
/* devices (Spotify Connect) window */
.sa-win[data-win=ab] .sa-body{top:calc(29px*var(--z))}
.sa-win[data-win=ab] .sa-foot .sa-flcd{flex:1}
.sa-ab{position:absolute;inset:0;background:#000;overflow:hidden;box-shadow:inset 1px 1px 0 var(--bd),inset -1px -1px 0 #3a3a52;display:flex;flex-direction:column}
.sa-ab-logo{display:flex;align-items:flex-end;justify-content:center;gap:10px;padding:14px 0 8px;background:linear-gradient(#0b0b16,#000)}
.sa-ab-logo .bars{display:flex;align-items:flex-end;gap:3px;height:34px}
.sa-ab-logo .bars i{width:6px;height:100%;background:linear-gradient(#f02818,#d0d818 45%,#10a010);transform-origin:bottom;animation:sa-ab-bar 1.6s ease-in-out infinite}
@keyframes sa-ab-bar{0%,100%{transform:scaleY(.25)}50%{transform:scaleY(1)}}
.sa-ab-logo .word{font:bold 30px/30px Arial Black,Arial;letter-spacing:2px;background:linear-gradient(#fff6c0,#e8b830 55%,#8a5a10);-webkit-background-clip:text;color:transparent;filter:drop-shadow(2px 2px 0 #000) drop-shadow(0 0 6px rgba(232,184,48,.35))}
.sa-ab-roll{flex:1;position:relative;overflow:hidden;-webkit-mask-image:linear-gradient(transparent,#000 18%,#000 82%,transparent)}
.sa-ab-roll .in{position:absolute;left:0;right:0;top:0;text-align:center;font:12px/17px Arial;color:var(--g);animation:sa-ab-roll 26s linear infinite}
.sa-ab-roll:hover .in{animation-play-state:paused}
.sa-ab-roll .big{font:bold 16px/22px Arial;color:#fff}
.sa-ab-roll .hd{font-weight:bold;color:var(--gold)}
@keyframes sa-ab-roll{from{transform:translateY(190px)}to{transform:translateY(-100%)}}
.sa-win[data-win=ab] .sa-fbtn:focus-visible{outline:1px dotted var(--gold);outline-offset:1px}
.sa-ab a{color:var(--gold);text-decoration:underline;cursor:pointer}
.sa-ab a:focus-visible{outline:1px dotted var(--gold);outline-offset:2px}
.sa-ab-text{flex:1;min-height:0;overflow:auto;padding:10px 14px;font:12px/17px Arial;color:var(--g)}
.sa-ab-text .key b{display:inline-block;width:130px;color:#fff}
.sa-ab-text .hd{color:var(--gold);font-weight:bold;margin:8px 0 2px}
.sa-ab-text .li{padding-left:12px;text-indent:-12px}
.sa-ab-text .li2{margin-left:14px}
.sa-ab-text .sub{color:#fff;font-weight:bold;margin:6px 0 1px}
.sa-ab-text .p{margin:2px 0 4px;color:#9ad89a}
.sa-ab-text .li::before{content:"\u2022  "}
.sa-cn{position:absolute;inset:0;background:#000;overflow:auto;box-shadow:inset 1px 1px 0 var(--bd),inset -1px -1px 0 #3a3a52;font:12px/16px Arial;color:var(--g)}
.sa-cn::-webkit-scrollbar{width:calc(8px*var(--z));background:#16162a}
.sa-cn::-webkit-scrollbar-thumb{background:linear-gradient(90deg,var(--btn1),var(--btn2));box-shadow:inset 1px 1px 0 #fff,inset -1px -1px 0 #3c3c48}
.sa-cn .hd{color:var(--gold);font:bold 10px/20px Tahoma;letter-spacing:1px;text-transform:uppercase;padding:2px 10px 0}
.sa-cn-cur{display:flex;gap:12px;align-items:center;padding:4px 10px 10px;border-bottom:1px solid #1d1d2c}
.sa-cn-cur .nm{font:bold 16px/20px Arial;color:#fff;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.sa-cn-cur .sub{font:11px/15px Arial;color:#3f9f3f}
.sa-cn-cur .info{flex:1;min-width:0}
.sa-cn-ico{flex:none;color:var(--g)}
.sa-cn-ico svg{width:100%;height:100%;fill:currentColor;display:block}
.sa-cn-cur .sa-cn-ico{width:38px;height:38px;filter:drop-shadow(0 0 3px rgba(0,224,0,.5))}
.sa-cn-vol{display:flex;align-items:center;gap:8px;margin-top:6px;font:bold 10px Tahoma;color:#8f8fae}
.sa-cn-vol .trk{position:relative;flex:1;height:12px;background:#0a0a14;box-shadow:inset 1px 1px 0 var(--bd),inset -1px -1px 0 #44445e;cursor:pointer}
.sa-cn-vol .fill{position:absolute;left:1px;top:4px;bottom:4px;background:linear-gradient(90deg,#1a8f1a,#c8c81a 70%,#d81a1a)}
.sa-cn-vol .thumb{position:absolute;top:0;width:16px;height:12px;background:linear-gradient(var(--btn1),var(--btn2));box-shadow:inset 1px 1px 0 #fff,inset -1px -1px 0 #3c3c48,0 0 0 1px #000}
.sa-cn-vol .pct{width:34px;text-align:right;color:var(--g);font:bold 11px "Courier New",monospace}
.sa-cn-vol.na .trk{opacity:.35;pointer-events:none}
.sa-cn-dev{display:flex;gap:10px;align-items:center;padding:5px 10px;cursor:pointer}
.sa-cn-dev:hover{background:#002200}
.sa-cn-dev .sa-cn-ico{width:22px;height:22px;color:#3f9f3f}
.sa-cn-dev .info{flex:1;min-width:0}
.sa-cn-dev .nm{color:var(--g);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.sa-cn-dev .sub{font:10px/13px Arial;color:#2f6f2f}
.sa-cn-dev .st{font:bold 10px Tahoma;color:var(--gold);letter-spacing:.5px}
.sa-cn-dev.busy .st{animation:sa-pulse 1s steps(2) infinite}
.sa-cn-dev.dis{opacity:.4;cursor:default}
.sa-cn-help{padding:8px 10px 10px;font:11px/15px Arial;color:#2f6f2f;border-top:1px solid #1d1d2c;margin-top:4px}
.sa-cn-help b{color:#3f9f3f}
/* equalizer while music plays on another device: Spotify's EQ only shapes this computer's output */
.sa-win[data-win=eq].sa-remote .sa-eqsl,.sa-win[data-win=eq].sa-remote canvas,.sa-win[data-win=eq].sa-remote .sa-btn{opacity:.3;pointer-events:none}
/* media library thumbnails and Home */
.sa-list.th .sa-row{height:34px;align-items:center}
.sa-row img.th{width:28px;height:28px;flex:none;object-fit:cover;background:#111;box-shadow:0 0 0 1px #222}
.sa-row img.th.round{border-radius:50%}
.sa-link{color:var(--gold);text-decoration:underline;cursor:pointer}
.sa-link:focus-visible{outline:1px dotted var(--gold);outline-offset:2px}
/* playlist editor covers: the Media Library's size */
.sa-list.pl .sa-row{height:34px;align-items:center}
.sa-list.pl .sa-row.hdr{height:26px;align-items:flex-end;padding-bottom:3px}
.sa-row .pth{width:28px;height:28px;flex:none;align-self:center;object-fit:cover;background:#0c160c;box-shadow:0 0 0 1px #222}
.sa-row .pth.sp{height:1px;background:none;box-shadow:none}
.sa-row .th-ph{width:28px;height:28px;flex:none;background:#0c160c;box-shadow:0 0 0 1px #222}
.sa-row.hdr.home{height:26px;align-items:flex-end;padding-bottom:3px;font-size:11px;border-top:none}
.sa-ml-bar .sa-fbtn.on{background:linear-gradient(var(--btn2),var(--btn1));box-shadow:inset 1px 1px 0 #3c3c48,inset -1px -1px 0 #fff,0 0 0 1px #000}
.sa-ml-bar .greet{color:var(--gold);font:bold 11px Tahoma;white-space:nowrap;padding:0 6px}
/* the cover is already big in Now Playing: no second copy in the Media Library */
.sa-win[data-win=ml].sa-noart .sa-ml-art{display:none}
.sa-tip{position:fixed;z-index:2147483601;background:#ffffe1;color:#000;border:1px solid #000;font:11px Tahoma;padding:1px 4px;pointer-events:none}
`;

  // ------------------------------------------------------------------ icons
  const ico = {
    prev: '<svg viewBox="0 0 10 10"><rect x="1" y="2" width="1.6" height="6"/><path d="M5.5 2v6L2.6 5zM9 2v6L6.1 5z"/></svg>',
    play: '<svg viewBox="0 0 10 10"><path d="M3 1.5v7L8.5 5z"/></svg>',
    pause: '<svg viewBox="0 0 10 10"><rect x="2.2" y="2" width="2" height="6"/><rect x="5.8" y="2" width="2" height="6"/></svg>',
    stop: '<svg viewBox="0 0 10 10"><rect x="2.3" y="2.3" width="5.4" height="5.4"/></svg>',
    next: '<svg viewBox="0 0 10 10"><path d="M1 2v6L3.9 5zM4.5 2v6L7.4 5z"/><rect x="7.4" y="2" width="1.6" height="6"/></svg>',
    eject: '<svg viewBox="0 0 10 10"><path d="M5 1.8L8.6 5.8H1.4z"/><rect x="1.4" y="6.8" width="7.2" height="1.5"/></svg>',
  };
  // seven-segment digit (9x13)
  const SEG = { a: "1.5,0.5 7.5,0.5 6.5,1.5 2.5,1.5", b: "7.5,0.8 8.5,1.8 8.5,5.6 7.5,6.4 7.5,1.8", c: "7.5,6.8 8.5,7.4 8.5,11.2 7.5,12.2 7.5,7.6", d: "2.5,11.5 6.5,11.5 7.5,12.5 1.5,12.5", e: "1.5,6.8 0.5,7.4 0.5,11.2 1.5,12.2 1.5,7.6", f: "1.5,0.8 0.5,1.8 0.5,5.6 1.5,6.4 1.5,1.8", g: "1.8,6 2.5,5.5 6.5,5.5 7.2,6 6.5,6.5 2.5,6.5" };
  const DIG = { 0: "abcdef", 1: "bc", 2: "abged", 3: "abgcd", 4: "fgbc", 5: "afgcd", 6: "afgedc", 7: "abc", 8: "abcdefg", 9: "abcdfg", "-": "g", " ": "" };
  const seg7 = (ch) =>
    `<svg viewBox="0 0 9 13">${Object.entries(SEG)
      .map(([k, pts]) => `<polygon points="${pts}" fill="${(DIG[ch] || "").includes(k) ? "#00e000" : "#0c260c"}"/>`)
      .join("")}</svg>`;

  // ------------------------------------------------------------------ DOM
  const style = h("style", { id: "sa-style" });
  style.textContent = CSS;
  document.head.append(style);

  const root = h("div", { id: "sa-root" }, h("div", { id: "sa-drag" }));
  document.body.append(root);

  const tip = h("div", { class: "sa-tip", style: { display: "none" } });
  document.body.append(tip);
  root.addEventListener("mouseover", (e) => {
    const t = e.target.closest("[data-tip]");
    if (!t) return (tip.style.display = "none");
    tip.textContent = t.dataset.tip;
    tip.style.display = "block";
    const r = t.getBoundingClientRect();
    tip.style.left = Math.min(r.left, innerWidth - 220) + "px";
    tip.style.top = r.bottom + 6 + "px";
  });
  root.addEventListener("mouseout", (e) => {
    if (!e.relatedTarget || !e.relatedTarget.closest?.("[data-tip]")) tip.style.display = "none";
  });

  function titleBar(name, id, { close = true, shade = true, min = false } = {}) {
    return h(
      "div",
      { class: "sa-title", "data-drag": id, ondblclick: shade ? () => toggleShade(id) : null },
      h("div", { class: "sa-logo" }),
      h("div", { class: "sa-stripes" }),
      h("div", { class: "sa-name" }, name),
      h("div", { class: "sa-stripes" }),
      min ? h("div", { class: "sa-tb", "data-tip": "Back to Spotify", onclick: () => setMode("spotify") }, "_") : null,
      shade ? h("div", { class: "sa-tb", "data-tip": "Window shade", onclick: () => toggleShade(id) }, "▬") : null,
      close ? h("div", { class: "sa-tb", "data-tip": id === "main" ? "Back to Spotify" : "Close", onclick: () => (id === "main" ? setMode("spotify") : showWin(id, false)) }, "×") : null
    );
  }

  // ---------- main window ----------
  const W = {};
  const box = (x, y, w, hgt, cls = "", attrs = {}, ...kids) =>
    h("div", { class: cls, style: { left: x + "px", top: y + "px", width: w + "px", height: hgt + "px" }, ...attrs }, ...kids);

  W.main = h("div", { class: "sa-win", "data-win": "main" });
  const mskin = h("div", { class: "sa-skin" });
  W.main.append(mskin);
  mskin.append(titleBar("SPOTYAMP", "main", { min: true }));

  const clutter = h(
    "div",
    { class: "sa-clutter" },
    h("div", { "data-k": "O", "data-tip": "Options menu", onclick: (e) => mainMenu(e) }, "O"),
    h("div", { "data-k": "A", "data-tip": "Show current lyric line in the ticker", onclick: () => toggleLyricTicker() }, "A"),
    h("div", { "data-k": "I", "data-tip": "Track info (Media Library)", onclick: () => openML("nowplaying") }, "I"),
    h("div", { "data-k": "D", "data-tip": "Double size", onclick: () => setZoom(st.zoom === 2 ? 1 : 2) }, "D"),
    h("div", { "data-k": "V", "data-tip": "Visualization: spectrum / oscilloscope / off", onclick: () => cycleVis() }, "V")
  );
  mskin.append(clutter);

  mskin.append(box(24, 18, 78, 44, "sa-lcd"));
  const stateIcon = h("div", { class: "sa-state" });
  const timeEl = h("div", { class: "sa-time", "data-tip": "Click: elapsed / remaining", onclick: () => { st.remaining = !st.remaining; store.set("remaining", st.remaining); } });
  mskin.append(stateIcon, timeEl);
  const vis = h("canvas", { class: "sa-px", width: 76, height: 16, style: { left: "25px", top: "44px", width: "76px", height: "16px", cursor: "pointer" }, "data-tip": "Click to change visualization", onclick: () => cycleVis() });
  mskin.append(vis);

  mskin.append(box(110, 22, 156, 11, "sa-lcd", { "data-tip": "Drag to scroll the title" }));
  const ticker = h("canvas", { class: "sa-px", width: 308, height: 18, style: { left: "111px", top: "23px", width: "154px", height: "9px" } });
  mskin.append(ticker);

  mskin.append(box(110, 39, 18, 9, "sa-lcd"), box(155, 39, 14, 9, "sa-lcd"));
  const kbpsEl = h("div", { class: "sa-lcdtxt", style: { left: "111px", top: "40px" } }, "320");
  const khzEl = h("div", { class: "sa-lcdtxt", style: { left: "157px", top: "40px" } }, "44");
  mskin.append(kbpsEl, khzEl, h("div", { class: "sa-lbl", style: { left: "131px", top: "41px" } }, "kbps"), h("div", { class: "sa-lbl", style: { left: "172px", top: "41px" } }, "kHz"));
  const monoEl = h("div", { class: "sa-lbl", style: { left: "208px", top: "41px" } }, "mono");
  const stereoEl = h("div", { class: "sa-lbl", style: { left: "232px", top: "41px" } }, "stereo");
  const castEl = h("div", { class: "sa-cast", "data-tip": "Devices (Spotify Connect): choose where to play", onclick: () => toggleCn() });
  mskin.append(monoEl, stereoEl, castEl);

  // volume
  const vol = box(107, 59, 68, 11, "sa-hslider", { "data-tip": "Volume" }, h("div", { class: "fill" }), h("div", { class: "sa-thumb", style: { width: "14px" } }));
  // like (sits where the balance slider used to be)
  const likeBtn = box(177, 59, 38, 11, "sa-btn", { "data-tip": "Save to Liked Songs", onclick: () => S.Player.toggleHeart() }, h("span", {}, h("span", { class: "sa-led" }), "LIKE"));
  const eqBtn = box(219, 59, 23, 11, "sa-btn", { "data-tip": "Equalizer window", onclick: () => showWin("eq", !st.shown.eq) }, h("span", {}, h("span", { class: "sa-led" }), "EQ"));
  const plBtn = box(244, 59, 23, 11, "sa-btn", { "data-tip": "Playlist editor", onclick: () => showWin("pl", !st.shown.pl) }, h("span", {}, h("span", { class: "sa-led" }), "PL"));
  mskin.append(vol, likeBtn, eqBtn, plBtn);

  // seek
  const seek = box(16, 74, 248, 10, "sa-hslider sa-seek", { "data-tip": "Seek" }, h("div", { class: "fill" }), h("div", { class: "sa-thumb", style: { width: "29px" } }));
  mskin.append(seek);

  // transport
  const tb = (x, w, icon, tipTxt, fn) => {
    const b = box(x, 89, w, 17, "sa-btn", { "data-tip": tipTxt, onclick: fn });
    b.innerHTML = ico[icon];
    return b;
  };
  mskin.append(
    tb(16, 22, "prev", "Previous (Z)", () => S.Player.back()),
    tb(39, 22, "play", "Play (X)", () => S.Player.play()),
    tb(62, 22, "pause", "Pause (C)", () => S.Player.togglePlay()),
    tb(85, 22, "stop", "Stop (V)", () => stop()),
    tb(108, 22, "next", "Next (B)", () => S.Player.next()),
    tb(136, 20, "eject", "Open: search the Media Library (J)", () => openML("search"))
  );
  const shufBtn = box(162, 90, 45, 15, "sa-btn", { "data-tip": "Shuffle (S)", onclick: () => S.Player.toggleShuffle() }, h("span", {}, h("span", { class: "sa-led" }), "SHUFFLE"));
  const repBtn = box(209, 90, 30, 15, "sa-btn", { "data-tip": "Repeat (R): off / all / one", onclick: () => S.Player.toggleRepeat() }, h("span", {}, h("span", { class: "sa-led" }), h("span", { class: "rep" }, "REP")));
  const emblem = box(248, 90, 17, 15, "sa-btn", { "data-tip": "Menu: windows, options and About SpotyAmp", onclick: (e) => mainMenu(e) }, h("div", { class: "sa-logo", style: { filter: "brightness(.5)" } }));
  mskin.append(shufBtn, repBtn, emblem);

  // ---------- equalizer window ----------
  W.eq = h("div", { class: "sa-win", "data-win": "eq" });
  const eskin = h("div", { class: "sa-skin" });
  W.eq.append(eskin);
  eskin.append(titleBar("EQUALIZER", "eq"));
  const eqOn = box(14, 18, 26, 12, "sa-btn", { "data-tip": "Turn Spotify's equalizer on/off", onclick: () => P.EqualizerAPI.setEnabledState(!st.eqEnabled) }, h("span", {}, h("span", { class: "sa-led" }), "ON"));
  const eqFlat = box(42, 18, 30, 12, "sa-btn", { "data-tip": "Reset all bands to 0 dB", onclick: () => applyPreset("Flat") }, "FLAT");
  const eqPre = box(217, 18, 46, 12, "sa-btn", { "data-tip": "Presets", onclick: (e) => presetMenu(e) }, "PRESETS");
  eskin.append(eqOn, eqFlat, eqPre);
  eskin.append(box(86, 17, 113, 19, "sa-lcd"));
  const eqGraph = h("canvas", { class: "sa-px", width: 111, height: 17, style: { left: "87px", top: "18px", width: "111px", height: "17px" } });
  eskin.append(eqGraph);
  eskin.append(
    h("div", { class: "sa-lbl", style: { left: "48px", top: "40px" } }, "+12 db"),
    h("div", { class: "sa-lbl", style: { left: "52px", top: "68px" } }, "+0 db"),
    h("div", { class: "sa-lbl", style: { left: "48px", top: "96px" } }, "-12 db")
  );
  const eqNote = h("div", { class: "sa-lbl", style: { left: "12px", top: "40px", width: "34px", lineHeight: "8px", whiteSpace: "normal", color: "#5f8f5f" } }, "");
  eskin.append(eqNote);
  const BAND_LABELS = ["60", "150", "400", "1K", "2.4K", "15K"];
  const eqSliders = BAND_LABELS.map((lab, i) => {
    const x = 84 + i * 30;
    const s = box(x, 38, 14, 63, "sa-eqsl", { "data-band": i }, h("div", { class: "track" }), h("div", { class: "fill" }), h("div", { class: "knob" }));
    eskin.append(s, h("div", { class: "sa-lbl", style: { left: x - 2 + "px", top: "105px", width: "18px", textAlign: "center" } }, lab));
    return s;
  });

  // ---------- playlist editor ----------
  W.pl = h("div", { class: "sa-win sa-pwin", "data-win": "pl" });
  W.pl.append(titleBar("PLAYLIST EDITOR", "pl"));
  const plList = h("div", { class: "sa-list pl", tabindex: 0 });
  W.pl.append(h("div", { class: "sa-body" }, plList));
  const plInfo = h("div", { class: "sa-flcd" }, "");
  W.pl.append(
    h(
      "div",
      { class: "sa-foot" },
      h("div", { class: "sa-fbtn", "data-tip": "Add: search for music", onclick: () => openML("search") }, "+ADD"),
      h("div", { class: "sa-fbtn", "data-tip": "Remove selected from queue", onclick: () => plRemoveSelected() }, "-REM"),
      h("div", { class: "sa-fbtn", "data-tip": "Select all / none", onclick: () => plSelectAll() }, "SEL"),
      h("div", { class: "sa-fbtn", "data-tip": "More", onclick: (e) => plMisc(e) }, "MISC"),
      h("div", { class: "sa-fbtn", "data-tip": "Media Library", onclick: () => showWin("ml", !st.shown.ml) }, "LIB"),
      plInfo
    ),
    h("div", { class: "sa-grip", "data-resize": "pl" })
  );

  // ---------- media library ----------
  W.ml = h("div", { class: "sa-win sa-pwin", "data-win": "ml" });
  W.ml.append(titleBar("MEDIA LIBRARY", "ml"));
  const mlTree = h("div", { class: "sa-ml-tree" });
  const mlArt = h("div", { class: "sa-ml-art", "data-tip": "Now playing: click for track info", onclick: () => openML("nowplaying") });
  const mlSearch = h("input", { type: "text", placeholder: "Search Spotify…", spellcheck: "false" });
  const mlCrumb = h("div", { class: "crumb" }, "");
  const mlBack = h("div", { class: "sa-fbtn", "data-tip": "Back", onclick: () => mlGoBack() }, "◀ BACK");
  const HOME_FACETS = [["music-chip", "MUSIC"], ["", "ALL"], ["podcasts-chip", "PODCASTS"]];
  const mlChips = h("div", { style: { display: "none", gap: "4px", alignItems: "center" } }, ...HOME_FACETS.map(([f, lab]) => h("div", { class: "sa-fbtn", "data-facet": f, "data-tip": "Home: " + lab.toLowerCase(), onclick: () => { st.ml.homeFacet = f; store.set("homeFacet", f); loadML(); } }, lab)));
  const mlBar = h("div", { class: "sa-ml-bar" }, mlBack, mlCrumb, mlChips, mlSearch);
  const mlList = h("div", { class: "sa-list", tabindex: 0 });
  const mlStatus = h("div", { class: "sa-flcd", style: { justifyContent: "flex-start" } }, "");
  W.ml.append(
    h("div", { class: "sa-body" }, mlTree, mlArt, h("div", { class: "sa-ml-main" }, mlBar, mlList)),
    h(
      "div",
      { class: "sa-foot" },
      h("div", { class: "sa-fbtn", "data-tip": "Play selection", onclick: () => mlPlaySelected() }, "PLAY"),
      h("div", { class: "sa-fbtn", "data-tip": "Add selection to queue", onclick: () => mlEnqueueSelected() }, "ENQUEUE"),
      h("div", { class: "sa-fbtn", "data-tip": "Open in normal Spotify", onclick: () => mlShowInSpotify() }, "SHOW IN SPOTIFY"),
      mlStatus
    ),
    h("div", { class: "sa-grip", "data-resize": "ml" })
  );

  // ---------- now playing ----------
  W.np = h("div", { class: "sa-win sa-pwin", "data-win": "np" });
  W.np.append(titleBar("NOW PLAYING", "np"));
  const npCoverTab = h("div", { class: "sa-fbtn", onclick: () => setNpTab("cover") }, h("span", {}, h("span", { class: "sa-led" }), "COVER ART"));
  const npLyrTab = h("div", { class: "sa-fbtn", onclick: () => setNpTab("lyrics") }, h("span", {}, h("span", { class: "sa-led" }), "LYRICS"));
  const npDescTab = h("div", { class: "sa-fbtn", "data-tip": "The playing episode's description", onclick: () => npDescTab.classList.contains("off") || setNpTab("desc") }, h("span", {}, h("span", { class: "sa-led" }), "DESCRIPTION"));
  const npSynced = h("div", { class: "sa-synced", "data-tip": "Lyrics follow the song (line-synced)" }, "SYNCED");
  W.np.append(h("div", { class: "sa-tabs" }, npCoverTab, npLyrTab, npDescTab, h("div", { class: "sp" }), npSynced));
  const npCanvas = h("video", { class: "sa-np-canvas", loop: "", playsinline: "", preload: "auto" });
  npCanvas.muted = true;
  npCanvas.addEventListener("error", () => npCanvas.dataset.ready && canvasFailed());
  document.addEventListener("visibilitychange", () => syncCanvas()); // no animation frames while hidden
  const npCover = h("div", { class: "sa-np-cover" }, npCanvas);
  const npMeta = h("div", { class: "sa-np-meta" });
  const npLyr = h("div", { class: "sa-np-lyr" });
  const npDesc = h("div", { class: "sa-np-desc" });
  const npBody = h("div", { class: "sa-np-body" }, npCover, npMeta, npLyr, npDesc);
  W.np.append(h("div", { class: "sa-body" }, npBody), h("div", { class: "sa-foot" }, h("div", { class: "sa-flcd", style: { justifyContent: "flex-start" } }, "")), h("div", { class: "sa-grip", "data-resize": "np" }));
  const npFoot = W.np.querySelector(".sa-foot .sa-flcd");

  // ---------- visualizer ----------
  W.vz = h("div", { class: "sa-win sa-pwin", "data-win": "vz" });
  W.vz.append(titleBar("VISUALIZER", "vz"));
  const vzModes = [["bars", "BARS"], ["mirror", "MIRROR"], ["scope", "SCOPE"], ["fire", "FIRE"], ["milkdrop", "MILKDROP"], ["video", "VIDEO"]];
  const vzBtns = vzModes.map(([k, lab]) => h("div", { class: "sa-fbtn", "data-mode": k, onclick: () => setVzMode(k) }, h("span", {}, h("span", { class: "sa-led" }), lab)));
  W.vz.append(h("div", { class: "sa-tabs" }, ...vzBtns, h("div", { class: "sp" })));
  const vzCanvas = h("canvas", { width: 600, height: 300 });
  const mdCanvas = h("canvas", { class: "sa-md" });
  const mdOsd = h("div", { class: "sa-md-osd" });
  const vzVideo = h("div", { class: "sa-vz-video" });
  W.vz.append(h("div", { class: "sa-body" }, vzCanvas, mdCanvas, mdOsd, vzVideo), h("div", { class: "sa-foot" }, h("div", { class: "sa-flcd", style: { justifyContent: "flex-start" } }, "SPOTIFY AUDIO ANALYSIS")), h("div", { class: "sa-grip", "data-resize": "vz" }));
  const vzFoot = W.vz.querySelector(".sa-foot .sa-flcd");

  // ---------- devices (Spotify Connect) ----------
  const devIco = {
    computer: '<svg viewBox="0 0 16 16"><path d="M1 2h14v9H1zm1.5 1.5v6h11v-6zM5 12.5h6V14H5z"/></svg>',
    phone: '<svg viewBox="0 0 16 16"><path d="M4 1h8v14H4zm1.5 1.5v9.5h5V2.5zM7 12.8h2v1.2H7z"/></svg>',
    tablet: '<svg viewBox="0 0 16 16"><path d="M2 1.5h12v13H2zM3.5 3v9h9V3zM7 12.8h2V14H7z"/></svg>',
    tv: '<svg viewBox="0 0 16 16"><path d="M0.5 2h15v10H0.5zM2 3.5v7h12v-7zM4 13.5h8V15H4z"/></svg>',
    speaker: '<svg viewBox="0 0 16 16"><path d="M3 1h10v14H3zm1.5 1.5v11h7v-11zM8 4a1.2 1.2 0 1 1 0 2.4A1.2 1.2 0 0 1 8 4zm0 3.6a2.6 2.6 0 1 1 0 5.2 2.6 2.6 0 0 1 0-5.2zm0 1.4a1.2 1.2 0 1 0 0 2.4A1.2 1.2 0 0 0 8 9z"/></svg>',
    car: '<svg viewBox="0 0 16 16"><path d="M3.5 3h9l2 5v5h-2.5v-1.5h-8V13H1.5V8zm1 1.5L3.3 7.5h9.4l-1.2-3zM3 9v1.5h2.5V9zm7.5 0v1.5H13V9z"/></svg>',
    game: '<svg viewBox="0 0 16 16"><path d="M1 4h14v8H1zm3 2v1.3H2.7v1.4H4V10h1.4V8.7h1.3V7.3H5.4V6zm7 .5a1 1 0 1 0 0 2 1 1 0 0 0 0-2zm-1.5 2a1 1 0 1 0 0 2 1 1 0 0 0 0-2z"/></svg>',
  };
  const devKind = (t = "") => {
    t = String(t).toLowerCase();
    if (/computer|chromebook/.test(t)) return "computer";
    if (/smartphone|smartwatch|phone|watch/.test(t)) return "phone";
    if (/tablet/.test(t)) return "tablet";
    if (/tv|stb|cast_video|video/.test(t)) return "tv";
    if (/automobile|car/.test(t)) return "car";
    if (/game/.test(t)) return "game";
    return "speaker";
  };
  const devTypeName = (d) => ({ computer: "Computer", phone: "Phone", tablet: "Tablet", tv: "TV", speaker: "Speaker", car: "Car", game: "Game console" })[devKind(d.type)] + (d.isGroup ? " group" : "");
  const icoEl = (d) => {
    const e = h("div", { class: "sa-cn-ico" });
    e.innerHTML = devIco[devKind(d?.type)];
    return e;
  };
  W.cn = h("div", { class: "sa-win sa-pwin", "data-win": "cn" });
  W.cn.append(titleBar("DEVICES", "cn"));
  const cnBody = h("div", { class: "sa-cn" });
  const cnStatus = h("div", { class: "sa-flcd" }, "");
  W.cn.append(
    h("div", { class: "sa-body" }, cnBody),
    h(
      "div",
      { class: "sa-foot" },
      h("div", { class: "sa-fbtn", "data-tip": "Search the network for devices again", onclick: () => refreshDevices() }, "REFRESH"),
      h("div", { class: "sa-fbtn", "data-tip": "Play on this computer", onclick: () => { const d = (P.ConnectAPI?.state?.devices || []).find((x) => x.isLocal); d && pickDevice(d); } }, "THIS COMPUTER"),
      cnStatus
    ),
    h("div", { class: "sa-grip", "data-resize": "cn" })
  );

  // ---------- About window: the build, who made it, keys and the version history ----------
  const link = (href, text) => h("a", { class: "sa-link", href, onclick: (e) => { e.preventDefault(); window.open(href, "_blank"); } }, text);
  W.ab = h("div", { class: "sa-win sa-pwin", "data-win": "ab" });
  W.ab.append(titleBar("ABOUT SPOTYAMP", "ab", { shade: false }));
  const abTabs = [["about", "SPOTYAMP"], ["keys", "KEYS"], ["history", "VERSION HISTORY"]];
  // keyboard: Tab reaches the selected tab, ←/→ move between tabs, Enter or Space selects (not play/pause)
  const abKey = (e, act) => {
    if (e.key === "Enter" || e.key === " ") { e.preventDefault(); e.stopPropagation(); act(); }
  };
  const abBtns = abTabs.map(([k, lab], i) =>
    h("div", {
      class: "sa-fbtn", "data-tab": k, role: "tab", tabindex: "-1", onclick: () => abShow(k),
      onkeydown: (e) => {
        abKey(e, () => abShow(k));
        if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
          e.preventDefault(); e.stopPropagation(); // not seek
          const n = abTabs[(i + (e.key === "ArrowRight" ? 1 : abTabs.length - 1)) % abTabs.length][0];
          abShow(n);
          abBtns.find((b) => b.dataset.tab === n).focus();
        }
      },
    }, h("span", {}, h("span", { class: "sa-led" }), lab)));
  const abPane = h("div", { class: "sa-ab" });
  W.ab.append(
    h("div", { class: "sa-tabs", role: "tablist", "aria-label": "About SpotyAmp" }, ...abBtns),
    h("div", { class: "sa-body" }, abPane),
    h("div", { class: "sa-foot" }, h("div", { class: "sa-flcd" }, "BUILD " + buildLabel()), h("div", { class: "sa-fbtn", role: "button", tabindex: "0", onclick: () => showWin("ab", false), onkeydown: (e) => abKey(e, () => showWin("ab", false)) }, "OK"))
  );
  // the changelog as stamped at install, as headings and bullets (markdown links and marks dropped)
  function abHistory() {
    if (!BUILD?.changelog) return [h("div", {}, "The version history comes with SpotyAmp when it is installed with spotyamp install. It is also at ", link(REPO + "/blob/main/CHANGELOG.md", "CHANGELOG.md on GitHub"), ".")];
    const out = [];
    let cur = null; // the bullet or paragraph that wrapped lines continue
    const plain = (t) => t.replace(/\[([^\]]+)\]\([^)]+\)/g, "$1").replace(/\*\*|`/g, "").replace(/\*([^*\s][^*]*)\*/g, "$1");
    for (const line of BUILD.changelog.split("\n")) {
      let m;
      if (!line.trim()) cur = null; // a blank line ends a bullet or paragraph
      else if (/^# /.test(line)) cur = null;
      else if ((m = line.match(/^(#{2,6}) +(.*)/))) { out.push(h("div", { class: m[1].length === 2 ? "hd" : "sub" }, plain(m[2]))); cur = null; }
      else if ((m = line.match(/^( *)[-*] +(.*)/))) out.push((cur = h("div", { class: m[1].length >= 2 ? "li li2" : "li" }, plain(m[2]))));
      else if (cur && /^\s/.test(line)) cur.append(" " + plain(line.trim()));
      else if (cur && cur.classList.contains("p")) cur.append(" " + plain(line.trim()));
      else out.push((cur = h("div", { class: "p" }, plain(line.trim()))));
    }
    return out;
  }
  function abShow(tab) {
    abBtns.forEach((b) => {
      const on = b.dataset.tab === tab;
      b.querySelector(".sa-led").classList.toggle("on", on);
      b.setAttribute("aria-selected", on ? "true" : "false");
      b.tabIndex = on ? 0 : -1;
    });
    if (tab === "about") {
      const credits = [
        ["SPOTYAMP", "big"], ["build " + buildLabel()], [""],
        ["A classic desktop player interface"], ["for the Spotify desktop app"], [""],
        ["MADE BY", "hd"], [link("https://github.com/" + AUTHOR, AUTHOR)], [link(REPO, REPO.replace("https://", ""))], [""],
        ["RUNS ON", "hd"], ["the Spotify desktop app"], ["through Spicetify"], [""],
        ["SOUND", "hd"], ["Spotify's audio analysis,"], ["or live from SpotyAmp Audio"], [""],
        ["BUGS AND IDEAS", "hd"], [link(REPO + "/issues", "github.com/" + AUTHOR + "/spotyamp/issues")], [""],
        ["Spotify is a trademark of Spotify AB."], ["SpotyAmp is not made or endorsed by Spotify."], [""],
        ["Thanks for listening!", "hd"],
      ];
      abPane.replaceChildren(
        h("div", { class: "sa-ab-logo" }, h("div", { class: "bars" }, ...Array.from({ length: 7 }, (_, i) => h("i", { style: { animationDelay: -i * 0.23 + "s" } }))), h("div", { class: "word" }, "SPOTYAMP")),
        h("div", { class: "sa-ab-roll", "data-tip": "Hover to pause" }, h("div", { class: "in" }, ...credits.map(([t, c]) => h("div", { class: c || "" }, t || "\u00a0"))))
      );
    } else if (tab === "keys") {
      const keys = [["Ctrl+Alt+W", "SpotyAmp \u2194 normal Spotify"], ["Z / X / C / V / B", "previous / play / pause / stop / next"], ["Space", "play / pause"], ["\u2190 / \u2192", "seek 5 s"], ["\u2191 / \u2193", "volume"], ["S / R", "shuffle / repeat"], ["J", "search"], ["L", "media library"], ["Esc", "close a menu or this window"]];
      abPane.replaceChildren(h("div", { class: "sa-ab-text" }, ...keys.map(([k, d]) => h("div", { class: "key" }, h("b", {}, k), d))));
    } else abPane.replaceChildren(h("div", { class: "sa-ab-text" }, ...abHistory()));
  }
  function openAbout() {
    const L = st.layout || (st.layout = defaultLayout());
    if (!(L.ab?.w > 0 && L.ab?.h > 0)) L.ab = { ...defaultLayout().ab, ...(L.ab || {}), w: defaultLayout().ab.w, h: defaultLayout().ab.h };
    if (st.shade.ab) { st.shade.ab = false; store.set("shade", st.shade); } // About has no window shade
    abShow("about");
    showWin("ab", true);
  }

  root.append(W.main, W.eq, W.pl, W.ml, W.np, W.vz, W.cn, W.ab);

  // ------------------------------------------------------------------ layout, drag, resize
  const ZW = () => 275 * st.zoom;
  const ZH = () => 116 * st.zoom;
  function defaultLayout() {
    const z = st.zoom;
    const x = 8, y = 40;
    const colW = 275 * z;
    const plY = y + 232 * z;
    const rx = x + colW, rw = Math.max(420, innerWidth - rx - 8);
    const total = innerHeight - y - 8;
    const bh = Math.min(360, Math.floor(total * 0.42));
    const npw = Math.min(380, Math.floor(rw * 0.42));
    return {
      main: { x, y },
      eq: { x, y: y + 116 * z },
      pl: { x, y: plY, w: colW, h: Math.max(140, innerHeight - plY - 8) },
      ml: { x: rx, y, w: rw, h: total - bh },
      np: { x: rx, y: y + total - bh, w: npw, h: bh },
      vz: { x: rx + npw, y: y + total - bh, w: rw - npw, h: bh },
      cn: { x: x + 110 * z, y: y + 59 * z, w: 340, h: 340 },
      ab: { x: Math.max(8, Math.round(innerWidth / 2 - 210)), y: 110, w: 420, h: 340 },
    };
  }
  function applyLayout() {
    root.style.setProperty("--z", st.zoom);
    const L = st.layout || (st.layout = defaultLayout());
    for (const id of ["main", "eq", "pl", "ml", "np", "vz", "cn", "ab"]) {
      const w = W[id];
      const p = L[id] || defaultLayout()[id];
      const shaded = !!st.shade[id];
      w.classList.toggle("sa-shaded", shaded);
      if (id === "main" || id === "eq") {
        w.style.width = ZW() + "px";
        w.style.height = (shaded ? 14 * st.zoom : ZH()) + "px";
      } else {
        w.style.width = p.w + "px";
        w.style.height = p.h + "px";
      }
      w.style.left = clamp(p.x, 0, innerWidth - 60) + "px";
      w.style.top = clamp(p.y, 0, innerHeight - 20) + "px";
      w.classList.toggle("sa-off", id !== "main" && !st.shown[id]);
    }
    syncMlArt();
    clutter.querySelector('[data-k="D"]').classList.toggle("on", st.zoom === 2);
    eqBtn.querySelector(".sa-led").classList.toggle("on", !!st.shown.eq);
    plBtn.querySelector(".sa-led").classList.toggle("on", !!st.shown.pl);
  }
  // Media Library picture: always the playing item's cover, whatever Now Playing shows (Canvas, the artist,
  // lyrics) and whatever is selected in the list (the rows have their own pictures)
  function syncMlArt() {
    W.ml.classList.remove("sa-noart"); // the picture panel always shows (Now Playing shows Canvas or the artist instead)
  }
  function saveLayout() {
    store.set("layout3", st.layout);
  }
  function showWin(id, on) {
    st.shown[id] = on;
    store.set("shown", st.shown);
    applyLayout();
  }
  function toggleShade(id) {
    st.shade[id] = !st.shade[id];
    store.set("shade", st.shade);
    applyLayout();
  }
  function setZoom(z) {
    st.zoom = z;
    store.set("zoom", z);
    st.layout = defaultLayout();
    saveLayout();
    applyLayout();
  }
  function rects(except) {
    return ["main", "eq", "pl", "ml", "np", "vz", "cn", "ab"]
      .filter((id) => id !== except && !W[id].classList.contains("sa-off"))
      .map((id) => W[id].getBoundingClientRect());
  }
  function snap(x, y, w, hgt, others) {
    const T = 12;
    const xs = [0, innerWidth], ys = [0, innerHeight];
    for (const r of others) { xs.push(r.left, r.right); ys.push(r.top, r.bottom); }
    let bx = x, by = y, dx = T, dy = T;
    for (const v of xs) {
      if (Math.abs(x - v) < dx) { dx = Math.abs(x - v); bx = v; }
      if (Math.abs(x + w - v) < dx) { dx = Math.abs(x + w - v); bx = v - w; }
    }
    for (const v of ys) {
      if (Math.abs(y - v) < dy) { dy = Math.abs(y - v); by = v; }
      if (Math.abs(y + hgt - v) < dy) { dy = Math.abs(y + hgt - v); by = v - hgt; }
    }
    return [bx, by];
  }
  root.addEventListener("mousedown", (e) => {
    const win = e.target.closest(".sa-win");
    if (win) {
      root.querySelectorAll(".sa-win").forEach((w) => w.classList.toggle("sa-active", w === win));
    }
    if (e.button !== 0) return;
    const dragH = e.target.closest("[data-drag]");
    const resH = e.target.closest("[data-resize]");
    if (dragH && !e.target.closest(".sa-tb")) {
      const id = dragH.dataset.drag;
      const r = W[id].getBoundingClientRect();
      st.dragging = { kind: "move", id, ox: e.clientX - r.left, oy: e.clientY - r.top, w: r.width, h: r.height, others: rects(id) };
      e.preventDefault();
    } else if (resH) {
      const id = resH.dataset.resize;
      const r = W[id].getBoundingClientRect();
      st.dragging = { kind: "size", id, sx: e.clientX, sy: e.clientY, w: r.width, h: r.height };
      e.preventDefault();
    }
  });
  addEventListener("mousemove", (e) => {
    const d = st.dragging;
    if (!d) return;
    const L = st.layout;
    if (d.kind === "move") {
      let [x, y] = snap(e.clientX - d.ox, e.clientY - d.oy, d.w, d.h, d.others);
      L[d.id] = { ...L[d.id], x, y };
    } else if (d.kind === "size") {
      L[d.id] = { ...L[d.id], w: Math.max(260, d.w + e.clientX - d.sx), h: Math.max(120, d.h + e.clientY - d.sy) };
    } else if (d.kind === "slider") {
      d.move(e);
      return;
    }
    applyLayout();
  });
  addEventListener("mouseup", (e) => {
    const d = st.dragging;
    if (!d) return;
    st.dragging = null;
    if (d.kind === "slider") d.end?.(e);
    else saveLayout();
  });
  addEventListener("resize", () => {
    if (!st.layout) return;
    applyLayout();
  });

  // sliders (seek, volume, EQ bands)
  function hSlider(el, thumbW, onMove, onEnd) {
    el.addEventListener("mousedown", (e) => {
      if (e.button !== 0) return;
      e.stopPropagation();
      const calc = (ev) => {
        const r = el.getBoundingClientRect();
        const tw = thumbW * (r.width / parseFloat(el.style.width));
        return clamp((ev.clientX - r.left - tw / 2) / (r.width - tw), 0, 1);
      };
      onMove(calc(e));
      st.dragging = { kind: "slider", move: (ev) => onMove(calc(ev)), end: (ev) => onEnd?.(calc(ev)) };
    });
  }
  let seekPreview = null;
  hSlider(seek, 29, (f) => (seekPreview = f), (f) => {
    seekPreview = null;
    S.Player.seek(Math.round(f * S.Player.getDuration()));
  });
  // volume goes through setDevVolume: throttled, the final value always sent, the thumb follows the mouse
  // (on a TV or speaker each change is a network round trip and getVolume() lags behind)
  hSlider(vol, 14, (f) => !volLocked() && setDevVolume(f), (f) => { if (!volLocked()) setDevVolume(f, true); holdVolPreview(); });
  vol.addEventListener("wheel", (e) => { e.preventDefault(); if (!volLocked()) volWheel(e); });

  // ------------------------------------------------------------------ menus
  let menuEl = null;
  function closeMenu() {
    menuEl?.remove();
    menuEl = null;
  }
  function menu(e, items) {
    e.preventDefault?.();
    e.stopPropagation?.();
    closeMenu();
    menuEl = h("div", { class: "sa-menu" });
    for (const it of items) {
      if (it === "-") menuEl.append(h("hr"));
      else menuEl.append(h("div", { class: (it.checked ? "chk " : "") + (it.disabled ? "dis" : ""), onclick: () => { closeMenu(); it.fn?.(); } }, it.label));
    }
    document.body.append(menuEl);
    const x = e.clientX ?? 100, y = e.clientY ?? 100;
    const r = menuEl.getBoundingClientRect();
    menuEl.style.left = Math.min(x, innerWidth - r.width - 4) + "px";
    menuEl.style.top = Math.min(y, innerHeight - r.height - 4) + "px";
  }
  addEventListener("mousedown", (e) => { if (menuEl && !menuEl.contains(e.target)) closeMenu(); }, true);

  function mainMenu(e) {
    menu(e, [
      { label: "Back to normal Spotify\tCtrl+Alt+W", fn: () => setMode("spotify") },
      "-",
      { label: "Playlist editor", checked: st.shown.pl, fn: () => showWin("pl", !st.shown.pl) },
      { label: "Equalizer", checked: st.shown.eq, fn: () => showWin("eq", !st.shown.eq) },
      { label: "Media library", checked: st.shown.ml, fn: () => showWin("ml", !st.shown.ml) },
      { label: "Now playing", checked: st.shown.np, fn: () => showWin("np", !st.shown.np) },
      { label: "Visualizer", checked: st.shown.vz, fn: () => showWin("vz", !st.shown.vz) },
      "-",
      { label: "Double size", checked: st.zoom === 2, fn: () => setZoom(st.zoom === 2 ? 1 : 2) },
      { label: "Visualization: spectrum", checked: st.vis === "spectrum", fn: () => setVis("spectrum") },
      { label: "Visualization: oscilloscope", checked: st.vis === "scope", fn: () => setVis("scope") },
      { label: "Visualization: off", checked: st.vis === "off", fn: () => setVis("off") },
      { label: "Lyrics in ticker", checked: st.lyricTicker, fn: () => toggleLyricTicker() },
      "-",
      { label: "Devices (Spotify Connect)", checked: st.shown.cn, fn: () => toggleCn() },
      { label: "Lyrics", fn: () => openML("lyrics") },
      { label: "Reset window layout", fn: () => { st.layout = defaultLayout(); st.shade = {}; store.set("shade", {}); saveLayout(); applyLayout(); } },
      "-",
      // the keys are on About's Keys tab
      { label: "About SpotyAmp\u2026\tbuild " + (BUILD ? BUILD.date : "?"), fn: () => openAbout() },
    ]);
  }

  // ------------------------------------------------------------------ mode toggle
  function setMode(m) {
    st.mode = m;
    store.set("mode", m);
    root.classList.toggle("sa-hidden", m !== "classic");
    closeMenu();
    tip.style.display = "none";
    topBtn && (topBtn.label = m === "classic" ? "Normal Spotify (Ctrl+Alt+W)" : "SpotyAmp (Ctrl+Alt+W)");
  }
  const topIcon =
    '<svg viewBox="0 0 16 16" width="16" height="16" fill="currentColor"><rect x="1" y="9" width="2" height="6"/><rect x="4" y="5" width="2" height="10"/><rect x="7" y="2" width="2" height="13"/><rect x="10" y="6" width="2" height="9"/><rect x="13" y="10" width="2" height="5"/></svg>';
  const topBtn = new S.Topbar.Button("SpotyAmp (Ctrl+Alt+W)", topIcon, () => setMode(st.mode === "classic" ? "spotify" : "classic"), false, true);
  S.Keyboard?.registerShortcut?.({ key: "w", ctrl: true, alt: true }, () => setMode(st.mode === "classic" ? "spotify" : "classic"));

  // ------------------------------------------------------------------ player state -> UI
  function stop() {
    S.Player.pause();
    S.Player.seek(0);
  }
  function setVis(v) {
    st.vis = v;
    store.set("vis", v);
  }
  function cycleVis() {
    setVis(st.vis === "spectrum" ? "scope" : st.vis === "scope" ? "off" : "spectrum");
  }
  function toggleLyricTicker() {
    st.lyricTicker = !st.lyricTicker;
    store.set("lyricTicker", st.lyricTicker);
    if (st.lyricTicker) loadLyrics();
  }

  let lastTimeStr = "";
  function updateMain() {
    const d = S.Player.data || {};
    const item = d.item;
    const dur = S.Player.getDuration() || 0;
    const pos = S.Player.getProgress() || 0;
    const playing = S.Player.isPlaying();
    // play state
    stateIcon.innerHTML = !item ? "" : playing ? ico.play.replace("<svg", '<svg style="fill:#00e000"') : ico.pause.replace("<svg", '<svg style="fill:#00e000"');
    // time
    const ms = st.remaining ? Math.max(0, dur - pos) : pos;
    const s = Math.floor(ms / 1000);
    let mm = Math.floor(s / 60);
    if (mm > 99) mm = 99;
    const tstr = (st.remaining ? "-" : " ") + String(mm).padStart(2, "0") + String(s % 60).padStart(2, "0");
    const blink = !playing && item && Math.floor(Date.now() / 500) % 2;
    const key = tstr + blink;
    if (key !== lastTimeStr) {
      lastTimeStr = key;
      const ch = blink ? "     " : tstr;
      timeEl.innerHTML = seg7(ch[0]) + seg7(ch[1]) + seg7(ch[2]) + '<svg viewBox="0 0 3 13" style="width:3px"><rect x="0.5" y="3" width="2" height="2" fill="' + (blink ? "#0c260c" : "#00e000") + '"/><rect x="0.5" y="8" width="2" height="2" fill="' + (blink ? "#0c260c" : "#00e000") + '"/></svg>' + seg7(ch[3]) + seg7(ch[4]);
    }
    // seek
    const f = seekPreview ?? (dur ? pos / dur : 0);
    seek.querySelector(".sa-thumb").style.left = f * (248 - 29) + "px";
    seek.querySelector(".fill").style.width = f * (248 - 29) + 14 + "px";
    // volume
    const v = st.cnVolPreview ?? S.Player.getVolume();
    vol.querySelector(".sa-thumb").style.left = v * (68 - 14) + "px";
    vol.querySelector(".fill").style.width = v * 66 + "px";
    vol.dataset.tip = `Volume: ${Math.round(v * 100)}%`;
    // toggles
    shufBtn.querySelector(".sa-led").classList.toggle("on", !!S.Player.getShuffle());
    const rep = S.Player.getRepeat();
    repBtn.querySelector(".sa-led").classList.toggle("on", rep > 0);
    repBtn.querySelector(".rep").textContent = rep === 2 ? "REP1" : "REP";
    likeBtn.querySelector(".sa-led").classList.toggle("on", !!S.Player.getHeart());
    likeBtn.dataset.tip = S.Player.getHeart() ? "Remove from Liked Songs" : "Save to Liked Songs";
    clutter.querySelector('[data-k="A"]').classList.toggle("on", st.lyricTicker);
    clutter.querySelector('[data-k="V"]').classList.toggle("on", st.vis !== "off");
    // quality
    const q = d.playbackQuality || {};
    const kb = { 0: "---", 1: " 96", 2: "160", 3: "320", 4: "320", 5: "LSS" }[q.bitrateLevel] ?? "320";
    kbpsEl.textContent = q.losslessStatus === 2 ? "LSS" : kb;
    khzEl.textContent = q.playingSampleRateHz ? String(Math.round(q.playingSampleRateHz / 1000)) : "44";
    monoEl.style.color = "#3a3a52";
    stereoEl.style.color = item ? "#00e000" : "#3a3a52";
    // connect device
    const cs = P.ConnectAPI?.state || {};
    const dev = cs.activeDevice;
    const remote = !!(dev && !dev.isLocal);
    const castTxt = cs.connectingDevice ? "CONNECTING TO " + String(cs.connectingDevice.name || "device").toUpperCase() + "…" : remote ? "PLAYING ON " + String(dev.name || "another device").toUpperCase() : "THIS COMPUTER  ·  DEVICES ▾";
    if (castEl.dataset.txt !== castTxt) {
      castEl.dataset.txt = castTxt;
      castEl.replaceChildren(h("span", { class: "dot" }), castTxt);
    }
    castEl.classList.toggle("remote", remote || !!cs.connectingDevice);
    W.eq.classList.toggle("sa-remote", remote);
    eqNote.textContent = remote ? "EQ OFF: not on this computer" : "";
    eqNote.style.color = remote ? "#c8a040" : "#5f8f5f";
    eqNote.dataset.tip = remote ? "Spotify's equalizer only shapes sound played on this computer. Your settings are kept and come back when you play here again." : "";
    if (st.shown.cn) {
      const key = cnKey();
      if (key !== cnLastKey) renderCn();
      updateCnVol();
    }
  }

  // ticker: pixel text rendered into canvas, thresholded for a crisp LCD look
  const tctx = ticker.getContext("2d");
  const tOff = document.createElement("canvas");
  const tOffCtx = tOff.getContext("2d", { willReadFrequently: true });
  let tickerText = "", tickerW = 0, tickerX = 0, tickerDrag = null, tickerLast = 0;
  function renderTickerText(txt) {
    tickerText = txt;
    tOffCtx.font = "bold 13px Tahoma, Verdana, sans-serif";
    const w = Math.ceil(tOffCtx.measureText(txt).width) + 2;
    tOff.width = w;
    tOff.height = 18;
    tOffCtx.font = "bold 13px Tahoma, Verdana, sans-serif";
    tOffCtx.fillStyle = "#fff";
    tOffCtx.textBaseline = "middle";
    tOffCtx.fillText(txt, 1, 9.5);
    const id = tOffCtx.getImageData(0, 0, w, 18);
    for (let i = 0; i < id.data.length; i += 4) {
      const on = id.data[i + 3] > 110;
      id.data[i] = 0;
      id.data[i + 1] = on ? 228 : 0;
      id.data[i + 2] = 0;
      id.data[i + 3] = on ? 255 : 0;
    }
    tOffCtx.putImageData(id, 0, 0);
    tickerW = w;
  }
  function currentLyric() {
    const L = st.lyrics;
    if (!L || L.uri !== S.Player.data?.item?.uri || !L.lines?.length) return null;
    const p = S.Player.getProgress();
    let cur = null;
    for (const l of L.lines) if (+l.startTimeMs <= p) cur = l;
    return cur ? cur.words || "♪" : "♪";
  }
  function tickerString() {
    const d = S.Player.data;
    const it = d?.item;
    if (!it) return "SPOTYAMP  ***  PICK SOMETHING IN THE MEDIA LIBRARY";
    if (st.lyricTicker) {
      const l = currentLyric();
      if (l) return l.toUpperCase();
    }
    const artists = (it.artists || []).map((a) => a.name).join(", ") || it.metadata?.artist_name || "";
    const n = (d.index?.itemIndex ?? 0) + 1;
    return `${n}. ${artists} - ${it.name} (${fmt(S.Player.getDuration())})  ***  `.toUpperCase();
  }
  function drawTicker(now) {
    const s = tickerString();
    if (s !== tickerText) {
      renderTickerText(s);
      if (!tickerDrag) tickerX = 0;
    }
    tctx.clearRect(0, 0, 308, 18);
    const scroll = tickerW > 308 && !st.lyricTicker;
    if (scroll && !tickerDrag && now - tickerLast > 55) {
      tickerX = (tickerX + 2) % tickerW;
      tickerLast = now;
    }
    if (scroll) {
      tctx.drawImage(tOff, -tickerX, 0);
      tctx.drawImage(tOff, tickerW - tickerX, 0);
    } else {
      tctx.drawImage(tOff, 0, 0);
    }
  }
  ticker.addEventListener("mousedown", (e) => {
    e.stopPropagation();
    const sx = e.clientX, x0 = tickerX;
    const r = ticker.getBoundingClientRect();
    const k = 308 / r.width;
    tickerDrag = true;
    st.dragging = { kind: "slider", move: (ev) => (tickerX = (((x0 - (ev.clientX - sx) * k) % tickerW) + tickerW) % tickerW), end: () => (tickerDrag = null) };
  });

  // visualizer: real Spotify audio analysis (segments: pitches, timbre, loudness), Winamp-style bars with falling peaks
  const vctx = vis.getContext("2d");
  const peaks = new Float32Array(19), bars = new Float32Array(19);
  const visGrad = (() => {
    const g = vctx.createLinearGradient(0, 16, 0, 0);
    g.addColorStop(0, "#18b818");
    g.addColorStop(0.55, "#c8d818");
    g.addColorStop(1, "#e82818");
    return g;
  })();
  function segAt(t) {
    const a = st.audio;
    if (!a || !a.segments?.length) return null;
    const sg = a.segments;
    let lo = 0, hi = sg.length - 1;
    while (lo < hi) {
      const m = (lo + hi + 1) >> 1;
      if (sg[m].start <= t) lo = m;
      else hi = m - 1;
    }
    return [sg[lo], sg[lo + 1] || sg[lo]];
  }
  // ---------- live spectrum from the SpotyAmp Audio helper (macos/audio-helper) ----------
  // The helper taps the Spotify app's own sound and streams FFT bands over ws://127.0.0.1:47823. Used only
  // while music plays on this computer; otherwise, or without the helper, the analysis-based spectrum runs.
  const live = { ws: null, bands: null, wave: null, level: 0, status: -1, at: 0, retryAt: 0, quietSince: 0, fails: 0, tickAt: 0 };
  const playingHere = () => {
    const d = P.ConnectAPI?.state?.activeDevice;
    return S.Player.isPlaying() && (!d || d.isLocal);
  };
  // closing on purpose (paused, playing elsewhere, nothing to draw) is not a failure: no backoff
  function closeLive() {
    const ws = live.ws;
    if (!ws) return;
    live.ws = null;
    live.status = -1;
    ws.onclose = null;
    ws.onmessage = null;
    ws.close();
  }
  function liveTick(now) {
    live.tickAt = now;
    const wanted = st.mode === "classic" && playingHere() && (st.vis !== "off" || (st.shown.vz && !st.shade.vz));
    if (!wanted) {
      closeLive(); // the helper stops its tap when nobody listens
      return;
    }
    if (live.ws || now < live.retryAt) return;
    let ws;
    try { ws = new WebSocket("ws://127.0.0.1:47823/"); } catch { live.retryAt = now + 30000; return; }
    ws.binaryType = "arraybuffer";
    live.ws = ws;
    ws.onmessage = (e) => {
      // drawing has stopped (Spotify minimized or hidden: no animation frames), so stop listening too;
      // the next frame drawn reconnects
      if (performance.now() - live.tickAt > 1000) return closeLive();
      const f = new Float32Array(e.data);
      if (f[0] !== 1) return;
      const nb = f[3] | 0, nw = f[4] | 0;
      live.status = f[1];
      live.level = f[5];
      live.bands = f.subarray(6, 6 + nb);
      live.wave = f.subarray(6 + nb, 6 + nb + nw);
      // newer helpers append the last samples of each channel (MILKDROP); older ones end here
      const o = 6 + nb + nw, ns = f.length > o + 1 ? f[o] | 0 : 0;
      live.left = ns ? f.subarray(o + 1, o + 1 + ns) : null;
      live.right = ns ? f.subarray(o + 1 + ns, o + 1 + 2 * ns) : null;
      live.at = performance.now();
      live.fails = 0;
      if (live.level > 1e-4) live.quietSince = 0;
      else if (!live.quietSince) live.quietSince = live.at;
    };
    ws.onclose = () => {
      if (live.ws === ws) live.ws = null;
      live.status = -1;
      // helper not installed or not running: try again now and then, less often after repeated failures
      live.retryAt = performance.now() + Math.min(60000, 3000 * 2 ** live.fails++);
    };
  }
  document.addEventListener("visibilitychange", () => document.hidden && closeLive());
  // live data is used while frames arrive and the tap hears sound (silence for 2 s = no permission, or a quiet passage)
  const liveOK = () => live.status === 1 && performance.now() - live.at < 500 && !(live.quietSince && performance.now() - live.quietSince > 2000);
  function liveBands(n) {
    const src = live.bands, m = src.length, out = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const a = Math.floor((i * m) / n), b = Math.max(a + 1, Math.floor(((i + 1) * m) / n));
      let v = 0;
      for (let k = a; k < b; k++) v = Math.max(v, src[k]);
      out[i] = v;
    }
    return out;
  }
  const liveWave = (k) => live.wave[Math.min(live.wave.length - 1, Math.floor(k * live.wave.length))] || 0;
  function liveLabel() {
    if (liveOK()) return "LIVE AUDIO";
    if (!playingHere()) return S.Player.isPlaying() ? "SPOTIFY AUDIO ANALYSIS  (LIVE AUDIO ONLY WHEN PLAYING ON THIS COMPUTER)" : "SPOTIFY AUDIO ANALYSIS";
    if (live.status === 3) return "SPOTIFY AUDIO ANALYSIS  (LIVE AUDIO: STARTING, ALLOW SYSTEM AUDIO RECORDING IF MACOS ASKS)";
    if (live.status === 2 || (live.status === 1 && live.quietSince)) return "SPOTIFY AUDIO ANALYSIS  (LIVE AUDIO HEARS NOTHING: ALLOW SPOTYAMP AUDIO IN PRIVACY & SECURITY > SCREEN & SYSTEM AUDIO RECORDING)";
    return "SPOTIFY AUDIO ANALYSIS";
  }

  function bandValues(t, n = 19) {
    if (liveOK()) return liveBands(n);
    const out = new Float32Array(n);
    const ss = segAt(t);
    if (!ss) {
      for (let i = 0; i < n; i++) out[i] = 0.25 + 0.5 * Math.abs(Math.sin(t * (2 + i * 0.37) + i));
      return out;
    }
    const [s, s2] = ss;
    const lt = t - s.start;
    const mt = Math.max(0.01, s.loudness_max_time);
    const db = lt < mt ? s.loudness_start + (s.loudness_max - s.loudness_start) * (lt / mt) : s.loudness_max + (s2.loudness_start - s.loudness_max) * clamp((lt - mt) / Math.max(0.02, s.duration - mt), 0, 1);
    const loud = clamp((db + 38) / 36, 0, 1);
    const bright = clamp((s.timbre?.[1] ?? 0) / 120 + 0.5, 0.15, 1);
    const pitches = s.pitches || [];
    for (let i = 0; i < n; i++) {
      const pi = (i / (n - 1)) * 11;
      const a = pitches[Math.floor(pi)] ?? 0.5, b = pitches[Math.ceil(pi)] ?? 0.5;
      const p = a + (b - a) * (pi - Math.floor(pi));
      const tilt = 1 - (1 - bright) * (i / (n - 1)) * 0.9;
      out[i] = clamp(loud * (0.42 + 0.58 * p) * tilt * (0.92 + Math.random() * 0.16), 0, 1);
    }
    return out;
  }
  function drawVis() {
    vctx.clearRect(0, 0, 76, 16);
    if (st.vis === "off") return;
    const playing = S.Player.isPlaying();
    const t = S.Player.getProgress() / 1000;
    if (st.vis === "spectrum") {
      const v = playing ? bandValues(t) : new Float32Array(19);
      for (let i = 0; i < 19; i++) {
        bars[i] = v[i] > bars[i] ? v[i] : Math.max(0, bars[i] - 0.06);
        const hgt = Math.round(bars[i] * 16);
        vctx.fillStyle = visGrad;
        vctx.fillRect(i * 4, 16 - hgt, 3, hgt);
        if (bars[i] >= peaks[i]) peaks[i] = bars[i];
        else peaks[i] = Math.max(0, peaks[i] - 0.012);
        const py = 16 - Math.round(peaks[i] * 16) - 1;
        if (peaks[i] > 0.02) {
          vctx.fillStyle = "#9a9ab0";
          vctx.fillRect(i * 4, Math.max(0, py), 3, 1);
        }
      }
    } else {
      const v = playing ? bandValues(t) : new Float32Array(19);
      const amp = playing ? v.reduce((a, b) => a + b, 0) / 19 : 0;
      vctx.fillStyle = "#e8e818";
      let prev = 8;
      const lv = liveOK();
      for (let x = 0; x < 76; x++) {
        const y = lv ? Math.round(8 + clamp(liveWave(x / 76) * 2.5, -1, 1) * 7) : Math.round(8 + Math.sin(x * 0.45 + t * 23) * amp * 6 + Math.sin(x * 1.3 + t * 41) * amp * 2.5 * v[x % 19]);
        const yy = clamp(y, 0, 15);
        const a = Math.min(prev, yy), b = Math.max(prev, yy);
        vctx.fillRect(x, a, 1, b - a + 1);
        prev = yy;
      }
    }
  }

  async function loadAudio() {
    const uri = S.Player.data?.item?.uri;
    if (!uri || uri === st.audioUri) return;
    st.audioUri = uri;
    st.audio = null;
    if (typeOf(uri) !== "track") return;
    try {
      const a = await S.getAudioData(uri);
      if (st.audioUri === uri) st.audio = a;
    } catch {
      /* podcasts / local files have no analysis: fallback animation */
    }
  }
  async function loadLyrics() {
    const uri = S.Player.data?.item?.uri;
    if (!uri || typeOf(uri) !== "track") {
      st.lyrics = { uri, lines: [] };
      return;
    }
    if (st.lyrics?.uri === uri && !st.lyrics.failed) return; // cached (a failed lookup is tried again)
    const mine = { uri, lines: [], loading: true };
    st.lyrics = mine;
    let res;
    try {
      const id = uri.split(":")[2];
      const r = await S.CosmosAsync.get(`https://spclient.wg.spotify.com/color-lyrics/v2/track/${id}?format=json&vocalRemoval=false&market=from_token`);
      // Spotify answers "no lyrics" with { code: 404 }; anything else without lyrics means the lookup failed
      const failed = !r?.lyrics && r?.code !== 404;
      res = { uri, lines: r?.lyrics?.lines || [], sync: r?.lyrics?.syncType, provider: r?.lyrics?.providerDisplayName, failed };
    } catch {
      res = { uri, lines: [], failed: true }; // offline or a Spotify error: not the same as "no lyrics"
    }
    if (st.lyrics !== mine) return; // the song changed (or a newer lookup started) while this was loading
    st.lyrics = res;
    if (st.ml.view === "lyrics") renderML();
    renderNp();
  }

  // ------------------------------------------------------------------ equalizer
  const EQ_PRESETS = {
    Flat: [0, 0, 0, 0, 0, 0],
    Rock: [5, 3, -2, -1, 3, 5],
    Metal: [6, 4, -3, 0, 4, 6],
    Pop: [-1, 2, 4, 4, 2, -1],
    Dance: [6, 4, 0, -1, 2, 4],
    Classical: [4, 3, 0, 0, 2, 4],
    Jazz: [3, 2, -1, 1, 2, 3],
    "Bass Boost": [7, 5, 1, 0, 0, 0],
    "Treble Boost": [0, 0, 0, 2, 5, 7],
    Vocal: [-3, -1, 3, 5, 3, 0],
    Loudness: [6, 3, 0, 0, 3, 6],
    "Small Speakers": [5, 4, 2, 0, -1, -2],
    "Spoken Word": [-4, -2, 3, 5, 3, -2],
  };
  st.eqEnabled = false;
  function eqFilters() {
    return P.EqualizerAPI?.filters || [];
  }
  function drawEq() {
    const f = eqFilters();
    eqSliders.forEach((s, i) => {
      const g = f[i]?.gain ?? 0;
      const y = ((12 - g) / 24) * (63 - 11);
      s.querySelector(".knob").style.top = y + "px";
      const fill = s.querySelector(".fill");
      const mid = 26;
      fill.style.top = Math.min(y + 5, mid + 5) + "px";
      fill.style.height = Math.abs(y - mid) + "px";
      fill.style.background = g >= 0 ? "#c8c818" : "#18a818";
      s.dataset.tip = `${BAND_LABELS[i]} Hz: ${g > 0 ? "+" : ""}${g.toFixed(1)} dB`;
    });
    const c = eqGraph.getContext("2d");
    c.clearRect(0, 0, 111, 17);
    c.fillStyle = "#1a1a2a";
    c.fillRect(0, 8, 111, 1);
    const pts = f.map((b, i) => [3 + (i * 104) / 5, 8 - ((b.gain || 0) / 12) * 7.5]);
    for (let x = 0; x < 111; x++) {
      const tpos = ((x - 3) / 104) * 5;
      const i = clamp(Math.floor(tpos), 0, 4);
      const fr = clamp(tpos - i, 0, 1);
      const a = pts[i]?.[1] ?? 8, b = pts[i + 1]?.[1] ?? 8;
      const e = fr * fr * (3 - 2 * fr);
      const y = Math.round(a + (b - a) * e);
      c.fillStyle = y < 6 ? "#e8c818" : y > 10 ? "#18c818" : "#8fe818";
      c.fillRect(x, clamp(y, 0, 16), 1, 1);
    }
    eqOn.querySelector(".sa-led").classList.toggle("on", st.eqEnabled);
  }
  let eqThrottle = 0;
  eqSliders.forEach((s, i) => {
    s.addEventListener("mousedown", (e) => {
      if (e.button !== 0) return;
      e.stopPropagation();
      const calc = (ev) => {
        const r = s.getBoundingClientRect();
        const k = r.height / 63;
        return Math.round(clamp(12 - ((ev.clientY - r.top - 5.5 * k) / (r.height - 11 * k)) * 24, -12, 12) * 2) / 2;
      };
      const set = (ev, final) => {
        const g = calc(ev);
        const f = eqFilters()[i];
        if (!f) return;
        f.gain = g;
        drawEq();
        const now = Date.now();
        if (final || now - eqThrottle > 120) {
          eqThrottle = now;
          P.EqualizerAPI.setFilterGain(f.key, g);
          if (!st.eqEnabled) P.EqualizerAPI.setEnabledState(true);
        }
      };
      set(e);
      st.dragging = { kind: "slider", move: (ev) => set(ev), end: (ev) => { set(ev, true); st.eqPresetName = "Custom"; store.set("eqPreset", "Custom"); } };
    });
  });
  function applyPreset(name) {
    const g = EQ_PRESETS[name];
    eqFilters().forEach((f, i) => {
      f.gain = g[i];
      P.EqualizerAPI.setFilterGain(f.key, g[i]);
    });
    if (name !== "Flat" && !st.eqEnabled) P.EqualizerAPI.setEnabledState(true);
    st.eqPresetName = name;
    store.set("eqPreset", name);
    drawEq();
  }
  function presetMenu(e) {
    menu(e, Object.keys(EQ_PRESETS).map((n) => ({ label: n, checked: st.eqPresetName === n, fn: () => applyPreset(n) })));
  }
  try {
    P.EqualizerAPI.subscribeToEnabledState((on) => {
      st.eqEnabled = on;
      drawEq();
    });
  } catch {}

  // ------------------------------------------------------------------ playlist editor
  function artistsOf(t) {
    if (!t) return "";
    if (Array.isArray(t.artists)) return t.artists.map((a) => a.name || a.profile?.name).join(", ");
    if (t.artists?.items) return t.artists.items.map((a) => a.profile?.name).join(", ");
    return t.metadata?.artist_name || "";
  }
  // ---------- podcasts: info and episodes (Spotify's ShowAPI), 50 at a time ----------
  const coverOf = (arr, want) => {
    const a = (arr || []).filter((x) => x?.url);
    if (!a.length) return "";
    return img(a.reduce((b, x) => (Math.abs((x.width || 300) - want) < Math.abs((b.width || 300) - want) ? x : b)).url);
  };
  // a release date is a calendar date (Spotify sends midnight UTC): show that date in every time zone
  const fmtDate = (iso) => (iso ? new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }) : "");
  function episodeRow(e) {
    const ms = e.duration?.milliseconds || 0;
    const ps = e.playedState || {};
    const pos = ps.playPositionMilliseconds || 0;
    const progress = ps.state === "COMPLETED" ? "played" : pos > 0 && ms ? Math.max(1, Math.ceil((ms - pos) / 60000)) + " min left" : "";
    const video = (e.mediaTypes || []).includes("VIDEO");
    const playable = e.playability?.playable !== false;
    return {
      uri: e.uri, name: e.name || "", episode: true, ms, video, playable,
      c2: fmtDate(e.releaseDate?.isoString), c3: ms ? fmt(ms) : "", c4: playable ? progress : "not available",
      img: coverOf(e.coverArt, 64), dim: !playable, played: ps.state === "COMPLETED",
    };
  }
  // one page of a podcast's episodes (or an audiobook's chapters)
  async function showPage(sh, offset) {
    const SA = P.ShowAPI;
    let c;
    if (sh.book) c = await SA.getBookContents(sh.uri, { offset, limit: 50 });
    else c = await SA.getContents(sh.uri, { offset, limit: 50 });
    const items = c?.items || [];
    if (c?.totalCount != null) sh.total = c.totalCount;
    const next = c?.nextOffset;
    const more = next != null && next > offset && items.length > 0 && (sh.total == null || next < sh.total);
    return { rows: items.map(episodeRow), next: more ? next : null };
  }
  async function fetchShow(uri) {
    const m = await P.ShowAPI.getMetadata(uri);
    const book = typeOf(uri) === "audiobook" || /book/i.test(JSON.stringify(m.showTypes || "") + (m.podcastType || ""));
    const sh = { uri, book, name: m.name || "", publisher: m.publisherName || "", desc: m.description || "", img: coverOf(m.coverArt, 300), next: 0, total: null };
    const pg = await showPage(sh, 0);
    sh.next = pg.next;
    if (sh.total == null && pg.next == null) sh.total = pg.rows.length;
    return { show: sh, rows: pg.rows };
  }
  async function moreEpisodes() {
    const sh = st.ml.show;
    if (!sh || sh.next == null || sh.busy) return;
    sh.busy = true;
    sh.moreFailed = false;
    try {
      const pg = await showPage(sh, sh.next);
      if (st.ml.show !== sh) return; // left the podcast meanwhile
      st.ml.rows.push(...pg.rows);
      sh.next = pg.next;
    } catch {
      sh.moreFailed = true; // no automatic retry on scroll: the list shows RETRY
    } finally {
      sh.busy = false;
    }
    if (st.ml.show === sh) renderML();
  }
  // long podcasts: the next 50 episodes when the list is scrolled near its end
  mlList.addEventListener("scroll", () => {
    const sh = st.ml.show;
    if (!sh || sh.next == null || sh.busy || sh.moreFailed || mlList.scrollTop + mlList.clientHeight < mlList.scrollHeight - 200) return;
    moreEpisodes();
  });
  // a song's album cover for list thumbnails: the small size when the data has labelled sizes
  function trackImg(t) {
    const im = t?.album?.images || t?.images || [];
    const pick = im.find((x) => x.label === "small") || im[0];
    return img(pick?.url || gqlImage(t) || t?.metadata?.image_small_url || t?.metadata?.image_url || "");
  }
  async function fetchTracks(uri) {
    const tp = typeOf(uri);
    if (tp === "playlist") {
      const r = await P.PlaylistAPI.getContents(uri, { limit: 2000 });
      return { title: r.name || "", rows: r.items.map((t) => ({ uri: t.uri, uid: t.uid, name: t.name, artist: artistsOf(t), album: t.album?.name || "", ms: durMs(t.duration), img: trackImg(t) })) };
    }
    if (tp === "album") {
      const r = await S.GraphQL.Request(S.GraphQL.Definitions.getAlbum, { uri, locale: "", offset: 0, limit: 300 });
      const a = r.data?.albumUnion;
      const cover = img(gqlImage(a));
      return { title: a?.name || "", rows: (a?.tracksV2?.items || []).map((x) => ({ uri: x.track.uri, uid: x.uid, name: x.track.name, artist: artistsOf(x.track), album: a.name, ms: durMs(x.track.duration), img: cover })) };
    }
    // Liked Songs only: other collection contexts (Your Episodes, Liked Songs filtered by an artist) have
    // other tracks, and are shown as the player's queue instead
    if (/^spotify:(collection(:tracks)?|user:[^:]+:collection)$/.test(uri || "")) {
      const r = await P.LibraryAPI.getTracks({ limit: 5000, offset: 0 });
      return { title: "Liked Songs", rows: r.items.map((t) => ({ uri: t.uri, uid: t.uid, name: t.name, artist: artistsOf(t), album: t.album?.name || "", ms: durMs(t.duration), img: trackImg(t) })) };
    }
    if (tp === "artist") {
      try {
        const r = await S.GraphQL.Request(S.GraphQL.Definitions.queryArtistOverview, { uri, locale: "", includePrerelease: true });
        const a = r.data?.artistUnion;
        const top = a?.discography?.topTracks?.items || [];
        if (top.length) return { title: a.profile?.name + " — popular", rows: top.map((x) => ({ uri: x.track.uri, uid: x.uid, name: x.track.name, artist: artistsOf(x.track), album: x.track.albumOfTrack?.name || "", ms: durMs(x.track.duration), img: trackImg(x.track) })) };
      } catch {}
    }
    return null;
  }
  async function loadPlaylist(force) {
    const d = S.Player.data || {};
    const ctx = d.context?.uri || null;
    let q = null;
    try {
      q = await P.PlayerAPI.getQueue();
    } catch {}
    const queued = (q?.queued || []).map((t) => ({ uri: t.uri, uid: t.uid, name: t.name, artist: artistsOf(t), ms: durMs(t.duration), queued: true, img: trackImg(t) }));
    if (force || ctx !== st.pl.ctxUri) {
      st.pl.ctxUri = ctx;
      st.pl.ctxRows = null;
      st.pl.title = d.context?.metadata?.context_description || "";
      try {
        const r = ctx ? await fetchTracks(ctx) : null;
        if (r) {
          st.pl.ctxRows = r.rows;
          st.pl.title = r.title || st.pl.title;
        }
      } catch {}
      st.pl.sel.clear();
    }
    let rows = st.pl.ctxRows;
    if (!rows) {
      // no browsable context (radio, artist mix, podcast...): show what the player will play
      const prev = (d.previousItems || []).slice(-5).map((t) => ({ uri: t.uri, uid: t.uid, name: t.name, artist: artistsOf(t), ms: durMs(t.duration), dim: true, img: trackImg(t) }));
      const cur = d.item ? [{ uri: d.item.uri, uid: d.item.uid, name: d.item.name, artist: artistsOf(d.item), ms: S.Player.getDuration(), img: trackImg(d.item) }] : [];
      const next = (q?.nextUp || []).map((t) => ({ uri: t.uri, uid: t.uid, name: t.name, artist: artistsOf(t), ms: durMs(t.duration), img: trackImg(t) }));
      rows = [...prev, ...cur, ...next];
      st.pl.fromQueue = true;
    } else st.pl.fromQueue = false;
    st.pl.queued = queued;
    st.pl.rows = rows;
    renderPlaylist();
  }
  function renderPlaylist(scrollToCurrent) {
    // a rebuild during a press would remove the row under the mouse, and with it the click or double-click:
    // wait for the button to come up (the refresh every 8 s, a song change)
    if (st.pl.pressed) {
      st.pl.later = { scroll: !!(st.pl.later?.scroll || scrollToCurrent) };
      return;
    }
    st.pl.later = null;
    const curUri = S.Player.data?.item?.uri;
    const curUid = S.Player.data?.item?.uid;
    const frag = document.createDocumentFragment();
    const mk = (r, i, n, cls) => {
      const isCur = r.uri === curUri && (!curUid || !r.uid || r.uid === curUid || !st.pl.rows.some((x) => x.uid === curUid));
      const row = h(
        "div",
        { class: `sa-row ${cls || ""} ${isCur ? "cur" : ""} ${st.pl.sel.has(i) ? "sel" : ""}`, "data-i": i },
        r.img ? h("img", { class: "pth", src: r.img, loading: "lazy", alt: "", draggable: "false" }) : h("div", { class: "pth" }),
        h("span", { class: "t" }, `${n}. ${r.artist ? r.artist + " - " : ""}${r.name}`),
        h("span", { class: "d" }, r.ms ? fmt(r.ms) : "")
      );
      if (isCur) row.dataset.cur = "1";
      return row;
    };
    if (st.pl.queued.length) {
      frag.append(h("div", { class: "sa-row hdr" }, h("div", { class: "pth sp" }), h("span", { class: "t" }, "Queued next"), h("span", { class: "d" }, "")));
      st.pl.queued.forEach((r, k) => frag.append(mk(r, "q" + k, "Q" + (k + 1), "q")));
      frag.append(h("div", { class: "sa-row hdr" }, h("div", { class: "pth sp" }), h("span", { class: "t" }, st.pl.fromQueue ? "Up next" : st.pl.title || "Now playing"), h("span", { class: "d" }, "")));
    }
    st.pl.rows.forEach((r, i) => frag.append(mk(r, i, i + 1, r.dim ? "dim" : "")));
    plList.replaceChildren(frag);
    plFoot();
    if (scrollToCurrent) plList.querySelector("[data-cur]")?.scrollIntoView({ block: "center" });
  }
  // footer: the playlist's title, the selected songs' time / the whole list's time
  function plFoot() {
    const total = st.pl.rows.reduce((a, r) => a + (r.ms || 0), 0);
    const selMs = [...st.pl.sel].reduce((a, i) => a + (st.pl.rows[i]?.ms || 0), 0);
    plInfo.textContent = `${st.pl.title ? st.pl.title.toUpperCase() + "  " : ""}${fmt(selMs)}/${fmt(total)}`;
  }
  // after the press: the rebuild that waited, once the click and double-click have been sent
  const plRelease = () => {
    if (!st.pl.pressed) return;
    st.pl.pressed = false;
    if (st.pl.later) setTimeout(() => st.pl.later && renderPlaylist(st.pl.later.scroll), 0);
  };
  addEventListener("mouseup", plRelease, true);
  addEventListener("blur", plRelease);
  function rowIndex(e) {
    const r = e.target.closest(".sa-row");
    if (!r || r.classList.contains("hdr")) return null;
    return r.dataset.i;
  }
  plList.addEventListener("mousedown", (e) => {
    st.pl.pressed = true;
    const i = rowIndex(e);
    if (i == null) return;
    const idx = isNaN(+i) ? i : +i;
    if (e.shiftKey && typeof idx === "number" && st.pl.anchor >= 0) {
      st.pl.sel.clear();
      for (let k = Math.min(st.pl.anchor, idx); k <= Math.max(st.pl.anchor, idx); k++) st.pl.sel.add(k);
    } else if (e.metaKey || e.ctrlKey) {
      st.pl.sel.has(idx) ? st.pl.sel.delete(idx) : st.pl.sel.add(idx);
      st.pl.anchor = idx;
    } else if (!(e.button === 2 && st.pl.sel.has(idx))) {
      st.pl.sel = new Set([idx]);
      st.pl.anchor = idx;
    }
    // mark the selection on the rows as they are (like the Media Library): rebuilding them removes the row
    // under the mouse, and the browser then sends no click or double-click
    plList.querySelectorAll(".sa-row[data-i]").forEach((r) => r.classList.toggle("sel", st.pl.sel.has(isNaN(+r.dataset.i) ? r.dataset.i : +r.dataset.i)));
    plFoot();
  });
  plList.addEventListener("dblclick", (e) => {
    const i = rowIndex(e);
    if (i == null) return;
    plPlay(i);
  });
  function plRow(i) {
    return typeof i === "string" && i.startsWith("q") ? st.pl.queued[+i.slice(1)] : st.pl.rows[+i];
  }
  async function plPlay(i) {
    const r = plRow(i);
    if (!r) return;
    // the chosen song is playing (on another device the player can take a moment to say so)
    const landed = async () => {
      for (let k = 0; k < 12; k++) {
        await new Promise((res) => setTimeout(res, 250));
        if (S.Player.data?.item?.uri === r.uri) return true;
      }
      return false;
    };
    try {
      // i comes from data-i, always a string: "12" for a row of the playlist, "q0" for a queued one
      if (st.pl.ctxRows && st.pl.ctxUri && !String(i).startsWith("q")) {
        await S.Player.playUri(st.pl.ctxUri, {}, { skipTo: { uri: r.uri, uid: r.uid, index: +i } });
      } else if (P.PlayerAPI.skipTo && r.uid) {
        await P.PlayerAPI.skipTo({ uri: r.uri, uid: r.uid });
      } else {
        return await S.Player.playUri(r.uri);
      }
      // a list older than the playlist, or a row the player can't skip to (a song already played on a radio):
      // play the song on its own rather than nothing or another song
      if (!(await landed())) await S.Player.playUri(r.uri);
    } catch {
      await S.Player.playUri(r.uri);
    }
  }

  plList.addEventListener("contextmenu", (e) => {
    const i = rowIndex(e);
    if (i == null) return;
    const r = plRow(i);
    trackMenu(e, [r], { play: () => plPlay(i), queued: r?.queued });
  });
  function plSelectAll() {
    st.pl.sel = st.pl.sel.size ? new Set() : new Set(st.pl.rows.map((_, i) => i));
    renderPlaylist();
  }
  async function plRemoveSelected() {
    const sel = [...st.pl.sel].map(plRow).filter((r) => r?.queued);
    if (!sel.length) return toast("Only queued tracks can be removed here");
    await S.removeFromQueue(sel.map((r) => ({ uri: r.uri, uid: r.uid })));
    setTimeout(() => loadPlaylist(), 400);
  }
  function plMisc(e) {
    menu(e, [
      { label: "Jump to current track", fn: () => renderPlaylist(true) },
      { label: "Reload playlist", fn: () => loadPlaylist(true) },
      { label: "Clear queue", fn: async () => { try { await P.PlayerAPI.clearQueue(); } catch {} setTimeout(() => loadPlaylist(), 400); } },
      "-",
      { label: "Open this playlist in the Media Library", disabled: !st.pl.ctxUri, fn: () => mlOpenContainer({ uri: st.pl.ctxUri, name: st.pl.title }) },
    ]);
  }

  // shared track menu
  async function likeTracks(rows, add) {
    try {
      add ? await P.LibraryAPI.add({ uris: rows.map((r) => r.uri) }) : await P.LibraryAPI.remove({ uris: rows.map((r) => r.uri) });
      toast(add ? "Added to Liked Songs" : "Removed from Liked Songs");
    } catch {
      toast("Could not update Liked Songs");
    }
  }
  function trackMenu(e, rows, { play, queued } = {}) {
    rows = rows.filter(Boolean);
    if (!rows.length) return;
    const tracks = rows.filter((r) => ["track", "episode"].includes(typeOf(r.uri)));
    menu(e, [
      { label: "Play", fn: play },
      { label: "Add to queue", disabled: !tracks.length, fn: async () => { await S.addToQueue(tracks.map((r) => ({ uri: r.uri }))); toast("Added to queue"); setTimeout(() => loadPlaylist(), 400); } },
      queued ? { label: "Remove from queue", fn: async () => { await S.removeFromQueue(rows.map((r) => ({ uri: r.uri, uid: r.uid }))); setTimeout(() => loadPlaylist(), 400); } } : null,
      "-",
      { label: "Save to Liked Songs", disabled: !tracks.length, fn: () => likeTracks(tracks, true) },
      { label: "Remove from Liked Songs", disabled: !tracks.length, fn: () => likeTracks(tracks, false) },
      "-",
      { label: "Lyrics", disabled: rows[0].uri !== S.Player.data?.item?.uri, fn: () => openML("lyrics") },
      { label: "Show in normal Spotify", fn: () => showInSpotify(rows[0].uri) },
    ].filter(Boolean));
  }
  function showInSpotify(uri) {
    setMode("spotify");
    try {
      const [, tp, id] = uri.split(":");
      if (uri.includes(":collection")) P.History.push("/collection/tracks");
      else P.History.push(`/${tp}/${id}`);
    } catch {}
  }

  // ------------------------------------------------------------------ media library
  const TREE = [
    ["Now", [["nowplaying", "Now playing"], ["lyrics", "Lyrics"], ["devices", "Devices (Connect)"]]],
    ["Browse", [["home", "Home"], ["search", "Search"], ["recent", "Recently played"]]],
    ["Your library", [["liked", "Liked Songs"], ["playlists", "Playlists"], ["albums", "Albums"], ["artists", "Artists"], ["shows", "Podcasts"]]],
  ];
  function renderTree() {
    mlTree.replaceChildren(
      ...TREE.flatMap(([g, its]) => [
        h("div", { class: "grp" }, g),
        ...its.map(([k, label]) => h("div", { class: "it" + (st.ml.view === k && !st.ml.container ? " on" : ""), onclick: () => openML(k) }, label)),
      ])
    );
  }
  function openML(view) {
    if (!st.shown.ml) showWin("ml", true);
    st.ml.view = view;
    st.ml.container = null;
    st.ml.crumb = [];
    store.set("mlView", view);
    loadML();
    if (view === "search") setTimeout(() => mlSearch.focus(), 0);
  }
  let libCache = null;
  async function library() {
    if (libCache && Date.now() - libCache.t < 60000) return libCache.items;
    const r = await P.LibraryAPI.getContents({ limit: 2000, offset: 0 });
    libCache = { t: Date.now(), items: r.items || [] };
    return libCache.items;
  }
  const containerRow = (it) => ({
    uri: it.uri,
    name: it.name,
    c2: it.owner?.name || it.owner?.displayName || it.madeForName || (it.artists || []).map((a) => a.name).join(", ") || it.publisher || "",
    c3: (it.type || typeOf(it.uri)).replace("pre-release-album", "album"),
    img: img(it.images?.[0]?.url),
    round: it.type === "artist",
    container: true,
  });
  const STALE = new Error("stale"); // a newer loadML started while this one waited
  async function loadML() {
    renderTree();
    const v = st.ml.view;
    st.ml.sel.clear();
    mlSearch.style.display = v === "search" && !st.ml.container ? "" : "none";
    mlCrumb.style.display = v === "search" && !st.ml.container ? "none" : "";
    mlBack.style.display = st.ml.container ? "" : "none";
    const homeOn = v === "home" && !st.ml.container;
    mlChips.style.display = homeOn ? "flex" : "none";
    st.ml.homeFacet ??= store.get("homeFacet", "music-chip");
    mlChips.querySelectorAll("[data-facet]").forEach((b) => b.classList.toggle("on", b.dataset.facet === st.ml.homeFacet));
    const label = TREE.flatMap((g) => g[1]).find((x) => x[0] === v)?.[1] || "";
    mlCrumb.textContent = st.ml.container ? label + "  ▸  " + st.ml.container.name : label;
    mlStatus.textContent = "LOADING…";
    const gen = (st.ml.gen = (st.ml.gen || 0) + 1); // a newer loadML makes this one's results stale
    // every answer is checked before it is written: a slower, older answer must not replace a newer list
    const fresh = (x) => { if (gen !== st.ml.gen) throw STALE; return x; };
    st.ml.rows = [];
    st.ml.special = null;
    st.ml.show = null;
    const isShow = !!st.ml.container && ["show", "audiobook"].includes(typeOf(st.ml.container.uri));
    // the old list must not stay clickable while the new one loads
    if (st.ml.container) mlList.replaceChildren(h("div", { class: "sa-msg" }, isShow ? "Loading episodes\u2026" : "Loading\u2026"));
    try {
      if (isShow) {
        const r = fresh(await fetchShow(st.ml.container.uri));
        st.ml.show = r.show;
        st.ml.rows = r.rows;
        mlCrumb.textContent = label + "  ▸  " + r.show.name; // its picture is in the episode list's header
      } else if (st.ml.container) {
        const r = fresh(await fetchTracks(st.ml.container.uri));
        if (r) {
          st.ml.rows = r.rows.map((t) => ({ ...t, c2: t.artist, c3: fmt(t.ms) }));
          mlCrumb.textContent = label + "  ▸  " + (r.title || st.ml.container.name);
        } else st.ml.special = "noopen";
      } else if (v === "home") {
        const r = fresh(await loadHome(st.ml.homeFacet));
        st.ml.rows = r.rows;
        if (r.greeting) mlCrumb.textContent = r.greeting;
      } else if (v === "recent") {
        const r = fresh(await P.RecentlyPlayedAPI.getContexts());
        st.ml.rows = (r || []).map(containerRow);
      } else if (["playlists", "albums", "artists", "shows"].includes(v)) {
        const want = { playlists: ["playlist", "folder"], albums: ["album", "pre-release-album"], artists: ["artist"], shows: ["show", "audiobook"] }[v];
        st.ml.rows = fresh(await library()).filter((i) => want.includes(i.type)).map(containerRow);
      } else if (v === "liked") {
        const r = fresh(await fetchTracks("spotify:user:" + (P.username || "me") + ":collection"));
        st.ml.rows = r.rows.map((t) => ({ ...t, c2: t.artist, c3: fmt(t.ms) }));
        st.ml.likedContext = true;
      } else if (v === "search") {
        if (st.ml.query) await runSearch(st.ml.query, fresh);
        else st.ml.special = "searchhint";
      } else if (v === "lyrics") {
        st.ml.special = "lyrics";
        await loadLyrics();
      } else if (v === "devices") {
        st.ml.special = "devices";
        try { await P.ConnectAPI.initiateLocalDiscovery?.(); } catch {}
      } else if (v === "nowplaying") {
        st.ml.special = "nowplaying";
      }
    } catch (err) {
      if (err === STALE || gen !== st.ml.gen) return;
      st.ml.special = "error";
      st.ml.error = String(err?.message || err);
    }
    if (gen !== st.ml.gen) return;
    renderML();
  }
  async function runSearch(q, fresh = (x) => x) {
    const r = fresh(await S.GraphQL.Request(S.GraphQL.Definitions.searchModalResults, { searchTerm: q, offset: 0, limit: 50, numberOfTopResults: 50, includeAudiobooks: true, includeAuthors: false, includePreReleases: true }));
    const items = r.data?.searchV2?.topResultsV2?.itemsV2 || [];
    st.ml.rows = items
      .map((x) => x.item?.data)
      .filter((d) => d && d.uri)
      .map((d) => {
        const tp = d.__typename?.toLowerCase();
        if (tp === "track")
          return { uri: d.uri, name: d.name, c2: artistsOf(d), c3: "track", artist: artistsOf(d), ms: durMs(d.duration), img: img(gqlImage(d)) };
        return {
          uri: d.uri,
          name: d.name || d.profile?.name,
          c2: d.ownerV2?.data?.name || d.artists?.items?.map((a) => a.profile?.name).join(", ") || d.publisher?.name || "",
          c3: tp,
          img: img(gqlImage(d)),
          round: tp === "artist",
          container: true,
        };
      });
  }
  // picture of a GraphQL entity (playlist, album, artist, show, episode, track)
  const gqlImage = (d) =>
    d?.images?.items?.[0]?.sources?.[0]?.url || d?.coverArt?.sources?.[0]?.url || d?.visuals?.avatarImage?.sources?.[0]?.url ||
    d?.albumOfTrack?.coverArt?.sources?.[0]?.url || d?.podcastV2?.data?.coverArt?.sources?.[0]?.url || "";
  // Spotify's own Home feed: the same personalised sections as the Home page in normal Spotify
  async function loadHome(facet = "") {
    const G = S.GraphQL;
    const sp_t = (document.cookie.match(/(?:^|;\s*)sp_t=([^;]+)/) || [])[1] || "";
    const r = await G.Request(G.Definitions.home, {
      timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      sp_t,
      facet,
      sectionItemsLimit: 12,
      homeEndUserIntegration: "INTEGRATION_WEB_PLAYER",
      includeHomeChapterVideoCards: false,
      includeEpisodeContentRatingsV2: false,
    });
    const home = r?.data?.home;
    if (!home) throw new Error(r?.errors?.[0]?.message || "Home is not available right now");
    const greeting = home.greeting?.transformedLabel || "";
    const groups = new Map();
    for (const sec of home.sectionContainer?.sections?.items || []) {
      const tn = sec.data?.__typename || "";
      if (tn === "HomeRecentlyPlayedSectionData") continue; // "Recently played" has its own entry
      const title = sec.data?.title?.transformedLabel || (tn === "HomeShortsSectionData" ? greeting || "Jump back in" : "More for you");
      const g = groups.get(title) || [];
      for (const it of sec.sectionItems?.items || []) {
        const d = it?.content?.data;
        const uri = d?.uri || it?.uri;
        if (!d || !uri || uri.startsWith("spotify:list:") || g.some((x) => x.uri === uri)) continue;
        const tp = (d.__typename || typeOf(uri)).toLowerCase();
        const playableItem = tp === "track" || tp === "episode";
        g.push({
          uri,
          name: d.name || d.profile?.name || "",
          c2: d.ownerV2?.data?.name || d.artists?.items?.map((a) => a.profile?.name).join(", ") || d.publisher?.name || d.podcastV2?.data?.name || "",
          c3: tp === "podcast" ? "show" : tp,
          ms: playableItem ? durMs(d.duration) : 0,
          img: img(gqlImage(d)),
          round: tp === "artist",
          container: !playableItem,
        });
      }
      if (g.length) groups.set(title, g);
    }
    const rows = [];
    for (const [title, items] of groups) rows.push({ hdr: true, name: title }, ...items);
    return { greeting, rows };
  }
  let searchTimer = null;
  mlSearch.addEventListener("input", () => {
    clearTimeout(searchTimer);
    st.ml.query = mlSearch.value.trim();
    searchTimer = setTimeout(async () => {
      if (!st.ml.query) return;
      mlStatus.textContent = "SEARCHING…";
      try {
        await runSearch(st.ml.query);
        st.ml.special = null;
      } catch (e) {
        st.ml.special = "error";
        st.ml.error = String(e?.message || e);
      }
      renderML();
    }, 350);
  });
  mlSearch.addEventListener("keydown", (e) => e.stopPropagation());

  function renderML() {
    renderTree();
    const v = st.ml.view;
    const sp = st.ml.special;
    const status = (t) => (mlStatus.textContent = t);
    if (sp === "lyrics") {
      const L = st.lyrics;
      const box2 = h("div", { class: "sa-lyr" });
      if (!L || L.loading) box2.append("Loading lyrics…");
      else if (!L.lines?.length) box2.append(h("div", { class: "sa-msg" }, "No lyrics for this track."));
      else L.lines.forEach((l, i) => box2.append(h("div", { "data-ms": l.startTimeMs, "data-li": i, onclick: () => L.sync === "LINE_SYNCED" && S.Player.seek(+l.startTimeMs) }, l.words || "♪")));
      mlList.replaceChildren(box2);
      status(L?.provider ? "LYRICS BY " + L.provider.toUpperCase() : "LYRICS");
      return;
    }
    if (sp === "devices") {
      const s2 = P.ConnectAPI?.state || {};
      const devs = s2.devices || [];
      mlList.replaceChildren(
        h("div", { class: "sa-cols" }, h("span", { class: "t" }, "Device"), h("span", { class: "c2" }, "Type"), h("span", { class: "c3" }, "Status")),
        ...devs.map((d) =>
          h(
            "div",
            { class: "sa-row" + (d.isActive ? " cur" : ""), ondblclick: () => transfer(d), "data-tip": "Double-click to play here" },
            h("span", { class: "t" }, (d.isActive ? "▶ " : "") + d.name + (d.isLocal ? "  (this computer)" : "")),
            h("span", { class: "c2" }, d.type || ""),
            h("span", { class: "c3" }, d.isActive ? "playing" : "")
          )
        )
      );
      status(`${devs.length} DEVICES  —  DOUBLE-CLICK TO TRANSFER PLAYBACK`);
      return;
    }
    if (sp === "nowplaying") {
      const it = S.Player.data?.item;
      if (!it) {
        mlList.replaceChildren(h("div", { class: "sa-msg" }, "Nothing playing."));
        return;
      }
      const q = S.Player.data.playbackQuality || {};
      const dev = P.ConnectAPI?.state?.activeDevice;
      mlList.replaceChildren(
        h(
          "div",
          { class: "sa-np" },
          h("img", { src: img(it.metadata?.image_xlarge_url || it.metadata?.image_large_url || it.metadata?.image_url || it.images?.[0]?.url) }),
          h(
            "div",
            {},
            h("b", {}, it.name),
            h("div", {}, artistsOf(it)),
            h("div", { class: "k" }, "Album"),
            h("div", {}, it.album?.name || it.metadata?.album_title || ""),
            h("div", { class: "k" }, "From"),
            h("div", {}, S.Player.data.context?.metadata?.context_description || "—"),
            h("div", { class: "k" }, "Playing on"),
            h("div", {}, dev?.name || "this computer"),
            h("div", { class: "k" }, "Quality"),
            h("div", {}, `bitrate level ${q.bitrateLevel ?? "?"}${q.playingSampleRateHz ? `, ${q.playingSampleRateHz / 1000} kHz` : ""}`),
            h("div", { class: "k" }, "Length"),
            h("div", {}, fmt(S.Player.getDuration())),
            h("div", { style: { marginTop: "12px", display: "flex", gap: "6px" } },
              h("div", { class: "sa-fbtn", style: { height: "22px" }, onclick: () => openML("lyrics") }, "LYRICS"),
              h("div", { class: "sa-fbtn", style: { height: "22px" }, onclick: () => showInSpotify(it.uri) }, "SHOW IN SPOTIFY"))
          )
        )
      );
      status("NOW PLAYING");
      return;
    }
    if (sp === "searchhint") {
      mlList.replaceChildren(h("div", { class: "sa-msg" }, "Type above to search songs, artists, albums, playlists and podcasts."));
      status("SEARCH");
      return;
    }
    if (sp === "noopen") {
      mlList.replaceChildren(h("div", { class: "sa-msg" }, "This item can't be listed here. Right-click ▸ Play, or Show in Spotify."));
      status("");
      return;
    }
    if (sp === "error") {
      mlList.replaceChildren(h("div", { class: "sa-msg" }, "Could not load: " + st.ml.error, h("div", { style: { marginTop: "10px" } }, h("span", { class: "sa-fbtn", style: { display: "inline-flex", padding: "0 10px", height: "20px" }, onclick: () => loadML() }, "RETRY"))));
      status("ERROR");
      return;
    }
    const tracksView = st.ml.container || v === "liked";
    const sh = st.ml.show;
    const frag = document.createDocumentFragment();
    if (sh) {
      frag.append(
        h("div", { class: "sa-show" },
          sh.img ? h("img", { src: sh.img, alt: "", draggable: "false" }) : null,
          h("div", { class: "i" },
            h("div", { class: "n" }, sh.name),
            h("div", { class: "p" }, [sh.publisher, sh.total != null ? sh.total + (sh.book ? " chapter" : " episode") + (sh.total === 1 ? "" : "s") : ""].filter(Boolean).join("  ·  ")),
            h("div", { class: "d" }, sh.desc)))
      );
      frag.append(h("div", { class: "sa-cols" }, h("span", { class: "t" }, sh.book ? "Chapter" : "Episode"), h("span", { class: "c2" }, "Date"), h("span", { class: "c3" }, "Length"), h("span", { class: "c4" }, "Progress")));
      if (!st.ml.rows.length) frag.append(h("div", { class: "sa-msg" }, sh.book ? "This audiobook has no chapters." : "This podcast has no episodes yet."));
    } else frag.append(h("div", { class: "sa-cols" }, h("span", { class: "t" }, tracksView ? "Title" : "Name"), h("span", { class: "c2" }, tracksView ? "Artist" : "By"), h("span", { class: "c3" }, tracksView ? "Time" : "Type")));
    const curUri = S.Player.data?.item?.uri;
    const thumbs = tracksView || st.ml.rows.some((r) => r.img); // song lists always: a placeholder if a song has no cover
    mlList.classList.toggle("th", thumbs);
    mlList.classList.toggle("ep", !!sh);
    st.ml.rows.forEach((r, i) => {
      if (r.hdr) return frag.append(h("div", { class: "sa-row hdr home" }, esc(r.name)));
      frag.append(
        h(
          "div",
          { class: `sa-row ${st.ml.sel.has(i) ? "sel" : ""} ${r.uri === curUri || r.uri === S.Player.data?.context?.uri ? "cur" : ""} ${r.dim ? "dim na" : ""} ${r.played ? "played" : ""}`, "data-i": i },
          thumbs ? (r.img ? h("img", { class: "th" + (r.round ? " round" : ""), src: r.img, loading: "lazy", alt: "", draggable: "false" }) : h("div", { class: "th-ph" })) : null,
          h("span", { class: "t" }, (r.container && !thumbs ? "▸ " : "") + esc(r.name), r.video ? h("span", { class: "sa-tag" }, "VIDEO") : null),
          h("span", { class: "c2" }, esc(r.c2)),
          h("span", { class: "c3" }, esc(r.c3)),
          sh ? h("span", { class: "c4" }, esc(r.c4 || "")) : null
        )
      );
    });
    if (sh?.next != null)
      frag.append(
        sh.moreFailed
          ? h("div", { class: "sa-msg" }, "Couldn't load more. ", h("span", { class: "sa-link", onclick: () => moreEpisodes() }, "Retry"))
          : h("div", { class: "sa-msg" }, "Loading more\u2026")
      );
    mlList.replaceChildren(frag);
    const total = st.ml.rows.reduce((a, r) => a + (r.ms || 0), 0);
    if (sh) return status(`${sh.total ?? st.ml.rows.length} ${sh.book ? "CHAPTERS" : "EPISODES"}${sh.book ? "" : "  —  NEWEST FIRST"}  —  DOUBLE-CLICK TO PLAY`);
    status(`${st.ml.rows.filter((r) => !r.hdr).length} ITEMS${total ? "  " + fmt(total) : ""}${tracksView ? "  —  DOUBLE-CLICK TO PLAY" : "  —  DOUBLE-CLICK TO OPEN, RIGHT-CLICK TO PLAY"}`);
  }
  async function transfer(d) {
    try {
      const T = P.ConnectTransferAPI;
      if (d.isLocal && T?.pullToLocalDevice) await T.pullToLocalDevice({ interactionId: "" }, "move-playback");
      else await (T?.transferPlayback ? T.transferPlayback(d.id, { interactionId: "" }) : P.ConnectAPI.transferPlayback(d.id, {}));
      toast("Playing on " + (d.isLocal ? "this computer" : d.name));
    } catch {
      toast("Could not switch device");
    }
    st.cnBusy = null;
    renderCn();
    setTimeout(renderML, 1200);
  }

  // ---------- devices window logic ----------
  let cnLastKey = "";
  let cnVolEl = null;
  function cnKey() {
    const s2 = P.ConnectAPI?.state || {};
    return JSON.stringify([s2.activeDevice?.id, s2.connectingDevice?.id, st.cnBusy, S.Player.isPlaying(), !!S.Player.data?.item, (s2.devices || []).map((d) => [d.id, d.name, d.isActive, d.isDisabled, d.incarnation?.preferred])]);
  }
  function toggleCn(on = !st.shown.cn) {
    if (on && !st.shown.cn) {
      // open next to the playing-on bar, like a popup
      const r = castEl.getBoundingClientRect();
      const L = st.layout || (st.layout = defaultLayout());
      const cur = L.cn || defaultLayout().cn;
      L.cn = { ...cur, x: clamp(r.left, 0, innerWidth - cur.w), y: clamp(r.bottom + 4, 0, innerHeight - cur.h) };
      saveLayout();
      refreshDevices(true);
    }
    showWin("cn", on);
    if (on) renderCn();
  }
  async function refreshDevices(quiet) {
    if (!quiet) cnStatus.textContent = "SEARCHING…";
    try { await P.ConnectAPI.updateListOfDevices?.(); } catch { try { await P.ConnectAPI.initiateLocalDiscovery?.(); } catch {} }
    setTimeout(() => { cnLastKey = ""; renderCn(); }, 1500);
  }
  function setDevVolume(f, final = false) {
    if (f == null || !Number.isFinite(f)) return;
    f = clamp(f, 0, 1);
    st.cnVolPreview = f;
    clearTimeout(st.cnPrevT); // a new value keeps the preview: no snapping back mid-drag
    const now = Date.now();
    clearTimeout(st.cnVolT);
    const send = () => { st.cnVolSent = Date.now(); S.Player.setVolume(f); };
    if (final || now - (st.cnVolSent || 0) > 120) send();
    else st.cnVolT = setTimeout(send, 120);
    updateCnVol();
  }
  // show the value just set until the device has had time to confirm it
  function holdVolPreview() {
    clearTimeout(st.cnPrevT);
    st.cnPrevT = setTimeout(() => (st.cnVolPreview = null), 1500);
  }
  // n steps of 5 %, counted from the last value set (not the device's lagging one); throttled to the device
  function volStep(n) {
    if (volLocked()) return;
    setDevVolume((st.cnVolPreview ?? S.Player.getVolume()) + n * 0.05);
    holdVolPreview();
  }
  // a wheel notch is one step however fast the notches come; a trackpad's many small events add up the same way
  function volWheel(e) {
    if (!e.deltaY) return;
    // lines or pages (a classic mouse wheel on some systems): every event is a notch, whatever its size
    if (e.deltaMode !== 0) {
      st.wheelAcc = 0;
      return volStep(-Math.sign(e.deltaY));
    }
    const now = Date.now();
    const fresh = now - (st.wheelAt || 0) > 250; // the start of a gesture (or a single wheel notch)
    if (fresh) st.wheelAcc = 0;
    st.wheelAt = now;
    const d = e.deltaY;
    // pixels (trackpads, and mouse wheels in pixels): every 100 px is a step and the rest carries over, so a
    // movement gives the same steps however it is split into events. A change of direction starts again.
    if (Math.sign(st.wheelAcc || 0) === -Math.sign(d)) st.wheelAcc = 0;
    st.wheelAcc = (st.wheelAcc || 0) + d;
    let steps = Math.trunc(st.wheelAcc / 100);
    if (!steps && fresh && Math.abs(d) >= 40) {
      // a single wheel notch smaller than a step still moves the volume one step
      st.wheelAcc = 0;
      return volStep(-Math.sign(d));
    }
    if (!steps) return;
    st.wheelAcc -= steps * 100;
    volStep(-steps);
  }
  // like the Devices slider: no volume changes while a device reports none, or playback is moving
  function volLocked() {
    const s2 = P.ConnectAPI?.state, act = s2?.activeDevice;
    return !!((act && act.volume == null) || st.cnBusy || s2?.connectingDevice);
  }
  function updateCnVol() {
    if (!cnVolEl) return;
    const v = st.cnVolPreview ?? S.Player.getVolume();
    const trk = cnVolEl.querySelector(".trk");
    const w = trk.clientWidth - 16;
    trk.querySelector(".thumb").style.left = v * w + "px";
    trk.querySelector(".fill").style.width = v * w + 8 + "px";
    cnVolEl.querySelector(".pct").textContent = Math.round(v * 100) + "%";
  }
  function deviceMenu(e, d) {
    const inc = d.incarnation || {};
    const items = [{ label: d.isActive ? "Playing on this device" : "Play on this device", disabled: d.isActive, fn: () => pickDevice(d) }];
    if ((inc.available || []).length > 1) {
      items.push("-");
      for (const k of inc.available) {
        items.push({ label: "Connect with " + (k === "cast" ? "Google Cast" : k === "connect" ? "Spotify Connect" : k), checked: inc.preferred === k, fn: async () => {
          try { await P.ConnectAPI.deviceManagement.setPreferredIncarnation(d.id, k); toast(d.name + ": " + (k === "cast" ? "Google Cast" : "Spotify Connect")); } catch { toast("Could not change how to connect"); }
          refreshDevices(true);
        } });
      }
    }
    if (d.supportsLogout && !d.isLocal) {
      items.push("-", { label: "Log out of Spotify on this device", fn: async () => {
        try { await P.ConnectAPI.logout(d.id); toast("Logged out on " + d.name); } catch { toast("Could not log out on " + d.name); }
        refreshDevices(true);
      } });
    }
    menu(e, items);
  }
  function pickDevice(d) {
    if (d.isActive || d.isDisabled || st.cnBusy || P.ConnectAPI?.state?.connectingDevice) return;
    st.cnBusy = d.id;
    renderCn();
    transfer(d);
  }
  function renderCn() {
    if (!st.shown.cn || st.dragging?.kind === "slider") return; // never rebuild under a dragging thumb
    cnLastKey = cnKey();
    const s2 = P.ConnectAPI?.state || {};
    const devs = s2.devices || [];
    const act = s2.activeDevice || devs.find((d) => d.isActive) || devs.find((d) => d.isLocal);
    const it = S.Player.data?.item;
    const playing = S.Player.isPlaying?.() ?? !S.Player.data?.isPaused;
    const others = devs.filter((d) => d !== act && d.id !== act?.id);
    const sub = act ? [act.isLocal ? "This computer" : devTypeName(act), act.brandDisplayName && !act.isLocal ? act.brandDisplayName.replace(/^./, (c) => c.toUpperCase()) : "", it ? (playing ? "Playing" : "Paused") : "Idle"].filter(Boolean).join(" · ") : "";
    const volNA = !act || act.volume == null || !!st.cnBusy || !!s2.connectingDevice;
    cnVolEl = h(
      "div",
      { class: "sa-cn-vol" + (volNA ? " na" : "") },
      "VOL",
      h("div", { class: "trk", "data-tip": "Volume on " + (act?.name || "this device") }, h("div", { class: "fill" }), h("div", { class: "thumb" })),
      h("div", { class: "pct" }, "")
    );
    const trk = cnVolEl.querySelector(".trk");
    const fromX = (ev) => { const r = trk.getBoundingClientRect(); return r.width > 16 ? (ev.clientX - r.left - 8) / (r.width - 16) : null; };
    trk.addEventListener("mousedown", (e) => {
      if (e.button !== 0 || volNA) return;
      e.stopPropagation();
      setDevVolume(fromX(e));
      st.dragging = { kind: "slider", move: (ev) => setDevVolume(fromX(ev)), end: (ev) => { setDevVolume(fromX(ev), true); holdVolPreview(); } };
    });
    trk.addEventListener("wheel", (e) => {
      e.preventDefault();
      if (volNA || !e.deltaY) return;
      volWheel(e);
    });
    const row = (d) => {
      const busy = st.cnBusy === d.id || s2.connectingDevice?.id === d.id;
      const r = h(
        "div",
        { class: "sa-cn-dev" + (busy ? " busy" : "") + (d.isDisabled ? " dis" : ""), "data-tip": "Click to play here, right-click for more", onclick: () => pickDevice(d), oncontextmenu: (e) => deviceMenu(e, d) },
        icoEl(d),
        h("div", { class: "info" }, h("div", { class: "nm" }, d.name), h("div", { class: "sub" }, (d.isLocal ? "This computer" : devTypeName(d)) + (d.incarnation?.preferred === "cast" ? " · Google Cast" : ""))),
        h("div", { class: "st" }, busy ? "CONNECTING…" : "")
      );
      return r;
    };
    cnBody.replaceChildren(
      h("div", { class: "hd" }, "Current device"),
      act
        ? h(
            "div",
            { class: "sa-cn-cur", oncontextmenu: (e) => deviceMenu(e, act) },
            icoEl(act),
            h("div", { class: "info" }, h("div", { class: "nm" }, act.isLocal ? "This computer" : act.name), h("div", { class: "sub" }, act.isLocal ? act.name + " · " + sub : sub), cnVolEl)
          )
        : h("div", { class: "sa-cn-help" }, "No device found."),
      h("div", { class: "hd" }, others.length ? "Select another device" : "No other devices"),
      ...others.map(row),
      h(
        "div",
        { class: "sa-cn-help" },
        h("b", {}, "Don't see your device? "),
        "Check that it's on and on the same Wi-Fi, open Spotify on it, then press REFRESH. Phones and computers show up when Spotify is open on them and you're logged in to the same account."
      )
    );
    cnStatus.textContent = `${devs.length} DEVICE${devs.length === 1 ? "" : "S"}`;
    requestAnimationFrame(updateCnVol);
  }
  P.ConnectAPI?.getEvents?.()?.addListener?.("update", () => { if (st.shown.cn && cnKey() !== cnLastKey) renderCn(); });
  function mlOpenContainer(r) {
    if (!st.shown.ml) showWin("ml", true);
    st.ml.crumbStack = st.ml.crumbStack || [];
    st.ml.crumbStack.push({ view: st.ml.view, container: st.ml.container });
    st.ml.container = { uri: r.uri, name: r.name };
    loadML();
  }
  function mlGoBack() {
    const prev = st.ml.crumbStack?.pop();
    st.ml.container = prev?.container || null;
    if (prev) st.ml.view = prev.view;
    loadML();
  }
  async function mlPlay(i) {
    const r = st.ml.rows[i];
    if (!r || r.hdr) return;
    if (r.container) return S.Player.playUri(r.uri);
    if (r.episode && !r.playable) return toast("This episode isn't available");
    const ctx = st.ml.container?.uri || (st.ml.view === "liked" ? "spotify:user:" + P.username + ":collection" : null);
    try {
      if (ctx) await S.Player.playUri(ctx, {}, { skipTo: { uri: r.uri, uid: r.uid, index: i } });
      else await S.Player.playUri(r.uri);
    } catch {
      await S.Player.playUri(r.uri);
    }
  }
  function mlPlaySelected() {
    const i = [...st.ml.sel][0];
    if (i != null) mlPlay(i);
  }
  async function mlEnqueueSelected() {
    const rows = [...st.ml.sel].map((i) => st.ml.rows[i]).filter((r) => r && !r.container && !r.hdr && r.playable !== false);
    if (!rows.length) return toast("Select tracks first");
    await S.addToQueue(rows.map((r) => ({ uri: r.uri })));
    toast(`Added ${rows.length} to queue`);
    setTimeout(() => loadPlaylist(), 400);
  }
  function mlShowInSpotify() {
    const i = [...st.ml.sel][0];
    const r = st.ml.rows[i] || st.ml.container;
    if (r) showInSpotify(r.uri);
    else setMode("spotify");
  }
  mlList.addEventListener("mousedown", (e) => {
    const row = e.target.closest(".sa-row[data-i]");
    if (!row) return;
    const i = +row.dataset.i;
    if (e.shiftKey && st.ml.anchor >= 0) {
      st.ml.sel.clear();
      for (let k = Math.min(st.ml.anchor, i); k <= Math.max(st.ml.anchor, i); k++) if (!st.ml.rows[k]?.hdr) st.ml.sel.add(k);
    } else if (e.metaKey || e.ctrlKey) {
      st.ml.sel.has(i) ? st.ml.sel.delete(i) : st.ml.sel.add(i);
      st.ml.anchor = i;
    } else if (!(e.button === 2 && st.ml.sel.has(i))) {
      st.ml.sel = new Set([i]);
      st.ml.anchor = i;
    }
    mlList.querySelectorAll(".sa-row[data-i]").forEach((r) => r.classList.toggle("sel", st.ml.sel.has(+r.dataset.i)));
  });
  mlList.addEventListener("dblclick", (e) => {
    const row = e.target.closest(".sa-row[data-i]");
    if (!row) return;
    const r = st.ml.rows[+row.dataset.i];
    if (r?.container) mlOpenContainer(r);
    else mlPlay(+row.dataset.i);
  });
  mlList.addEventListener("contextmenu", (e) => {
    const row = e.target.closest(".sa-row[data-i]");
    if (!row) return;
    const i = +row.dataset.i;
    const r = st.ml.rows[i];
    if (r?.container)
      menu(e, [
        { label: "Play", fn: () => S.Player.playUri(r.uri) },
        { label: "Open", fn: () => mlOpenContainer(r) },
        { label: "Show in normal Spotify", fn: () => showInSpotify(r.uri) },
      ]);
    else if (r?.episode) episodeMenu(e, [...st.ml.sel].map((k) => st.ml.rows[k]).filter(Boolean), i);
    else trackMenu(e, [...st.ml.sel].map((k) => st.ml.rows[k]), { play: () => mlPlay(i) });
  });
  function episodeMenu(e, rows, i) {
    const ok = rows.filter((x) => x.playable);
    const allPlayed = rows.every((x) => x.played);
    menu(e, [
      { label: "Play", disabled: !st.ml.rows[i]?.playable, fn: () => mlPlay(i) },
      { label: "Add to queue", disabled: !ok.length, fn: async () => { await S.addToQueue(ok.map((x) => ({ uri: x.uri }))); toast(ok.length > 1 ? `Added ${ok.length} to queue` : "Added to queue"); setTimeout(() => loadPlaylist(), 400); } },
      { label: allPlayed ? "Mark as unplayed" : "Mark as played", fn: () => markPlayed(rows, !allPlayed) },
      "-",
      { label: "Show in normal Spotify", fn: () => showInSpotify(st.ml.rows[i].uri) },
    ]);
  }
  async function markPlayed(rows, played) {
    let failed = 0;
    for (const x of rows) {
      try {
        await (played ? P.LibraryAPI.markAsPlayed(x.uri) : P.LibraryAPI.markAsUnPlayed(x.uri));
        x.played = played;
        if (x.playable) x.c4 = played ? "played" : "";
      } catch {
        failed++;
      }
    }
    if (failed) toast(`Couldn't change ${failed} of ${rows.length}`);
    renderML();
  }

  function updateArt() {
    const it = S.Player.data?.item;
    const u = it?.metadata?.image_large_url || it?.metadata?.image_url || it?.images?.[0]?.url;
    mlArt.style.backgroundImage = u ? `url("${img(u)}")` : "none";
    syncMlArt();
  }
  function updateLyricsHighlight() {
    if (st.ml.special !== "lyrics" || !st.lyrics?.lines?.length || st.lyrics.sync !== "LINE_SYNCED") return;
    const p = S.Player.getProgress();
    let cur = -1;
    st.lyrics.lines.forEach((l, i) => { if (+l.startTimeMs <= p) cur = i; });
    const els = mlList.querySelectorAll(".sa-lyr [data-li]");
    els.forEach((el) => {
      const on = +el.dataset.li === cur;
      if (on && !el.classList.contains("now")) el.scrollIntoView({ block: "center", behavior: "smooth" });
      el.classList.toggle("now", on);
    });
  }

  // ------------------------------------------------------------------ now playing window
  // the tab Now Playing actually shows: DESCRIPTION only for episodes (the choice is kept for the next one)
  const isEpisode = () => typeOf(S.Player.data?.item?.uri || "") === "episode";
  function npShownTab() {
    if (st.npTab === "desc") return isEpisode() ? "desc" : "cover";
    return st.npTab === "lyrics" && lyricsAvailable() ? "lyrics" : "cover";
  }
  // episode description: Spotify's HTML, rebuilt as plain paragraphs and links (nothing else is kept)
  async function loadEpisodeDesc() {
    const uri = S.Player.data?.item?.uri;
    if (!uri || typeOf(uri) !== "episode") return;
    if (st.epDesc?.uri === uri && !st.epDesc.failed) return;
    const mine = { uri, loading: true };
    st.epDesc = mine;
    let res;
    try {
      const e = await P.ShowAPI.getEpisodeOrChapter(uri);
      res = { uri, html: e?.htmlDescription || "", text: e?.description || "", date: e?.releaseDate?.isoString, show: e?.podcast?.name || "" };
    } catch {
      res = { uri, failed: true };
    }
    if (st.epDesc === mine) st.epDesc = res;
  }
  function descNodes(html, text) {
    const out = [];
    if (!html) return text ? [h("p", {}, text)] : [];
    const doc = new DOMParser().parseFromString(html, "text/html");
    let p = h("p");
    const flush = () => { if (p.textContent.trim()) out.push(p); p = h("p"); };
    const walk = (n) => {
      for (const c of n.childNodes) {
        if (c.nodeType === 3) p.append(c.textContent);
        else if (c.nodeName === "BR") p.append(h("br"));
        else if (c.nodeName === "A" && /^https?:/i.test(c.getAttribute("href") || "")) {
          const href = c.getAttribute("href");
          // a real link (keyboard, screen readers) that opens in the browser
          p.append(h("a", { class: "sa-link", href, rel: "noopener noreferrer", "data-tip": href, onclick: (e) => { e.preventDefault(); window.open(href, "_blank"); } }, c.textContent));
        } else if (/^(P|DIV|UL|OL|LI|H\d)$/.test(c.nodeName)) { flush(); if (c.nodeName === "LI") p.append("• "); walk(c); flush(); }
        else walk(c);
      }
    };
    walk(doc.body);
    flush();
    return out;
  }
  let npDescUri = null;
  function renderNpDesc() {
    const it = S.Player.data?.item, D = st.epDesc;
    const key = D && D.uri === it?.uri ? D.uri + (D.loading ? "?" : D.failed ? "!" : "") : "";
    if (key === npDescUri) return;
    npDescUri = key;
    if (!D || D.uri !== it?.uri || D.loading) return npDesc.replaceChildren(h("p", { class: "m" }, "Loading description\u2026"));
    if (D.failed) return npDesc.replaceChildren(h("p", { class: "m" }, "Couldn't load the description. ", h("a", { class: "sa-link", href: "#", onclick: (e) => { e.preventDefault(); loadEpisodeDesc().then(renderNp); } }, "Try again")));
    const body = descNodes(D.html, D.text);
    npDesc.replaceChildren(
      h("div", { class: "h" }, it?.name || ""),
      h("div", { class: "s" }, [D.show, fmtDate(D.date)].filter(Boolean).join("  ·  ")),
      ...(body.length ? body : [h("p", { class: "m" }, "This episode has no description.")])
    );
    npDesc.scrollTop = 0;
  }
  // Now Playing offers LYRICS only when there is something behind it. While a new song's lyrics are still
  // being looked up, keep the previous answer so the button doesn't flash on and off.
  let npHasLyrics = false;
  function lyricsAvailable() {
    const it = S.Player.data?.item, L = st.lyrics;
    if (!it?.uri || typeOf(it.uri) !== "track") return (npHasLyrics = false);
    if (!L || L.uri !== it.uri) {
      if (!L?.loading) loadLyrics().then(renderNp); // e.g. player data arrived after start-up
      return npHasLyrics;
    }
    if (L.loading) return npHasLyrics;
    return (npHasLyrics = !!(L.lines?.length || L.failed));
  }
  // LYRICS is shown: the user's choice, unless the song has no lyrics (the choice is kept for the next song)
  const npShowsLyrics = () => npShownTab() === "lyrics";
  function setNpTab(t) {
    st.npTab = t;
    store.set("npTab", t);
    syncMlArt();
    if (t === "lyrics") loadLyrics().then(renderNp);
    if (t === "desc") loadEpisodeDesc().then(renderNp);
    renderNp();
  }
  let npLyrUri = null;
  // Canvas (Spotify's short looping clip) when the song has one; otherwise the artist's header photo,
  // otherwise the cover. Loaded per song; the header photo is cached per artist.
  const artistHeaders = new Map();
  // Spotify's Settings > Display > Canvas (product state "canvas-disabled")
  const canvasOff = () => ["1", "true"].includes(String(P.ProductStateAPI?.getCachedValues?.()?.["canvas-disabled"]));
  async function loadHero() {
    const it = S.Player.data?.item;
    const uri = it?.uri;
    if (!uri || typeOf(uri) !== "track" || st.hero?.uri === uri) return;
    const mine = { uri, canvas: null, still: null, header: null };
    st.hero = mine;
    const G = S.GraphQL;
    try {
      const c = await G.Request(G.Definitions.canvas, { trackUri: uri });
      const cv = c?.data?.trackUnion?.canvas;
      if (cv?.fileId && /VIDEO/i.test(cv.type || "")) mine.canvas = cv.fileId;
      else if (cv?.url && /IMAGE|GIF/i.test(cv.type || "")) mine.still = cv.url; // a still (or GIF) Canvas
    } catch {}
    // the artist's photo is fetched either way: it shows when the Canvas is off or a music video plays
    const art = it.artists?.[0]?.uri;
    if (art) {
      if (!artistHeaders.has(art)) {
        try {
          const a = await G.Request(G.Definitions.queryArtistOverview, { uri: art, locale: "", includePrerelease: false });
          const src = a?.data?.artistUnion?.headerImage?.data?.sources || [];
          artistHeaders.set(art, src.sort((x, y) => (y.maxWidth || 0) - (x.maxWidth || 0)).find((x) => (x.maxWidth || 0) <= 1920)?.url || src[0]?.url || "");
        } catch {
          // not cached: tried again next time
        }
      }
      mine.header = artistHeaders.get(art) || null;
    }
    if (st.hero === mine) renderNp();
  }
  // the Canvas plays only while it can be seen, and stops while a music video plays
  function syncCanvas() {
    const it = S.Player.data?.item;
    const hero = st.hero?.uri === it?.uri ? st.hero : null;
    // the picture behind: a still Canvas (unless Canvas is off or a video plays), else the artist's photo,
    // else the cover
    const still = hero?.still && !canvasOff() && !videoState().on ? hero.still : null;
    const pic = still || hero?.header || "";
    const bg = pic || npCover.dataset.cover || "";
    const css = bg ? `url("${bg}")` : "none";
    if (npCover.style.backgroundImage !== css) npCover.style.backgroundImage = css;
    npCover.classList.toggle("hero", !!pic);
    const want = !!hero?.canvas && !canvasOff() && npShownTab() === "cover" && st.mode === "classic" && st.shown.np && !st.shade.np && !document.hidden && !videoState().on;
    if (want) {
      if (npCanvas.dataset.src !== hero.canvas) {
        npCanvas.dataset.src = hero.canvas;
        delete npCanvas.dataset.ready; // until this clip has its first frame
        npCanvas.pause();
        npCanvas.style.display = "none"; // the photo shows until the new clip is ready
        loadCanvasClip(hero.canvas).catch(() => {
          if (npCanvas.dataset.src !== hero.canvas) return;
          delete npCanvas.dataset.src; // coming back to this song tries again
          if (st.hero?.canvas === hero.canvas) st.hero.canvas = null; // unplayable: the photo instead
          renderNp();
        });
      }
      if (npCanvas.dataset.ready === hero.canvas) {
        npCanvas.style.display = "block";
        // like Spotify: the loop holds still while the music is paused
        if (!S.Player.isPlaying()) npCanvas.pause();
        else if (npCanvas.paused) npCanvas.play().catch((e) => e?.name !== "AbortError" && canvasFailed()); // AbortError: paused again meanwhile
      }
    } else if (!npCanvas.paused || npCanvas.style.display !== "none") {
      npCanvas.pause();
      npCanvas.style.display = "none";
    }
  }
  // Spotify's Canvas .mp4 is H.264, which this Spotify build can't decode (Spotify's own view uses its video
  // pipeline). So the clip's VP9 version is fetched from Spotify's video manifest and fed to the <video>
  // through Media Source: an init segment and two or three 4-second segments.
  async function loadCanvasClip(fileId) {
    const m = await S.CosmosAsync.get(`https://spclient.wg.spotify.com/manifests/v9/json/sources/${fileId}/options/supports_drm`);
    const c = m?.contents?.[0];
    const webm = (c?.profiles || []).filter((x) => x.file_type === "webm" && /vp9/i.test(x.video_codec || "")).sort((a, b) => a.video_width - b.video_width);
    const pr = webm.find((x) => x.video_width >= 480) || webm[webm.length - 1];
    if (!pr || !m.base_urls?.length || !window.MediaSource) throw new Error("no playable clip");
    const url = (t, ts) => m.base_urls[0] + t.replace("{{profile_id}}", pr.id).replace("{{file_type}}", pr.file_type).replace("{{segment_timestamp}}", ts);
    const parts = [url(m.initialization_template, 0)];
    for (let ts = 0; ts * 1000 < (c.end_time_millis || 0); ts += c.segment_length || 4) parts.push(url(m.segment_template, ts));
    const bufs = await Promise.all(parts.map(async (u) => { const res = await fetch(u); if (!res.ok) throw new Error(res.status); return res.arrayBuffer(); }));
    if (npCanvas.dataset.src !== fileId) return; // the song changed meanwhile
    const ms = new MediaSource();
    const old = npCanvas.src;
    npCanvas.src = URL.createObjectURL(ms);
    if (old.startsWith("blob:")) URL.revokeObjectURL(old);
    await new Promise((res) => ms.addEventListener("sourceopen", res, { once: true }));
    const sb = ms.addSourceBuffer('video/webm; codecs="vp9"');
    for (const b of bufs) {
      sb.appendBuffer(b);
      await new Promise((res, rej) => { sb.addEventListener("updateend", res, { once: true }); sb.addEventListener("error", rej, { once: true }); });
    }
    ms.endOfStream();
    // ready once the first frame is decoded (not just buffered); a decoding error fails this load
    await new Promise((res, rej) => {
      if (npCanvas.readyState >= 2) return res();
      const done = (f) => () => { npCanvas.removeEventListener("loadeddata", ok); npCanvas.removeEventListener("error", bad); clearTimeout(t); f(); };
      const ok = done(res), bad = done(() => rej(new Error("decode")));
      const t = setTimeout(bad, 8000);
      npCanvas.addEventListener("loadeddata", ok);
      npCanvas.addEventListener("error", bad);
    });
    if (npCanvas.dataset.src !== fileId) return;
    npCanvas.dataset.ready = fileId;
    syncCanvas();
  }
  // a clip that fails while playing (decoding error): the photo instead
  function canvasFailed() {
    const id = npCanvas.dataset.src;
    if (!id) return;
    npCanvas.pause();
    npCanvas.style.display = "none";
    delete npCanvas.dataset.ready;
    delete npCanvas.dataset.src; // coming back to this song tries again
    if (st.hero?.canvas === id) st.hero.canvas = null;
    renderNp();
  }
  function renderNp() {
    const it = S.Player.data?.item;
    const hasLyr = lyricsAvailable();
    const tab = npShownTab();
    const lyr = tab === "lyrics";
    npLyrTab.style.display = hasLyr ? "" : "none";
    npSynced.style.display = hasLyr ? "" : "none";
    syncMlArt();
    npCoverTab.querySelector(".sa-led").classList.toggle("on", tab === "cover");
    npLyrTab.querySelector(".sa-led").classList.toggle("on", lyr);
    npDescTab.querySelector(".sa-led").classList.toggle("on", tab === "desc");
    npDescTab.classList.toggle("off", !isEpisode());
    npDescTab.dataset.tip = isEpisode() ? "The playing episode's description" : "Only for podcast episodes";
    npCover.style.display = tab === "cover" ? "" : "none";
    npMeta.style.display = tab === "desc" ? "none" : "";
    npLyr.style.display = lyr ? "" : "none";
    npDesc.style.display = tab === "desc" ? "" : "none";
    if (tab === "desc") renderNpDesc();
    const u = it?.metadata?.image_xlarge_url || it?.metadata?.image_large_url || it?.metadata?.image_url || it?.images?.[0]?.url;
    npCover.dataset.cover = u ? img(u) : "";
    syncCanvas();
    npMeta.replaceChildren(h("div", {}, it?.name || "Nothing playing"), h("div", {}, artistsOf(it)));
    const L = st.lyrics;
    const synced = L && L.uri === it?.uri && L.sync === "LINE_SYNCED";
    npSynced.classList.toggle("on", !!synced);
    if (lyr && L && L.uri === it?.uri && npLyrUri !== L.uri + (L.loading ? "?" : L.failed ? "!" : "")) {
      npLyrUri = L.uri + (L.loading ? "?" : L.failed ? "!" : "");
      if (L.loading) npLyr.replaceChildren(h("div", {}, "Loading lyrics\u2026"));
      else if (L.failed) npLyr.replaceChildren(h("div", {}, "Couldn't load lyrics (offline?). ", h("a", { class: "sa-link", href: "#", onclick: (e) => { e.preventDefault(); loadLyrics().then(renderNp); } }, "Try again")));
      else if (!L.lines?.length) npLyr.replaceChildren(h("div", {}, "No lyrics for this track"));
      else npLyr.replaceChildren(...L.lines.map((l, i) => h("div", { "data-li": i, onclick: () => synced && S.Player.seek(+l.startTimeMs) }, l.words || "\u266A")));
    }
    npFoot.textContent = it ? `${fmt(S.Player.getProgress())} / ${fmt(S.Player.getDuration())}  ${(S.Player.data.context?.metadata?.context_description || "").toUpperCase()}` : "";
  }
  function updateNpLyrics() {
    if (st.npTab !== "lyrics" || !st.lyrics?.lines?.length || st.lyrics.sync !== "LINE_SYNCED") return;
    const p = S.Player.getProgress();
    let cur = -1;
    st.lyrics.lines.forEach((l, i) => { if (+l.startTimeMs <= p) cur = i; });
    npLyr.querySelectorAll("[data-li]").forEach((el) => {
      const on = +el.dataset.li === cur;
      if (on && !el.classList.contains("now")) npLyr.scrollTop = el.offsetTop - npLyr.clientHeight / 2 + el.offsetHeight / 2;
      el.classList.toggle("now", on);
    });
  }

  // ------------------------------------------------------------------ visualizer window
  const hasWebGL2 = (() => { try { return !!document.createElement("canvas").getContext("webgl2"); } catch { return false; } })();
  // Music videos and video podcasts work like Spotify's "Switch to video" / "Switch to audio": the player
  // lists the switch it offers in its state's signals, and sendSignal() makes it.
  function videoState() {
    const ps = P.PlayerAPI?.getState?.();
    const sig = ps?.signals || [];
    const blocked = (ps?.restrictions?.disallowSignals?.["switch-to-video"]?.reasons?.length || 0) > 0; // { reasons: [...] }
    return { can: sig.includes("switch-to-video") && !blocked, on: sig.includes("switch-to-audio") };
  }
  async function sendSwitch(toVideo) {
    st.vzPending = { video: toVideo, until: Date.now() + 10000 };
    try {
      await P.PlayerAPI.sendSignal(toVideo ? "switch-to-video" : "switch-to-audio");
    } catch {
      st.vzPending = null;
      st.vzWant = null; // follow Spotify's actual state; a new click tries again
      toast(toVideo ? "Couldn't switch to video" : "Couldn't switch to audio");
    }
  }
  function setVzMode(m, fromSpotify) {
    if (m === "milkdrop" && (!hasWebGL2 || md.failed)) {
      toast(!hasWebGL2 ? "MILKDROP needs WebGL 2, which this computer's graphics don't offer" : md.failed);
      if (st.vzMode !== "milkdrop") return;
      m = "bars";
    }
    if (m === "video") {
      const vs = videoState();
      if (!fromSpotify) {
        if (!vs.can && !vs.on) return toast("No video for this track");
        st.vzWant = true;
        if (!vs.on && !st.vzPending) sendSwitch(true);
      }
    } else {
      st.vzAudio = m;
      store.set("vzMode", m);
      if (!fromSpotify && st.vzMode === "video") {
        st.vzWant = false;
        if (videoState().on && !st.vzPending) sendSwitch(false);
      }
    }
    if (m !== "milkdrop") {
      if (m !== "video") md.prevMode = m; // drawn while MILKDROP loads
      if (mdFull()) mdToggleFull(); // full screen belongs to MILKDROP: leaving it leaves full screen too
    }
    st.vzMode = m;
    st.vzBgKey = null;
    vzBtns.forEach((b) => b.querySelector(".sa-led").classList.toggle("on", b.dataset.mode === m));
    const on = m === "milkdrop";
    mdShow();
    if (on) mdLoad();
    else mdOverlay(null);
    syncVideo();
  }
  // MILKDROP's canvas replaces the previous mode only once it draws; until then that mode keeps drawing
  function mdShow() {
    const on = st.vzMode === "milkdrop";
    W.vz.classList.toggle("sa-md-on", on && !!md.viz);
    W.vz.classList.toggle("sa-md-loading", on && !md.viz);
  }
  queueMicrotask(() => {
    const b = vzBtns.find((x) => x.dataset.mode === "milkdrop");
    if (!hasWebGL2) { b.classList.add("off"); b.dataset.tip = "Needs WebGL 2"; }
  });

  // ------------------------------------------------------------------ MilkDrop
  // butterchurn (a WebGL MilkDrop) and its presets live in spotyamp-milkdrop.js, run only once MILKDROP is
  // first opened. Sound: the helper's stereo samples when live audio runs (version 2 frames), otherwise a
  // waveform made up from Spotify's audio analysis, so it still moves for songs playing on another device.
  const md = {
    viz: null, presets: null, names: [], idx: -1, back: [], failed: null, loading: null, errors: 0,
    nextAt: 0, changedAt: 0, energyAvg: 0, focus: false, size: "", scale: 1, slow: 0, prevMode: "bars",
    cfg: Object.assign({ locked: false, random: true, showName: true, showTitle: false, showTime: false, preset: null }, store.get("milkdrop", {})),
  };
  const mdSave = () => store.set("milkdrop", md.cfg);
  const BLEND = 2.7; // seconds, a soft change
  // MILKDROP gave up: say why, and go back to the previous mode
  function mdGiveUp(why) {
    md.failed = why;
    md.viz = null;
    mdOsd.replaceChildren();
    toast(why);
    if (st.vzMode === "milkdrop") setVzMode(md.prevMode || "bars");
    else mdShow();
  }
  function mdLoad() {
    if (md.viz || md.failed || md.loading || md.lost) return md.loading;
    mdOsd.replaceChildren(h("div", { class: "msg" }, "LOADING MILKDROP\u2026"));
    md.loading = (async () => {
      try {
        await new Promise((res) => setTimeout(res, 50)); // let the click and the message draw before the heavy part
        if (!window.SpotyAmpMilkdrop)
          await new Promise((res, rej) => {
            const sc = h("script", { src: "extensions/spotyamp-milkdrop.js" });
            sc.onload = res;
            sc.onerror = () => rej(new Error("spotyamp-milkdrop.js is missing. Run: spotyamp install"));
            document.head.append(sc);
          });
        const lib = window.SpotyAmpMilkdrop();
        // butterchurn wants an AudioContext; nothing is connected to it (the sound comes in render()), so
        // it is suspended at once. Sizes are given in device pixels, hence pixelRatio 1.
        const ac = new AudioContext();
        ac.suspend().catch(() => {});
        md.viz = lib.butterchurn.createVisualizer(ac, mdCanvas, { width: 320, height: 240, pixelRatio: 1, textureRatio: 1 });
        mdWatchShaders(); // after butterchurn made its context (with its own settings); presets compile later
        mdOsd.querySelector(".msg")?.remove();
        md.presets = lib.presets.getPresets();
        md.names = Object.keys(md.presets).sort((a, b) => a.localeCompare(b));
        const i = md.names.indexOf(md.cfg.preset);
        mdGo(i >= 0 ? i : mdPick(), 0, false);
        mdShow();
      } catch (e) {
        if (md.lost) md.viz = null; // the context went away while loading: tried again once it is back
        else mdGiveUp(String(e?.message || e));
      } finally {
        md.loading = null;
      }
    })();
    return md.loading;
  }
  const mdPick = () => {
    const n = md.names.length;
    if (!md.cfg.random) return (md.idx + 1) % n;
    let i;
    do i = Math.floor(Math.random() * n); while (n > 1 && i === md.idx);
    return i;
  };
  function mdGo(i, blend, remember = true) {
    const name = md.names[i];
    if (!name) return;
    md.shaderFail = false;
    try {
      md.viz.loadPreset(md.presets[name], blend);
    } catch {
      return mdBad(i);
    }
    if (md.shaderFail && !md.lost) return mdBad(i); // a shader that didn't compile draws black
    if (remember && md.idx >= 0) md.back = [...md.back.slice(-49), md.idx];
    md.idx = i;
    md.cfg.preset = name;
    mdSave();
    md.changedAt = performance.now();
    md.nextAt = md.changedAt + 15000 + Math.random() * 5000; // every 15-20 s
    if (md.cfg.showName) mdFlash(name);
  }
  // a preset that doesn't compile or draw is skipped; after five in a row MILKDROP gives up
  // butterchurn doesn't check whether its shaders compiled; this notes any program that fails to link
  function mdWatchShaders() {
    const gl = mdCanvas.getContext("webgl2");
    if (!gl || gl.__saWatched) return;
    gl.__saWatched = true;
    const link = gl.linkProgram.bind(gl);
    gl.linkProgram = (prog) => {
      link(prog);
      if (!gl.isContextLost() && !gl.getProgramParameter(prog, gl.LINK_STATUS)) md.shaderFail = true;
    };
  }
  function mdBad(i) {
    if (++md.errors >= 5) return mdGiveUp("MILKDROP stopped: presets failed to draw on this computer.");
    toast("Skipped a preset that failed: " + md.names[i]);
    const n = md.names.length;
    let j = (i + 1) % n;
    if (md.cfg.random) do j = Math.floor(Math.random() * n); while (n > 1 && j === i);
    mdGo(j, 0);
  }
  function mdFlash(text, cls = "name") {
    let el = mdOsd.querySelector("." + cls);
    if (!el) mdOsd.append((el = h("div", { class: cls })));
    el.textContent = text;
    el.classList.remove("fade");
    void el.offsetWidth;
    el.classList.add("fade");
  }
  // the song title animation: the title grows out of the middle and fades
  function mdTitle() {
    const it = S.Player.data?.item;
    if (!it || st.vzMode !== "milkdrop") return;
    mdOsd.querySelector(".title-anim")?.remove();
    mdOsd.append(h("div", { class: "title-anim" }, [artistsOf(it), it.name].filter(Boolean).join(" - ")));
  }
  // sound for this frame: 1024 samples per channel as bytes centred on 128, like WebAudio's analyser
  const mdL = new Uint8Array(1024), mdR = new Uint8Array(1024), mdM = new Uint8Array(1024);
  let mdPhase = 0;
  function mdAudio(t) {
    const toByte = (x) => Math.max(0, Math.min(255, 128 + Math.round(x * 128)));
    if (liveOK() && live.left?.length) {
      const L = live.left, R = live.right, n = L.length;
      for (let i = 0; i < 1024; i++) {
        const k = Math.floor((i * n) / 1024);
        mdL[i] = toByte(L[k]);
        mdR[i] = toByte(R[k]);
        mdM[i] = toByte(0.5 * (L[k] + R[k]));
      }
      return mdEnergy();
    }
    if (!S.Player.isPlaying()) {
      mdL.fill(128); mdR.fill(128); mdM.fill(128);
      return 0;
    }
    // made up from the analysis: one sine per band, louder bands stronger, phases drifting with time
    const b = bandValues(t, 12);
    mdPhase += 0.37;
    let sum = 0;
    for (let k = 0; k < 12; k++) sum += b[k];
    // fixed headroom (the bands are 0…1 each), so louder passages make a louder waveform and beats can cut
    const g = sum > 0 ? 0.15 : 0;
    for (let i = 0; i < 1024; i++) {
      let l = 0, r = 0;
      for (let k = 0; k < 12; k++) {
        const w = (2 * Math.PI * (k + 1) * (k + 1) * i) / 1024;
        l += b[k] * Math.sin(w + mdPhase * (k + 1));
        r += b[k] * Math.sin(w + mdPhase * (k + 1) + k * 0.4);
      }
      mdL[i] = toByte(l * g);
      mdR[i] = toByte(r * g);
      mdM[i] = toByte(0.5 * (l + r) * g);
    }
    return mdEnergy();
  }
  // loudness of this frame's sound (RMS, 0…1): a beat is a jump well above the recent average
  function mdEnergy() {
    let e = 0;
    for (let i = 0; i < 1024; i++) { const x = (mdM[i] - 128) / 128; e += x * x; }
    return Math.sqrt(e / 1024);
  }
  function drawMilkdrop(W2, H2) {
    if (!md.viz || md.failed) return;
    const lbl = "MILKDROP" + (md.focus ? " (F1: KEYS)" : "") + "  \u2014  " + liveLabel();
    if (vzFoot.textContent !== lbl) vzFoot.textContent = lbl;
    const now = performance.now();
    // frames slower than ~40 fps for two seconds: draw at a lower resolution (down to half)
    // a gap over a second is a pause (hidden, shaded, another mode), not a slow frame
    const dt = now - (md.lastT || now);
    md.lastT = now;
    if (dt <= 1000) md.slow = dt > 25 ? md.slow + dt : Math.max(0, md.slow - dt);
    if (md.slow > 2000 && md.scale > 0.5) { md.scale = Math.max(0.5, md.scale - 0.25); md.slow = 0; }
    const pr = (devicePixelRatio || 1) * md.scale;
    const size = W2 + "x" + H2 + "@" + pr;
    if (md.size !== size) {
      md.size = size;
      mdCanvas.width = Math.round(W2 * pr);
      mdCanvas.height = Math.round(H2 * pr);
      md.viz.setRendererSize(mdCanvas.width, mdCanvas.height);
    }
    const energy = mdAudio(S.Player.getProgress() / 1000);
    const avg = md.energyAvg;
    md.energyAvg = avg * 0.98 + energy * 0.02;
    if (!md.cfg.locked && S.Player.isPlaying()) {
      // a beat well above the recent loudness is a hard cut (at most every 10 s); otherwise a blended
      // change every 15-20 s
      if (now - md.changedAt > 10000 && energy > 0.04 && energy > avg * 1.5) mdGo(mdPick(), 0);
      else if (now > md.nextAt) mdGo(mdPick(), BLEND);
    }
    try {
      md.viz.render({ audioLevels: { timeByteArray: mdM, timeByteArrayL: mdL, timeByteArrayR: mdR } });
      md.errors = 0;
    } catch {
      mdBad(md.idx);
    }
    if (md.cfg.showTime || md.cfg.showTitle) {
      const it = S.Player.data?.item;
      const txt = [md.cfg.showTitle && it ? [artistsOf(it), it.name].filter(Boolean).join(" - ") : "", md.cfg.showTime ? fmt(S.Player.getProgress()) + " / " + fmt(S.Player.getDuration()) : ""].filter(Boolean).join("     ");
      let el = mdOsd.querySelector(".info");
      if (!el) mdOsd.append((el = h("div", { class: "info" })));
      if (el.textContent !== txt) el.textContent = txt;
    } else mdOsd.querySelector(".info")?.remove();
  }
  // overlays: the key list (F1) and the preset list (L)
  function mdOverlay(kind) {
    mdOsd.querySelector(".panel")?.remove();
    if (!kind || md.overlay === kind) return (md.overlay = null);
    md.overlay = kind;
    if (kind === "help") {
      const rows = [
        ["Space", "next preset (blended)"], ["H", "next preset (hard cut)"], ["Backspace", "previous preset"],
        ["Scroll Lock / K", "lock the preset " + (md.cfg.locked ? "(locked)" : "")], ["R", "random or in order (" + (md.cfg.random ? "random" : "in order") + ")"],
        ["L", "preset list"], ["T", "song title animation"], ["F2 / F3 / F4", "song title / time / preset name"],
        ["Double-click", "full screen"], ["Esc", "close / leave full screen"],
      ];
      mdOsd.append(h("div", { class: "panel" }, h("div", { class: "hd" }, "MILKDROP KEYS"), ...rows.map(([k, v]) => h("div", {}, h("b", {}, k), v))));
    } else {
      const list = h("div", { class: "panel list" }, h("div", { class: "hd" }, `PRESETS (${md.names.length}): CLICK TO LOAD`));
      md.names.forEach((n, i) => list.append(h("div", { class: i === md.idx ? "cur" : "", onclick: () => { mdGo(i, BLEND); mdOverlay(null); } }, n)));
      mdOsd.append(list);
      list.querySelector(".cur")?.scrollIntoView({ block: "center" });
    }
  }
  function mdFull() {
    return document.fullscreenElement === mdCanvas.parentElement || W.vz.classList.contains("sa-md-full");
  }
  function mdToggleFull() {
    const body = mdCanvas.parentElement;
    if (mdFull()) {
      W.vz.classList.remove("sa-md-full");
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    } else if (body.requestFullscreen) body.requestFullscreen().catch(() => W.vz.classList.add("sa-md-full"));
    else W.vz.classList.add("sa-md-full");
  }
  mdCanvas.addEventListener("dblclick", mdToggleFull);
  mdCanvas.title = "Click for MILKDROP's keys (F1), double-click for full screen";
  // the graphics driver reset (sleep, GPU switch): start over next time MILKDROP is drawn
  mdCanvas.addEventListener("webglcontextlost", (e) => {
    e.preventDefault(); // allows the context to be restored
    md.lost = true;
    if (mdFull()) mdToggleFull(); // MILKDROP's keys (Esc) need a renderer: don't leave full screen stuck over the controls
    md.viz = null;
    md.size = "";
    mdShow(); // the previous mode draws meanwhile
  });
  mdCanvas.addEventListener("webglcontextrestored", () => {
    md.lost = false;
    if (st.vzMode === "milkdrop") mdLoad();
  });
  // MilkDrop's keys work after a click in the Visualizer (or in full screen), so Space, R and L keep their
  // player meanings everywhere else
  addEventListener("mousedown", (e) => (md.focus = st.vzMode === "milkdrop" && !!e.target.closest?.('[data-win="vz"] .sa-body')), true);
  function mdKey(e, k) {
    if (st.vzMode !== "milkdrop" || !md.viz || !(md.focus || mdFull())) return false;
    const toggle = (key, label) => { md.cfg[key] = !md.cfg[key]; mdSave(); mdFlash(label + (md.cfg[key] ? " ON" : " OFF"), "note"); };
    const map = {
      " ": () => mdGo(mdPick(), BLEND),
      h: () => mdGo(mdPick(), 0),
      backspace: () => { const i = md.back.pop(); if (i != null) mdGo(i, BLEND, false); },
      scrolllock: () => toggle("locked", "PRESET LOCK"),
      k: () => toggle("locked", "PRESET LOCK"),
      r: () => { md.cfg.random = !md.cfg.random; mdSave(); mdFlash(md.cfg.random ? "RANDOM ORDER" : "PRESETS IN ORDER", "note"); },
      l: () => mdOverlay("list"),
      t: () => mdTitle(),
      f1: () => mdOverlay("help"),
      f2: () => toggle("showTitle", "SONG TITLE"),
      f3: () => toggle("showTime", "SONG TIME"),
      f4: () => toggle("showName", "PRESET NAME"),
      escape: () => (md.overlay ? mdOverlay(null) : mdToggleFull()),
    };
    if (k === "escape" && !md.overlay && !mdFull()) return false; // nothing of MILKDROP's open: Esc as usual
    if (!map[k]) return false;
    e.preventDefault();
    e.stopPropagation();
    map[k]();
    return true;
  }
  // follow Spotify: video started or stopped elsewhere (its own button, another device, the next track)
  function syncVideo() {
    const vs = videoState();
    const pend = st.vzPending;
    if (pend && Date.now() < pend.until && pend.video !== vs.on) {
      // still switching
    } else {
      st.vzPending = null;
      // the user changed their mind while Spotify was switching: switch again now (only then; a request
      // Spotify didn't carry out is not repeated)
      const want = st.vzWant;
      st.vzWant = null;
      if (pend && want != null && want !== pend.video && want !== vs.on && (want ? vs.can : vs.on)) {
        st.vzWant = want;
        return sendSwitch(want);
      }
      if (pend && pend.video !== vs.on) toast(pend.video ? "Spotify didn't switch to video" : "Spotify didn't switch to audio");
      if (vs.on && st.vzMode !== "video") setVzMode("video", true);
      else if (!vs.on && st.vzMode === "video") setVzMode(st.vzAudio || "bars", true);
    }
    const vb = vzBtns.find((b) => b.dataset.mode === "video");
    const avail = vs.can || vs.on;
    if (vb.classList.contains("off") === avail) {
      vb.classList.toggle("off", !avail);
      vb.dataset.tip = avail ? "Switch to video (like Spotify's own button)" : "No music video for this track";
    }
    placeVideo(vs.on && st.vzMode === "video");
  }
  // Spotify plays video in a <video> inside .VideoPlayer__container, which it moves between its own views
  // (the now-playing bar, Now Playing view, or #video-player-parking-surface off-screen). While VIDEO is on
  // and the video plays on this computer, the container is moved into the Visualizer the same way, and put
  // back where it was when VIDEO goes off.
  let vidHome = null;
  function placeVideo(on) {
    const here = !P.ConnectAPI?.state?.activeDevice || P.ConnectAPI.state.activeDevice.isLocal;
    const show = on && here && st.mode === "classic" && st.shown.vz && !st.shade.vz;
    const c = document.querySelector(".VideoPlayer__container");
    vzVideo.style.display = show ? "block" : "none";
    if (show && c && c.parentElement !== vzVideo) {
      vidHome = c.parentElement;
      vzVideo.append(c);
    } else if (!show && c && c.parentElement === vzVideo) {
      const back = vidHome?.isConnected ? vidHome : document.getElementById("video-player-parking-surface");
      if (back) back.append(c);
      vidHome = null;
    }
  }
  const vzc = vzCanvas.getContext("2d");
  let vzBars = new Float32Array(64), vzPeaks = new Float32Array(64), vzFire = null;
  // under the video (or instead of it, when the video plays on another device or is still starting)
  function drawVideoBg(W2, H2) {
    const d = P.ConnectAPI?.state?.activeDevice;
    const remote = d && !d.isLocal;
    const vs = videoState();
    const msg = !vs.on ? "SWITCHING TO VIDEO\u2026" : remote ? "VIDEO IS PLAYING ON " + (d.name || "ANOTHER DEVICE").toUpperCase() : "";
    const foot = remote && vs.on ? "VIDEO ON " + (d.name || "ANOTHER DEVICE").toUpperCase() : "MUSIC VIDEO  \u2014  BARS, MIRROR, SCOPE OR FIRE SWITCH TO AUDIO";
    if (vzFoot.textContent !== foot) vzFoot.textContent = foot;
    const key = msg + W2 + "x" + H2;
    if (st.vzBgKey === key) return;
    st.vzBgKey = key;
    vzc.fillStyle = "#000";
    vzc.fillRect(0, 0, W2, H2);
    if (!msg) return;
    vzc.fillStyle = "#3fbf3f";
    vzc.font = "bold 12px 'Courier New', monospace";
    vzc.textAlign = "center";
    vzc.fillText(msg, W2 / 2, H2 / 2);
    vzc.textAlign = "left";
  }
  function drawVz() {
    if (!st.shown.vz || st.shade.vz) return;
    if (st.vzMode === "milkdrop" && md.viz) {
      const r0 = vzCanvas.getBoundingClientRect();
      return drawMilkdrop(Math.max(10, Math.round(r0.width)), Math.max(10, Math.round(r0.height)));
    }
    const r = vzCanvas.getBoundingClientRect();
    const W2 = Math.max(10, Math.round(r.width)), H2 = Math.max(10, Math.round(r.height));
    if (vzCanvas.width !== W2 || vzCanvas.height !== H2) { vzCanvas.width = W2; vzCanvas.height = H2; vzFire = null; }
    if (st.vzMode === "video") return drawVideoBg(W2, H2);
    const lbl = liveLabel();
    if (vzFoot.textContent !== lbl) vzFoot.textContent = lbl;
    const playing = S.Player.isPlaying();
    const t = S.Player.getProgress() / 1000;
    const n = 48;
    const v = playing ? bandValues(t, n) : new Float32Array(n);
    for (let i = 0; i < n; i++) {
      vzBars[i] = v[i] > vzBars[i] ? v[i] : Math.max(0, vzBars[i] - 0.035);
      vzPeaks[i] = vzBars[i] >= vzPeaks[i] ? vzBars[i] : Math.max(0, vzPeaks[i] - 0.006);
    }
    const m = st.vzMode === "milkdrop" ? md.prevMode : st.vzMode; // MILKDROP still loading: the previous mode
    if (m === "fire") {
      vzc.fillStyle = "rgba(0,0,0,0.18)";
      vzc.fillRect(0, 0, W2, H2);
      vzc.drawImage(vzCanvas, 0, -3);
    } else {
      vzc.fillStyle = "#000";
      vzc.fillRect(0, 0, W2, H2);
    }
    const bw = W2 / n;
    const grad = vzc.createLinearGradient(0, H2, 0, 0);
    grad.addColorStop(0, "#10a010");
    grad.addColorStop(0.55, "#d0d818");
    grad.addColorStop(1, "#f02818");
    if (m === "bars" || m === "fire") {
      const rows = Math.floor(H2 / 4);
      for (let i = 0; i < n; i++) {
        const hh = Math.round(vzBars[i] * rows) * 4;
        vzc.fillStyle = grad;
        for (let y = 0; y < hh; y += 4) vzc.fillRect(i * bw + 1, H2 - y - 3, bw - 2, 3);
        if (m === "bars") {
          vzc.fillStyle = "#b0b0c8";
          vzc.fillRect(i * bw + 1, H2 - Math.round(vzPeaks[i] * rows) * 4 - 4, bw - 2, 2);
        }
      }
    } else if (m === "mirror") {
      const mid = H2 / 2;
      for (let i = 0; i < n; i++) {
        const hh = vzBars[i] * mid * 0.95;
        const g2 = vzc.createLinearGradient(0, mid - hh, 0, mid + hh);
        g2.addColorStop(0, "#40ffd0");
        g2.addColorStop(0.5, "#0a6a5a");
        g2.addColorStop(1, "#40ffd0");
        vzc.fillStyle = g2;
        vzc.fillRect(i * bw + 1, mid - hh, bw - 2, hh * 2);
      }
      vzc.fillStyle = "#b0fff0";
      vzc.fillRect(0, mid, W2, 1);
    } else {
      const amp = v.reduce((a, b) => a + b, 0) / n;
      vzc.strokeStyle = "#e8e818";
      vzc.lineWidth = 2;
      vzc.beginPath();
      const lv = liveOK();
      for (let x = 0; x <= W2; x += 2) {
        const k = x / W2;
        const y = lv ? H2 / 2 + clamp(liveWave(k) * 2.5, -1, 1) * H2 * 0.45 : H2 / 2 + Math.sin(k * 18 + t * 21) * amp * H2 * 0.32 + Math.sin(k * 55 + t * 37) * amp * H2 * 0.12 * v[Math.floor(k * (n - 1))];
        x ? vzc.lineTo(x, y) : vzc.moveTo(x, y);
      }
      vzc.stroke();
    }
  }

  // ------------------------------------------------------------------ keyboard (only while SpotyAmp is showing)
  addEventListener(
    "keydown",
    (e) => {
      // Alt+Enter: MILKDROP full screen, only for a visible Visualizer that was clicked (or is full screen)
      if (st.mode === "classic" && e.altKey && e.key === "Enter" && st.vzMode === "milkdrop" && md.viz && st.shown.vz && !st.shade.vz &&
          (md.focus || mdFull()) && !e.target.closest?.("input, textarea, [contenteditable]")) {
        e.preventDefault();
        return mdToggleFull();
      }
      if (st.mode !== "classic" || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.target.closest?.("input, textarea, [contenteditable]")) return;
      const k = e.key.toLowerCase();
      // a focused tab or button uses Space, Enter and ←/→ itself (this handler runs first: capture)
      if (e.target.closest?.('[role="tab"], [role="button"]') && [" ", "enter", "arrowleft", "arrowright"].includes(k)) return;
      if (mdKey(e, k)) return;
      const map = {
        z: () => S.Player.back(),
        x: () => S.Player.play(),
        c: () => S.Player.togglePlay(),
        " ": () => S.Player.togglePlay(),
        v: () => stop(),
        b: () => S.Player.next(),
        s: () => S.Player.toggleShuffle(),
        r: () => S.Player.toggleRepeat(),
        arrowleft: () => S.Player.seek(Math.max(0, S.Player.getProgress() - 5000)),
        arrowright: () => S.Player.seek(S.Player.getProgress() + 5000),
        arrowup: () => volStep(1),
        arrowdown: () => volStep(-1),
        j: () => openML("search"),
        l: () => showWin("ml", !st.shown.ml),
        escape: () => { if (menuEl) closeMenu(); else if (st.shown.ab) showWin("ab", false); else if (st.shown.cn) showWin("cn", false); },
      };
      if (map[k]) {
        e.preventDefault();
        e.stopPropagation();
        map[k]();
      }
    },
    true
  );

  // ------------------------------------------------------------------ events & loops
  function onSong() {
    const uri = S.Player.data?.item?.uri;
    if (uri === st.lastTrackUri) return;
    st.lastTrackUri = uri;
    // a switch to video or audio asked for on the previous item doesn't carry over: follow the new item's
    // actual state now, without a "didn't switch" notice
    if (st.vzPending || st.vzWant != null) {
      st.vzPending = null;
      st.vzWant = null;
      syncVideo();
    }
    loadHero();
    loadAudio();
    if (md.viz) setTimeout(mdTitle, 600);
    updateArt();
    loadLyrics().then(renderNp); // every song: Now Playing shows LYRICS only for songs that have them
    if (st.npTab === "desc") loadEpisodeDesc().then(renderNp);
    renderNp();
    loadPlaylist().then(() => renderPlaylist(true));
    if (st.ml.special === "nowplaying") renderML();
  }
  S.Player.addEventListener("songchange", () => setTimeout(onSong, 50));
  setInterval(() => {
    if (st.mode !== "classic") return;
    updateMain();
    updateLyricsHighlight();
    updateNpLyrics();
    if (st.shown.np) npFoot.textContent = S.Player.data?.item ? `${fmt(S.Player.getProgress())} / ${fmt(S.Player.getDuration())}  ${(S.Player.data.context?.metadata?.context_description || "").toUpperCase()}` : "";
  }, 200);
  setInterval(() => {
    if (st.mode === "classic") loadPlaylist();
  }, 8000);
  let vidT = 0;
  function frame(now) {
    liveTick(now);
    if (now - vidT > 250) {
      vidT = now;
      syncVideo();
      syncCanvas();
    }
    if (st.mode === "classic") {
      drawVis();
      drawTicker(now);
      drawVz();
    }
    requestAnimationFrame(frame);
  }

  // ------------------------------------------------------------------ boot
  applyLayout();
  setMode(st.mode);
  onSong();
  drawEq();
  loadML();
  setVzMode(st.vzMode);
  setTimeout(() => {
    drawEq();
    renderPlaylist(true);
    renderNp();
    if (!st.ml.rows.length && !st.ml.special) loadML();
  }, 2500);
  requestAnimationFrame(frame);
  window.SpotyAmp = { st, setMode, reload: () => location.reload() };
})();
