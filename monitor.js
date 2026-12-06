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
  var stopped = false, busy = false, timer = null, state = new Map(), currentIndex = 0;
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
  async function executeFilter(f) {
    if (!location.hostname.includes('tsetmc.com')) throw new Error('این فرمان فقط در صفحه TSETMC اجرا می‌شود.');
    var filterList = function () { return document.querySelector('#FilterIndex'); };
    var click = function (el) {
      if (!el) throw new Error('عنصر موردنیاز در دیده‌بان پیدا نشد.');
      el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window }));
    };

    // Mirror the proven 0.9.28.11 extension flow: select an exact saved
    // filter first; only create it once when it genuinely does not exist.
    var list = filterList();
    var existing = list && findSaved(list, norm(f.name));
    if (existing) {
      click(existing);
      await sleep(1200);
      return { ok: true, message: 'فیلتر موجود انتخاب شد؛ شیت تازه‌ای ساخته نشد.' };
    }

    var editor = document.querySelector('#InputFilterCode');
    if (!editor) {
      var queryButton = findQueryButton();
      if (!list && queryButton) click(queryButton);
      list = await waitFor(filterList, 10000);

      existing = findSaved(list, norm(f.name));
      if (existing) {
        click(existing);
        await sleep(1200);
        return { ok: true, message: 'فیلتر موجود انتخاب شد؛ شیت تازه‌ای ساخته نشد.' };
      }

      editor = await waitFor(function () { return document.querySelector('#InputFilterCode'); }, 1800).catch(function () { return null; });
      if (!editor) {
        var addButton = document.querySelector('#FilterIndex > .awesome.black');
        if (!addButton) throw new Error('دکمه افزودن فیلتر جدید در فهرست TSETMC پیدا نشد.');
        click(addButton);
        editor = await waitFor(function () { return document.querySelector('#InputFilterCode'); }, 10000);
      }
    }

    var nameInput = document.querySelector('#InputFilterName,#FilterName,#InputFilterTitle,#FilterTitle');
    if (!nameInput) throw new Error('کادر نام فیلتر پیدا نشد؛ برای جلوگیری از ساخت فیلتر بدون نام، ذخیره انجام نشد.');
    setValue(nameInput, f.name);
    if (!setValue(editor, f.code)) throw new Error('کادر کد فیلتر پیدا نشد.');
    if (String(editor.value || '').trim() !== String(f.code).trim() || String(nameInput.value || '').trim() !== String(f.name).trim()) {
      throw new Error('نام یا کد فیلتر در فرم قرار نگرفت؛ ذخیره انجام نشد.');
    }

    var area = document.querySelector('#FilterContent') || (editor.closest && editor.closest('#FilterContent')) || editor.parentElement;
    var saveLabels = /^(ثبت|ذخیره|ذخیره تغییرات|تأیید|تایید|save|ok)$/i;
    var saveButton = area && Array.from(area.querySelectorAll('a,button,div,input')).find(function (el) {
      var label = norm(el.innerText || el.textContent || el.value || el.getAttribute('title') || el.getAttribute('aria-label'));
      return visible(el) && saveLabels.test(label);
    });
    if (!saveButton) throw new Error('دکمه قطعی ثبت فیلتر پیدا نشد؛ برای جلوگیری از ایجاد فیلتر خالی، عملیات متوقف شد.');
    click(saveButton);

    list = await waitFor(filterList, 10000);
    var match = await waitFor(function () { return findSaved(filterList(), norm(f.name)); }, 10000);
    click(match);
    await sleep(1200);
    return { ok: true, message: 'فیلتر ثبت و انتخاب شد.' };
  }
  function symbolInfo(row) {
    var cells = Array.from(row.querySelectorAll('td,[role="cell"],.t0c')).filter(visible);
    var compact = cells.map(function (c) { return norm(c.innerText || c.textContent); }).filter(function (t) { return t && t.length <= 20 && !/\s/.test(t) && /[آ-یA-Za-z]/.test(t); });
    var name = compact.sort(function (a,b) { return a.length-b.length; })[0] || "";
    if (!name) return null;
    var id = "", links = Array.from(row.querySelectorAll("a[href]"));
    links.some(function(a) { var m = (a.getAttribute("href") || "").match(/(?:instInfo\/|i=)(\d{8,})/i); if (m) { id=m[1]; return true; } return false; });
    if (!id) ["data-inscode","data-id","inscode","instrumentid"].some(function(k) { var v=row.getAttribute(k); if(v && /^\d{8,}$/.test(v)){id=v;return true;} return false; });
    return {name:name,id:id};
  }
  function snapshot() {
    var rows = Array.from(document.querySelectorAll('tr,[role="row"],#main > div[id]')).filter(visible), map = new Map();
    rows.forEach(function(row) { var info=symbolInfo(row); if(info) map.set(norm(info.name),info); });
    if(map.size) return {valid:true,rows:map};
    var scope=document.querySelector("#main") || document.querySelector("#MarketWatch");
    if(scope && /موردی\s+یافت\s+نشد|رکوردی\s+وجود\s+ندارد|هیچ\s+نمادی\s+یافت\s+نشد/.test(norm(scope.innerText))) return {valid:true,rows:map};
    return {valid:false,rows:map};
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
    if (stopped || busy) return; busy = true;
    try {
      var f = filters[currentIndex % filters.length]; currentIndex++;
      status('در حال اجرای فیلتر «' + f.name + '» ...');
      await executeFilter(f);
      await sleep(500);
      compare(f, snapshot());
    } catch (e) { status('خطا: ' + (e.message || e)); eventLine('خطا در اجرای فیلتر', '#ff9999'); }
    finally { busy = false; }
  }
  function stop() {
    stopped = true; if (timer) clearInterval(timer);
    var e = document.getElementById('tsw-mobile-panel');
    if (e) e.remove(); window.__tswMobileMonitor = false;
  }
  filters.forEach(function(f){getFilterCard(f);});
  eventLine('فیلترهای فعال: ' + filters.length + ' · نام همه فیلترها در پنل نمایش داده شد.', '#9fe6c5');
  cycle(); timer = setInterval(cycle, 12000);
  }
  var picker = document.createElement('input');
  picker.type = 'file'; picker.accept = '.json,application/json';
  picker.style.cssText = 'position:absolute;width:1px;height:1px;opacity:0';
  var choose = document.createElement('button');
  choose.type = 'button'; choose.textContent = '📂 انتخاب فایل پشتیبان';
  choose.style.cssText = 'position:fixed;z-index:2147483647;top:18%;left:5%;width:90%;padding:18px;background:#087f5b;color:#fff;border:2px solid #fff;border-radius:12px;font-size:18px;font-weight:bold;box-shadow:0 4px 18px #0008';
  choose.addEventListener('click', function () { picker.click(); });
  picker.addEventListener('change', function () {
    var file = picker.files && picker.files[0]; if (!file) return;
    var reader = new FileReader();
    reader.onload = function () {
      try {
        var data = JSON.parse(String(reader.result || ''));
        var filters = Array.isArray(data) ? data : (data && Array.isArray(data.filters) ? data.filters : []);
        choose.remove(); picker.remove(); startMonitor(filters);
      } catch (e) { alert('فایل پشتیبان قابل خواندن نیست: ' + e.message); choose.remove(); picker.remove(); window.__tswMobileMonitor = false; }
    };
    reader.onerror = function () { alert('خواندن فایل ممکن نشد.'); choose.remove(); picker.remove(); window.__tswMobileMonitor = false; };
    reader.readAsText(file);
  });
  document.documentElement.appendChild(picker);
  document.documentElement.appendChild(choose);
})();
