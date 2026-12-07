const KEY = "siteIconCache";
const HOUR = 60 * 60 * 1000;
const WEEK = 7 * 24 * HOUR;

export type IconStatus = "ok" | "failed" | null;

interface IconRecord {
  s: number;
  ok: boolean;
  fails?: number;
  time: number;
}

type IconRecords = { [hash: string]: IconRecord };

function fingerprint(site: string) {
  let hash = 0;
  for (const char of site) {
    hash = (hash * 31 + (char.codePointAt(0) ?? 0)) >>> 0;
  }
  return hash % 256;
}

function readRecords(): IconRecords {
  try {
    const records: unknown = JSON.parse(localStorage.getItem(KEY) ?? "{}");
    return records && typeof records === "object" && !Array.isArray(records)
      ? (records as IconRecords)
      : {};
  } catch {
    return {};
  }
}

function writeRecords(records: IconRecords) {
  try {
    localStorage.setItem(KEY, JSON.stringify(records));
  } catch {
    return;
  }
}

function findRecord(records: IconRecords, hash: string, site: string) {
  const record = records[hash];
  if (
    !record ||
    typeof record !== "object" ||
    record.s !== fingerprint(site) ||
    typeof record.ok !== "boolean"
  ) {
    return null;
  }
  return record;
}

function failCount(record: IconRecord) {
  return typeof record.fails === "number" ? record.fails : 1;
}

export function iconStatus(hash: string, site: string): IconStatus {
  const record = findRecord(readRecords(), hash, site);
  if (!record) {
    return null;
  }
  if (record.ok) {
    return "ok";
  }
  const retry = failCount(record) >= 2 ? WEEK : HOUR;
  const age = Date.now() - record.time;
  return age >= 0 && age < retry ? "failed" : null;
}

export function rememberIcon(hash: string, site: string, ok: boolean) {
  const records = readRecords();
  const record = findRecord(records, hash, site);
  if (ok && record?.ok) {
    return;
  }
  records[hash] = ok
    ? { s: fingerprint(site), ok, time: Date.now() }
    : {
        s: fingerprint(site),
        ok,
        fails: record && !record.ok ? failCount(record) + 1 : 1,
        time: Date.now(),
      };
  writeRecords(records);
}

export function clearIconCache() {
  try {
    localStorage.removeItem(KEY);
  } catch {
    return;
  }
}
