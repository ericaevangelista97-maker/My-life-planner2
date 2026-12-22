const DB_NAME = "MyLifePlannerDB";
const DB_VERSION = 1;

const I18N = {
  it: {
    agenda: "Agenda",
    settings: "Impostazioni",
    newBtn: "+ Nuovo",
    settingsTitle: "Impostazioni",
    langLabel: "Lingua / Language",
    exportJson: "Esporta JSON",
    importJson: "Importa JSON",
    dialogTitle: "Appuntamento",
    title: "Titolo",
    date: "Data",
    time: "Ora",
    category: "Categoria",
    catPersonal: "Personale",
    catWork: "Lavoro",
    catHealth: "Salute",
    save: "Salva",
    cancel: "Annulla",
    del: "Elimina",
    empty: "Nessun appuntamento per questo giorno.",
    dbReady: "Salvato in IndexedDB (offline)",
    dbError: "Errore IndexedDB: salvataggio non riuscito",
    imported: "Backup importato",
    weekdays: ["Lun", "Mar", "Mer", "Gio", "Ven", "Sab", "Dom"]
  },
  en: {
    agenda: "Calendar",
    settings: "Settings",
    newBtn: "+ New",
    settingsTitle: "Settings",
    langLabel: "Language / Lingua",
    exportJson: "Export JSON",
    importJson: "Import JSON",
    dialogTitle: "Event",
    title: "Title",
    date: "Date",
    time: "Time",
    category: "Category",
    catPersonal: "Personal",
    catWork: "Work",
    catHealth: "Health",
    save: "Save",
    cancel: "Cancel",
    del: "Delete",
    empty: "No events for this day.",
    dbReady: "Saved in IndexedDB (offline)",
    dbError: "IndexedDB error: save failed",
    imported: "Backup imported",
    weekdays: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]
  }
};

function openDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains("events")) {
        const store = db.createObjectStore("events", { keyPath: "id" });
        store.createIndex("date", "date", { unique: false });
      }
      if (!db.objectStoreNames.contains("meta")) {
        db.createObjectStore("meta", { keyPath: "key" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function dbGetAll(storeName) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, "readonly");
    const req = tx.objectStore(storeName).getAll();
    req.onsuccess = () => resolve(req.result || []);
    req.onerror = () => reject(req.error);
  });
}

async function dbPut(storeName, value) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, "readwrite");
    tx.objectStore(storeName).put(value);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function dbDelete(storeName, id) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, "readwrite");
    tx.objectStore(storeName).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

function fmtDate(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

const state = {
  lang: "it",
  cursor: new Date(),
  selectedDate: fmtDate(new Date()),
  events: [],
  dbOk: false
};

const $ = (id) => document.getElementById(id);

function t() {
  return I18N[state.lang] || I18N.it;
}

function applyTexts() {
  const tr = t();
  document.documentElement.lang = state.lang;
  $("tab-agenda").textContent = tr.agenda;
  $("tab-settings").textContent = tr.settings;
  $("new-event-btn").textContent = tr.newBtn;
  $("settings-title").textContent = tr.settingsTitle;
  $("lang-label").textContent = tr.langLabel;
  $("export-json").textContent = tr.exportJson;
  $("import-label").textContent = tr.importJson;
  $("dialog-title").textContent = tr.dialogTitle;
  $("label-title").textContent = tr.title;
  $("label-date").textContent = tr.date;
  $("label-time").textContent = tr.time;
  $("label-category").textContent = tr.category;
  $("save-event-btn").textContent = tr.save;
  $("cancel-event-btn").textContent = tr.cancel;
  $("delete-event-btn").textContent = tr.del;
  $("lang-select").value = state.lang;

  const catSel = $("event-category");
  catSel.options[0].text = tr.catPersonal;
  catSel.options[1].text = tr.catWork;
  catSel.options[2].text = tr.catHealth;

  $("status-bar").textContent = state.dbOk ? tr.dbReady : tr.dbError;
  $("weekdays").innerHTML = tr.weekdays.map((w) => `<div class="weekday">${w}</div>`).join("");
}

function renderCalendar() {
  const year = state.cursor.getFullYear();
  const month = state.cursor.getMonth();
  const locale = state.lang === "en" ? "en-GB" : "it-IT";
  $("month-title").textContent = new Date(year, month, 1).toLocaleDateString(locale, {
    month: "long",
    year: "numeric"
  });

  const firstDay = new Date(year, month, 1);
  const startOffset = (firstDay.getDay() + 6) % 7;
  const gridStart = new Date(year, month, 1 - startOffset);
  const todayStr = fmtDate(new Date());

  const byDate = new Map();
  for (const ev of state.events) {
    const arr = byDate.get(ev.date) || [];
    arr.push(ev);
    byDate.set(ev.date, arr);
  }

  const cells = [];
  for (let i = 0; i < 42; i++) {
    const d = new Date(gridStart.getFullYear(), gridStart.getMonth(), gridStart.getDate() + i);
    const iso = fmtDate(d);
    const inMonth = d.getMonth() === month;
    const dayEvents = byDate.get(iso) || [];
    const dots = dayEvents.slice(0, 4).map(() => `<span class="dot"></span>`).join("");
    const cls = [
      "day-cell",
      inMonth ? "" : "muted",
      iso === todayStr ? "today" : "",
      iso === state.selectedDate ? "selected" : ""
    ].filter(Boolean).join(" ");

    cells.push(
      `<button type="button" class="${cls}" data-date="${iso}">
        <span>${d.getDate()}</span>
        <span class="dots">${dots}</span>
      </button>`
    );
  }
  $("calendar-grid").innerHTML = cells.join("");
}

function renderEvents() {
  const locale = state.lang === "en" ? "en-GB" : "it-IT";
  const [y, m, d] = state.selectedDate.split("-").map(Number);
  $("selected-day-title").textContent = new Date(y, m - 1, d).toLocaleDateString(locale, {
    weekday: "long",
    day: "numeric",
    month: "long"
  });

  const dayEvents = state.events
    .filter((e) => e.date === state.selectedDate)
    .sort((a, b) => (a.time || "").localeCompare(b.time || ""));

  const list = $("event-list");
  if (!dayEvents.length) {
    list.innerHTML = `<li class="event-meta">${t().empty}</li>`;
    return;
  }

  list.innerHTML = dayEvents.map((ev) => `
    <li class="event-item">
      <div>
        <strong>${escapeHtml(ev.title)}</strong>
        <div class="event-meta">${ev.time || "--:--"} · ${escapeHtml(ev.category || "personal")}</div>
      </div>
      <button type="button" class="btn ghost edit-btn" data-id="${ev.id}">✎</button>
    </li>
  `).join("");
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[c]));
}

function openDialog(ev = null) {
  $("event-id").value = ev ? ev.id : "";
  $("event-title").value = ev ? ev.title : "";
  $("event-date").value = ev ? ev.date : state.selectedDate;
  $("event-time").value = ev ? (ev.time || "09:00") : "09:00";
  $("event-category").value = ev ? (ev.category || "personal") : "personal";
  $("delete-event-btn").hidden = !ev;
  $("event-dialog").showModal();
}

async function loadAll() {
  try {
    const meta = await dbGetAll("meta");
    const langEntry = meta.find((m) => m.key === "lang");
    if (langEntry && (langEntry.value === "it" || langEntry.value === "en")) {
      state.lang = langEntry.value;
    }
    state.events = await dbGetAll("events");
    state.dbOk = true;
  } catch (err) {
    console.error(err);
    state.dbOk = false;
  }
  applyTexts();
  renderCalendar();
  renderEvents();
}

function bindEvents() {
  document.querySelectorAll(".tab").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".tab").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      const view = btn.dataset.view;
      document.querySelectorAll(".view").forEach((v) => v.classList.toggle("active", v.id === `view-${view}`));
    });
  });

  $("prev-month").addEventListener("click", () => {
    state.cursor = new Date(state.cursor.getFullYear(), state.cursor.getMonth() - 1, 1);
    renderCalendar();
  });
  $("next-month").addEventListener("click", () => {
    state.cursor = new Date(state.cursor.getFullYear(), state.cursor.getMonth() + 1, 1);
    renderCalendar();
  });

  $("calendar-grid").addEventListener("click", (e) => {
    const cell = e.target.closest(".day-cell");
    if (!cell) return;
    state.selectedDate = cell.dataset.date;
    renderCalendar();
    renderEvents();
  });

  $("new-event-btn").addEventListener("click", () => openDialog(null));
  $("cancel-event-btn").addEventListener("click", () => $("event-dialog").close());

  $("event-list").addEventListener("click", (e) => {
    const btn = e.target.closest(".edit-btn");
    if (!btn) return;
    const ev = state.events.find((x) => x.id === btn.dataset.id);
    if (ev) openDialog(ev);
  });

  $("event-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const id = $("event-id").value || crypto.randomUUID();
    const record = {
      id,
      title: $("event-title").value.trim(),
      date: $("event-date").value,
      time: $("event-time").value,
      category: $("event-category").value
    };
    if (!record.title || !record.date) return;
    try {
      await dbPut("events", record);
      state.dbOk = true;
      state.events = await dbGetAll("events");
      state.selectedDate = record.date;
      $("event-dialog").close();
      applyTexts();
      renderCalendar();
      renderEvents();
    } catch (err) {
      console.error(err);
      state.dbOk = false;
      applyTexts();
    }
  });

  $("delete-event-btn").addEventListener("click", async () => {
    const id = $("event-id").value;
    if (!id) return;
    try {
      await dbDelete("events", id);
      state.events = await dbGetAll("events");
      $("event-dialog").close();
      renderCalendar();
      renderEvents();
    } catch (err) {
      console.error(err);
      state.dbOk = false;
      applyTexts();
    }
  });

  $("lang-select").addEventListener("change", async (e) => {
    state.lang = e.target.value;
    try {
      await dbPut("meta", { key: "lang", value: state.lang });
      state.dbOk = true;
    } catch (err) {
      console.error(err);
      state.dbOk = false;
    }
    applyTexts();
    renderCalendar();
    renderEvents();
  });

  $("export-json").addEventListener("click", () => {
    const blob = new Blob([JSON.stringify({ lang: state.lang, events: state.events }, null, 2)], {
      type: "application/json"
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `my-life-planner-${fmtDate(new Date())}.json`;
    a.click();
    URL.revokeObjectURL(url);
  });

  $("import-json").addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      if (Array.isArray(data.events)) {
        for (const ev of data.events) {
          if (ev && ev.id && ev.title && ev.date) {
            await dbPut("events", ev);
          }
        }
      }
      if (data.lang === "it" || data.lang === "en") {
        state.lang = data.lang;
        await dbPut("meta", { key: "lang", value: state.lang });
      }
      state.events = await dbGetAll("events");
      state.dbOk = true;
      alert(t().imported);
      applyTexts();
      renderCalendar();
      renderEvents();
    } catch (err) {
      console.error(err);
      alert(t().dbError);
    } finally {
      e.target.value = "";
    }
  });
}

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").catch((err) => console.error("SW error:", err));
  });
}

bindEvents();
loadAll();
