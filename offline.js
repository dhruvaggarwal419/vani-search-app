// Offline mode: one click saves all the text + the search index on this device (no PDFs). Works for the main site and the GitHub Pages copy.
// Data files are requested as  data/<file>?v=<build>  and never change inside one build, so they are kept in the Cache API and served from there.
// A red bar shows when the internet is gone; links to the original PDFs are switched off meanwhile.
(() => {
  const NAME = "vani-offline-v1", KEY = "vani.offline";
  const prev = window.fetch.bind(window);                  // api-base.js (hosted copy) has already wrapped this one
  const abs = u => new URL(String(u).replace(/^\//, ""), document.baseURI).href;
  const state = () => { try { return JSON.parse(localStorage.getItem(KEY)) || null; } catch { return null; } };
  const setState = s => { try { s ? localStorage.setItem(KEY, JSON.stringify(s)) : localStorage.removeItem(KEY); } catch {} };
  const isData = (u, o) => typeof u === "string" && /^\/?data\//.test(u) && (!o || !o.method || o.method === "GET");

  window.fetch = async (u, o) => {
    if (!isData(u, o) || !window.caches) return prev(u, o);
    const key = new Request(abs(u)), c = await caches.open(NAME), hit = await c.match(key), manifest = /manifest\.json/.test(u);
    if (hit && (!manifest || !navigator.onLine)) return hit;      // data files are fixed per build: cache first; the manifest is always tried fresh
    try {
      const r = await prev(u, o);
      if (r.ok && state()) c.put(key, r.clone()).catch(() => {});
      return r;
    } catch (e) { if (hit) return hit; throw e; }
  };

  // ---------------------------------------------------------------- red bar + PDF links off
  const css = document.createElement("style");
  css.textContent = `
  #off-bar { display: none; position: sticky; top: 0; z-index: 60; background: #b42318; color: #fff; text-align: center; padding: 6px 12px; font-size: 14px; }
  body.is-offline #off-bar { display: block; }
  body.is-offline a[href*="pdf"], body.is-offline details.orig-page > summary, body.is-offline .pdfk a { opacity: .4; cursor: not-allowed; }
  #off-dlg { border: 1px solid var(--line, #444); border-radius: 12px; background: var(--panel, #222); color: var(--ink, #eee); max-width: 460px; width: calc(100% - 32px); padding: 16px 18px; }
  #off-dlg::backdrop { background: rgba(0,0,0,.5); }
  #off-dlg h3 { margin: 0 0 6px; } #off-dlg p { margin: 6px 0; font-size: 14px; } #off-dlg .when { opacity: .7; }
  #off-dlg progress { width: 100%; height: 10px; } #off-dlg .row { display: flex; gap: 8px; flex-wrap: wrap; margin-top: 10px; }
  #off-btn.on::after { content: " ✓"; }
  #off-toast { position: fixed; left: 50%; bottom: 24px; transform: translateX(-50%); background: #222; color: #fff; padding: 8px 14px; border-radius: 8px; z-index: 90; font-size: 14px; display: none; }`;
  document.head.appendChild(css);
  let tt;
  const note = m => { const t = document.getElementById("off-toast"); t.textContent = m; t.style.display = "block"; clearTimeout(tt); tt = setTimeout(() => t.style.display = "none", 2800); };
  const sync = () => document.body.classList.toggle("is-offline", !navigator.onLine);

  // ---------------------------------------------------------------- download
  const MB = n => (n / 1048576).toFixed(0) + " MB";
  let stop = false, busy = false;
  async function download(withHindi, ui) {
    busy = true; stop = false;
    try {
      const man = await (await prev("data/manifest.json", { cache: "no-store" })).json();
      const list = await (await prev("data/offline-list.json?v=" + man.v)).json();
      const files = [["manifest.json", 0], ...list.core, ...(withHindi ? list.hindi : [])];
      const c = await caches.open(NAME), total = files.reduce((a, f) => a + f[1], 0) || 1;
      let done = 0, fail = 0, i = 0;
      const urlOf = p => (p === "manifest.json" ? "data/manifest.json" : `data/${p}?v=${man.v}`);
      setState({ v: man.v, hindi: !!withHindi, at: Date.now(), complete: false });
      const worker = async () => {
        while (!stop && i < files.length) {
          const [p, sz] = files[i++], u = urlOf(p), key = new Request(abs(u));
          if (p !== "manifest.json" && await c.match(key)) { done += sz; ui(done / total, fail); continue; }
          let ok = false;
          for (let t = 0; t < 3 && !ok && !stop; t++) {
            try { const r = await prev(u, p === "manifest.json" ? { cache: "no-store" } : {}); if (r.ok) { await c.put(key, r); ok = true; } } catch {}
          }
          if (!ok) fail++;
          done += sz; ui(done / total, fail);
        }
      };
      await Promise.all(Array.from({ length: 6 }, worker));
      if (!stop && !fail) {
        for (const r of await c.keys()) { const v = new URL(r.url).searchParams.get("v"); if (v && v !== man.v) c.delete(r); }   // older builds
        setState({ v: man.v, hindi: !!withHindi, at: Date.now(), complete: true, size: total });
      }
      return { fail, stopped: stop };
    } finally { busy = false; }
  }

  function build() {
    document.body.insertAdjacentHTML("afterbegin", `<div id="off-bar" role="status">⚠ Working offline — no internet. Search and reading work; the original PDFs are off until you are back online.</div>`);
    document.body.insertAdjacentHTML("beforeend", `<div id="off-toast"></div><dialog id="off-dlg"><h3>⬇ Use offline</h3><div id="off-body"></div></dialog>`);
    const nav = document.querySelector("nav.nav"), btn = document.createElement("button");
    btn.className = "navbtn"; btn.id = "off-btn"; btn.type = "button"; btn.title = "Save the texts on this device to use without internet";
    btn.innerHTML = `⬇ <span class="lbl">Offline</span>`;
    const anchor = document.getElementById("install") || document.getElementById("theme");
    nav?.insertBefore(btn, anchor);
    const dlg = document.getElementById("off-dlg"), body = document.getElementById("off-body");
    const paint = () => { btn.classList.toggle("on", !!state()?.complete); };
    const home = async () => {
      const s = state(); let est = "";
      try { const e = await navigator.storage.estimate(); est = `Free space on this device: about ${MB(e.quota - e.usage)}.`; } catch {}
      body.innerHTML = s?.complete
        ? `<p>✅ Saved on this device (${MB(s.size || 0)}${s.hindi ? ", with Hindi" : ""}). Search, reading and bookmarks work without internet. The original PDFs need internet.</p>
           <p class="when">Saved ${new Date(s.at).toLocaleDateString()} · build ${s.v}. Press “Update” after the site gets new books.</p>
           <div class="row"><button class="btn primary" id="off-go">Update</button><button class="btn" id="off-rm">Remove saved data</button><button class="btn" id="off-x">Close</button></div>`
        : `<p>Save all the texts and the search index on this device (about 385 MB; the original PDFs are not included). Afterwards everything works without internet.</p>
           <label style="font-size:14px"><input type="checkbox" id="off-hi"> Also save the Hindi text (+70 MB)</label>
           <p class="when">${est} Keep this page open while it downloads (Wi-Fi is best).</p>
           <div class="row"><button class="btn primary" id="off-go">Download for offline</button><button class="btn" id="off-x">Close</button></div>`;
      document.getElementById("off-x").onclick = () => dlg.close();
      const rm = document.getElementById("off-rm");
      if (rm) rm.onclick = async () => { if (confirm("Remove the saved data from this device?")) { await caches.delete(NAME); setState(null); paint(); home(); } };
      document.getElementById("off-go").onclick = async () => {
        if (!navigator.onLine) return note("You are offline: connect to the internet to download.");
        const withHi = !!document.getElementById("off-hi")?.checked || !!s?.hindi;
        try { if (navigator.storage?.persist) await navigator.storage.persist(); } catch {}
        body.innerHTML = `<p id="off-t">Downloading… keep this page open.</p><progress id="off-p" max="100" value="0"></progress><div class="row"><button class="btn" id="off-stop">Stop</button></div>`;
        document.getElementById("off-stop").onclick = () => { stop = true; };
        const res = await download(withHi, (f, bad) => { const p = document.getElementById("off-p"); if (p) { p.value = Math.round(f * 100); document.getElementById("off-t").textContent = `Downloading… ${Math.round(f * 100)}%${bad ? ` (${bad} files failed, will retry on Update)` : ""}`; } }).catch(e => ({ err: e }));
        paint();
        if (res.err) { body.innerHTML = `<p>Could not download: ${String(res.err.message || res.err)}. Please log in and try again.</p><div class="row"><button class="btn" id="off-x2">Close</button></div>`; document.getElementById("off-x2").onclick = () => dlg.close(); return; }
        if (res.fail || res.stopped) { body.innerHTML = `<p>${res.stopped ? "Stopped." : `${res.fail} files could not be downloaded.`} What was saved is kept; press the button again to continue.</p><div class="row"><button class="btn primary" id="off-again">Continue</button><button class="btn" id="off-x2">Close</button></div>`; document.getElementById("off-again").onclick = () => { setState(state()); home().then(() => document.getElementById("off-go").click()); }; document.getElementById("off-x2").onclick = () => dlg.close(); return; }
        home();
      };
    };
    btn.onclick = () => { if (!busy) home(); dlg.showModal(); };
    paint();
  }

  // PDF links do nothing while offline
  document.addEventListener("click", e => {
    if (navigator.onLine) return;
    const a = e.target.closest('a[href*="pdf"], details.orig-page > summary');
    if (!a) return;
    e.preventDefault(); e.stopPropagation(); note("The original PDFs need internet. The text is available offline.");
  }, true);
  addEventListener("online", () => { sync(); note("Back online"); });
  addEventListener("offline", sync);
  const start = () => { build(); sync(); };
  document.readyState === "loading" ? document.addEventListener("DOMContentLoaded", start) : start();
})();
