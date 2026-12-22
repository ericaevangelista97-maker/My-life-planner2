const DB_NAME = "MyLifePlannerDB";
const DB_VERSION = 2;

const QUOTES = {
  it: [
    "“Il presente è ciò che possiamo vivere.”",
    "“Non è la mancanza di tempo che ci manca, ma la mancanza di direzione.”",
    "“Ogni giorno ben ordinato prepara una mente più libera.”"
  ],
  en: [
    "“The present is all we can truly inhabit.”",
    "“We do not lack time; we lack intention.”",
    "“A quiet, ordered day makes room for clarity.”"
  ]
};

function openDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      for (const name of ["events", "tasks", "meds", "medLogs", "meta"]) {
        if (!db.objectStoreNames.contains(name)) {
          const keyPath = name === "meta" ? "key" : "id";
          db.createObjectStore(name, { keyPath });
        }
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function dbAll(store) {
  const db = await openDB();
  return new Promise((res, rej) => {
    const tx = db.transaction(store, "readonly");
    const r = tx.objectStore(store).getAll();
    r.onsuccess = () => res(r.result || []);
    r.onerror = () => rej(r.error);
  });
}

async function dbPut(store, val) {
  const db = await openDB();
  return new Promise((res, rej) => {
    const tx = db.transaction(store, "readwrite");
    tx.objectStore(store).put(val);
    tx.oncomplete = () => res();
    tx.onerror = () => rej(tx.error);
  });
}

async function dbDel(store, id) {
  const db = await openDB();
  return new Promise((res, rej) => {
    const tx = db.transaction(store, "readwrite");
    tx.objectStore(store).delete(id);
    tx.oncomplete = () => res();
    tx.onerror = () => rej(tx.error);
  });
}

function isoDate(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function esc(s) {
  return String(s || "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

const state = {
  lang: "it",
  selectedDate: isoDate(new Date()),
  cursor: new Date(),
  events: [],
  tasks: [],
  meds: [],
  medLogs: [],
  settings: {
    notifEvents: true,
    notifTasks: true,
    notifMeds: true,
    notifLead: 15,
    gcalClientId: ""
  },
  notifiedKeys: new Set(),
  dbOk: false
};

const $ = (id) => document.getElementById(id);

function getCountdownBadge(dateStr) {
  const [y, m, d] = dateStr.split("-").map(Number);
  const cur = new Date(y, m - 1, d);
  const xmas = new Date(y, 11, 25);
  if (cur > xmas) xmas.setFullYear(y + 1);
  const diff = Math.round((xmas - cur) / 86400000);
  if (diff === 0) return state.lang === "en" ? "🎄 Christmas Today" : "🎄 Oggi Natale";
  return state.lang === "en" ? `🎄 ${diff}d to Christmas` : `🎄 -${diff}g Natale`;
}

function renderHero() {
  const locale = state.lang === "en" ? "en-GB" : "it-IT";
  const [y, m, d] = state.selectedDate.split("-").map(Number);
  const dt = new Date(y, m - 1, d);
  const dayName = dt.toLocaleDateString(locale, { weekday: "long" });
  $("hero-day").textContent = dayName.charAt(0).toUpperCase() + dayName.slice(1);
  $("hero-date").textContent = dt.toLocaleDateString(locale, { day: "numeric", month: "long", year: "numeric" });
  $("hero-decor").textContent = (m === 12 && d >= 20) ? "❄️ 🎄 ✨" : "✨ 🌿";
  $("countdown-badge").textContent = getCountdownBadge(state.selectedDate);

  const pool = QUOTES[state.lang] || QUOTES.it;
  $("hero-quote").textContent = pool[(y * 372 + m * 31 + d) % pool.length];

  const dayEvents = state.events.filter((e) => e.date === state.selectedDate);
  const dayTasks = state.tasks.filter((t) => t.date === state.selectedDate);
  const openTasks = dayTasks.filter((t) => !t.done);
  const confirmedMeds = state.meds.filter((md) => {
    const log = state.medLogs.find((l) => l.date === state.selectedDate && l.medId === md.id);
    return log && log.status === "taken";
  });

  $("stat-events").textContent = String(dayEvents.length);
  $("stat-tasks").textContent = String(openTasks.length);
  $("stat-meds").textContent = String(state.meds.length);

  const totalUnits = dayTasks.length + state.meds.length;
  const doneUnits = dayTasks.filter((t) => t.done).length + confirmedMeds.length;
  const pct = totalUnits ? Math.round((doneUnits / totalUnits) * 100) : 0;
  $("progress-pct").textContent = `${pct}%`;
  $("progress-fill").style.width = `${pct}%`;

  const sumList = $("home-summary-list");
  if (!dayEvents.length) {
    sumList.innerHTML = `<li class="muted">${state.lang === "en" ? "No events" : "Nessun elemento"}</li>`;
  } else {
    sumList.innerHTML = dayEvents.map((e) => `<li class="item-row"><span>${esc(e.time || "--:--")} · ${esc(e.title)}</span><span class="muted">${e.source === "gcal" ? "Google" : "Locale"}</span></li>`).join("");
  }
}

function renderWeekStrip() {
  const locale = state.lang === "en" ? "en-GB" : "it-IT";
  const [y, m, d] = state.selectedDate.split("-").map(Number);
  const cur = new Date(y, m - 1, d);
  const offset = (cur.getDay() + 6) % 7;
  const mon = new Date(y, m - 1, d - offset);
  $("selected-date-chip").textContent = state.selectedDate;

  const html = [];
  for (let i = 0; i < 7; i++) {
    const dt = new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() + i);
    const iso = isoDate(dt);
    html.push(`
      <button type="button" class="wk-btn ${iso === state.selectedDate ? "active" : ""}" data-date="${iso}">
        <small>${dt.toLocaleDateString(locale, { weekday: "short" })}</small>
        <strong>${dt.getDate()}</strong>
      </button>
    `);
  }
  $("week-strip").innerHTML = html.join("");
}

function renderHomeLists() {
  const dayEvents = state.events.filter((e) => e.date === state.selectedDate).sort((a, b) => (a.time || "").localeCompare(b.time || ""));
  $("home-events-list").innerHTML = dayEvents.length
    ? dayEvents.map((e) => `<li class="item-row"><span><strong>${esc(e.time || "")}</strong> ${esc(e.title)}</span><button type="button" class="pill-btn edit-ev" data-id="${e.id}">✎</button></li>`).join("")
    : `<li class="muted">${state.lang === "en" ? "No items" : "Nessun elemento"}</li>`;

  $("home-meds-list").innerHTML = state.meds.length
    ? state.meds.map((md) => {
        const log = state.medLogs.find((l) => l.date === state.selectedDate && l.medId === md.id);
        const st = log ? log.status : "pending";
        const label = st === "taken" ? "✅" : st === "missed" ? "❌" : "⏳";
        return `<li class="item-row"><span>${label} <strong>${esc(md.time)}</strong> ${esc(md.name)}</span><span class="muted">${esc(md.dose || "")}</span></li>`;
      }).join("")
    : `<li class="muted">${state.lang === "en" ? "No items" : "Nessun elemento"}</li>`;

  const dayTasks = state.tasks.filter((t) => t.date === state.selectedDate);
  $("home-tasks-list").innerHTML = dayTasks.length
    ? dayTasks.map((t) => `<li class="item-row"><label class="item-main"><input type="checkbox" class="tk-check" data-id="${t.id}" ${t.done ? "checked" : ""} /><span class="item-title ${t.done ? "done" : ""}">${esc(t.title)}</span></label><span class="muted">${esc(t.time || "")}</span></li>`).join("")
    : `<li class="muted">${state.lang === "en" ? "No tasks" : "Nessuna attività"}</li>`;
}

function renderCalendar() {
  const locale = state.lang === "en" ? "en-GB" : "it-IT";
  const y = state.cursor.getFullYear();
  const m = state.cursor.getMonth();
  $("month-title").textContent = new Date(y, m, 1).toLocaleDateString(locale, { month: "long", year: "numeric" });
  const wds = state.lang === "en" ? ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] : ["Lun", "Mar", "Mer", "Gio", "Ven", "Sab", "Dom"];
  $("weekdays").innerHTML = wds.map((w) => `<div class="wd">${w}</div>`).join("");

  const first = new Date(y, m, 1);
  const start = new Date(y, m, 1 - ((first.getDay() + 6) % 7));
  const cells = [];
  for (let i = 0; i < 42; i++) {
    const dt = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
    const iso = isoDate(dt);
    const evs = state.events.filter((e) => e.date === iso);
    const dots = evs.slice(0, 4).map((e) => `<span class="dot ${e.source === "gcal" ? "gcal" : ""}"></span>`).join("");
    cells.push(`
      <button type="button" class="day-btn ${dt.getMonth() !== m ? "muted" : ""} ${iso === state.selectedDate ? "selected" : ""}" data-date="${iso}">
        <span>${dt.getDate()}</span>
        <span class="dot-row">${dots}</span>
      </button>
    `);
  }
  $("calendar-grid").innerHTML = cells.join("");

  $("agenda-day-title").textContent = state.selectedDate;
  const dayEvs = state.events.filter((e) => e.date === state.selectedDate);
  $("agenda-events-list").innerHTML = dayEvs.length
    ? dayEvs.map((e) => `<li class="item-row"><div><strong>${esc(e.time || "--:--")}</strong> · ${esc(e.title)} <span class="muted">(${e.source === "gcal" ? "Google" : "Locale"})</span></div><button type="button" class="pill-btn edit-ev" data-id="${e.id}">✎</button></li>`).join("")
    : `<li class="muted">${state.lang === "en" ? "No events" : "Nessun appuntamento"}</li>`;
}

function renderTasksPage() {
  const total = state.tasks.length;
  const done = state.tasks.filter((t) => t.done).length;
  const pct = total ? Math.round((done / total) * 100) : 0;
  $("tasks-pct").textContent = `${pct}%`;
  $("tasks-fill").style.width = `${pct}%`;
  $("tasks-list").innerHTML = total
    ? state.tasks.map((t) => `<li class="item-row"><label class="item-main"><input type="checkbox" class="tk-check" data-id="${t.id}" ${t.done ? "checked" : ""} /><span class="item-title ${t.done ? "done" : ""}">${esc(t.title)}</span></label><span class="muted">${esc(t.date)} ${esc(t.time || "")}</span></li>`).join("")
    : `<li class="muted">${state.lang === "en" ? "No tasks" : "Nessuna attività"}</li>`;
}

function renderMedsPage() {
  $("meds-list").innerHTML = state.meds.length
    ? state.meds.map((md) => {
        const log = state.medLogs.find((l) => l.date === state.selectedDate && l.medId === md.id);
        const st = log ? log.status : "pending";
        return `
          <li class="item-row">
            <div><strong>${esc(md.time)}</strong> · ${esc(md.name)} <span class="muted">${esc(md.dose || "")}</span></div>
            <div class="row-gap">
              <button type="button" class="pill-btn med-st ${st === "taken" ? "active-taken" : ""}" data-id="${md.id}" data-st="taken">✅ ${state.lang === "en" ? "Taken" : "Presa"}</button>
              <button type="button" class="pill-btn med-st ${st === "missed" ? "active-missed" : ""}" data-id="${md.id}" data-st="missed">❌ ${state.lang === "en" ? "Missed" : "Non presa"}</button>
            </div>
          </li>
        `;
      }).join("")
    : `<li class="muted">${state.lang === "en" ? "No medications" : "Nessuna medicina"}</li>`;
}

function renderAll() {
  $("status-bar").textContent = state.dbOk
    ? (state.lang === "en" ? "Saved in IndexedDB (offline)" : "Salvato in IndexedDB (offline)")
    : (state.lang === "en" ? "IndexedDB error" : "Errore IndexedDB");
  $("lang-select").value = state.lang;
  $("gcal-client-id").value = state.settings.gcalClientId || "";
  $("gcal-status").textContent = state.settings.gcalClientId
    ? (state.lang === "en" ? "Client ID saved — OAuth token required for live sync" : "Client ID salvato — serve autorizzazione OAuth per sync live")
    : (state.lang === "en" ? "Not connected (use ICS import or set Client ID)" : "Non collegato (usa import ICS o imposta Client ID)");

  $("notif-events").checked = !!state.settings.notifEvents;
  $("notif-tasks").checked = !!state.settings.notifTasks;
  $("notif-meds").checked = !!state.settings.notifMeds;
  $("notif-lead").value = String(state.settings.notifLead ?? 15);

  renderHero();
  renderWeekStrip();
  renderHomeLists();
  renderCalendar();
  renderTasksPage();
  renderMedsPage();
}

function parseICS(text) {
  const blocks = text.split("BEGIN:VEVENT").slice(1);
  const out = [];
  for (const b of blocks) {
    const sum = (b.match(/SUMMARY:([^\r\n]+)/) || [])[1]?.trim();
    const dt = (b.match(/DTSTART[^:]*:([^\r\n]+)/) || [])[1]?.trim();
    if (!sum || !dt) continue;
    const m = dt.match(/^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2}))?/);
    if (!m) continue;
    out.push({
      id: `ics-${m[1]}${m[2]}${m[3]}-${sum.slice(0, 12)}-${out.length}`,
      title: sum,
      date: `${m[1]}-${m[2]}-${m[3]}`,
      time: m[4] ? `${m[4]}:${m[5]}` : "09:00",
      source: "gcal"
    });
  }
  return out;
}

function checkDueNotifications() {
  if (!("Notification" in window) || Notification.permission !== "granted") return;
  const now = new Date();
  const today = isoDate(now);
  const nowMin = now.getHours() * 60 + now.getMinutes();

  if (state.settings.notifMeds) {
    for (const md of state.meds) {
      const [hh, mm] = (md.time || "00:00").split(":").map(Number);
      const key = `med-${today}-${md.id}`;
      if (hh * 60 + mm === nowMin && !state.notifiedKeys.has(key)) {
        state.notifiedKeys.add(key);
        new Notification("💊 My Life Planner", { body: `${md.name} (${md.dose || ""}) — ${md.time}` });
      }
    }
  }
  if (state.settings.notifTasks) {
    for (const tk of state.tasks) {
      if (tk.done || tk.date !== today || !tk.time) continue;
      const [hh, mm] = tk.time.split(":").map(Number);
      const key = `tk-${today}-${tk.id}`;
      if (hh * 60 + mm === nowMin && !state.notifiedKeys.has(key)) {
        state.notifiedKeys.add(key);
        new Notification("✅ My Life Planner", { body: tk.title });
      }
    }
  }
  if (state.settings.notifEvents) {
    const lead = Number(state.settings.notifLead || 0);
    for (const ev of state.events) {
      if (ev.date !== today || !ev.time) continue;
      const [hh, mm] = ev.time.split(":").map(Number);
      const key = `ev-${today}-${ev.id}`;
      if (hh * 60 + mm - lead === nowMin && !state.notifiedKeys.has(key)) {
        state.notifiedKeys.add(key);
        new Notification("📅 My Life Planner", { body: `${ev.title} (${ev.time})` });
      }
    }
  }
}

async function loadAll() {
  try {
    const [events, tasks, meds, medLogs, meta] = await Promise.all([
      dbAll("events"), dbAll("tasks"), dbAll("meds"), dbAll("medLogs"), dbAll("meta")
    ]);
    state.events = events;
    state.tasks = tasks;
    state.meds = meds;
    state.medLogs = medLogs;
    const langRow = meta.find((m) => m.key === "lang");
    if (langRow && (langRow.value === "it" || langRow.value === "en")) state.lang = langRow.value;
    const cfgRow = meta.find((m) => m.key === "settings");
    if (cfgRow && cfgRow.value) state.settings = { ...state.settings, ...cfgRow.value };
    state.dbOk = true;
  } catch (err) {
    console.error(err);
    state.dbOk = false;
  }
  renderAll();
}

function bind() {
  document.querySelectorAll(".nav-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".nav-btn").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      document.querySelectorAll(".view").forEach((v) => v.classList.toggle("active", v.id === `view-${btn.dataset.view}`));
    });
  });

  document.querySelectorAll("[data-open]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const kind = btn.dataset.open;
      if (kind === "event") {
        $("ev-id").value = "";
        $("ev-title").value = "";
        $("ev-date").value = state.selectedDate;
        $("ev-time").value = "09:00";
        $("ev-del").hidden = true;
        $("dlg-event").showModal();
      } else if (kind === "task") {
        $("tk-title").value = "";
        $("tk-date").value = state.selectedDate;
        $("tk-time").value = "10:00";
        $("dlg-task").showModal();
      } else if (kind === "med") {
        $("md-name").value = "";
        $("md-dose").value = "";
        $("md-time").value = "08:00";
        $("dlg-med").showModal();
      }
    });
  });

  $("quick-add-btn").addEventListener("click", () => {
    $("ev-id").value = "";
    $("ev-title").value = "";
    $("ev-date").value = state.selectedDate;
    $("ev-time").value = "09:00";
    $("ev-del").hidden = true;
    $("dlg-event").showModal();
  });

  document.querySelectorAll("[data-close]").forEach((btn) => {
    btn.addEventListener("click", () => $(btn.dataset.close).close());
  });

  $("form-event").addEventListener("submit", async (e) => {
    e.preventDefault();
    const rec = {
      id: $("ev-id").value || crypto.randomUUID(),
      title: $("ev-title").value.trim(),
      date: $("ev-date").value,
      time: $("ev-time").value,
      source: "local"
    };
    if (!rec.title || !rec.date) return;
    await dbPut("events", rec);
    state.selectedDate = rec.date;
    $("dlg-event").close();
    await loadAll();
  });

  $("ev-del").addEventListener("click", async () => {
    const id = $("ev-id").value;
    if (!id) return;
    await dbDel("events", id);
    $("dlg-event").close();
    await loadAll();
  });

  document.addEventListener("click", async (e) => {
    const wk = e.target.closest(".wk-btn, .day-btn");
    if (wk) {
      state.selectedDate = wk.dataset.date;
      renderAll();
      return;
    }
    const editEv = e.target.closest(".edit-ev");
    if (editEv) {
      const ev = state.events.find((x) => x.id === editEv.dataset.id);
      if (!ev) return;
      $("ev-id").value = ev.id;
      $("ev-title").value = ev.title;
      $("ev-date").value = ev.date;
      $("ev-time").value = ev.time || "09:00";
      $("ev-del").hidden = false;
      $("dlg-event").showModal();
      return;
    }
    const medBtn = e.target.closest(".med-st");
    if (medBtn) {
      const id = `${state.selectedDate}-${medBtn.dataset.id}`;
      await dbPut("medLogs", { id, date: state.selectedDate, medId: medBtn.dataset.id, status: medBtn.dataset.st });
      await loadAll();
    }
  });

  document.addEventListener("change", async (e) => {
    const chk = e.target.closest(".tk-check");
    if (chk) {
      const tk = state.tasks.find((x) => x.id === chk.dataset.id);
      if (tk) {
        tk.done = chk.checked;
        await dbPut("tasks", tk);
        await loadAll();
      }
    }
  });

  $("form-task").addEventListener("submit", async (e) => {
    e.preventDefault();
    const rec = {
      id: crypto.randomUUID(),
      title: $("tk-title").value.trim(),
      date: $("tk-date").value,
      time: $("tk-time").value,
      done: false
    };
    if (!rec.title) return;
    await dbPut("tasks", rec);
    $("dlg-task").close();
    await loadAll();
  });

  $("form-med").addEventListener("submit", async (e) => {
    e.preventDefault();
    const rec = {
      id: crypto.randomUUID(),
      name: $("md-name").value.trim(),
      dose: $("md-dose").value.trim(),
      time: $("md-time").value
    };
    if (!rec.name) return;
    await dbPut("meds", rec);
    $("dlg-med").close();
    await loadAll();
  });

  $("prev-month").addEventListener("click", () => {
    state.cursor = new Date(state.cursor.getFullYear(), state.cursor.getMonth() - 1, 1);
    renderCalendar();
  });
  $("next-month").addEventListener("click", () => {
    state.cursor = new Date(state.cursor.getFullYear(), state.cursor.getMonth() + 1, 1);
    renderCalendar();
  });

  $("lang-select").addEventListener("change", async (e) => {
    state.lang = e.target.value;
    await dbPut("meta", { key: "lang", value: state.lang });
    renderAll();
  });

  $("req-notif-btn").addEventListener("click", async () => {
    if (!("Notification" in window)) return;
    const perm = await Notification.requestPermission();
    alert(perm === "granted" ? "Notifiche attive." : "Permesso non concesso.");
  });

  for (const id of ["notif-events", "notif-tasks", "notif-meds", "notif-lead"]) {
    $(id).addEventListener("change", async () => {
      state.settings.notifEvents = $("notif-events").checked;
      state.settings.notifTasks = $("notif-t
