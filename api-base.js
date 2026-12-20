// GitHub Pages front-end: the app is here, the accounts, the data files and the PDFs stay on the Cloudflare server and need a login, as before.
// The session token (stored by the app after login) is sent in the Authorization header; no cookies are used across sites.
window.API_BASE = "https://vani-search.gita-search.workers.dev";
(() => {
  const _f = window.fetch.bind(window);
  const tok = () => { try { return JSON.parse(localStorage.getItem("auth"))?.token || ""; } catch { return ""; } };
  window.fetch = (u, o = {}) => {
    if (typeof u === "string" && /^\/?(api|data|pdf)\//.test(u)) {
      const h = new Headers(o.headers || {}), t = tok();
      if (t && !h.has("Authorization")) h.set("Authorization", "Bearer " + t);
      return _f(window.API_BASE + "/" + u.replace(/^\//, ""), { ...o, headers: h });
    }
    return _f(u, o);
  };
  // a PDF needs the login too: fetch it with the token and hand the browser a blob
  window.pdfBlob = async path => { const r = await fetch(path); if (!r.ok) throw new Error("pdf " + r.status); return URL.createObjectURL(await r.blob()); };
  document.addEventListener("click", async ev => {
    const a = ev.target.closest && ev.target.closest('a[href^="pdf/"]');
    if (!a) return;
    ev.preventDefault();
    const dl = a.hasAttribute("download"), w = dl ? null : window.open("", "_blank");
    try {
      const url = await window.pdfBlob(a.getAttribute("href").split("#")[0]);
      if (dl) { const x = document.createElement("a"); x.href = url; x.download = a.getAttribute("href").split("/").pop().split("#")[0]; document.body.appendChild(x); x.click(); x.remove(); }
      else w.location = url + (a.getAttribute("href").split("#")[1] ? "#" + a.getAttribute("href").split("#")[1] : "");
    } catch { if (w) w.close(); alert("Please log in again to open this PDF."); }
  });
})();
