/* =============================================================================
 *  app.js  —  the little editor/terminal engine that runs the blog.
 * ========================================================================== */
(function () {
  "use strict";

  const SEED = window.POSTS || [];
  const PROFILE = window.PROFILE || { name: "anon", role: "", links: [] };
  // READER: served over http(s) (e.g. GitHub Pages) -> read-only for visitors.
  // Local file:// -> author mode with editing + disk saves.
  const READER = location.protocol === "http:" || location.protocol === "https:";
  // POSTS/byPath are mutable: bundled seed + files loaded from disk/network.
  let POSTS = SEED.filter(function (p) { return !(READER && p.authorOnly); })
    .map(function (p) { return Object.assign({ source: "bundled" }, p); });
  let byPath = {};
  function reindex() { byPath = {}; POSTS.forEach(function (p) { byPath[p.path] = p; }); }
  reindex();

  const $ = (s, r) => (r || document).querySelector(s);
  const el = (tag, cls, html) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (html != null) n.innerHTML = html;
    return n;
  };
  const esc = (s) =>
    String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const escAttr = (s) => esc(s).replace(/"/g, "&quot;");

  /* ===================== MARKDOWN -> "rendered source" ==================== */
  // Rendered line-by-line so each source line gets a gutter number, exactly
  // like a markdown file open in a real editor (but lightly syntax-styled).

  const KEYWORDS = new Set(
    ("const let var function return if else for while do switch case break " +
      "continue import from export default class new this async await try catch " +
      "throw typeof instanceof in of void null undefined true false def print " +
      "lambda None True False elif except with as yield self int str float bool " +
      "public private static void echo cat ls cd pwd theme").split(" ")
  );

  function highlightCode(line) {
    const re =
      /(\/\/[^\n]*|#[^\n]*)|("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')|(\b\d+(?:\.\d+)?\b)|([A-Za-z_$][\w$]*)|(\s+)|([^\w\s])/g;
    let out = "", m;
    while ((m = re.exec(line)) !== null) {
      if (m[1]) out += '<span class="tok-comment">' + esc(m[1]) + "</span>";
      else if (m[2]) out += '<span class="tok-string">' + esc(m[2]) + "</span>";
      else if (m[3]) out += '<span class="tok-number">' + esc(m[3]) + "</span>";
      else if (m[4])
        out += KEYWORDS.has(m[4])
          ? '<span class="tok-keyword">' + esc(m[4]) + "</span>"
          : esc(m[4]);
      else out += esc(m[5] || m[6] || "");
    }
    return out;
  }

  // inline markdown: code, images, links, bold, italic  (order matters)
  const C_OPEN = "@@CODE", C_CLOSE = "@@";
  function inline(text) {
    const codes = [];
    text = text.replace(/`([^`]+)`/g, function (_, c) {
      codes.push(c);
      return C_OPEN + (codes.length - 1) + C_CLOSE;
    });
    text = esc(text);
    text = text.replace(/!\[([^\]]*)\]\(([^)]+)\)/g, function (_, alt, src) {
      return '<img src="' + escAttr(src) + '" alt="' + alt + '">';
    });
    text = text.replace(/\[([^\]]+)\]\(([^)]+)\)/g, function (_, t, href) {
      return '<a href="' + escAttr(href) + '" target="_blank" rel="noopener">' + t + "</a>";
    });
    text = text.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
    text = text.replace(/(^|[^*])\*([^*\n]+)\*/g, "$1<em>$2</em>");
    text = text.replace(/(^|[^_\w])_([^_\n]+)_/g, "$1<em>$2</em>");
    text = text.replace(/@@CODE(\d+)@@/g, function (_, i) {
      return "<code>" + esc(codes[+i]) + "</code>";
    });
    return text;
  }

  // returns array of {html, cls} — one per source line
  function renderMarkdown(src) {
    const lines = String(src).replace(/\r\n/g, "\n").split("\n");
    const rows = [];
    let inFence = false;

    lines.forEach(function (line) {
      const fence = line.match(/^```(.*)$/);
      if (fence) {
        rows.push({ html: '<span class="fence">' + esc(line) + "</span>", cls: "code" });
        inFence = !inFence;
        return;
      }
      if (inFence) {
        rows.push({ html: highlightCode(line) || "&nbsp;", cls: "code" });
        return;
      }
      if (line.trim() === "") {
        rows.push({ html: "&nbsp;", cls: "" });
        return;
      }
      if (/^(-{3,}|\*{3,}|_{3,})\s*$/.test(line)) {
        rows.push({ html: '<span class="rule">' + "─".repeat(48) + "</span>", cls: "" });
        return;
      }
      const h = line.match(/^(#{1,6})\s+(.*)$/);
      if (h) {
        const lvl = Math.min(h[1].length, 3);
        rows.push({
          html: '<span class="hash">' + h[1] + ' </span><span class="h' + lvl + '">' + inline(h[2]) + "</span>",
          cls: "",
        });
        return;
      }
      const q = line.match(/^>\s?(.*)$/);
      if (q) {
        rows.push({ html: '<span class="qmark">&gt; </span>' + inline(q[1]), cls: "quote" });
        return;
      }
      const ul = line.match(/^(\s*)([-*+])\s+(.*)$/);
      if (ul) {
        rows.push({ html: ul[1] + '<span class="bullet">•</span> ' + inline(ul[3]), cls: "" });
        return;
      }
      const ol = line.match(/^(\s*)(\d+)\.\s+(.*)$/);
      if (ol) {
        rows.push({ html: ol[1] + '<span class="bullet">' + ol[2] + '.</span> ' + inline(ol[3]), cls: "" });
        return;
      }
      rows.push({ html: inline(line), cls: "" });
    });

    // pad first/last code rows
    rows.forEach(function (r, i) {
      if (r.cls.indexOf("code") !== -1) {
        if (!rows[i - 1] || rows[i - 1].cls.indexOf("code") === -1) r.cls += " first";
        if (!rows[i + 1] || rows[i + 1].cls.indexOf("code") === -1) r.cls += " last";
      }
    });
    return rows;
  }

  /* =========================== EDITOR / TABS ============================= */
  const edInner = $("#edInner");
  const tabsEl = $("#tabs");
  const breadcrumb = $("#breadcrumb");
  const sbPos = $("#sbPos");
  const sbLang = $("#sbLang");
  const tbTitle = $("#tbTitle");

  let openTabs = [];
  let activePath = null;

  function renderEditor(path) {
    const post = byPath[path];
    edInner.innerHTML = "";
    edInner.classList.remove("editing");
    if (!post) { showWelcome(); return; }
    const rows = renderMarkdown(post.body);
    const frag = document.createDocumentFragment();
    rows.forEach(function (r, i) {
      const row = el("div", "row " + r.cls);
      if (i === 0) row.classList.add("curline");
      row.appendChild(el("div", "ln", String(i + 1)));
      row.appendChild(el("div", "lc", r.html));
      frag.appendChild(row);
    });
    edInner.appendChild(frag);
    $("#editor").scrollTop = 0;
    sbPos.textContent = "Ln 1, Col 1 (" + rows.length + " lines)";
    sbLang.textContent = path.endsWith(".md") ? "Markdown" : "Plain Text";
    tbTitle.textContent = path + " - writings";
    setBreadcrumb(path);
  }

  function showWelcome() {
    const logo = [
      "  __        ___ _   _   _                 ",
      "  \\ \\      / / | | | | (_)_ __   __ _ ___  ",
      "   \\ \\ /\\ / /| | | | | | | '_ \\ / _` / __| ",
      "    \\ V  V / | | | |_| | | | | | (_| \\__ \\ ",
      "     \\_/\\_/  |_|  \\___/|_|_| |_|\\__, |___/ ",
      "                               |___/      ",
    ].join("\n");
    const w = el("div", "welcome");
    w.innerHTML =
      "<pre>" + esc(logo) + "</pre>" +
      '<div class="wk">왼쪽 <b>탐색기</b>에서 글을 열거나, 아래 <b>터미널</b>에 <code>ls</code> 를 입력하세요.</div>' +
      '<div class="wk"><kbd>Ctrl</kbd>+<kbd>`</kbd> 터미널 &nbsp; <kbd>Ctrl</kbd>+<kbd>B</kbd> 사이드바</div>';
    edInner.appendChild(w);
    sbPos.textContent = "Ln 1, Col 1";
    sbLang.textContent = "Markdown";
    tbTitle.textContent = "writings - Visual Studio Code";
    const bp0 = document.getElementById("bcPath"); if (bp0) bp0.innerHTML = "";
  }

  function setBreadcrumb(path) {
    const parts = path.split("/");
    let html = "<span>writings</span>";
    parts.forEach(function (p, i) {
      html +=
        '<span class="bc-sep">›</span><span class="' +
        (i === parts.length - 1 ? "bc-leaf" : "") + '">' + esc(p) + "</span>";
    });
    const bp = document.getElementById("bcPath");
    if (bp) bp.innerHTML = html; else breadcrumb.innerHTML = html;
  }

  function openPost(path, opts) {
    opts = opts || {};
    if (!byPath[path]) return;
    if (typeof editMode !== "undefined" && editMode && dirHandle && byPath[activePath]) doSave();
    if (typeof editMode !== "undefined") editMode = false;
    if (openTabs.indexOf(path) === -1) openTabs.push(path);
    activePath = path;
    renderTabs();
    renderEditor(path);
    markActiveFile();
    if (typeof updateEditToggle === "function") updateEditToggle();
  }

  function closeTab(path) {
    const idx = openTabs.indexOf(path);
    if (idx === -1) return;
    openTabs.splice(idx, 1);
    if (activePath === path) activePath = openTabs[Math.max(0, idx - 1)] || null;
    renderTabs();
    if (activePath) renderEditor(activePath);
    else showWelcome();
    markActiveFile();
  }

  function renderTabs() {
    tabsEl.innerHTML = "";
    openTabs.forEach(function (path) {
      const name = path.split("/").pop();
      const tab = el("div", "tab" + (path === activePath ? " active" : ""));
      tab.innerHTML =
        '<span class="tab-ic">' + ICON.md + '</span><span class="tname">' + esc(name) +
        '</span><span class="tclose" title="Close">×</span>';
      tab.addEventListener("click", function (e) {
        if (e.target.classList.contains("tclose")) { closeTab(path); e.stopPropagation(); }
        else openPost(path);
      });
      tabsEl.appendChild(tab);
    });
  }

  /* ============================== ICONS ================================= */
  const ICON = {
    md: '<svg class="ic md" viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor"><rect x="1.5" y="3.5" width="13" height="9"/><path d="M3.5 10.5V6l2 2.2L7.5 6v4.5M10 6v3M8.7 8.5 10 10.2 11.3 8.5"/></svg>',
    folder: '<svg class="ic" viewBox="0 0 16 16" width="15" height="15" fill="none" stroke="currentColor"><path d="M1.5 4.5h4l1.2 1.4h7.8v6.6h-13z"/></svg>',
    folderOpen: '<svg class="ic" viewBox="0 0 16 16" width="15" height="15" fill="none" stroke="currentColor"><path d="M1.5 4.5h4l1.2 1.4h7.8M1.5 5.9v6.6h13l1-5h-12z"/></svg>',
  };

  /* ============================ FILE TREE =============================== */
  const fileTree = $("#fileTree");

  function buildTree() {
    const folders = {};
    POSTS.forEach(function (p) {
      const parts = p.path.split("/");
      const dir = parts.length > 1 ? parts[0] : "";
      (folders[dir] = folders[dir] || []).push(p);
    });
    fileTree.innerHTML = "";
    Object.keys(folders).sort().forEach(function (dir) {
      if (dir === "") {
        folders[dir].forEach(function (p) { fileTree.appendChild(fileRow(p)); });
        return;
      }
      const folder = el("div", "folder open");
      const head = el("div", "tw-row");
      head.style.paddingLeft = "26px";
      head.innerHTML = '<i class="chev">▾</i>' + ICON.folderOpen + '<span class="fname">' + esc(dir) + "</span>";
      head.addEventListener("click", function () {
        folder.classList.toggle("open");
        head.querySelector(".ic").outerHTML = folder.classList.contains("open") ? ICON.folderOpen : ICON.folder;
      });
      folder.appendChild(head);
      const children = el("div", "folder-children");
      folders[dir].forEach(function (p) { children.appendChild(fileRow(p, 1)); });
      folder.appendChild(children);
      fileTree.appendChild(folder);
    });
  }

  function fileRow(post, depth) {
    const name = post.path.split("/").pop();
    const row = el("div", "tw-row file-row");
    row.dataset.path = post.path;
    row.style.paddingLeft = depth ? "44px" : "26px";
    row.innerHTML = ICON.md + '<span class="fname">' + esc(name) + "</span>";
    row.addEventListener("click", function () { openPost(post.path); });
    return row;
  }

  function markActiveFile() {
    document.querySelectorAll(".file-row").forEach(function (r) {
      r.classList.toggle("active", r.dataset.path === activePath);
    });
  }

  /* ============================== SEARCH ================================ */
  const searchInput = $("#searchInput");
  const searchResults = $("#searchResults");

  function runSearch() {
    const q = searchInput.value.trim().toLowerCase();
    searchResults.innerHTML = "";
    if (!q) return;
    let hits = 0;
    POSTS.forEach(function (p) {
      const hay = ((p.title || "") + "\n" + p.body).toLowerCase();
      const count = hay.split(q).length - 1;
      if (count > 0) {
        hits++;
        const r = el("div", "sr-file");
        r.innerHTML =
          "<span>" + ICON.md + "&nbsp;" + esc(p.path.split("/").pop()) +
          '</span><span class="sr-count">' + count + "</span>";
        r.addEventListener("click", function () { openPost(p.path); });
        searchResults.appendChild(r);
      }
    });
    if (!hits) searchResults.appendChild(el("div", "sr-empty", "결과 없음"));
  }
  searchInput.addEventListener("input", runSearch);

  /* ============================ SOURCE CONTROL ========================== */
  function buildScm() {
    $("#scmBranch").innerHTML = $("#sbBranch").querySelector("svg").outerHTML + " main";
    const list = $("#scmList");
    list.innerHTML = "";
    POSTS.slice().sort(function (a, b) {
      return (b.date || "").localeCompare(a.date || "");
    }).forEach(function (p) {
      const item = el("div", "scm-item");
      item.innerHTML =
        '<span class="scm-badge">M</span><span class="scm-name">' + esc(p.path) +
        '</span><span class="scm-date">' + esc(p.date || "") + "</span>";
      item.addEventListener("click", function () { openPost(p.path); });
      list.appendChild(item);
    });
  }

  /* ============================== PROFILE =============================== */
  function buildProfile() {
    const c = $("#profileCard");
    const initials = (PROFILE.name || "?").split(" ").map(function (w) { return w[0]; })
      .join("").slice(0, 2).toUpperCase();
    c.innerHTML =
      '<div class="pc-avatar">' + esc(initials) + "</div>" +
      '<div class="pc-name">' + esc(PROFILE.name) + "</div>" +
      '<div class="pc-role">' + esc(PROFILE.role) + "</div>" +
      '<div class="pc-bio">' + esc(PROFILE.bio || "") + "</div>" +
      '<div class="pc-links">' +
      PROFILE.links.map(function (l) {
        return '<a href="' + escAttr(l.url) + '" target="_blank" rel="noopener">' + esc(l.label) + "</a>";
      }).join("") + "</div>";
  }

  /* ============================== THEMES =============================== */
  const THEMES = [
    { id: "violet", name: "Phosphor Violet (default)", sw: "#c77dff", label: "violet", crt: true },
    { id: "green", name: "Phosphor Green", sw: "#00ff41", label: "green", crt: true },
    { id: "amber", name: "Phosphor Amber", sw: "#ffb000", label: "amber", crt: true },
    { id: "dark", name: "Dark+", sw: "#1e1e1e", label: "dark+", crt: false },
  ];
  const sbTheme = $("#sbTheme");
  const crtToggle = $("#crtToggle");
  const root = document.documentElement;

  function applyTheme(id) {
    const t = THEMES.find(function (x) { return x.id === id; }) || THEMES[0];
    root.setAttribute("data-theme", t.id);
    root.style.removeProperty("--crt-scan"); // let the theme's own value apply
    sbTheme.textContent = t.label;
    crtToggle.checked = t.crt;
    document.querySelectorAll(".theme-item").forEach(function (n) {
      n.classList.toggle("active", n.dataset.theme === t.id);
    });
    try { localStorage.setItem("writings-theme-v2", t.id); } catch (e) {}
  }

  function buildThemeList() {
    const list = $("#themeList");
    list.innerHTML = "";
    THEMES.forEach(function (t) {
      const item = el("div", "theme-item");
      item.dataset.theme = t.id;
      item.innerHTML = '<span class="swatch" style="background:' + t.sw + '"></span>' + t.name;
      item.addEventListener("click", function () { applyTheme(t.id); });
      list.appendChild(item);
    });
  }

  crtToggle.addEventListener("change", function () {
    if (crtToggle.checked) root.style.removeProperty("--crt-scan");
    else root.style.setProperty("--crt-scan", "0");
  });

  /* ======================= ACTIVITY BAR / PANELS ======================= */
  function activatePanel(name) {
    document.body.classList.remove("sidebar-hidden");
    document.querySelectorAll(".act").forEach(function (a) {
      a.classList.toggle("active", a.dataset.panel === name);
    });
    document.querySelectorAll(".panel").forEach(function (p) {
      p.classList.toggle("active", p.dataset.panel === name);
    });
  }

  document.querySelectorAll(".act[data-panel]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      const panel = btn.dataset.panel;
      const isActive = btn.classList.contains("active") && !document.body.classList.contains("sidebar-hidden");
      if (isActive) { document.body.classList.add("sidebar-hidden"); return; }
      activatePanel(panel);
      if (panel === "search") setTimeout(function () { searchInput.focus(); }, 0);
    });
  });

  /* ============================== TERMINAL ============================= */
  const termOut = $("#termOut");
  const termIn = $("#termIn");
  const termTyped = $("#termTyped");
  const termBody = $("#termBody");
  const PROMPT =
    '<span class="prompt"><span class="p-user">guest@writings</span>:<span class="p-path">~</span>$</span>';
  const history = [];
  let histIdx = -1;

  function tprint(html, cls) {
    const line = el("div", cls || "");
    line.innerHTML = html;
    termOut.appendChild(line);
    termBody.scrollTop = termBody.scrollHeight;
  }
  function techo(cmd) {
    tprint('<span class="echo">' + PROMPT + " " + esc(cmd) + "</span>");
  }

  const COMMANDS = {
    ls: function () {
      POSTS.forEach(function (p) {
        tprint(
          '<span class="o-accent">' + esc(p.path) + '</span>  <span class="o-dim">' +
          esc(p.date || "") + "  " + esc(p.title || "") + "</span>"
        );
      });
    },
    tree: function () {
      tprint("<span class='o-muted'>writings/</span>");
      const folders = {};
      POSTS.forEach(function (p) {
        const parts = p.path.split("/");
        const dir = parts.length > 1 ? parts[0] : ".";
        (folders[dir] = folders[dir] || []).push(parts.pop());
      });
      Object.keys(folders).sort().forEach(function (dir) {
        if (dir !== ".") tprint('<span class="o-muted">├─ ' + esc(dir) + "/</span>");
        folders[dir].forEach(function (f, i, arr) {
          const last = i === arr.length - 1;
          const pre = dir === "." ? "├─ " : "│   " + (last ? "└─ " : "├─ ");
          tprint('<span class="o-dim">' + pre + '</span><span class="o-accent">' + esc(f) + "</span>");
        });
      });
    },
    cat: function (arg) { COMMANDS.open(arg); },
    open: function (arg) {
      if (!arg) return tprint("usage: cat &lt;file&gt;", "o-err");
      const post =
        byPath[arg] || byPath["posts/" + arg] ||
        POSTS.find(function (p) { return p.path.endsWith(arg) || p.path.split("/").pop() === arg; });
      if (!post) return tprint("cat: " + esc(arg) + ": No such file", "o-err");
      openPost(post.path);
      tprint('<span class="o-dim">opened</span> <span class="o-accent">' + esc(post.path) + "</span>");
    },
    search: function (arg) {
      if (!arg) return tprint("usage: search &lt;query&gt;", "o-err");
      searchInput.value = arg;
      runSearch();
      activatePanel("search");
      const n = searchResults.querySelectorAll(".sr-file").length;
      tprint('<span class="o-dim">' + n + ' file(s) match</span> "<span class="o-accent">' + esc(arg) + '</span>"');
    },
    theme: function (arg) {
      if (!arg) return tprint("themes: dark green violet amber", "o-muted");
      if (!THEMES.find(function (t) { return t.id === arg; }))
        return tprint("theme: " + esc(arg) + ": unknown (try dark|green|violet|amber)", "o-err");
      applyTheme(arg);
      tprint('<span class="o-dim">theme set to</span> <span class="o-accent">' + esc(arg) + "</span>");
    },
    whoami: function () {
      tprint(
        [
          '<span class="o-accent">' + esc(PROFILE.name) + '</span> <span class="o-dim">- ' + esc(PROFILE.role) + "</span>",
          esc(PROFILE.bio || ""),
          PROFILE.links.map(function (l) {
            return '<a href="' + escAttr(l.url) + '" target="_blank" rel="noopener">' + esc(l.label) + "</a>";
          }).join("   "),
        ].join("\n"),
        "o-muted"
      );
    },
    neofetch: function () {
      const art = [
        "       .--.       ",
        "      |o_o |      ",
        "      |:_/ |      ",
        "     //   \\ \\     ",
        "    (|     | )    ",
        "   /'\\_   _/`\\    ",
        "   \\___)=(___/    ",
      ];
      const info = [
        '<span class="o-accent">' + esc(PROFILE.handle || "guest") + '</span>@<span class="o-accent">writings</span>',
        "─────────────",
        '<span class="o-accent">OS</span>:     WebTTY 1.0',
        '<span class="o-accent">Shell</span>:  app.js',
        '<span class="o-accent">Theme</span>:  ' + esc(sbTheme.textContent),
        '<span class="o-accent">Posts</span>:  ' + POSTS.length,
        '<span class="o-accent">Font</span>:   42dot Sans',
      ];
      const rows = Math.max(art.length, info.length);
      for (let i = 0; i < rows; i++) {
        tprint('<span class="o-accent o-art">' + esc(art[i] || "                 ") + "</span>  " + (info[i] || ""));
      }
    },
    date: function () { tprint(esc(new Date().toString()), "o-muted"); },
    pwd: function () { tprint("/home/guest/writings", "o-muted"); },
    echo: function (arg) { tprint(esc(arg || ""), "o-muted"); },
    clear: function () { termOut.innerHTML = ""; },
    sudo: function () { tprint("guest is not in the sudoers file. This incident will be reported.", "o-err"); },
  };

  function runCommand(raw) {
    const trimmed = raw.trim();
    techo(trimmed);
    if (trimmed === "") return;
    history.push(trimmed);
    histIdx = history.length;
    const sp = trimmed.indexOf(" ");
    const name = (sp === -1 ? trimmed : trimmed.slice(0, sp)).toLowerCase();
    const arg = sp === -1 ? "" : trimmed.slice(sp + 1).trim();
    if (COMMANDS[name]) COMMANDS[name](arg);
    else tprint("bash: " + esc(name) + ": command not found", "o-err");
  }

  function syncTyped() { termTyped.textContent = termIn.value; }

  termIn.addEventListener("input", syncTyped);
  termIn.addEventListener("keydown", function (e) {
    if (e.key === "Enter") {
      runCommand(termIn.value);
      termIn.value = "";
      syncTyped();
    } else if (e.key === "ArrowUp") {
      if (history.length) { histIdx = Math.max(0, histIdx - 1); termIn.value = history[histIdx] || ""; syncTyped(); }
      e.preventDefault();
    } else if (e.key === "ArrowDown") {
      if (history.length) { histIdx = Math.min(history.length, histIdx + 1); termIn.value = history[histIdx] || ""; syncTyped(); }
      e.preventDefault();
    } else if (e.key === "Tab") {
      e.preventDefault();
      const cur = termIn.value;
      const sp = cur.indexOf(" ");
      if (sp === -1) {
        const names = Object.keys(COMMANDS).filter(function (c) { return c.indexOf(cur.toLowerCase()) === 0; });
        if (names.length === 1) termIn.value = names[0] + " ";
        else if (names.length > 1) tprint(names.join("  "), "o-dim");
      } else {
        const arg = cur.slice(sp + 1);
        const cands = POSTS.map(function (p) { return p.path; })
          .filter(function (p) { return p.indexOf(arg) === 0 || p.split("/").pop().indexOf(arg) === 0; });
        if (cands.length === 1) termIn.value = cur.slice(0, sp + 1) + cands[0];
        else if (cands.length > 1) tprint(cands.join("  "), "o-dim");
      }
      syncTyped();
    }
  });

  termBody.addEventListener("mousedown", function (e) {
    if (e.target.closest("a")) return;
    setTimeout(function () { termIn.focus(); }, 0);
  });
  termIn.addEventListener("focus", function () { document.body.classList.remove("term-blur"); });
  termIn.addEventListener("blur", function () { document.body.classList.add("term-blur"); });
  $("#termClear").addEventListener("click", function () { termOut.innerHTML = ""; });

  /* =========================== TOGGLES / KEYS ========================== */
  function toggleTerminal() {
    document.body.classList.toggle("terminal-hidden");
    if (!document.body.classList.contains("terminal-hidden")) termIn.focus();
  }
  $("#toggleSidebar").addEventListener("click", function () { document.body.classList.toggle("sidebar-hidden"); });
  $("#toggleTerminal").addEventListener("click", toggleTerminal);

  $("#sbTheme").addEventListener("click", function () {
    const ids = THEMES.map(function (t) { return t.id; });
    const cur = root.getAttribute("data-theme");
    applyTheme(ids[(ids.indexOf(cur) + 1) % ids.length]);
  });
  $("#sbBranch").addEventListener("click", function () { activatePanel("scm"); });

  document.addEventListener("keydown", function (e) {
    if (e.ctrlKey && e.key === "`") { e.preventDefault(); toggleTerminal(); }
    else if (e.ctrlKey && (e.key === "b" || e.key === "B")) {
      e.preventDefault(); document.body.classList.toggle("sidebar-hidden");
    }
  });

  /* ============================== RESIZERS ============================= */
  function makeResizer(handle, opts) {
    let startPos, startVal;
    handle.addEventListener("mousedown", function (e) {
      e.preventDefault();
      startPos = opts.axis === "x" ? e.clientX : e.clientY;
      startVal = opts.get();
      document.body.style.cursor = opts.axis === "x" ? "col-resize" : "row-resize";
      document.body.style.userSelect = "none";
      function move(ev) {
        const cur = opts.axis === "x" ? ev.clientX : ev.clientY;
        let delta = cur - startPos;
        if (opts.invert) delta = -delta;
        opts.set(Math.max(opts.min, Math.min(opts.max, startVal + delta)));
      }
      function up() {
        document.removeEventListener("mousemove", move);
        document.removeEventListener("mouseup", up);
        document.body.style.cursor = "";
        document.body.style.userSelect = "";
      }
      document.addEventListener("mousemove", move);
      document.addEventListener("mouseup", up);
    });
  }
  makeResizer($("#sbResizer"), {
    axis: "x", min: 170, max: 500,
    get: function () { return parseInt(getComputedStyle(root).getPropertyValue("--sidebar-w")); },
    set: function (v) { root.style.setProperty("--sidebar-w", v + "px"); },
  });
  makeResizer($("#termResizer"), {
    axis: "y", invert: true, min: 80, max: window.innerHeight - 200,
    get: function () { return parseInt(getComputedStyle(root).getPropertyValue("--terminal-h")); },
    set: function (v) { root.style.setProperty("--terminal-h", v + "px"); },
  });

  /* ============== FILE SYSTEM ACCESS — real .md files on disk =========== */
  const ICONFOLDER = '<svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" style="vertical-align:-1px"><path d="M1.5 4h4l1.2 1.3h7.8v7.2h-13z"/></svg>';
  const SKIP_DIRS = { assets: 1, ".git": 1, "node_modules": 1, ".obsidian": 1 };
  let dirHandle = null;
  let reconnectHandle = null;

  const sbFolder = $("#sbFolder");
  const editToggle = $("#editToggle");
  const saveState = $("#saveState");
  let editMode = false;
  let untitledSeq = 0;
  let saveTimer = null, saving = false, saveAgain = false;

  function ensureTerminal() { document.body.classList.remove("terminal-hidden"); }
  function today() {
    const d = new Date(), p = function (n) { return String(n).padStart(2, "0"); };
    return d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate());
  }
  function selectEditor() {
    const r = document.createRange(); r.selectNodeContents(edInner);
    const s = window.getSelection(); s.removeAllRanges(); s.addRange(r);
  }

  function parseFront(text) {
    const m = text.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?/);
    const meta = {}; let body = text;
    if (m) {
      body = text.slice(m[0].length);
      m[1].split(/\r?\n/).forEach(function (line) {
        const i = line.indexOf(":");
        if (i > 0) meta[line.slice(0, i).trim()] = line.slice(i + 1).trim();
      });
    }
    return { title: meta.title, date: meta.date, body: body };
  }
  function buildContent(title, date, body) {
    let fm = "---\n";
    if (title) fm += "title: " + title + "\n";
    if (date) fm += "date: " + date + "\n";
    fm += "---\n\n";
    return fm + (body || "");
  }

  function upsertPost(p) {
    const idx = POSTS.findIndex(function (x) { return x.path === p.path; });
    if (idx >= 0) POSTS[idx] = p; else POSTS.push(p);
  }
  function refreshLists() { reindex(); buildTree(); buildScm(); markActiveFile(); }

  async function getDir(root, path, create) {
    let dir = root;
    const parts = (path || "").split("/").filter(Boolean);
    for (let i = 0; i < parts.length; i++)
      dir = await dir.getDirectoryHandle(parts[i], { create: !!create });
    return dir;
  }
  async function walk(dir, prefix, out, depth) {
    if (depth > 4) return;
    for await (const entry of dir.values()) {
      if (entry.kind === "file" && /\.md$/i.test(entry.name) && entry.name.toLowerCase() !== "readme.md")
        out.push({ path: prefix + entry.name, handle: entry });
      else if (entry.kind === "directory" && entry.name[0] !== "." && !SKIP_DIRS[entry.name])
        await walk(entry, prefix + entry.name + "/", out, (depth || 0) + 1);
    }
  }

  async function loadFolder(dh, opts) {
    dirHandle = dh; reconnectHandle = null;
    const found = [];
    try { await walk(dh, "", found, 0); }
    catch (e) { tprint("folder read error: " + esc(e.message), "o-err"); }
    POSTS = SEED.map(function (p) { return Object.assign({ source: "bundled" }, p); });
    for (let i = 0; i < found.length; i++) {
      let text = "";
      try { const f = await found[i].handle.getFile(); text = await f.text(); }
      catch (e) { continue; }
      const meta = parseFront(text), name = found[i].path.split("/").pop();
      upsertPost({ path: found[i].path, title: name.replace(/\.md$/i, ""), date: meta.date || "",
        body: meta.body, fileHandle: found[i].handle, source: "file" });
    }
    refreshLists();
    writeManifest(); // keep the published index in sync with what's on disk
    setFolderLabel(dh.name);
    if (opts && opts.persist) { try { await idbSet("dir", dh); } catch (e) {} }
    if (activePath && byPath[activePath]) { renderEditor(activePath); markActiveFile(); }
    ensureTerminal();
    tprint('<span class="o-dim">mounted</span> <span class="o-accent">' + esc(dh.name) +
      '/</span> <span class="o-dim">(' + found.length + ' md file' + (found.length === 1 ? "" : "s") + ')</span>');
  }

  async function connectFolder() {
    if (READER) { readerBlock(); return null; }
    if (!window.showDirectoryPicker) {
      ensureTerminal();
      tprint("File System Access API unavailable here. Use Chrome or Edge.", "o-err");
      return null;
    }
    try {
      const dh = await window.showDirectoryPicker({ mode: "readwrite" });
      await loadFolder(dh, { persist: true });
      return dh;
    } catch (e) {
      if (e && e.name !== "AbortError") { ensureTerminal(); tprint("open folder: " + esc(e.message), "o-err"); }
      return null;
    }
  }

  function downloadFallback(filename, content) {
    const blob = new Blob([content], { type: "text/markdown" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = filename; a.click();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
    ensureTerminal();
    tprint('<span class="o-dim">downloaded</span> <span class="o-accent">' + esc(filename) +
      '</span> <span class="o-dim">(open a folder to save in place)</span>');
  }

  /* --------------------- inline editing + smart save ------------------ */
  // "file name == 제목": the first heading/line of the body IS the filename.
  function deriveTitle(body) {
    const lines = (body || "").split(/\r?\n/);
    for (let i = 0; i < lines.length; i++) {
      const t = lines[i].trim();
      if (t) return t.replace(/^#+\s*/, "").trim() || "untitled";
    }
    return "untitled";
  }
  function sanitizeName(t) {
    return (t || "untitled").replace(/[\/\\:*?"<>|]/g, "").replace(/\s+/g, " ").trim() || "untitled";
  }
  function updateEditToggle() {
    if (editToggle) editToggle.textContent = editMode ? "◱ Preview" : "✎ Edit";
  }
  function setSaveState(s) {
    if (!saveState) return;
    saveState.textContent =
      s === "unsaved" ? "● 편집 중" :
      s === "saving" ? "저장 중…" :
      s === "saved" ? "✓ 저장됨" :
      s === "nofolder" ? "⚠ 폴더 연결 필요 (Ctrl+O)" : "";
  }

  function readerBlock() {
    ensureTerminal();
    tprint("read-only page — writing is disabled here. clone the repo and open index.html locally.", "o-err");
  }

  function newPost() {
    if (READER) { readerBlock(); return; }
    const path = "posts/untitled" + (untitledSeq ? "-" + untitledSeq : "") + ".md";
    untitledSeq++;
    const post = { path: path, title: "untitled", date: today(), body: "# ", source: "draft", fileHandle: null };
    upsertPost(post); reindex(); buildTree(); buildScm();
    if (openTabs.indexOf(path) === -1) openTabs.push(path);
    activePath = path; renderTabs(); markActiveFile();
    editMode = true; renderWriteView(post); updateEditToggle();
  }

  function toggleMode() { setMode(editMode ? "read" : "write"); }
  function setMode(m) {
    if (m === "write" && READER) { readerBlock(); return; }
    const post = byPath[activePath];
    if (!post) { editMode = false; updateEditToggle(); return; }
    if (m === "write") { editMode = true; renderWriteView(post); }
    else { editMode = false; flushSaveNow(); renderEditor(activePath); }
    updateEditToggle();
  }

  function renderWriteView(post) {
    edInner.classList.add("editing");
    edInner.innerHTML = "";

    // word-ish authoring: formatting toolbar + textarea + live preview pane
    const bar = el("div", "ed-toolbar");
    const split = el("div", "ed-split");
    const ta = el("textarea", "ed-textarea");
    const pv = el("div", "ed-preview");
    ta.value = post.body || "";
    ta.spellcheck = false;
    ta.setAttribute("placeholder", "# 제목\n\n본문을 마크다운으로 작성하세요…");
    split.appendChild(ta); split.appendChild(pv);
    edInner.appendChild(bar); edInner.appendChild(split);

    let pvTimer = null;
    function upd() {
      clearTimeout(pvTimer);
      pvTimer = setTimeout(function () {
        pv.innerHTML = renderMarkdown(post.body || "").map(function (r) {
          return '<div class="p-row ' + r.cls + '">' + r.html + "</div>";
        }).join("");
      }, 120);
    }
    function apply() { post.body = ta.value; onEdited(post); upd(); }

    function wrapSel(before, after, ph) {
      const s = ta.selectionStart, e2 = ta.selectionEnd;
      const sel = ta.value.slice(s, e2) || ph || "";
      ta.value = ta.value.slice(0, s) + before + sel + after + ta.value.slice(e2);
      ta.selectionStart = s + before.length;
      ta.selectionEnd = s + before.length + sel.length;
      ta.focus(); apply();
    }
    function linePrefix(prefix) {
      const s = ta.selectionStart, e2 = ta.selectionEnd, v = ta.value;
      const ls = v.lastIndexOf("\n", s - 1) + 1;
      let le = v.indexOf("\n", e2); if (le === -1) le = v.length;
      const block = v.slice(ls, le).split("\n").map(function (l) {
        return prefix + l.replace(/^(#{1,6}\s+|[-*+]\s+|>\s+)/, "");
      }).join("\n");
      ta.value = v.slice(0, ls) + block + v.slice(le);
      ta.selectionStart = ls; ta.selectionEnd = ls + block.length;
      ta.focus(); apply();
    }

    const TOOLS = [
      { t: "H1", f: function () { linePrefix("# "); } },
      { t: "H2", f: function () { linePrefix("## "); } },
      { t: "H3", f: function () { linePrefix("### "); } },
      { sep: true },
      { t: "B", css: "tb-b", f: function () { wrapSel("**", "**", "굵게"); } },
      { t: "I", css: "tb-i", f: function () { wrapSel("*", "*", "기울임"); } },
      { t: "<>", f: function () { wrapSel("`", "`", "code"); } },
      { sep: true },
      { t: "링크", f: function () { wrapSel("[", "](https://)", "이름"); } },
      { t: "• 목록", f: function () { linePrefix("- "); } },
      { t: "❝ 인용", f: function () { linePrefix("> "); } },
      { t: "――", f: function () { wrapSel("\n---\n", "", ""); } },
      { t: "``` 코드", f: function () { wrapSel("\n```\n", "\n```\n", "code"); } },
    ];
    TOOLS.forEach(function (b) {
      if (b.sep) { bar.appendChild(el("span", "tb-sep")); return; }
      const btn = el("button", "tb-btn " + (b.css || ""), esc(b.t));
      btn.type = "button";
      btn.addEventListener("mousedown", function (e) { e.preventDefault(); }); // keep textarea selection
      btn.addEventListener("click", b.f);
      bar.appendChild(btn);
    });

    ta.addEventListener("input", apply);
    ta.addEventListener("keydown", function (e) {
      const k = e.key.toLowerCase();
      if (e.key === "Tab") {
        e.preventDefault();
        const s = ta.selectionStart, en = ta.selectionEnd;
        ta.value = ta.value.slice(0, s) + "  " + ta.value.slice(en);
        ta.selectionStart = ta.selectionEnd = s + 2;
        apply();
      } else if (e.ctrlKey && k === "b") { e.preventDefault(); e.stopPropagation(); wrapSel("**", "**", "굵게"); }
      else if (e.ctrlKey && k === "i") { e.preventDefault(); e.stopPropagation(); wrapSel("*", "*", "기울임"); }
      else if (e.ctrlKey && k === "s") { e.preventDefault(); flushSaveNow(); }
    });

    onEditedMeta(post); upd();
    setTimeout(function () { ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length); }, 0);
  }
  function onEdited(post) { onEditedMeta(post); scheduleSave(); }
  function onEditedMeta(post) {
    const title = deriveTitle(post.body);
    post.title = title;
    tbTitle.textContent = title + " - writings";
    const tn = tabsEl.querySelector(".tab.active .tname");
    if (tn) tn.textContent = title + ".md";
    const dirPart = post.path.indexOf("/") >= 0 ? post.path.split("/").slice(0, -1).join("/") + " › " : "";
    const bp = $("#bcPath");
    if (bp) bp.textContent = "writings › " + dirPart + title + ".md";
  }

  function scheduleSave() {
    setSaveState("unsaved");
    clearTimeout(saveTimer);
    saveTimer = setTimeout(function () { if (dirHandle) doSave(); else setSaveState("nofolder"); }, 800);
  }
  async function doSave() {
    if (saving) { saveAgain = true; return; }
    saving = true; setSaveState("saving");
    try { await persistCurrent(); setSaveState("saved"); }
    catch (e) { ensureTerminal(); tprint("save error: " + esc(e.message), "o-err"); setSaveState("nofolder"); }
    finally { saving = false; if (saveAgain) { saveAgain = false; doSave(); } }
  }
  async function flushSaveNow() {
    if (READER) { downloadCurrent(); return; } // visitors: Ctrl+S just downloads the .md
    clearTimeout(saveTimer);
    const post = byPath[activePath]; if (!post) return;
    if (!dirHandle) { const dh = await connectFolder(); if (!dh) { downloadCurrent(); return; } }
    await doSave();
  }
  function downloadCurrent() {
    const p = byPath[activePath]; if (!p) return;
    downloadFallback(sanitizeName(deriveTitle(p.body)) + ".md", buildContent(null, p.date, p.body));
  }

  async function persistCurrent() {
    const post = byPath[activePath];
    if (!post || !dirHandle) return;
    const base = sanitizeName(deriveTitle(post.body));
    const folder = post.path.indexOf("/") >= 0 ? post.path.split("/").slice(0, -1).join("/") : "posts";
    const desiredName = base + ".md";
    const desiredPath = (folder ? folder + "/" : "") + desiredName;
    const oldPath = post.path;
    const hadFile = !!post.fileHandle;
    const dir = folder ? await getDir(dirHandle, folder, true) : dirHandle;
    const handle = await dir.getFileHandle(desiredName, { create: true });
    const w = await handle.createWritable();
    await w.write(buildContent(null, post.date, post.body));
    await w.close();
    if (hadFile && oldPath !== desiredPath) {
      try {
        const op = oldPath.split("/"), on = op.pop();
        const od = op.length ? await getDir(dirHandle, op.join("/"), false) : dirHandle;
        await od.removeEntry(on);
      } catch (e) {}
    }
    post.fileHandle = handle; post.source = "file"; post.title = base;
    if (oldPath !== desiredPath) {
      delete byPath[oldPath];
      const ti = openTabs.indexOf(oldPath); if (ti >= 0) openTabs[ti] = desiredPath;
      if (activePath === oldPath) activePath = desiredPath;
      post.path = desiredPath;
    }
    reindex(); buildTree(); buildScm(); renderTabs(); markActiveFile();
    setBreadcrumb(activePath);
    writeManifest();
  }

  // posts-index.json at the folder root — the published (GitHub Pages) site
  // reads this to know which .md files to fetch. Regenerated on every change.
  // drafts/ 폴더와 _로 시작하는 경로는 목록에서 제외 = 방문자에게 절대 안 보임.
  function isPrivatePath(path) { return /(^|\/)(drafts\/|_)/.test(path); }
  async function writeManifest() {
    if (!dirHandle) return;
    try {
      const list = POSTS.filter(function (p) { return p.source === "file" && !isPrivatePath(p.path); })
        .map(function (p) { return { path: p.path, date: p.date || "", title: p.title || "" }; })
        .sort(function (a, b) { return (b.date || "").localeCompare(a.date || ""); });
      const fh = await dirHandle.getFileHandle("posts-index.json", { create: true });
      const w = await fh.createWritable();
      await w.write(JSON.stringify({ generated: today(), posts: list }, null, 2));
      await w.close();
    } catch (e) {}
  }

  async function deletePost(path) {
    if (READER) { readerBlock(); return; }
    const p = byPath[path];
    if (!p || p.source !== "file" || !p.fileHandle) {
      ensureTerminal(); tprint("delete: only saved files can be removed", "o-err"); return;
    }
    if (!window.confirm("Delete " + path + " from disk? This cannot be undone.")) return;
    const parts = path.split("/"), name = parts.pop();
    const dir = parts.length ? await getDir(dirHandle, parts.join("/"), false) : dirHandle;
    await dir.removeEntry(name);
    POSTS = POSTS.filter(function (x) { return x.path !== path; });
    if (activePath === path) closeTab(path);
    refreshLists();
    writeManifest();
    ensureTerminal();
    tprint('<span class="o-dim">deleted</span> <span class="o-accent">' + esc(path) + '</span>');
  }

  function setFolderLabel(name) {
    sbFolder.innerHTML = ICONFOLDER + " " + esc(name || "folder");
    sbFolder.classList.add("connected");
  }
  sbFolder.addEventListener("click", async function () {
    if (reconnectHandle) {
      try {
        const perm = await reconnectHandle.requestPermission({ mode: "readwrite" });
        if (perm === "granted") { const h = reconnectHandle; reconnectHandle = null; await loadFolder(h, { persist: true }); }
      } catch (e) {}
      return;
    }
    if (dirHandle) newPost(); else connectFolder();
  });

  /* --------------------------- edit toggle ---------------------------- */
  if (editToggle) editToggle.addEventListener("click", toggleMode);

  /* ----------------------------- menu bar ----------------------------- */
  const menubar = $("#menubar");
  const menuDropdown = $("#menuDropdown");
  let openMenuName = null;

  function menuConfig() {
    return {
      file: READER ? [
        { label: "Download .md", act: function () { downloadCurrent(); } },
        { label: "Close Tab", act: function () { if (activePath) closeTab(activePath); } },
      ] : [
        { label: "New File…", hint: "Ctrl+N", act: newPost },
        { label: "Open Folder…", hint: "Ctrl+O", act: function () { connectFolder(); } },
        { sep: true },
        { label: "Edit / Preview", hint: "Ctrl+E", act: toggleMode },
        { label: "Save", hint: "Ctrl+S", act: function () { flushSaveNow(); } },
        { label: "Download .md", act: function () { downloadCurrent(); } },
        { sep: true },
        { label: "Delete Post…", act: function () { if (activePath) deletePost(activePath); } },
        { label: "Close Tab", hint: "Ctrl+W", act: function () { if (activePath) closeTab(activePath); } },
      ],
      edit: [
        { label: "Find in Files", hint: "Ctrl+F", act: function () { activatePanel("search"); setTimeout(function () { searchInput.focus(); }, 0); } },
        { label: "Copy as Markdown", act: function () { if (activePath && navigator.clipboard) navigator.clipboard.writeText(byPath[activePath].body || ""); } },
      ],
      selection: [
        { label: "Select All", hint: "Ctrl+A", act: selectEditor },
      ],
      view: [
        { label: "Toggle Sidebar", hint: "Ctrl+B", act: function () { document.body.classList.toggle("sidebar-hidden"); } },
        { label: "Toggle Terminal", hint: "Ctrl+`", act: toggleTerminal },
        { sep: true },
        { label: "Explorer", act: function () { activatePanel("explorer"); } },
        { label: "Search", act: function () { activatePanel("search"); } },
        { label: "Source Control", act: function () { activatePanel("scm"); } },
        { sep: true },
        { label: "Color Theme…", act: function () { activatePanel("settings"); } },
      ],
      go: function () {
        return POSTS.map(function (p) { return { label: p.path, act: function () { openPost(p.path); } }; });
      },
      help: [
        { label: "About writings", act: function () { ensureTerminal(); COMMANDS.neofetch(); } },
        { sep: true },
        { label: "42dot Sans font (OFL)", act: function () { window.open("https://fonts.google.com/specimen/42dot+Sans", "_blank"); } },
      ],
    };
  }
  function openMenu(name, anchor) {
    let cfg = menuConfig()[name];
    if (typeof cfg === "function") cfg = cfg();
    if (!cfg || !cfg.length) { closeMenu(); return; }
    menuDropdown.innerHTML = "";
    cfg.forEach(function (it) {
      if (it.sep) { menuDropdown.appendChild(el("div", "menu-sep")); return; }
      const row = el("div", "menu-item");
      row.innerHTML = "<span>" + esc(it.label) + "</span>" +
        (it.hint ? '<span class="menu-hint">' + esc(it.hint) + "</span>" : "");
      row.addEventListener("click", function () {
        closeMenu();
        try { it.act(); } catch (e) { ensureTerminal(); tprint("menu: " + esc(e.message), "o-err"); }
      });
      menuDropdown.appendChild(row);
    });
    const r = anchor.getBoundingClientRect();
    menuDropdown.style.left = r.left + "px";
    menuDropdown.style.top = r.bottom + "px";
    menuDropdown.hidden = false;
    openMenuName = name;
    menubar.querySelectorAll("span[data-menu]").forEach(function (s) {
      s.classList.toggle("active", s.dataset.menu === name);
    });
  }
  function closeMenu() {
    menuDropdown.hidden = true; openMenuName = null;
    menubar.querySelectorAll("span[data-menu]").forEach(function (s) { s.classList.remove("active"); });
  }
  if (menubar) {
    menubar.querySelectorAll("span[data-menu]").forEach(function (s) {
      s.addEventListener("click", function (e) {
        e.stopPropagation();
        if (openMenuName === s.dataset.menu) closeMenu(); else openMenu(s.dataset.menu, s);
      });
      s.addEventListener("mouseenter", function () {
        if (openMenuName && openMenuName !== s.dataset.menu) openMenu(s.dataset.menu, s);
      });
    });
    document.addEventListener("click", function (e) {
      if (openMenuName && !menuDropdown.contains(e.target)) closeMenu();
    });
  }

  /* ----------------------------- shortcuts ---------------------------- */
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape") { closeMenu(); return; }
    if (!e.ctrlKey || e.altKey) return;
    const k = e.key.toLowerCase();
    if (k === "s") { e.preventDefault(); flushSaveNow(); }
    else if (k === "o") { e.preventDefault(); connectFolder(); }
    else if (k === "n") { e.preventDefault(); newPost(); }
    else if (k === "e") { e.preventDefault(); toggleMode(); }
    else if (k === "f") { e.preventDefault(); activatePanel("search"); setTimeout(function () { searchInput.focus(); }, 0); }
  });

  /* ----------------------------- explorer toolbar --------------------- */
  const _nf = $("#btnNewFile"); if (_nf) _nf.addEventListener("click", newPost);
  const _of = $("#btnOpenFolder"); if (_of) _of.addEventListener("click", function () { connectFolder(); });

  /* ----------------------------- terminal verbs ----------------------- */
  COMMANDS["new"] = function () { newPost(); };
  COMMANDS.edit = function () { setMode("write"); };
  COMMANDS.save = function () { flushSaveNow(); };
  COMMANDS.mount = function () { connectFolder(); };
  COMMANDS.rm = function (arg) { if (arg && byPath[arg]) deletePost(arg); else tprint("usage: rm <path>", "o-err"); };

  /* ----------------------------- persisted folder --------------------- */
  function idbDo(mode, fn) {
    return new Promise(function (res, rej) {
      const open = indexedDB.open("writings-fs", 1);
      open.onupgradeneeded = function () { open.result.createObjectStore("kv"); };
      open.onsuccess = function () {
        const db = open.result, tx = db.transaction("kv", mode);
        const req = fn(tx.objectStore("kv"));
        tx.oncomplete = function () { res(req ? req.result : undefined); db.close(); };
        tx.onerror = function () { rej(tx.error); };
      };
      open.onerror = function () { rej(open.error); };
    });
  }
  function idbSet(k, v) { return idbDo("readwrite", function (s) { return s.put(v, k); }); }
  function idbGet(k) { return idbDo("readonly", function (s) { return s.get(k); }); }

  /* ----------------------- published (reader) loader ------------------ */
  // On GitHub Pages: fetch posts-index.json, then each .md — read-only.
  async function initRemote() {
    try {
      const res = await fetch("posts-index.json", { cache: "no-store" });
      if (!res.ok) return;
      const man = await res.json();
      const items = (man && man.posts) || [];
      for (let i = 0; i < items.length; i++) {
        try {
          const r = await fetch(encodeURI(items[i].path), { cache: "no-store" });
          if (!r.ok) continue;
          const meta = parseFront(await r.text());
          const name = items[i].path.split("/").pop();
          upsertPost({ path: items[i].path, title: name.replace(/\.md$/i, ""),
            date: meta.date || items[i].date || "", body: meta.body, source: "remote" });
        } catch (e) {}
      }
      refreshLists();
      const newest = POSTS.filter(function (p) { return p.source === "remote"; })
        .sort(function (a, b) { return (b.date || "").localeCompare(a.date || ""); })[0];
      if (newest) openPost(newest.path);
    } catch (e) {}
  }

  function initFolder() {
    if (!window.indexedDB) return;
    idbGet("dir").then(function (h) {
      if (!h || !h.queryPermission) return;
      h.queryPermission({ mode: "readwrite" }).then(function (perm) {
        if (perm === "granted") loadFolder(h, { persist: false });
        else { reconnectHandle = h; setFolderLabel(h.name + "  ⟳"); }
      }).catch(function () {});
    }).catch(function () {});
  }

  /* =============================== BOOT =============================== */
  buildTree();
  buildScm();
  buildProfile();
  buildThemeList();

  let saved = "violet";
  try { saved = localStorage.getItem("writings-theme-v2") || "violet"; } catch (e) {}
  applyTheme(saved);

  if (window.BANNER_SVG) tprint(window.BANNER_SVG, "term-banner");

  if (byPath["posts/welcome.md"]) openPost("posts/welcome.md");
  else if (POSTS[0]) openPost(POSTS[0].path);
  else showWelcome();

  document.body.classList.add("term-blur");

  if (READER) {
    document.body.classList.add("reader"); // hides all authoring UI via CSS
    initRemote();                          // load posts published alongside the page
  } else {
    initFolder();                          // restore a previously-connected folder
  }
})();
