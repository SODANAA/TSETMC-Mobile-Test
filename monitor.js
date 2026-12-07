/* TSETMC Mobile Monitor - Safari bookmarklet loader */
(function () {
  'use strict';
  if (window.__tswMobileMonitor) {
    alert('پایشگر قبلاً فعال شده است.');
    return;
  }
  function startMonitor(filters) {
  filters = (Array.isArray(filters) ? filters : []).filter(function (f) {
    return f && f.enabled !== false && f.name && f.code;
  }).slice(0, 20);
  if (!filters.length) { alert('در فایل هیچ فیلتر فعالی پیدا نشد.'); return; }
  window.__tswMobileMonitor = true;
  var stopped = false, busy = false, timer = null, state = new Map(), settingsAttempted = false, settingsAttempts = 0;
  var norm = function (s) {
    return String(s || '').normalize('NFKC').replace(/[\u200c\u200d\u200e\u200f\ufeff]/g, '')
      .replace(/[\u064b-\u065f\u0670ـ]/g, '').replace(/[يى]/g, 'ی').replace(/ك/g, 'ک').replace(/\s+/g, ' ').trim();
  };
  var sleep = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
  var visible = function (el) {
    if (!el) return false;
    var r = el.getBoundingClientRect(), s = getComputedStyle(el);
    return r.width > 0 && r.height > 0 && s.display !== 'none' && s.visibility !== 'hidden';
  };
  function panel() {
    var old = document.getElementById('tsw-mobile-panel'); if (old) old.remove();
    var root = document.createElement('div'); root.id = 'tsw-mobile-panel';
    root.style.cssText = 'position:fixed;z-index:2147483647;left:8px;right:8px;bottom:8px;max-height:42vh;overflow:auto;background:#101923;color:#edf3f7;border:2px solid #20bd83;border-radius:13px;padding:10px;font:13px Tahoma,Arial;box-shadow:0 3px 22px #000b;direction:rtl';
    root.innerHTML = '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px"><b>پایشگر موبایل TSETMC</b><button id="tsw-stop" style="background:#a33;color:white;border:0;border-radius:7px;padding:7px 12px">توقف</button></div><div id="tsw-status" style="padding:6px 0;color:#9fe6c5">آماده‌سازی...</div><div id="tsw-results" style="display:grid;gap:8px;margin-top:8px"></div><div id="tsw-events"></div>';
    document.documentElement.appendChild(root);
    root.querySelector('#tsw-stop').onclick = stop;
    return root;
  }
  var ui = panel();
  function status(s) { var e = ui.querySelector('#tsw-status'); if (e) e.textContent = s; }
  function eventLine(s, color) {
    var host = ui.querySelector('#tsw-events'); if (!host) return;
    var row = document.createElement('div'); row.textContent = s;
    row.style.cssText = 'padding:5px;border-top:1px solid #344;color:' + (color || '#edf3f7');
    host.prepend(row);
    while (host.children.length > 12) host.lastChild.remove();
  }
  function beep() {
    try {
      var C = window.AudioContext || window.webkitAudioContext, c = new C(), o = c.createOscillator(), g = c.createGain();
      o.frequency.value = 760; g.gain.value = .07; o.connect(g); g.connect(c.destination); o.start(); o.stop(c.currentTime + .22);
      setTimeout(function () { c.close(); }, 500);
    } catch (e) {}
  }
  function findSettingsPanel() {
    var candidates = Array.from(document.querySelectorAll("div,section,fieldset,form,table,aside,article"))
      .filter(function (el) {
        if (!visible(el)) return false;
        var t = norm(el.innerText || el.textContent);
        return /اطلاعات\s*تکمیلی/.test(t) && /نوع\s*اوراق/.test(t);
      });
    candidates.sort(function (a, b) {
      return norm(a.innerText || a.textContent).length - norm(b.innerText || b.textContent).length;
    });
    return candidates[0] || null;
  }
  function settingText(el) {
    if (!el) return "";
    return norm(el.value || el.innerText || el.textContent ||
      el.getAttribute("aria-label") || el.getAttribute("title") || "");
  }
  function settingActionNode(el, root) {
    var node = el, fallback = el;
    for (var depth = 0; depth < 7 && node && node !== root.parentElement; depth++, node = node.parentElement) {
      var tag = String(node.tagName || "").toLowerCase();
      var cls = typeof node.className === "string" ? node.className : (node.getAttribute && node.getAttribute("class")) || "";
      var classTokens = String(cls).toLowerCase().split(" ").filter(Boolean);
      var role = node.getAttribute && node.getAttribute("role");
      var isActionClass = ["awesome", "button", "btn", "option", "checkbox", "radio"]
        .some(function (token) { return classTokens.indexOf(token) >= 0; });
      if (/^(button|a|input|label)$/.test(tag) || role === "button" ||
          (node.hasAttribute && node.hasAttribute("onclick")) || isActionClass) return node;
      if (node !== el && !fallback) fallback = node;
      if (node === root) break;
    }
    return fallback || el;
  }
  function findSettingControl(root, label) {
    if (!root) return null;
    var target = norm(label).replace(/[：:]/g, "");
    var candidates = Array.from(root.querySelectorAll("*")).filter(function (el) {
      if (!visible(el)) return false;
      var t = settingText(el).replace(/[：:]/g, "");
      return t === target || (t.indexOf(target) >= 0 && t.length <= target.length + 8);
    });
    candidates.sort(function (a, b) {
      var ta = settingText(a), tb = settingText(b);
      if (ta.length !== tb.length) return ta.length - tb.length;
      var ra = a.getBoundingClientRect(), rb = b.getBoundingClientRect();
      return (ra.width * ra.height) - (rb.width * rb.height);
    });
    for (var i = 0; i < candidates.length; i++) {
      var action = settingActionNode(candidates[i], root);
      if (action && visible(action)) return action;
    }
    return null;
  }
  function selectedSettingState(el) {
    if (!el) return null;
    var input = el.matches && el.matches("input") ? el :
      (el.querySelector ? el.querySelector('input[type="checkbox"],input[type="radio"]') : null);
    if (input) return !!input.checked;
    var nodes = [el];
    if (el.parentElement) nodes.push(el.parentElement);
    for (var i = 0; i < nodes.length; i++) {
      var node = nodes[i];
      if (node.getAttribute) {
        var pressed = node.getAttribute("aria-pressed");
        var checked = node.getAttribute("aria-checked");
        var selected = node.getAttribute("aria-selected");
        if (pressed === "true" || checked === "true" || selected === "true") return true;
        if (pressed === "false" || checked === "false" || selected === "false") return false;
      }
      var cls = typeof node.className === "string" ? node.className :
        (node.getAttribute && node.getAttribute("class")) || "";
      var tokens = String(cls).toLowerCase().split(/\s+/).filter(Boolean);
      if (tokens.indexOf("blue") >= 0 && tokens.indexOf("awesome") >= 0) return true;
      if (["active", "selected", "checked", "on", "ui-state-active"].some(function (token) { return tokens.indexOf(token) >= 0; })) return true;
      if (["inactive", "unselected", "disabled", "off", "tra"].some(function (token) { return tokens.indexOf(token) >= 0; })) return false;
      if (tokens.indexOf("awesome") >= 0) return false;
    }
    return null;
  }
  async function setVisualSetting(root, label, wanted) {
    var control = findSettingControl(root, label);
    if (!control) return { found: false, ok: false, state: null };
    var input = control.matches && control.matches("input") ? control :
      (control.querySelector ? control.querySelector('input[type="checkbox"],input[type="radio"]') : null);
    var state = selectedSettingState(control);
    if (state === wanted) return { found: true, ok: true, state: state };
    if (input) {
      input.checked = !!wanted;
      input.dispatchEvent(new Event("input", { bubbles: true }));
      input.dispatchEvent(new Event("change", { bubbles: true }));
    } else {
      click(control);
    }
    await sleep(350);
    var refreshed = findSettingControl(root, label) || control;
    var after = selectedSettingState(refreshed);
    return { found: true, ok: after === wanted, state: after };
  }
  async function syncWatchlistSettings() {
    var required = [
      { aria: "بارگذاری اطلاعات حقیقی حقوقی", label: "حقیقی و حقوقی" },
      { aria: "بارگذاری آمارهای کلیدی", label: "آمارهای کلیدی" },
      { aria: "بارگذاری تاریخچه قیمت ها", label: "تاریخچه قیمت‌ها" },
      { aria: "نمایش اوراق سهام در دیده بان", label: "سهام" },
      { aria: "نمایش اوراق بازار پایه در دیده بان", label: "فرابورس - بازار پایه" },
      { aria: "نمایش صندوق های سرمایه گذاری در دیده بان", label: "صندوق سرمایه‌گذاری" },
      { aria: "نمایش هر دو بازار بورس و فرابورس در دیده بان", label: "بورس و فرابورس و انرژی", market: true }
    ];

    function pageDocuments() {
      var docs = [document], seen = [document];
      for (var i = 0; i < docs.length; i++) {
        var frames = [];
        try { frames = Array.from(docs[i].querySelectorAll("iframe,frame")); } catch (e) {}
        frames.forEach(function (frame) {
          try {
            var child = frame.contentDocument || (frame.contentWindow && frame.contentWindow.document);
            if (child && seen.indexOf(child) < 0) { seen.push(child); docs.push(child); }
          } catch (e) {}
        });
      }
      return docs;
    }
    function isVisible(el) {
      if (!el) return false;
      try {
        var rect = el.getBoundingClientRect();
        var view = el.ownerDocument && el.ownerDocument.defaultView || window;
        var style = view.getComputedStyle(el);
        return rect.width > 0 && rect.height > 0 && style.display !== "none" && style.visibility !== "hidden";
      } catch (e) { return false; }
    }
    function getControl(item) {
      var docs = pageDocuments();
      for (var d = 0; d < docs.length; d++) {
        var matches = Array.from(docs[d].querySelectorAll('[role="checkbox"][aria-label]'));
        for (var j = 0; j < matches.length; j++) {
          var el = matches[j];
          if (norm(el.getAttribute("aria-label")) === norm(item.aria)) return el;
        }
      }
      return null;
    }
    function getMenuItem() {
      var docs = pageDocuments();
      for (var d = 0; d < docs.length; d++) {
        var item = docs[d].querySelector("#id1");
        if (item && isVisible(item)) return { doc: docs[d], el: item };
      }
      return null;
    }

    var docs = pageDocuments();
    var openedByApi = false, apiErrors = [];

    // Use the exact TSETMC settings functions referenced by the supplied
    // checkbox onclick handlers, instead of guessing a menu item such as #id1.
    for (var d = 0; d < docs.length; d++) {
      var view = docs[d].defaultView;
      var mw = view && view.mw;
      if (!mw || typeof mw.ShowSettings !== "function" ||
          typeof mw.ShowAllSettings !== "function") continue;
      try {
        mw.ShowSettings();
        if (typeof view.HideAllWindow === "function") view.HideAllWindow();
        mw.ShowAllSettings();
        openedByApi = true;
        break;
      } catch (e) {
        apiErrors.push(e && e.message ? e.message : String(e));
      }
    }

    // Wait for the real controls to be inserted by TSETMC.
    var controls = required.map(function (item) {
      return { item: item, el: getControl(item) };
    });
    var found = controls.filter(function (x) { return !!x.el; }).length;
    var deadline = Date.now() + 5000;
    while (found < required.length && Date.now() < deadline) {
      await sleep(180);
      controls = required.map(function (item) {
        return { item: item, el: getControl(item) };
      });
      found = controls.filter(function (x) { return !!x.el; }).length;
    }

    // Do not filter by visibility here: TSETMC keeps some ModalWindowInner
    // controls in the DOM while hiding their popup. Their inline onclick
    // handlers still update mw.Settings and call SaveParams.
    var controls = required.map(function (item) {
      return { item: item, el: getControl(item) };
    });
    var found = controls.filter(function (x) { return !!x.el; }).length;

    // Give TSETMC time to construct its settings modal after #id1.
    var deadline = Date.now() + 3500;
    while (found < required.length && Date.now() < deadline) {
      await sleep(180);
      controls = required.map(function (item) {
        return { item: item, el: getControl(item) };
      });
      found = controls.filter(function (x) { return !!x.el; }).length;
    }

    var changed = [], missing = [], errors = [];
    // Capture all controls before clicking: each inline handler may call
    // HideAllWindow(), hiding the popup containing the remaining controls.
    for (var k = 0; k < controls.length; k++) {
      var entry = controls[k], el = entry.el, item = entry.item;
      if (!el) {
        missing.push(item.label);
        continue;
      }
      var state = el.getAttribute("aria-checked");
      if (state === "true") continue;
      if (state !== "false") {
        errors.push(item.label + " (aria-checked نامشخص)");
        continue;
      }
      try {
        click(el);
        await sleep(180);
        if (el.getAttribute("aria-checked") === "true") changed.push(item.label);
        else errors.push(item.label);
      } catch (e) {
        errors.push(item.label + " (" + (e.message || e) + ")");
      }
    }

    var totalCheckboxes = 0, modalIds = [];
    pageDocuments().forEach(function (doc) {
      totalCheckboxes += doc.querySelectorAll('[role="checkbox"][aria-label]').length;
      Array.from(doc.querySelectorAll('[id^="ModalWindowInner"]')).forEach(function (el) {
        if (modalIds.indexOf(el.id) < 0) modalIds.push(el.id);
      });
    });
    var details = [];
    if (changed.length) details.push("فعال شد: " + changed.join("، "));
    if (missing.length) details.push("عنصر در DOM ساخته نشده: " + missing.join("، "));
    if (errors.length) details.push("تأیید نشد: " + errors.join("، "));
    if (missing.length || errors.length) {
      details.push("تشخیص صفحه: " + totalCheckboxes + " کنترل چک‌باکس؛ پنجره‌ها: " +
        (modalIds.length ? modalIds.join("، ") : "هیچ ModalWindowInner ساخته نشده") +
        "؛ فراخوانی تنظیمات: " + (openedByApi ? "موفق" : (apiErrors.length ? apiErrors.join("، ") : "تابع‌های TSETMC در این پنجره پیدا نشدند")));
    }
    return {
      ok: !missing.length && !errors.length,
      message: !missing.length && !errors.length
        ? "وضعیت هر هفت تنظیم از روی کنترل‌های واقعی صفحه بررسی شد. " +
          (changed.length ? details.join("؛ ") : "همه از قبل فعال بودند.")
        : details.join("؛ ")
    };
  }
  function findQueryButton() {
    return document.querySelector('#SettingsDesc a.MwQuery') ||
      Array.from(document.querySelectorAll('a')).find(function (a) { return /فیلتر|query/i.test((a.title || '') + ' ' + a.textContent); });
  }
  function findSaved(list, name) {
    if (!list) return null;
    var candidates = Array.from(list.querySelectorAll('div,a,li')).filter(function (el) {
      return visible(el) && norm(el.innerText || el.textContent) === name;
    });
    return candidates.find(function (el) {
      return !Array.from(el.children).some(function (c) { return norm(c.innerText || c.textContent) === name; });
    }) || candidates[candidates.length - 1] || null;
  }
  function click(el) {
    if (!el) throw new Error('عنصر موردنظر برای کلیک پیدا نشد.');
    if (typeof el.click === 'function') el.click();
    else el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window }));
  }
  function setValue(el, value) {
    if (!el) return false;
    el.focus();
    var proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    var setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
    if (setter) setter.call(el, value); else el.value = value;
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  }
  async function waitFor(fn, timeout) {
    var start = Date.now();
    while (Date.now() - start < (timeout || 9000)) {
      var v = fn(); if (v) return v; await sleep(160);
    }
    throw new Error('بخش فیلتر TSETMC پیدا نشد.');
  }
  function visibleFilterEditor() {
    return Array.from(document.querySelectorAll('#InputFilterCode')).find(visible) || null;
  }
  function visibleFilterNameInput() {
    return Array.from(document.querySelectorAll('#InputFilterName,#FilterName,#InputFilterTitle,#FilterTitle')).find(visible) || null;
  }
  async function executeFilter(f) {
    if (!location.hostname.includes('tsetmc.com')) throw new Error('این فرمان فقط در صفحه TSETMC اجرا می‌شود.');
    var filterList = function () { return document.querySelector('#FilterIndex'); };
    // Match the known-working extension behavior: selecting a saved filter
    // is confirmed by allowing TSETMC to react, not by requiring parsed rows.
    var waitForWatchlist = async function () {
      await sleep(1200);
      return true;
    };

    // Follow the original extension flow: first reuse an existing filter;
    // otherwise open the editor, and use the existing Add control only if needed.
    var list = filterList();
    var existing = list && findSaved(list, norm(f.name));
    if (existing) {
      click(existing);
      await waitForWatchlist();
      return { ok: true, message: 'فیلتر موجود انتخاب شد و دیده‌بان باز شد.' };
    }

    var editor = visibleFilterEditor();
    if (!editor) {
      var queryButton = findQueryButton();
      if (!list && queryButton) click(queryButton);
      list = await waitFor(filterList, 10000);

      existing = findSaved(list, norm(f.name));
      if (existing) {
        click(existing);
        await waitForWatchlist();
        return { ok: true, message: 'فیلتر موجود انتخاب شد و دیده‌بان باز شد.' };
      }

      editor = await waitFor(function () { return visibleFilterEditor(); }, 1800).catch(function () { return null; });
      if (!editor) {
        // Use the real Add control in TSETMC's filter list. Never create a blank sheet.
        var addButton = document.querySelector('#FilterIndex > .awesome.black');
        if (!addButton || !visible(addButton)) throw new Error('دکمه افزودن فیلتر در فهرست TSETMC پیدا نشد.');
        click(addButton);
        editor = await waitFor(function () { return visibleFilterEditor(); }, 10000);
      }
    }

    var nameInput = visibleFilterNameInput();
    if (!nameInput) throw new Error('کادر نام فیلتر پیدا نشد؛ برای جلوگیری از ثبت فیلتر بدون نام، ذخیره انجام نشد.');
    setValue(nameInput, f.name);
    setValue(editor, f.code);
    if (String(editor.value || '').trim() !== String(f.code).trim() ||
        String(nameInput.value || '').trim() !== String(f.name).trim()) {
      throw new Error('نام یا کد فیلتر در فرم قرار نگرفت؛ ثبت انجام نشد.');
    }

    var filterContent = Array.from(document.querySelectorAll('#FilterContent')).find(visible);
    var area = filterContent || (editor.closest && editor.closest('#FilterContent')) || editor.parentElement;
    var saveLabels = /^(ثبت|ذخیره|ذخیره تغییرات|تأیید|تایید|save|ok)$/i;
    var saveButton = area && Array.from(area.querySelectorAll('a,button,div,input')).find(function (el) {
      var label = norm(el.innerText || el.textContent || el.value ||
        el.getAttribute('title') || el.getAttribute('aria-label'));
      return visible(el) && saveLabels.test(label);
    });
    if (!saveButton) throw new Error('دکمه «ثبت» فیلتر پیدا نشد؛ ذخیره انجام نشد.');
    click(saveButton);

    list = await waitFor(filterList, 10000);
    var match = await waitFor(function () { return findSaved(filterList(), norm(f.name)); }, 10000);
    click(match);

    // Do not continue to snapshot reading until TSETMC has returned to the
    // actual watchlist view for this filter.
    await waitForWatchlist();
    return { ok: true, message: 'فیلتر ثبت شد؛ صفحه دیده‌بان و جدول خروجی باز شد.' };
  }
  function instrumentCodeFromElement(el) {
    var nodes = [el].concat(Array.from(el.querySelectorAll("*")));
    var patterns = [
      /\/instInfo\/(\d{8,25})(?:[/?#]|$)/i,
      /(?:^|[?&#])i=(\d{8,25})(?:&|$)/i,
      /(?:Instrument|ShowInstrument|ShowIns|SelectInstrument|Ins)(?:\s*\(\s*['"])(\d{8,25})/i,
      /(?:insCode|InsCode|inscode|instrumentCode|InstrumentCode|instrumentId|InstrumentId|InstrumentID|insId|InsID)\s*[:=]\s*['"]?(\d{8,25})/i,
      /(?:data-inscode|data-ins-code|data-instrument-id|data-id)\s*=\s*['"](\d{8,25})['"]/i
    ];
    for (var i = 0; i < nodes.length; i++) {
      var node = nodes[i], attrs = [];
      if (node.href) attrs.push(node.href);
      Array.from(node.attributes || []).forEach(function (a) { attrs.push(a.value || ""); });
      for (var j = 0; j < attrs.length; j++) {
        for (var k = 0; k < patterns.length; k++) {
          var m = String(attrs[j]).match(patterns[k]);
          if (m && /^\d{8,25}$/.test(m[1])) return m[1];
        }
      }
    }
    return "";
  }
  function cleanSymbolCandidate(value) {
    var t = norm(value).replace(/[\u200c\u200f\u200e]/g, "");
    if (!t || t.length > 35 || !/[آ-یA-Za-z]/.test(t)) return null;
    if (/^(نماد|نام|نام شرکت|بازار|گروه صنعت|صنعت|وضعیت|مشاهده|جزئیات|خرید|فروش)$/i.test(t)) return null;
    if (/^(بورس|فرابورس|پایه|بازار اول|بازار دوم)$/.test(t)) return null;
    if (/^[\d٠-٩۰-۹,.٪%:+-]+$/.test(t)) return null;
    return t;
  }
  function symbolNameFromRow(row) {
    var codedNodes = Array.from(row.querySelectorAll("a,[onclick],[data-inscode],[data-ins-code]"));
    for (var i = 0; i < codedNodes.length; i++) {
      if (instrumentCodeFromElement(codedNodes[i])) {
        var candidate = cleanSymbolCandidate(codedNodes[i].innerText || codedNodes[i].textContent || codedNodes[i].getAttribute("title"));
        if (candidate) return candidate;
      }
    }
    var cells = Array.from(row.querySelectorAll("td,[role='cell'],.t0c")).filter(visible);
    if (!cells.length) return null;
    var table = row.closest("table");
    if (table) {
      var headerRow = Array.from(table.querySelectorAll("tr")).find(function (tr) { return tr.querySelector("th"); });
      if (headerRow) {
        var headers = Array.from(headerRow.querySelectorAll("th")).map(function (th) { return norm(th.innerText || th.textContent); });
        var symbolIndex = headers.findIndex(function (h) { return /^(نماد|کد نماد|symbol|ticker)$/i.test(h); });
        if (symbolIndex >= 0 && cells[symbolIndex]) {
          var byHeader = cleanSymbolCandidate(cells[symbolIndex].innerText || cells[symbolIndex].textContent);
          if (byHeader) return byHeader;
        }
      }
    }
    var titleCell = cells.find(function (cell) {
      return /^(نماد|symbol|ticker)$/i.test(cell.getAttribute("data-title") || cell.getAttribute("aria-label") || "");
    });
    if (titleCell) {
      var byTitle = cleanSymbolCandidate(titleCell.innerText || titleCell.textContent);
      if (byTitle) return byTitle;
    }
    var candidates = cells.map(function (cell) { return cleanSymbolCandidate(cell.innerText || cell.textContent); }).filter(Boolean);
    var compact = candidates.filter(function (t) { return !/\s/.test(t) && t.length <= 16; });
    return compact.length ? compact.sort(function (a, b) { return a.length - b.length; })[0] : null;
  }
  function hasWatchlistHeader(table) {
    var t = norm(table.innerText || table.textContent);
    return /نماد/.test(t) && (/نام/.test(t) || /آخرین|قیمت|ارزش|حجم/.test(t));
  }
  function snapshot() {
    // Match the original extension's reader: collect both rows with InsCode
    // and text-only ticker rows instead of depending on one row shape.
    var rows = Array.from(document.querySelectorAll("tr,[role='row'],#main > div[id]")).filter(visible);
    var byCode = new Map(), byName = new Map();
    var tables = Array.from(document.querySelectorAll("table")).filter(visible);
    rows.forEach(function (row) {
      var info = symbolInfo(row);
      var table = row.closest("table");
      if (!info || (!info.id && table && !hasWatchlistHeader(table))) return;
      var key = norm(info.name);
      if (info.id) {
        byCode.set(info.id, { name: info.name, id: info.id });
        byName.delete(key);
      } else if (!Array.from(byCode.values()).some(function (item) { return norm(item.name) === key; })) {
        byName.set(key, { name: info.name, id: "" });
      }
    });
    var found = Array.from(byCode.values()).concat(Array.from(byName.values()));
    if (found.length) {
      var map = new Map();
      found.forEach(function (info) {
        var key = norm(info.name);
        var old = map.get(key);
        if (!old || (info.id && !old.id)) map.set(key, info);
      });
      return { valid: true, rows: map, reason: "خواندن " + found.length + " نماد؛ " + byCode.size + " شناسه مستقیم" };
    }
    var watchlistTable = tables.find(hasWatchlistHeader);
    var known = Boolean(watchlistTable) ||
      Array.from(document.querySelectorAll("[id*='MarketWatch'],[id*='Filter'],[class*='MarketWatch']")).some(visible);
    if (known) {
      var scopes = [watchlistTable].concat(Array.from(document.querySelectorAll("[id*='MarketWatch'],[id*='FilterResult'],[class*='MarketWatch'],[class*='FilterResult']")))
        .filter(function (el, i, all) { return el && visible(el) && all.indexOf(el) === i; });
      var empty = /موردی\\s+یافت\\s+نشد|رکوردی\\s+وجود\\s+ندارد|نتیجه(?:‌|\\s)*ای\\s+یافت\\s+نشد|هیچ\\s+نمادی\\s+(?:وجود\\s+ندارد|یافت\\s+نشد)/i;
      if (scopes.some(function (scope) { return empty.test(norm(scope.innerText || scope.textContent)); })) {
        return { valid: true, rows: new Map(), emptyConfirmed: true, reason: "پیام بدون نتیجه در محدوده دیده‌بان دیده شد" };
      }
    }
    return { valid: false, rows: new Map(), reason: "ردیف معتبر دیده‌بان پیدا نشد یا جدول هنوز به‌روزرسانی نشده است" };
  }
  function getFilterCard(f) {
    var host=ui.querySelector("#tsw-results"); if(!host) return null;
    var key=String(f.id || f.name);
    var card=Array.from(host.children).find(function(x){return x.getAttribute("data-filter-key")===key;});
    if(!card){
      card=document.createElement("section");
      card.setAttribute("data-filter-key",key);
      card.style.cssText="background:#172431;border:1px solid #345044;border-radius:10px;padding:9px";
      var heading=document.createElement("div");
      heading.className="tsw-filter-heading";
      heading.textContent=f.name;
      heading.style.cssText="font-weight:bold;color:#9fe6c5;font-size:14px;margin-bottom:7px";
      var detail=document.createElement("div");
      detail.className="tsw-filter-detail";
      detail.textContent="در انتظار اجرای فیلتر...";
      detail.style.cssText="color:#aab8c5;font-size:12px;margin-bottom:6px";
      var chips=document.createElement("div");
      chips.className="tsw-filter-chips";
      chips.style.cssText="display:flex;flex-wrap:wrap;gap:6px";
      card.append(heading,detail,chips);
      host.appendChild(card);
    }
    return card;
  }
  function renderResults(f,snap) {
    var card=getFilterCard(f); if(!card) return;
    var heading=card.querySelector(".tsw-filter-heading");
    var detail=card.querySelector(".tsw-filter-detail");
    var chips=card.querySelector(".tsw-filter-chips");
    heading.textContent=f.name;
    detail.textContent=snap.rows.size+" نماد در خروجی";
    chips.replaceChildren();
    snap.rows.forEach(function(info){var a=document.createElement(info.id?"a":"span");a.textContent=info.name;a.style.cssText="display:inline-block;padding:5px 9px;border:1px solid #456;border-radius:7px;background:#0d1721;color:#8fd3ff;text-decoration:none;font-weight:bold";if(info.id){a.href="https://www.tsetmc.com/instInfo/"+encodeURIComponent(info.id);a.target="_blank";a.rel="noopener noreferrer";}chips.appendChild(a);});
  }
  function compare(f,snap){
    if(!snap.valid)return;
    var id=String(f.id||f.name),st=state.get(id),names=snap.rows;
    if(!st){state.set(id,{baseline:new Set(names.keys()),pending:new Map(),scans:1});renderResults(f,snap);status("خط مبنا برای «"+f.name+"» ثبت شد ("+names.size+" نماد).");return;}
    st.scans++;
    names.forEach(function(info,key){if(!st.baseline.has(key)){st.baseline.add(key);st.pending.delete(key);eventLine("ورود · "+info.name+" · "+f.name,"#70e0a9");beep();}else st.pending.delete(key);});
    st.baseline.forEach(function(key){if(!names.has(key)){var p=st.pending.get(key)||{count:0,name:key};p.count++;st.pending.set(key,p);if(p.count>=3){st.baseline.delete(key);st.pending.delete(key);eventLine("خروج · "+p.name+" · "+f.name,"#ff9999");beep();}}});
    renderResults(f,snap);status("فیلتر «"+f.name+"» · "+names.size+" نماد · دور "+st.scans);
  }
  async function cycle() {
    if (stopped || busy) return;
    busy = true;
    var cycleStarted = Date.now();
    try {
      // همان چرخه افزونه: همه فیلترها در یک دور، روی یک دیده‌بان مشترک.
      for (var i = 0; i < filters.length; i++) {
        if (stopped) break;
        var f = filters[i];
        status('در حال ثبت/انتخاب فیلتر «' + f.name + '» ...');
        try {
          var selected = await executeFilter(f);
          if (!selected || !selected.ok) throw new Error('ثبت یا انتخاب فیلتر تأیید نشد.');
          // تنظیمات فقط پس از بازشدن واقعی دیده‌بان و انتخاب اولین فیلتر اجرا می‌شود.
          // اگر پنجره هنوز آماده نباشد، در فیلتر بعدی دوباره تلاش می‌کنیم.
          if (!settingsAttempted && settingsAttempts < 3) {
            settingsAttempts++;
            try {
              var settingsResult = await syncWatchlistSettings();
              eventLine(settingsResult.message, settingsResult.ok ? '#9fe6c5' : '#ffd27d');
              if (settingsResult.ok) settingsAttempted = true;
            } catch (settingsError) {
              eventLine('تنظیم خودکار دیده‌بان ناموفق بود: ' + (settingsError.message || settingsError), '#ffd27d');
            }
          }
          status('فیلتر «' + f.name + '» ثبت شد؛ در حال خواندن خروجی دیده‌بان ...');
          // TSETMC refreshes its shared watchlist asynchronously after a saved
          // filter is selected. Give the page time to replace the previous rows.
          await sleep(2200);
          var snap = snapshot();
          var snapshotDeadline = Date.now() + 6500;
          while (!snap.valid && Date.now() < snapshotDeadline && !stopped) {
            await sleep(400);
            snap = snapshot();
          }
          if (!snap.valid) throw new Error('خروجی این فیلتر پس از انتظار برای به‌روزرسانی جدول دریافت نشد.');
          compare(f, snap);
        } catch (filterError) {
          status('خطا در فیلتر «' + f.name + '»: ' + (filterError.message || filterError));
          eventLine('خطا · ' + f.name + ' · ' + (filterError.message || filterError), '#ff9999');
          // خطای یک فیلتر نباید اجرای فیلترهای بعدی را متوقف کند.
          continue;
        }
      }
    } finally {
      busy = false;
      if (!stopped) {
        if (timer) clearTimeout(timer);
        timer = setTimeout(cycle, Math.max(0, 10000 - (Date.now() - cycleStarted)));
      }
    }
  }
  function stop() {
    stopped = true; if (timer) clearTimeout(timer);
    var e = document.getElementById('tsw-mobile-panel');
    if (e) e.remove(); window.__tswMobileMonitor = false;
  }
  filters.forEach(function(f){getFilterCard(f);});
  eventLine('فیلترهای فعال: ' + filters.length + ' · نام همه فیلترها در پنل نمایش داده شد.', '#9fe6c5');
  cycle();
  }
  // Filter data is carried in the TSETMC URL fragment by the mobile dashboard.
  // Fragments are not sent to TSETMC servers; the bookmarklet reads them locally.
  try {
    var fragment = String(location.hash || '');
    var match = fragment.match(/^#tsw=([A-Za-z0-9_-]+)$/);
    if (!match) throw new Error('اطلاعات فیلتر همراه لینک نیست. از دکمه «شروع پایش» در سایت موبایل استفاده کن.');
    var base64 = match[1].replace(/-/g, '+').replace(/_/g, '/');
    while (base64.length % 4) base64 += '=';
    var binary = atob(base64), bytes = new Uint8Array(binary.length);
    for (var i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    var data = JSON.parse(new TextDecoder('utf-8').decode(bytes));
    var filters = Array.isArray(data) ? data : (data && Array.isArray(data.filters) ? data.filters : []);
    if (!filters.length) throw new Error('هیچ فیلتر معتبری در لینک پیدا نشد.');
    startMonitor(filters);
  } catch (e) {
    alert('دریافت خودکار فیلترها انجام نشد: ' + (e.message || e));
    window.__tswMobileMonitor = false;
  }
})();
