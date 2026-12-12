/**
 * Android / Capacitor adapter.
 * Uses @capacitor-community/sqlite for persistent storage and localStorage for
 * JSON-based stores (categories, recurring items).
 *
 * The same adapter is used for Tauri desktop and Capacitor Android storage.
 */
import { CapacitorSQLite, SQLiteConnection } from "@capacitor-community/sqlite";
import Database from "@tauri-apps/plugin-sql";
import { logError } from "./logger.js";
import categoriesData from "../../json/categories.json";
import { isRecurringActiveInMonth } from "./recurring.js";
import {
  deduplicateCategoriesById,
  resolveCategoryLabel
} from "./categoryPresentation.js";

// ─── Constants ────────────────────────────────────────────────────────────────

const DB_NAME = "ledger";
const LS_CATEGORIES = "android.categories";
const LS_RECURRING = "android.recurring";

const DEFAULT_CATEGORIES = (categoriesData.items || []).map((category) => ({
  ...category,
  isActive: 1
}));

// ─── DB initialisation ────────────────────────────────────────────────────────

let _db = null;
let _sqlite = null;

async function getDb() {
  if (_db) return _db;
  if (typeof window !== "undefined" && (window.__TAURI_INTERNALS__ || window.__TAURI__)) {
    const connection = await Database.load("sqlite:ledger.sqlite");
    _db = {
      execute: (statement, values = []) => connection.execute(statement, values),
      query: async (statement, values = []) => {
        const rows = await connection.select(statement, values);
        return { values: Array.isArray(rows) ? rows : (rows?.values || []) };
      },
      run: async (statement, values = []) => {
        const result = await connection.execute(statement, values);
        return {
          changes: {
            changes: result.rowsAffected || 0,
            lastId: result.lastInsertId
          }
        };
      }
    };
    const schemaStatements = [
      `CREATE TABLE IF NOT EXISTS daily_entries (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        type TEXT NOT NULL CHECK(type IN ('fee','income')),
        title TEXT NOT NULL,
        amount REAL NOT NULL CHECK(amount >= 0),
        entry_date TEXT NOT NULL,
        category_id TEXT,
        note TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now')),
        sync_id TEXT
      )`,
      `CREATE TABLE IF NOT EXISTS input_logs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        source TEXT NOT NULL,
        action TEXT NOT NULL DEFAULT 'add',
        type TEXT NOT NULL,
        title TEXT NOT NULL,
        amount REAL NOT NULL,
        target_date TEXT NOT NULL,
        category_id TEXT,
        note TEXT,
        payload_json TEXT,
        logged_at TEXT NOT NULL DEFAULT (datetime('now'))
      )`,
      `CREATE TABLE IF NOT EXISTS category_targets (
        month TEXT NOT NULL,
        category_id TEXT NOT NULL,
        amount REAL NOT NULL DEFAULT 0,
        updated_at TEXT NOT NULL DEFAULT (datetime('now')),
        PRIMARY KEY (month, category_id)
      )`
    ];
    for (const statement of schemaStatements) {
      await _db.execute(statement);
    }
    try {
      await _db.execute("ALTER TABLE input_logs ADD COLUMN payload_json TEXT");
    } catch (error) {
      if (!String(error?.message || error).toLowerCase().includes("duplicate column")) {
        logError("getDb - ALTER TABLE input_logs payload_json", error);
        throw error;
      }
    }
    return _db;
  }
  _sqlite = new SQLiteConnection(CapacitorSQLite);
  const ret = await _sqlite.checkConnectionsConsistency();
  const isConn = (await _sqlite.isConnection(DB_NAME, false)).result;

  if (ret.result && isConn) {
    _db = await _sqlite.retrieveConnection(DB_NAME, false);
  } else {
    _db = await _sqlite.createConnection(DB_NAME, false, "no-encryption", 1, false);
  }

  await _db.open();
  await _db.execute(`
    CREATE TABLE IF NOT EXISTS daily_entries (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      type TEXT NOT NULL CHECK(type IN ('fee','income')),
      title TEXT NOT NULL,
      amount REAL NOT NULL CHECK(amount >= 0),
      entry_date TEXT NOT NULL,
      category_id TEXT,
      note TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS input_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      source TEXT NOT NULL CHECK(source IN ('monthly','daily')),
      action TEXT NOT NULL DEFAULT 'add',
      type TEXT NOT NULL CHECK(type IN ('fee','income')),
      title TEXT NOT NULL,
      amount REAL NOT NULL,
      target_date TEXT NOT NULL,
      category_id TEXT,
      note TEXT,
      payload_json TEXT,
      logged_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS category_targets (
      month TEXT NOT NULL,
      category_id TEXT NOT NULL,
      amount REAL NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (month, category_id)
    );
  `);
  await _db.execute("ALTER TABLE daily_entries ADD COLUMN sync_id TEXT;", false).catch((err) => {
    logError("getDb - ALTER TABLE add sync_id", err);
  });
  try {
    await _db.execute("ALTER TABLE input_logs ADD COLUMN payload_json TEXT");
  } catch (error) {
    if (!String(error?.message || error).toLowerCase().includes("duplicate column")) {
      logError("getDb - ALTER TABLE input_logs payload_json", error);
      throw error;
    }
  }
  await _db.execute("ALTER TABLE daily_entries ADD COLUMN updated_at TEXT NOT NULL DEFAULT (datetime('now'));", false).catch((err) => {
    logError("getDb - ALTER TABLE add updated_at", err);
  });
  await _db.execute("UPDATE daily_entries SET updated_at = COALESCE(updated_at, created_at, datetime('now')) WHERE updated_at IS NULL OR updated_at = '';", false).catch((err) => {
    logError("getDb - UPDATE daily_entries set updated_at", err);
  });
  return _db;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function todayISO() {
  return new Date().toISOString().slice(0, 10);
}

function nowIso() {
  return new Date().toISOString();
}

function createSyncId() {
  return globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function monthStart(yyyymm) {
  return `${yyyymm}-01`;
}

function monthEnd(yyyymm) {
  const [y, m] = yyyymm.split("-").map(Number);
  const last = new Date(y, m, 0).getDate();
  return `${yyyymm}-${String(last).padStart(2, "0")}`;
}

function validateMonthValue(month, fieldName) {
  if (!/^\d{4}-\d{2}$/.test(String(month || ""))) {
    throw new Error(`${fieldName} must be YYYY-MM`);
  }
}

function validateRecurringMonthRange(startMonth, endMonth) {
  validateMonthValue(startMonth, "startMonth");
  if (!endMonth) {
    return;
  }
  validateMonthValue(endMonth, "endMonth");
  if (String(startMonth) > String(endMonth)) {
    throw new Error("startMonth must be <= endMonth");
  }
}

// ─── Category store (localStorage) ───────────────────────────────────────────

function readCategories() {
  try {
    const raw = localStorage.getItem(LS_CATEGORIES);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed.items)) {
        const defaultCategories = new Map(DEFAULT_CATEGORIES.map((category) => [category.id, category]));
        const normalizedCategories = parsed.items.map((item) => {
          const normalized = { ...item, updatedAt: item.updatedAt || "1970-01-01T00:00:00.000Z" };
          const defaults = defaultCategories.get(String(normalized.id || "").toLowerCase());
          // Backward compatibility: some builds stored Japanese name as nameJa.
          if (!normalized.nameJp && normalized.nameJa) {
            normalized.nameJp = normalized.nameJa;
          }
          normalized.nameJp = normalized.nameJp || defaults?.nameJp;
          normalized.nameEn = normalized.nameEn || defaults?.nameEn;
          normalized.icon = normalized.icon || defaults?.icon;
          return normalized;
        });
        return deduplicateCategoriesById(normalizedCategories);
      }
      return DEFAULT_CATEGORIES;
    }
  } catch {}
  return DEFAULT_CATEGORIES.map((c) => ({ ...c }));
}

function writeCategories(items) {
  localStorage.setItem(LS_CATEGORIES, JSON.stringify({ updatedAt: new Date().toISOString(), items }));
}

function normalizeCategoryId(name) {
  return String(name || "")
    .toLowerCase()
    .trim()
    .replace(/\s+/g, "-")
    .replace(/[^a-z0-9\-]/g, "");
}

function pickCategoryLabel(category, locale) {
  if (!category) {
    return resolveCategoryLabel(null, "other", locale);
  }
  return resolveCategoryLabel(category, category.id, locale);
}

// ─── Recurring store (localStorage) ──────────────────────────────────────────

function readRecurring() {
  try {
    const raw = localStorage.getItem(LS_RECURRING);
    if (raw) {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed.items)
        ? parsed.items.map((item) => ({
          ...item,
          updatedAt: item.updatedAt || item.createdAt || nowIso()
        }))
        : [];
    }
  } catch {}
  return [];
}

function writeRecurring(items) {
  localStorage.setItem(LS_RECURRING, JSON.stringify({ updatedAt: new Date().toISOString(), items }));
}

function escapeCsvCell(value) {
  const text = String(value ?? "");
  return /[\,\"\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function buildBackupCsv(rows) {
  const headers = [
    "record_scope", "id", "sync_id", "type", "title", "amount", "entry_date",
    "start_month", "end_month", "category_id", "category_name_jp", "category_name_en",
    "category_name_de", "category_icon", "note", "created_at", "updated_at"
  ];
  const lines = [headers.join(",")];
  rows.forEach((row) => {
    lines.push(headers.map((header) => escapeCsvCell(row[header])).join(","));
  });
  return `${lines.join("\r\n")}\r\n`;
}

function sumRecurringByType(month, type, categoryId = null) {
  return readRecurring()
    .filter((item) => {
      if (!(item.type === type && isRecurringActiveInMonth(item, month))) {
        return false;
      }
      if (type !== "fee") {
        return true;
      }
      if (!categoryId) {
        return true;
      }
      return String(item.categoryId || "other") === String(categoryId);
    })
    .reduce((total, item) => total + Number(item.amount || 0), 0);
}

function sumRecurringSalary(month) {
  return readRecurring()
    .filter((item) => {
      return item.type === "income" && isRecurringActiveInMonth(item, month) && Boolean(item.isSalary);
    })
    .reduce((total, item) => total + Number(item.amount || 0), 0);
}

function normalizeDesktopUrl(url) {
  const value = String(url || "").trim();
  if (!value) {
    throw new Error("Desktop URL is required");
  }
  const withScheme = /^https?:\/\//i.test(value) ? value : `http://${value}`;
  return withScheme.replace(/\/+$/, "");
}

function normalizeFetchError(error, url) {
  const message = String(error?.message || "");
  if (/Failed to fetch|NetworkError|Load failed|fetch/i.test(message)) {
    return new Error(
      `Desktop sync server could not be reached: ${url}. ` +
      "Make sure the Desktop app is open, the Desktop URL is correct, both devices are on the same network, and Windows Firewall allows port 30303."
    );
  }
  return error instanceof Error ? error : new Error(message || "Sync request failed");
}

async function fetchJson(url, options = {}, timeoutMs = 8000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      ...options,
      signal: controller.signal,
      headers: {
        "Content-Type": "application/json",
        ...(options.headers || {})
      }
    });
    const json = await res.json();
    if (!res.ok) {
      throw new Error(json?.error || `HTTP ${res.status}`);
    }
    return json;
  } catch (error) {
    throw normalizeFetchError(error, url);
  } finally {
    clearTimeout(timer);
  }
}

async function exportLocalSyncData() {
  const db = await getDb();
  const dailyRes = await db.query(
      `SELECT id, sync_id AS syncId, type, title, amount, entry_date AS entryDate, category_id AS categoryId,
        note, created_at AS createdAt, updated_at AS updatedAt
     FROM daily_entries
     ORDER BY id ASC`
  );
  const logRes = await db.query(
    `SELECT id, source, action, type, title, amount, target_date AS targetDate,
            category_id AS categoryId, note, payload_json AS payloadJson, logged_at AS loggedAt
     FROM input_logs
     ORDER BY id ASC`
  );

  return {
    version: 1,
    exportedAt: new Date().toISOString(),
    categories: readCategories(),
    recurring: readRecurring(),
    dailyEntries: (dailyRes.values || []).map((row) => ({
      ...row,
      category: row.type === "fee" ? String(row.categoryId || "other") : null
    })),
    inputLogs: (logRes.values || []).map((row) => ({
      ...row,
      category: row.type === "fee" ? String(row.categoryId || "other") : null,
    }))
  };
}

async function importLocalSyncData(snapshot) {
  if (!snapshot || typeof snapshot !== "object") {
    throw new Error("Invalid sync payload");
  }
  const categories = Array.isArray(snapshot.categories) ? snapshot.categories : [];
  const recurring = Array.isArray(snapshot.recurring) ? snapshot.recurring : [];
  const dailyEntries = Array.isArray(snapshot.dailyEntries) ? snapshot.dailyEntries : [];
  const inputLogs = Array.isArray(snapshot.inputLogs) ? snapshot.inputLogs : [];

  writeCategories(categories.length > 0 ? categories : DEFAULT_CATEGORIES.map((item) => ({ ...item })));
  writeRecurring(recurring);

  const db = await getDb();
  await db.execute("DELETE FROM input_logs;");
  await db.execute("DELETE FROM daily_entries;");

  for (let i = 0; i < dailyEntries.length; i++) {
    const row = dailyEntries[i];
    await db.run(
      `INSERT INTO daily_entries(id, sync_id, type, title, amount, entry_date, category_id, note, created_at, updated_at)
       VALUES (?,?,?,?,?,?,?,?,?,?)`,
      [
        i + 1,
        row.syncId ? String(row.syncId) : createSyncId(),
        row.type === "income" ? "income" : "fee",
        String(row.title || ""),
        Number(row.amount || 0),
        String(row.entryDate || todayISO()),
        row.type === "fee" ? String(row.categoryId || "other") : null,
        row.note ? String(row.note) : "",
        row.createdAt ? String(row.createdAt) : nowIso(),
        row.updatedAt ? String(row.updatedAt) : (row.createdAt ? String(row.createdAt) : nowIso())
      ]
    );
  }

  for (let i = 0; i < inputLogs.length; i++) {
    const row = inputLogs[i];
    await db.run(
      `INSERT INTO input_logs(id, source, action, type, title, amount, target_date, category_id, note, payload_json, logged_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
      [
        i + 1,
        row.source === "monthly" ? "monthly" : "daily",
        String(row.action || "add"),
        row.type === "income" ? "income" : "fee",
        String(row.title || ""),
        Number(row.amount || 0),
        String(row.targetDate || todayISO()),
        row.type === "fee" ? String(row.categoryId || "other") : null,
        row.note ? String(row.note) : "",
        row.payloadJson ? String(row.payloadJson) : null,
        row.loggedAt ? String(row.loggedAt) : new Date().toISOString()
      ]
    );
  }

  return {
    ok: true,
    counts: {
      categories: categories.length,
      recurring: recurring.length,
      dailyEntries: dailyEntries.length,
      inputLogs: inputLogs.length
    }
  };
}

function getItemTimestamp(item, fields = ["updatedAt", "createdAt", "loggedAt", "exportedAt"]) {
  for (const field of fields) {
    const value = item?.[field];
    const ts = value ? Date.parse(String(value)) : NaN;
    if (Number.isFinite(ts)) {
      return ts;
    }
  }
  return 0;
}

function getDailyEntryMergeKey(entry) {
  return String(
    entry?.syncId ||
    [
      entry?.createdAt || "",
      entry?.type || "",
      entry?.entryDate || "",
      entry?.title || "",
      Number(entry?.amount || 0),
      entry?.categoryId || "",
      entry?.note || ""
    ].join("::")
  );
}

function getLogMergeKey(log) {
  return [
    log?.source || "",
    log?.action || "",
    log?.type || "",
    log?.title || "",
    Number(log?.amount || 0),
    log?.targetDate || "",
    log?.categoryId || "",
    log?.note || "",
    log?.loggedAt || ""
  ].join("::");
}

function mergeByKey(localItems, remoteItems, getKey, getTimestamp) {
  const merged = new Map();

  for (const item of [...(remoteItems || []), ...(localItems || [])]) {
    const key = getKey(item);
    if (!key) {
      continue;
    }

    const current = merged.get(key);
    if (!current) {
      merged.set(key, item);
      continue;
    }

    if (getTimestamp(item) >= getTimestamp(current)) {
      merged.set(key, item);
    }
  }

  return Array.from(merged.values());
}

function mergeSyncSnapshots(localSnapshot, remoteSnapshot) {
  const mergedCategories = mergeByKey(
    localSnapshot?.categories || [],
    remoteSnapshot?.categories || [],
    (item) => String(item?.id || ""),
    (item) => getItemTimestamp(item)
  ).sort((a, b) => Number(a.sortOrder || 0) - Number(b.sortOrder || 0));

  const mergedRecurring = mergeByKey(
    localSnapshot?.recurring || [],
    remoteSnapshot?.recurring || [],
    (item) => String(item?.id || ""),
    (item) => getItemTimestamp(item)
  ).sort((a, b) => {
    const monthCompare = String(a.startMonth || "").localeCompare(String(b.startMonth || ""));
    if (monthCompare !== 0) {
      return monthCompare;
    }
    return getItemTimestamp(a) - getItemTimestamp(b);
  });

  const mergedDailyEntries = mergeByKey(
    localSnapshot?.dailyEntries || [],
    remoteSnapshot?.dailyEntries || [],
    getDailyEntryMergeKey,
    (item) => getItemTimestamp(item)
  ).sort((a, b) => getItemTimestamp(a) - getItemTimestamp(b));

  const mergedLogs = Array.from(
    new Map(
      [...(remoteSnapshot?.inputLogs || []), ...(localSnapshot?.inputLogs || [])].map((item) => [getLogMergeKey(item), item])
    ).values()
  ).sort((a, b) => getItemTimestamp(a, ["loggedAt"]) - getItemTimestamp(b, ["loggedAt"]));

  return {
    version: 2,
    exportedAt: new Date().toISOString(),
    categories: mergedCategories,
    recurring: mergedRecurring,
    dailyEntries: mergedDailyEntries,
    inputLogs: mergedLogs
  };
}

// ─── CSV parser ──────────────────────────────────────────────────────────────

function parseCsvText(csvText) {
  let text = csvText.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  const lines = text.split("\n");
  if (!lines.length) return [];

  function parseRow(line) {
    const fields = [];
    let i = 0;
    while (i < line.length) {
      if (line[i] === '"') {
        let field = "";
        i++;
        while (i < line.length) {
          if (line[i] === '"' && line[i + 1] === '"') { field += '"'; i += 2; }
          else if (line[i] === '"') { i++; break; }
          else { field += line[i++]; }
        }
        fields.push(field);
        if (line[i] === ",") i++;
      } else {
        const end = line.indexOf(",", i);
        if (end === -1) { fields.push(line.slice(i)); i = line.length; }
        else { fields.push(line.slice(i, end)); i = end + 1; }
      }
    }
    return fields;
  }

  const headers = parseRow(lines[0]).map((h) => h.toLowerCase().trim());
  const rows = [];
  for (let r = 1; r < lines.length; r++) {
    const line = lines[r].trim();
    if (!line) continue;
    const fields = parseRow(lines[r]);
    const obj = {};
    headers.forEach((h, i) => { obj[h] = fields[i] ?? ""; });
    rows.push(obj);
  }
  return rows;
}

function validateCsvRows(rows) {
  const headers = new Set(Object.keys(rows[0] || {}));
  const isBackupFormat = headers.has("record_scope") || headers.has("scope");
  const valid = isBackupFormat
    ? headers.has("type") && headers.has("title") && headers.has("amount")
    : headers.has("date") && headers.has("type") && headers.has("title") && (headers.has("price") || headers.has("amount"));
  const invalid = () => {
    const error = new Error("CSV_FORMAT_INVALID");
    error.code = "CSV_FORMAT_INVALID";
    throw error;
  };
  if (!valid) invalid();

  rows.forEach((row) => {
    const title = String(row.title || "").trim();
    const type = String(row.type || "").trim().toLowerCase();
    const amount = Number(String(row.amount ?? row.price ?? "").replace(/[，,\s￥¥$]/g, ""));
    if (!title || !["fee", "income", "investment", "expense"].includes(type) || !Number.isFinite(amount) || amount < 0) {
      invalid();
    }
    if (isBackupFormat) {
      const scope = String(row.record_scope || row.scope || "").trim().toLowerCase();
      const date = scope === "monthly" ? String(row.start_month || "").trim() : String(row.entry_date || "").trim();
      const datePattern = scope === "monthly" ? /^\d{4}-\d{2}$/ : /^\d{4}-\d{2}-\d{2}$/;
      if (!["daily", "monthly"].includes(scope) || !datePattern.test(date)) invalid();
    } else if (!/^\d{4}-\d{2}-\d{2}$/.test(String(row.date || "").trim())) {
      invalid();
    }
  });
}

// ─── Public API ───────────────────────────────────────────────────────────────

export function createAndroidApi() {
  return {
    // ── Entry ──────────────────────────────────────────────────────────────

    entry: {
      async add(input) {
        const db = await getDb();
        const type = input.type === "income" ? "income" : "fee";
        const entryDate = input.entryDate || todayISO();
        const amount = Number(input.amount ?? 0);
        const categoryId = type === "fee" ? (input.categoryId || "other") : null;

        const res = await db.run(
          `INSERT INTO daily_entries(sync_id, type, title, amount, entry_date, category_id, note, created_at, updated_at)
           VALUES (?,?,?,?,?,?,?,?,?)`,
          [createSyncId(), type, String(input.title || "").trim(), amount, entryDate, categoryId, input.note || "", nowIso(), nowIso()]
        );

        if (type === "fee") {
          await db.run(
            `INSERT INTO input_logs(source, action, type, title, amount, target_date, category_id, note)
             VALUES ('daily','add',?,?,?,?,?,?)`,
            [type, String(input.title || "").trim(), amount, entryDate, categoryId, input.note || ""]
          );
        }
        return { id: res.changes?.lastId };
      },

      async update(input) {
        const db = await getDb();
        const existingResult = await db.query(
          `SELECT type, title, amount, entry_date AS entryDate, category_id AS categoryId, note
           FROM daily_entries WHERE id=?`,
          [input.id]
        );
        const before = existingResult.values?.[0] || null;
        const type = input.type === "income" ? "income" : "fee";
        const categoryId = type === "fee" ? (input.categoryId || "other") : null;
        const after = {
          type,
          title: String(input.title || "").trim(),
          amount: Number(input.amount ?? 0),
          entryDate: input.entryDate || todayISO(),
          categoryId,
          note: input.note || ""
        };
        const updateResult = await db.run(
           `UPDATE daily_entries SET type=?, title=?, amount=?, entry_date=?, category_id=?, note=?, updated_at=? WHERE id=?`,
          [after.type, after.title, after.amount, after.entryDate, after.categoryId, after.note, nowIso(), input.id]
        );
        if (before && Number(updateResult.changes?.changes || 0) > 0) {
          await db.run(
            `INSERT INTO input_logs(source, action, type, title, amount, target_date, category_id, note, payload_json)
             VALUES ('daily','update',?,?,?,?,?,?,?)`,
            [
              after.type,
              after.title,
              after.amount,
              after.entryDate,
              after.categoryId,
              after.note,
              JSON.stringify({ before, after })
            ]
          );
        }
        return { id: input.id };
      },

      async delete({ id }) {
        const db = await getDb();
        await db.run("DELETE FROM daily_entries WHERE id=?", [id]);
        return { id };
      },

      async deleteAllData() {
        const db = await getDb();
        await db.run("DELETE FROM input_logs");
        await db.run("DELETE FROM daily_entries");
        await db.run("DELETE FROM category_targets");
        writeRecurring([]);
        writeCategories(DEFAULT_CATEGORIES.map((category) => ({ ...category })));
        return { ok: true };
      },

      async list({ month, filterType, categoryId, fromDate, toDate } = {}) {
        const db = await getDb();
        const conditions = [];
        const params = [];

        if (month) {
          const from = fromDate && fromDate > monthStart(month) ? fromDate : monthStart(month);
          const to   = toDate   && toDate   < monthEnd(month)   ? toDate   : monthEnd(month);
          conditions.push("entry_date >= ?", "entry_date <= ?");
          params.push(from, to);
        }
        if (filterType && filterType !== "all") {
          conditions.push("type = ?");
          params.push(filterType);
        }
        if (categoryId && categoryId !== "all") {
          conditions.push("category_id = ?");
          params.push(categoryId);
        }

        const where = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";
        const res = await db.query(
          `SELECT id, type, title, amount, entry_date AS entryDate, category_id AS categoryId, note, created_at AS createdAt
           , sync_id AS syncId, updated_at AS updatedAt
           FROM daily_entries ${where} ORDER BY entry_date DESC, id DESC`,
          params
        );
        return res.values || [];
      },

      async importCsv({ csvText, fileName = "" }) {
        if (!csvText) throw new Error("CSV text is required");
        const rows = parseCsvText(csvText);

        if (!rows.length) {
          const error = new Error("CSV_FORMAT_INVALID");
          error.code = "CSV_FORMAT_INVALID";
          throw error;
        }
        validateCsvRows(rows);

        const db = await getDb();
        let importedCount = 0;
        const categories = readCategories();
        const catMap = new Map(categories.map((category) => [
          String(category.id || "").toLowerCase(),
          category
        ]));
        const recurringItems = readRecurring();
        const recurringKeys = new Set(recurringItems.map((item) => [
          item.type,
          item.title,
          Number(item.amount || 0),
          item.startMonth,
          item.endMonth || "",
          item.categoryId || ""
        ].join("::")));
        const dailyContentKey = (item) => [
          item.type || "",
          item.title || "",
          Number(item.amount || 0),
          item.entryDate || "",
          item.categoryId || "",
          item.note || ""
        ].join("::");
        const existingDailyContentKeys = new Set((await db.query(
          `SELECT type, title, amount, entry_date AS entryDate, category_id AS categoryId, note
           FROM daily_entries`
        )).values?.map(dailyContentKey) || []);
        const scopedRows = rows.some((row) => String(row.record_scope || row.scope || "").trim());

        for (let i = 0; i < rows.length; i++) {
          const row = rows[i];
          const rawType = String(row.type || "").toLowerCase().trim();
          const type = rawType === "income" ? "income" : "fee";
          const title = String(row.title || "").trim();
          if (!title) throw new Error(`Row ${i + 1}: title is required`);

          const amountText = String(row.price ?? row.amount ?? "0").replace(/[，,\s￥¥$]/g, "");
          const amount = Number(amountText);
          if (!Number.isFinite(amount) || amount < 0) throw new Error(`Row ${i + 1}: invalid amount`);

          const categoryIdFromFile = String(row.category_id || row.categoryId || "").trim();
          const categoryName = String(
            row.category || row.category_name_en || row.category_name_jp || categoryIdFromFile || "other"
          ).trim();
          let categoryId = categoryIdFromFile || normalizeCategoryId(categoryName) || "other";
          if (type === "income") categoryId = null;
          const existingCategory = categoryId
            ? catMap.get(String(categoryId).toLowerCase())
            : null;
          if (existingCategory) {
            categoryId = existingCategory.id;
          } else if (categoryId) {
            const newCat = {
              id: categoryId,
              nameJp: String(row.category_name_jp || categoryName),
              nameEn: String(row.category_name_en || categoryName),
              nameDe: String(row.category_name_de || categoryName),
              icon: String(row.category_icon || "🏷️"),
              sortOrder: (categories.length + 1) * 10,
              isActive: 1,
              updatedAt: nowIso()
            };
            categories.push(newCat);
            catMap.set(String(categoryId).toLowerCase(), newCat);
          }

          const scope = String(row.record_scope || row.scope || "").trim().toLowerCase();
          const isMonthly = scope === "monthly" || (!scopedRows && Boolean(row.start_month || row.startMonth));
          if (isMonthly) {
            const startMonth = String(row.start_month || row.startMonth || row.entry_date || "").trim();
            const endMonth = String(row.end_month || row.endMonth || "").trim() || null;
            if (!/^\d{4}-\d{2}$/.test(startMonth)) {
              throw new Error(`Row ${i + 1}: invalid start month "${startMonth}"`);
            }
            if (endMonth && !/^\d{4}-\d{2}$/.test(endMonth)) {
              throw new Error(`Row ${i + 1}: invalid end month "${endMonth}"`);
            }
            if (endMonth && startMonth > endMonth) {
              throw new Error(`Row ${i + 1}: start month is after end month`);
            }
            const recurringType = type;
            const recurringKey = [
              recurringType,
              title,
              amount,
              startMonth,
              endMonth || "",
              categoryId || ""
            ].join("::");
            if (!recurringKeys.has(recurringKey)) {
              const timestamp = String(row.created_at || row.createdAt || row.updated_at || nowIso()).trim();
              recurringItems.push({
                id: String(row.id || `r-${Date.now()}-${i}`),
                type: recurringType,
                categoryId: recurringType === "fee" ? (categoryId || "other") : null,
                title,
                amount,
                note: String(row.note || row.description || ""),
                startMonth,
                endMonth,
                isSalary: false,
                createdAt: timestamp,
                updatedAt: String(row.updated_at || row.updatedAt || timestamp).trim()
              });
              recurringKeys.add(recurringKey);
              importedCount++;
            }
            continue;
          }

          const entryDate = String(row.entry_date || row.date || row.entryDate || "").trim();
          if (!/^\d{4}-\d{2}-\d{2}$/.test(entryDate)) throw new Error(`Row ${i + 1}: invalid date "${entryDate}"`);

          const note = row.description || row.note || "";
          const dailyKey = dailyContentKey({
            type,
            title,
            amount,
            entryDate,
            categoryId: type === "fee" ? categoryId : null,
            note
          });
          if (existingDailyContentKeys.has(dailyKey)) continue;
          existingDailyContentKeys.add(dailyKey);

          const syncId = String(row.sync_id || row.syncId || createSyncId()).trim();
          const createdAt = String(row.created_at || row.createdAt || nowIso()).trim();
          const updatedAt = String(row.updated_at || row.updatedAt || createdAt).trim();
          await db.run(
            `INSERT INTO daily_entries(sync_id, type, title, amount, entry_date, category_id, note, created_at, updated_at)
             VALUES (?,?,?,?,?,?,?,?,?)`,
            [syncId, type, title, amount, entryDate, type === "fee" ? categoryId : null, note, createdAt, updatedAt]
          );
          importedCount++;
        }

        writeCategories(categories);
        writeRecurring(recurringItems);
        await db.run(
          `INSERT INTO input_logs(source, action, type, title, amount, target_date, note)
           VALUES (?,?,?,?,?,?,?)`,
          ["daily", "import", "fee", fileName ? `CSV Import: ${fileName}` : "CSV Import", 0, todayISO(), `daily (${importedCount} rows)`]
        );
        return { importedCount };
      },

      async exportCsv({ scope = "all" } = {}) {
        const selectedScope = scope === "monthly" ? "monthly" : scope === "daily" ? "daily" : "all";
        const db = await getDb();
        const categories = Object.fromEntries(readCategories().map((category) => [category.id, category]));
        const dailyRows = selectedScope === "monthly" ? [] : (await db.query(
          `SELECT id, sync_id AS syncId, type, title, amount, entry_date AS entryDate,
                  category_id AS categoryId, note, created_at AS createdAt, updated_at AS updatedAt
           FROM daily_entries ORDER BY entry_date ASC, id ASC`
        )).values || [];
        const recurringRows = selectedScope === "daily" ? [] : readRecurring();
        const rows = [
          ...dailyRows.map((item) => {
            const category = item.categoryId ? categories[item.categoryId] : null;
            return {
              record_scope: "daily",
              id: item.id,
              sync_id: item.syncId || "",
              type: item.type,
              title: item.title,
              amount: item.amount,
              entry_date: item.entryDate,
              category_id: item.categoryId || "",
              category_name_jp: category?.nameJp || "",
              category_name_en: category?.nameEn || "",
              category_icon: category?.icon || "",
              note: item.note || "",
              created_at: item.createdAt || "",
              updated_at: item.updatedAt || item.createdAt || ""
            };
          }),
          ...recurringRows.map((item) => {
            const category = item.categoryId ? categories[item.categoryId] : null;
            return {
              record_scope: "monthly",
              id: item.id,
              type: item.type,
              title: item.title,
              amount: item.amount,
              start_month: item.startMonth,
              end_month: item.endMonth || "",
              category_id: item.categoryId || "",
              category_name_jp: category?.nameJp || "",
              category_name_en: category?.nameEn || "",
              category_icon: category?.icon || "",
              created_at: item.createdAt || "",
              updated_at: item.updatedAt || item.createdAt || ""
            };
          })
        ];
        const result = {
          scope: selectedScope,
          rowCount: rows.length,
          filename: `amm-${selectedScope}-backup-${todayISO()}.csv`,
          csvText: buildBackupCsv(rows)
        };
        await db.run(
          `INSERT INTO input_logs(source, action, type, title, amount, target_date, note)
           VALUES (?,?,?,?,?,?,?)`,
          ["daily", "export", "fee", "CSV Export", 0, todayISO(), `${selectedScope} (${result.rowCount} rows)`]
        );
        return result;
      }
    },

    // ── Category ───────────────────────────────────────────────────────────

    category: {
      async list() {
        return readCategories();
      },
      async add(input) {
        const categories = readCategories();
        const jpName = input.nameJp || input.nameJa || "";
        const id = normalizeCategoryId(jpName || input.nameEn || input.id) || `cat-${Date.now()}`;
        if (categories.find((c) => c.id === id)) throw new Error("Category ID already exists");
        const maxSort = categories.reduce((m, c) => Math.max(m, c.sortOrder || 0), 0);
        const newCat = {
          id,
          nameJp: String(jpName || "").trim(),
          nameEn: String(input.nameEn || "").trim(),
          nameDe: String(input.nameDe || "").trim(),
          icon: String(input.icon || "📦").trim(),
          sortOrder: maxSort + 10,
          isActive: 1,
          updatedAt: nowIso()
        };
        categories.push(newCat);
        writeCategories(categories);
        return newCat;
      },
      async update(input) {
        const categories = readCategories();
        const idx = categories.findIndex((c) => c.id === input.id);
        if (idx === -1) throw new Error("Category not found");
        const normalizedInput = { ...input };
        if (!normalizedInput.nameJp && normalizedInput.nameJa) {
          normalizedInput.nameJp = normalizedInput.nameJa;
        }
        categories[idx] = { ...categories[idx], ...normalizedInput, updatedAt: nowIso() };
        writeCategories(categories);
        return categories[idx];
      },
      async delete({ id }) {
        let categories = readCategories();
        categories = categories.filter((c) => c.id !== id);
        writeCategories(categories);
        const db = await getDb();
        await db.run("UPDATE daily_entries SET category_id='other' WHERE category_id=?", [id]);
        return { id };
      },
      async reorder({ ids }) {
        const categories = readCategories();
        const sorted = ids
          .map((id, i) => {
            const cat = categories.find((c) => c.id === id);
            return cat ? { ...cat, sortOrder: (i + 1) * 10, updatedAt: nowIso() } : null;
          })
          .filter(Boolean);
        const rest = categories.filter((c) => !ids.includes(c.id));
        writeCategories([...sorted, ...rest]);
        return sorted;
      }
    },

    // ── Recurring ──────────────────────────────────────────────────────────

    recurring: {
      async list() {
        return readRecurring().sort((a, b) => {
          const mc = a.startMonth.localeCompare(b.startMonth);
          return mc !== 0 ? mc : String(a.createdAt || "").localeCompare(String(b.createdAt || ""));
        });
      },
      async add(input) {
        validateRecurringMonthRange(input.startMonth, input.endMonth || null);
        const items = readRecurring();
        const frequency = String(input.frequency || "monthly").trim().toLowerCase() === "annual" ? "annual" : "monthly";
        const newItem = {
          id: `r-${Date.now()}`,
          type: input.type === "income" ? "income" : "fee",
          categoryId: input.type === "fee" ? String(input.categoryId || "other") : null,
          title: String(input.title || "").trim(),
          amount: Number(input.amount ?? 0),
          frequency,
          note: String(input.note || ""),
          startMonth: input.startMonth,
          endMonth: input.endMonth || null,
          isSalary: Boolean(input.isSalary),
          createdAt: nowIso(),
          updatedAt: nowIso()
        };
        items.push(newItem);
        writeRecurring(items);
        return newItem;
      },
      async update(input) {
        validateRecurringMonthRange(input.startMonth, input.endMonth || null);
        const items = readRecurring();
        const idx = items.findIndex((r) => r.id === input.id);
        if (idx === -1) throw new Error("Recurring item not found");
        const before = { ...items[idx] };
        const frequency = String(input.frequency || "monthly").trim().toLowerCase() === "annual" ? "annual" : "monthly";
        items[idx] = {
          ...items[idx],
          type: input.type === "income" ? "income" : "fee",
          categoryId: input.type === "fee" ? String(input.categoryId || "other") : null,
          title: String(input.title || "").trim(),
          amount: Number(input.amount ?? 0),
          frequency,
          note: String(input.note || ""),
          isSalary: Boolean(input.isSalary),
          startMonth: input.startMonth,
          endMonth: input.endMonth || null,
          updatedAt: nowIso()
        };
        writeRecurring(items);
        const updatedItem = items[idx];
        const db = await getDb();
        await db.run(
          `INSERT INTO input_logs(source, action, type, title, amount, target_date, category_id, note, payload_json)
           VALUES ('monthly','update',?,?,?,?,?,?,?)`,
          [
            updatedItem.type === "income" ? "income" : "fee",
            updatedItem.title,
            Number(updatedItem.amount || 0),
            `${updatedItem.startMonth}-01`,
            updatedItem.type === "fee" ? updatedItem.categoryId || "other" : null,
            updatedItem.note || "",
            JSON.stringify({ before, after: updatedItem })
          ]
        );
        return updatedItem;
      },
      async delete({ id }) {
        const items = readRecurring();
        const next = items.filter((item) => String(item.id) !== String(id));
        if (next.length === items.length) {
          throw new Error("Recurring item not found");
        }
        writeRecurring(next);
        return { id };
      }
    },

    // ── History ────────────────────────────────────────────────────────────

    history: {
      async list({ limit = 200 } = {}) {
        const db = await getDb();
        const res = await db.query(
          `SELECT id, source, action, type, title, amount, target_date AS entryDate,
                  category_id AS categoryId, note, payload_json AS payloadJson, logged_at AS loggedAt
           FROM input_logs ORDER BY logged_at DESC, id DESC LIMIT ?`,
          [limit]
        );
        return (res.values || []).map((r) => ({ ...r, source: r.source || "daily" }));
      },

      async delete({ id } = {}) {
        if (!Number.isInteger(Number(id)) || Number(id) <= 0) {
          throw new Error("History id is required");
        }
        const db = await getDb();
        await db.run("DELETE FROM input_logs WHERE id=?", [Number(id)]);
        return { id: Number(id) };
      }
    },

    // ── Summary ────────────────────────────────────────────────────────────

    summary: {
      async month({ month, categoryId, fromDate, toDate, salaryOnly } = {}) {
        if (!month) return { fee: 0, income: 0, dailyFee: 0, dailyIncome: 0, recurringFee: 0, recurringIncome: 0 };
        const db = await getDb();

        const from = fromDate && fromDate > monthStart(month) ? fromDate : monthStart(month);
        const to   = toDate   && toDate   < monthEnd(month)   ? toDate   : monthEnd(month);
        const noDateOverlap = from > to;

        const catFilter = categoryId ? "AND category_id=?" : "";
        const params = [from, to, ...(categoryId ? [categoryId] : [])];

        const dailyFeeRes = await db.query(
          `SELECT COALESCE(SUM(amount),0) AS total FROM daily_entries WHERE type='fee' AND entry_date>=? AND entry_date<=? ${catFilter}`,
          params
        );
        const dailyIncomeRes = await db.query(
          `SELECT COALESCE(SUM(amount),0) AS total FROM daily_entries WHERE type='income' AND entry_date>=? AND entry_date<=? ${catFilter}`,
          params
        );

        const dailyFee = dailyFeeRes.values?.[0]?.total || 0;
        const dailyIncome = dailyIncomeRes.values?.[0]?.total || 0;
        const recurringFee = noDateOverlap ? 0 : sumRecurringByType(month, "fee", categoryId || null);
        const recurringIncome = categoryId ? 0 : sumRecurringByType(month, "income");
        const recurringSalary = noDateOverlap ? 0 : sumRecurringSalary(month);
        const salaryTotal = Number(recurringSalary || 0);

        if (salaryOnly) {
          return {
            fee: dailyFee + recurringFee,
            income: salaryTotal,
            balance: salaryTotal - (dailyFee + recurringFee),
            dailyFee,
            dailyIncome: 0,
            recurringFee,
            recurringIncome: salaryTotal,
            salary: salaryTotal
          };
        }

        return {
          fee: dailyFee + recurringFee,
          income: dailyIncome + recurringIncome,
          balance: (dailyIncome + recurringIncome) - (dailyFee + recurringFee),
          dailyFee,
          dailyIncome,
          recurringFee,
          recurringIncome,
          salary: salaryTotal
        };
      },

      async range({ fromMonth, toMonth, categoryId, fromDate, toDate, salaryOnly } = {}) {
        if (!fromMonth || !toMonth) return [];
        const results = [];
        let m = fromMonth;
        while (m <= toMonth) {
          const summary = await this.month({ month: m, categoryId, fromDate, toDate, salaryOnly });
          results.push({ month: m, ...summary });
          const [y, mo] = m.split("-").map(Number);
          const next = new Date(y, mo, 1);
          m = `${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, "0")}`;
        }
        return results;
      },

      // ── Targets ───────────────────────────────────────────────────────────
      targets: {
        async get(monthOrObj = {}) {
          const month = typeof monthOrObj === "string" ? monthOrObj : (monthOrObj && monthOrObj.month);
          validateMonthValue(month, "month");
          const db = await getDb();
          const res = await db.query(
            `SELECT category_id AS categoryId, amount FROM category_targets WHERE month = ?`,
            [String(month)]
          );
          return (res.values || []).map((r) => ({ categoryId: r.categoryId, amount: Number(r.amount || 0) }));
        },
        async save({ month, targets = {} } = {}) {
          validateMonthValue(month, "month");
          const db = await getDb();
          await db.run(`DELETE FROM category_targets WHERE month = ?`, [String(month)]);
          const entries = Object.entries(targets || {});
          for (let i = 0; i < entries.length; i++) {
            const [categoryId, amount] = entries[i];
            await db.run(
              `INSERT INTO category_targets(month, category_id, amount, updated_at) VALUES (?,?,?,?)`,
              [String(month), String(categoryId), Number(amount || 0), nowIso()]
            );
          }
          return { ok: true };
        }
      },

      async categoryBreakdown({ month, locale = "jp" } = {}) {
        if (!month) return [];
        const db = await getDb();
        const categoryMap = new Map(readCategories().map((item) => [item.id, item]));
        const totals = new Map();
        const actualTotals = new Map();
        const res = await db.query(
          `SELECT category_id AS categoryId, COALESCE(SUM(amount),0) AS total
           FROM daily_entries
           WHERE type='fee' AND entry_date>=? AND entry_date<=?
           GROUP BY category_id ORDER BY total DESC`,
          [monthStart(month), monthEnd(month)]
        );

        (res.values || []).forEach((row) => {
          const key = String(row.categoryId || "other");
          const current = totals.get(key) || 0;
          totals.set(key, current + Number(row.total || 0));
          actualTotals.set(key, (actualTotals.get(key) || 0) + Number(row.total || 0));
        });

        readRecurring().forEach((item) => {
          if (item.type !== "fee" || !isRecurringActiveInMonth(item, month)) {
            return;
          }
          const key = String(item.categoryId || "other");
          const current = totals.get(key) || 0;
          totals.set(key, current + Number(item.amount || 0));
        });

        return Array.from(totals.entries())
          .map(([categoryId, total]) => {
            const category = categoryMap.get(categoryId) || null;
            return {
              categoryId,
              total,
              actualTotal: actualTotals.get(categoryId) || 0,
              recurringTotal: total - (actualTotals.get(categoryId) || 0),
              categoryDisplay: pickCategoryLabel(category, locale),
              categoryIcon: category?.icon || "🏷️"
            };
          })
          .sort((a, b) => b.total - a.total);
      },

      async categoryTrend({ fromMonth, toMonth, locale = "jp" } = {}) {
        if (!fromMonth || !toMonth) return [];
        const db = await getDb();
        const categoryMap = new Map(readCategories().map((item) => [item.id, item]));
        const totals = new Map();
        const actualTotals = new Map();
        const res = await db.query(
          `SELECT substr(entry_date,1,7) AS month, category_id AS categoryId, COALESCE(SUM(amount),0) AS total
           FROM daily_entries
           WHERE type='fee' AND entry_date>=? AND entry_date<=?
           GROUP BY substr(entry_date,1,7), category_id ORDER BY month ASC`,
          [monthStart(fromMonth), monthEnd(toMonth)]
        );

        (res.values || []).forEach((row) => {
          const key = `${row.month}::${String(row.categoryId || "other")}`;
          const current = totals.get(key) || 0;
          totals.set(key, current + Number(row.total || 0));
          actualTotals.set(key, (actualTotals.get(key) || 0) + Number(row.total || 0));
        });

        const recurringItems = readRecurring();
        let monthCursor = fromMonth;
        while (monthCursor <= toMonth) {
          recurringItems.forEach((item) => {
            if (item.type !== "fee" || !isRecurringActiveInMonth(item, monthCursor)) {
              return;
            }
            const categoryId = String(item.categoryId || "other");
            const key = `${monthCursor}::${categoryId}`;
            const current = totals.get(key) || 0;
            totals.set(key, current + Number(item.amount || 0));
          });
          const [y, m] = monthCursor.split("-").map(Number);
          const next = new Date(y, m, 1);
          monthCursor = `${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, "0")}`;
        }

        return Array.from(totals.entries())
          .map(([compositeKey, total]) => {
            const [month, categoryId] = compositeKey.split("::");
            const category = categoryMap.get(categoryId) || null;
            return {
              month,
              categoryId,
              total,
              actualTotal: actualTotals.get(compositeKey) || 0,
              recurringTotal: total - (actualTotals.get(compositeKey) || 0),
              categoryDisplay: pickCategoryLabel(category, locale),
              categoryIcon: category?.icon || "🏷️"
            };
          })
          .sort((a, b) => {
            const monthCompare = a.month.localeCompare(b.month);
            if (monthCompare !== 0) {
              return monthCompare;
            }
            return b.total - a.total;
          });
      },

      async cachePath() {
        return null; // Android has no file-based cache
      }
    },

    // ── Sync ──────────────────────────────────────────────────────────────

    sync: {
      async serverInfo({ desktopUrl } = {}) {
        const trimmed = String(desktopUrl || "").trim();
        if (!trimmed) {
          return null;
        }

        const baseUrl = normalizeDesktopUrl(trimmed);
        const info = await fetchJson(`${baseUrl}/sync/ping`, { method: "GET" });
        const urls = Array.isArray(info?.urls) && info.urls.length > 0 ? info.urls : [baseUrl];

        return {
          running: Boolean(info?.ok),
          port: 30303,
          urls
        };
      },

      async exportData() {
        return exportLocalSyncData();
      },

      async importData(payload) {
        return importLocalSyncData(payload);
      },

      async pushToDesktop({ desktopUrl }) {
        const baseUrl = normalizeDesktopUrl(desktopUrl);
        const payload = await exportLocalSyncData();
        return fetchJson(`${baseUrl}/sync/import`, {
          method: "POST",
          body: JSON.stringify(payload)
        });
      },

      async pullFromDesktop({ desktopUrl }) {
        const baseUrl = normalizeDesktopUrl(desktopUrl);
        const snapshot = await fetchJson(`${baseUrl}/sync/export`, { method: "GET" });
        const imported = await importLocalSyncData(snapshot);
        return { ok: true, imported };
      },

      async syncNow({ desktopUrl }) {
        const baseUrl = normalizeDesktopUrl(desktopUrl);
        await fetchJson(`${baseUrl}/sync/ping`, { method: "GET" });
        const localSnapshot = await exportLocalSyncData();
        const remoteSnapshot = await fetchJson(`${baseUrl}/sync/export`, { method: "GET" });
        const mergedSnapshot = mergeSyncSnapshots(localSnapshot, remoteSnapshot);
        const pushed = await fetchJson(`${baseUrl}/sync/import`, {
          method: "POST",
          body: JSON.stringify(mergedSnapshot)
        });
        const imported = await importLocalSyncData(mergedSnapshot);
        return { ok: true, pushed, pulled: { ok: true, imported }, mergedSnapshot };
      }
    }
  };
}
