const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

const html = fs.readFileSync("Excelencia_4ESO.html", "utf8");
const start = html.indexOf("function decideProfileSyncAction(");
const end = html.indexOf("// La nube es una entrada externa", start);
assert.ok(start >= 0 && end > start, "No se encontró la decisión de sincronización.");
const sandbox = { Date, Number };
vm.runInNewContext(html.slice(start, end) + "\nthis.decide=decideProfileSyncAction;", sandbox);
const decide = sandbox.decide;

test("la decisión por versión remota no compara relojes de dispositivos", () => {
  const cases = [
    ["remote without baseline and no local data", { remoteExists: true, hasLocalData: false, hasBaseline: false, isDirty: false, remoteUpdatedAt: "2027-01-01T10:00:00Z" }, "download"],
    ["remote without baseline and local data", { remoteExists: true, hasLocalData: true, hasBaseline: false, isDirty: false, remoteUpdatedAt: "2027-01-01T10:00:00Z" }, "conflict"],
    ["remote without baseline and dirty local data", { remoteExists: true, hasLocalData: true, hasBaseline: false, isDirty: true, remoteUpdatedAt: "2027-01-01T10:00:00Z" }, "conflict"],
    ["remote timestamp invalid", { remoteExists: true, hasLocalData: false, hasBaseline: true, baselineVersion: "2027-01-01T10:00:00Z", remoteUpdatedAt: "invalid", isDirty: false }, "conflict"],
    ["baseline invalid", { remoteExists: true, hasLocalData: true, hasBaseline: true, baselineVersion: "invalid", remoteUpdatedAt: "2027-01-01T10:00:00Z", isDirty: false }, "conflict"],
    ["remote changed while local dirty", { remoteExists: true, hasLocalData: true, hasBaseline: true, baselineVersion: "2027-01-01T10:00:00Z", remoteUpdatedAt: "2027-01-02T10:00:00Z", isDirty: true }, "conflict"],
    ["remote changed while local clean", { remoteExists: true, hasLocalData: true, hasBaseline: true, baselineVersion: "2027-01-01T10:00:00Z", remoteUpdatedAt: "2027-01-02T10:00:00Z", isDirty: false }, "download"],
    ["same remote baseline with local changes", { remoteExists: true, hasLocalData: true, hasBaseline: true, baselineVersion: "2027-01-01T10:00:00Z", remoteUpdatedAt: "2027-01-01T10:00:00Z", isDirty: true }, "upload"],
    ["same remote baseline and local clean", { remoteExists: true, hasLocalData: true, hasBaseline: true, baselineVersion: "2027-01-01T10:00:00Z", remoteUpdatedAt: "2027-01-01T10:00:00Z", isDirty: false }, "current"],
    ["same baseline but no local data", { remoteExists: true, hasLocalData: false, hasBaseline: true, baselineVersion: "2027-01-01T10:00:00Z", remoteUpdatedAt: "2027-01-01T10:00:00Z", isDirty: false }, "download"],
    ["no remote but baseline exists", { remoteExists: false, hasLocalData: true, hasBaseline: true, isDirty: true }, "conflict"],
    ["new local data without remote", { remoteExists: false, hasLocalData: true, hasBaseline: false, isDirty: true }, "upload"],
    ["empty local and no remote", { remoteExists: false, hasLocalData: false, hasBaseline: false, isDirty: false }, "empty"],
    ["local data without baseline and without dirty marker", { remoteExists: false, hasLocalData: true, hasBaseline: false, isDirty: false }, "conflict"]
  ];
  for (const [name, input, expected] of cases) assert.equal(decide(input), expected, name);
});

test("syncNow valida cuenta, copia histórica y datos locales antes de consultar Supabase", () => {
  const a = html.indexOf("async function syncNow()");
  const b = html.indexOf("function reviewLegacyScheduleRepairBackup()", a);
  assert.ok(a >= 0 && b > a, "No se encontró syncNow.");
  const source = html.slice(a, b);
  const remoteRead = source.indexOf(".from('excelencia_profiles').select('payload,updated_at')");
  assert.ok(remoteRead > 0);
  for (const guard of [
    "if(boundUserId&&boundUserId!==authUserId)",
    "if(legacyScheduleRepairDetected&&!legacyScheduleRepairReviewed)",
    "if(!isValidProfilePayload(local))"
  ]) assert.ok(source.indexOf(guard) >= 0 && source.indexOf(guard) < remoteRead, guard + " debe ocurrir antes de la red.");
});

test("syncNow detecta cambios de perfil, sesión y edición durante la lectura", () => {
  const a = html.indexOf("async function syncNow()");
  const b = html.indexOf("function reviewLegacyScheduleRepairBackup()", a);
  const source = html.slice(a, b);
  assert.ok(source.includes("currentUser!==profileName"));
  assert.ok(source.includes("cloudUser?.id!==authUserId"));
  assert.ok(source.includes("supabaseClient!==client"));
  assert.ok(source.includes("localStorage.getItem(timestampKey)!==localTimestampAtStart"));
  assert.ok(source.includes("(localStorage.getItem(changeSeqKey)||'0')!==changeSeqAtStart"));
  assert.ok(source.includes("finally{syncInProgress=false;}"));
});

test("las escrituras usan compare-and-set e INSERT, nunca UPSERT", () => {
  const a = html.indexOf("async function syncNow()");
  const b = html.indexOf("function reviewLegacyScheduleRepairBackup()", a);
  const source = html.slice(a, b);
  assert.ok(source.includes(".update(row).eq('user_id',authUserId).eq('profile_name',profileName).eq('updated_at',remote.updated_at).select('updated_at')"));
  assert.ok(source.includes(".insert(row).select('updated_at')"));
  assert.doesNotMatch(source, /\.upsert\s*\(/);
});

test("la sincronización automática queda desactivada y la versión anterior no escribe en nube", () => {
  assert.doesNotMatch(html, /setTimeout\(syncNow/);
  assert.doesNotMatch(html, /cloudTimer/);
  const old = fs.readFileSync("Excelencia_4ESO_anterior.html", "utf8");
  const a = old.indexOf("async function syncNow()");
  const b = old.indexOf("function scheduleCloudSave()", a);
  assert.ok(a >= 0 && b > a);
  const source = old.slice(a, b);
  assert.match(source, /VERSIÓN ANTERIOR/);
  assert.doesNotMatch(source, /\.from\('excelencia_profiles'\)|\.upsert\s*\(/);
});
