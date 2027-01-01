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
  assert.doesNotMatch(old, /setTimeout\(syncNow/);
  assert.doesNotMatch(old, /cloudTimer/);
  assert.match(old, /eso_sync_dirty/);
  assert.match(old, /eso_sync_change_seq/);
  assert.match(old, /marcados como pendientes/);
});

test("valida payloads remotos completos y conserva compatibilidad con previews ausentes", () => {
  const scheduleStart = html.indexOf("function isValidSchedule(candidate)");
  const scheduleEnd = html.indexOf("let currentUser", scheduleStart);
  const dateStart = html.indexOf("function isValidIsoDate(value)");
  const dateEnd = html.indexOf("function isValidIsoTimestamp(value)", dateStart);
  const timestampStart = dateEnd;
  const timestampEnd = html.indexOf("function isValidBackupData(data)", timestampStart);
  const payloadStart = html.indexOf("function isValidProfilePayload(payload)");
  const payloadEnd = html.indexOf("async function syncNow()", payloadStart);
  assert.ok(scheduleStart >= 0 && scheduleEnd > scheduleStart);
  assert.ok(dateStart >= 0 && dateEnd > dateStart);
  assert.ok(timestampStart >= 0 && timestampEnd > timestampStart);
  assert.ok(payloadStart >= 0 && payloadEnd > payloadStart);
  const DAYS = ["Lunes", "Martes", "Miércoles", "Jueves", "Viernes"];
  const HOURS = Array(7);
  const SUBJECTS = ["Matemáticas B", "Física y Química", "Biología y Geología (EN)", "Lengua y Literatura", "Inglés B2+", "INGLÉS B2 – EOI COMUNIDAD DE MADRID", "Geografía e Historia (EN)", "Educación Física", "Debate", "ERASMUS PARIS", "CONTROL", "Plástica", "Atención Educativa", "— Libre —"].map(id => ({ id }));
  const sandbox = { DAYS, HOURS, SUBJECTS, Date, Number, Set, Object, Array };
  vm.runInNewContext(html.slice(scheduleStart, scheduleEnd) + html.slice(dateStart, dateEnd) + html.slice(timestampStart, timestampEnd) + html.slice(payloadStart, payloadEnd) + "\nthis.validate=isValidProfilePayload;", sandbox);
  const valid = {
    schedule: Object.fromEntries(DAYS.map(day => [day, Array(7).fill("Matemáticas B")])),
    exams: [{ id: 1798800000000, subject: "Matemáticas B", topic: "Logaritmos", date: "2027-02-15" }],
    archive: [{ id: 1798800000001, date: "01/01/2027", subject: "Matemáticas B", resumen: "Resumen", preguntas: [{ pregunta: "Explica", rubrica: "Respuesta" }] }],
    updatedAt: "2027-01-01T10:00:00+00:00"
  };
  assert.equal(sandbox.validate(valid), true);
  assert.equal(sandbox.validate({ ...valid, previews: null }), false);
  assert.equal(sandbox.validate({ ...valid, schedule: { ...valid.schedule, Domingo: [] } }), false);
  assert.equal(sandbox.validate({ ...valid, exams: [{ ...valid.exams[0], date: "2027-02-29" }] }), false);
  assert.equal(sandbox.validate({ ...valid, archive: [{ ...valid.archive[0], preguntas: [{ pregunta: "P", rubrica: 7 }] }] }), false);
  assert.equal(sandbox.validate({ ...valid, updatedAt: "fecha inválida" }), false);
});



test("el diagnóstico local es de solo lectura y no consulta la nube", () => {
  const start = html.indexOf("// Diagnóstico estrictamente local");
  const end = html.indexOf("// Descarga una instantánea remota autorizada por RLS", start);
  assert.ok(start >= 0 && end > start, "No se encontró el diagnóstico local.");
  const source = html.slice(start, end);
  assert.doesNotMatch(source, /supabaseClient|\.from\s*\(/);
  assert.doesNotMatch(source, /localStorage\.(setItem|removeItem|clear)\s*\(/);
  assert.match(html, /onclick="showProfileSyncDiagnostic\(\)"/);
  const store = new Map([
    ["eso_schedule_javier_recio", JSON.stringify({ Lunes: ["Matemáticas B"] })],
    ["eso_sync_dirty_javier_recio", "true"],
    ["eso_sync_change_seq_javier_recio", "7"]
  ]);
  const before = [...store.entries()];
  const sandbox = {
    currentUser: "JAVIER RECIO",
    localStorage: { getItem(key) { return store.has(key) ? store.get(key) : null; } },
    userKey(base) { return base + "_javier_recio"; },
    isValidBackupData(data) {
      return Object.entries(data).every(([key, raw]) => {
        if (key.startsWith("eso_sync_dirty_")) return raw === "true" || raw === "false";
        if (key.startsWith("eso_sync_change_seq_")) return /^\d+$/.test(raw);
        if (key.startsWith("eso_sync_owner_id_")) return !!raw.trim();
        if (key.startsWith("eso_sync_updated_at_") || key.startsWith("eso_sync_remote_version_")) return Number.isFinite(Date.parse(raw));
        try { JSON.parse(raw); return true; } catch { return false; }
      });
    },
    Number, Date, JSON, Object, Array
  };
  vm.runInNewContext(source + "\nthis.diagnose=diagnoseProfileSync;", sandbox);
  const result = sandbox.diagnose();
  assert.equal(result.profileName, "JAVIER RECIO");
  assert.equal(result.hasLocalData, true);
  assert.equal(result.valid, true);
  assert.equal(result.baselinePresent, false);
  assert.equal(result.dirtyState, "pendiente");
  assert.equal(result.sequenceValid, true);
  assert.deepEqual([...store.entries()], before, "el diagnóstico no debe escribir ni borrar datos");
});

test("el diagnóstico detecta metadatos de secuencia dañados sin corregirlos", () => {
  const start = html.indexOf("// Diagnóstico estrictamente local");
  const end = html.indexOf("// Descarga una instantánea remota autorizada por RLS", start);
  const store = new Map([["eso_sync_change_seq_gema_recio", "7x"]]);
  const sandbox = {
    currentUser: "GEMA RECIO",
    localStorage: { getItem(key) { return store.has(key) ? store.get(key) : null; } },
    userKey(base) { return base + "_gema_recio"; },
    isValidBackupData() { return true; },
    Number, Date, JSON, Object, Array
  };
  vm.runInNewContext(html.slice(start, end) + "\nthis.diagnose=diagnoseProfileSync;", sandbox);
  const result = sandbox.diagnose();
  assert.equal(result.sequenceValid, false);
  assert.equal(store.get("eso_sync_change_seq_gema_recio"), "7x");
});


test("el diagnóstico señala metadatos incompletos cuando existe baseline remoto", () => {
  const start = html.indexOf("// Diagnóstico estrictamente local");
  const end = html.indexOf("// Descarga una instantánea remota autorizada por RLS", start);
  const store = new Map([["eso_sync_remote_version_sof_a_recio", "2027-01-01T10:00:00Z"]]);
  const sandbox = {
    currentUser: "SOFÍA RECIO",
    localStorage: { getItem(key) { return store.has(key) ? store.get(key) : null; } },
    userKey(base) { return base + "_sof_a_recio"; },
    isValidBackupData() { return true; },
    Number, Date, JSON, Object, Array
  };
  vm.runInNewContext(html.slice(start, end) + "\nthis.diagnose=diagnoseProfileSync;", sandbox);
  const result = sandbox.diagnose();
  assert.equal(result.baselinePresent, true);
  assert.equal(result.metadataConsistent, false);
  assert.equal(result.dirtyState, "sin marca");
});


test("la exportación de rescate conserva valores raw de un único perfil sin repararlos", () => {
  const start = html.indexOf("// Exporta valores raw de un único perfil.");
  const end = html.indexOf("// Diagnóstico estrictamente local", start);
  assert.ok(start >= 0 && end > start);
  const store = new Map([
    ["eso_exams_sof_a_recio", "{json dañado"],
    ["eso_sync_dirty_sof_a_recio", "true"],
    ["eso_archive_gema_recio", "[]"],
    ["excelencia_schedule_repair_backup_v1", '{"old":true}']
  ]);
  const before = [...store.entries()];
  let capturedBlob = null;
  let capturedDownload = "";
  let message = "";
  class FakeBlob {
    constructor(parts, options) { this.parts = parts; this.options = options; capturedBlob = this; }
  }
  const link = {
    href: "", download: "",
    click() { capturedDownload = this.download; },
    remove() {}
  };
  const sandbox = {
    currentUser: "SOFÍA RECIO",
    localStorage: { getItem(key) { return store.has(key) ? store.get(key) : null; } },
    userKey(base) { return base + "_sof_a_recio"; },
    Blob: FakeBlob,
    URL: { createObjectURL() { return "blob:test"; }, revokeObjectURL() {} },
    document: { createElement() { return link; }, body: { appendChild() {} } },
    cloudMessage(value) { message = value; },
    Date, JSON
  };
  vm.runInNewContext(html.slice(start, end) + "\nthis.exportRescue=downloadProfileRescueBackup;", sandbox);
  sandbox.exportRescue();
  assert.ok(capturedBlob);
  assert.equal(capturedBlob.options.type, "application/json");
  const backup = JSON.parse(capturedBlob.parts[0]);
  assert.equal(backup.format, "excelencia-profile-rescue-v1");
  assert.equal(backup.profileName, "SOFÍA RECIO");
  assert.equal(backup.data.eso_exams_sof_a_recio, "{json dañado");
  assert.equal(backup.data.eso_sync_dirty_sof_a_recio, "true");
  assert.equal(backup.data.eso_archive_gema_recio, undefined);
  assert.equal(backup.legacyRepairBackup, '{"old":true}');
  assert.match(capturedDownload, /EXCELENCIA_rescate_sof_a_recio_/);
  assert.match(message, /sin repararlos ni modificarlos/);
  assert.deepEqual([...store.entries()], before, "exportar no debe alterar localStorage");
});


test("la vista previa de rescate valida el perfil sin importar datos", async () => {
  const start = html.indexOf("// Previsualiza una copia raw");
  const end = html.indexOf("// Exporta valores raw de un único perfil", start);
  assert.ok(start >= 0 && end > start);
  const messages = [];
  const sandbox = {
    USERS: ["GEMA RECIO", "SOFÍA RECIO", "JAVIER RECIO"],
    isValidIsoTimestamp() { return true; },
    cloudMessage(value) { messages.push(value); },
    JSON, Object, Array, RegExp
  };
  vm.runInNewContext(html.slice(start, end) + "\nthis.preview=previewProfileRescueBackup;", sandbox);
  const valid = {
    app: "EXCELENCIA 4.º ESO",
    format: "excelencia-profile-rescue-v1",
    profileName: "SOFÍA RECIO",
    createdAt: "2027-01-01T10:00:00Z",
    data: { eso_exams_sof_a_recio: "{json dañado", eso_sync_dirty_sof_a_recio: "true" },
    legacyRepairBackup: null,
    legacyRepairReview: null
  };
  await sandbox.preview({ size: 400, async text() { return JSON.stringify(valid); } });
  assert.match(messages.at(-1), /SOFÍA RECIO/);
  assert.match(messages.at(-1), /vista previa únicamente/);
  assert.match(messages.at(-1), /no se ha importado ni modificado/);
  const foreign = { ...valid, data: { eso_schedule_gema_recio: "{}" } };
  await sandbox.preview({ size: 400, async text() { return JSON.stringify(foreign); } });
  assert.match(messages.at(-1), /claves ajenas, de otro perfil/);
  const oversized = await sandbox.preview({ size: 3000000, async text() { throw new Error("no debe leerse"); } });
  assert.match(messages.at(-1), /supera el límite/);
});


test("la inspección remota es de solo lectura y no vincula ni aplica perfiles", async () => {
  const start = html.indexOf("// Consulta únicamente metadatos/validez remotos.");
  const end = html.indexOf("async function syncNow()", start);
  assert.ok(start >= 0 && end > start);
  const store = new Map();
  const calls = [];
  let message = "";
  const remote = { updated_at: "2027-01-01T10:00:00Z", payload: { marker: "no mostrar" } };
  const client = {
    from(table) { calls.push(["from", table]); return this; },
    select(columns) { calls.push(["select", columns]); return this; },
    eq(column, value) { calls.push(["eq", column, value]); return this; },
    async maybeSingle() { calls.push(["maybeSingle"]); return { data: remote, error: null }; }
  };
  const sandbox = {
    currentUser: "JAVIER RECIO",
    cloudUser: { id: "user-1" },
    supabaseClient: client,
    syncInProgress: false,
    remoteInspectionInProgress: false,
    localStorage: { getItem(key) { return store.has(key) ? store.get(key) : null; } },
    userKey(base) { return base + "_javier_recio"; },
    isValidProfilePayload() { return true; },
    isValidIsoTimestamp() { return true; },
    cloudMessage(value) { message = value; },
    Number, Date, JSON, Object, Array
  };
  vm.runInNewContext(html.slice(start, end) + "\nthis.inspect=inspectRemoteProfile;", sandbox);
  await sandbox.inspect();
  assert.match(message, /Fila remota visible/);
  assert.match(message, /solo lectura/);
  assert.equal(calls.some(call => call[0] === "update" || call[0] === "insert" || call[0] === "upsert"), false);
  assert.deepEqual([...store.entries()], []);
  assert.equal(sandbox.remoteInspectionInProgress, false);
});

test("la inspección remota bloquea una cuenta distinta antes de consultar Supabase", async () => {
  const start = html.indexOf("// Consulta únicamente metadatos/validez remotos.");
  const end = html.indexOf("async function syncNow()", start);
  let queried = false;
  let message = "";
  const sandbox = {
    currentUser: "GEMA RECIO",
    cloudUser: { id: "user-2" },
    supabaseClient: { from() { queried = true; throw new Error("no debe consultar"); } },
    syncInProgress: false,
    remoteInspectionInProgress: false,
    localStorage: { getItem() { return "user-1"; } },
    userKey(base) { return base + "_gema_recio"; },
    cloudMessage(value) { message = value; },
    Number, Date, JSON, Object, Array
  };
  vm.runInNewContext(html.slice(start, end) + "\nthis.inspect=inspectRemoteProfile;", sandbox);
  await sandbox.inspect();
  assert.equal(queried, false);
  assert.match(message, /vinculado a otra cuenta/);
});


test("la exportación remota guarda una instantánea autorizada sin aplicarla localmente", async () => {
  const start = html.indexOf("// Descarga una instantánea remota autorizada por RLS");
  const end = html.indexOf("// Consulta únicamente metadatos/validez remotos.", start);
  assert.ok(start >= 0 && end > start);
  const store = new Map();
  const calls = [];
  let message = "";
  let blob = null;
  let filename = "";
  class FakeBlob {
    constructor(parts, options) { this.parts = parts; this.options = options; blob = this; }
  }
  const link = { href: "", download: "", click() { filename = this.download; }, remove() {} };
  const remote = { updated_at: "2027-01-01T10:00:00Z", payload: { damagedRaw: "{not json", exams: [] } };
  const client = {
    from(table) { calls.push(["from", table]); return this; },
    select(columns) { calls.push(["select", columns]); return this; },
    eq(column, value) { calls.push(["eq", column, value]); return this; },
    async maybeSingle() { calls.push(["maybeSingle"]); return { data: remote, error: null }; }
  };
  const sandbox = {
    currentUser: "GEMA RECIO",
    cloudUser: { id: "account-1" },
    supabaseClient: client,
    syncInProgress: false,
    remoteInspectionInProgress: false,
    localStorage: { getItem(key) { return store.has(key) ? store.get(key) : null; } },
    userKey(base) { return base + "_gema_recio"; },
    cloudMessage(value) { message = value; },
    Blob: FakeBlob,
    URL: { createObjectURL() { return "blob:remote"; }, revokeObjectURL() {} },
    document: { createElement() { return link; }, body: { appendChild() {} } },
    Date, JSON, Number, Object, Array
  };
  vm.runInNewContext(html.slice(start, end) + "\nthis.exportRemote=downloadRemoteProfileBackup;", sandbox);
  await sandbox.exportRemote();
  assert.ok(blob);
  const backup = JSON.parse(blob.parts[0]);
  assert.equal(backup.format, "excelencia-remote-profile-backup-v1");
  assert.equal(backup.profileName, "GEMA RECIO");
  assert.deepEqual(backup.payload, remote.payload);
  assert.match(filename, /EXCELENCIA_remoto_gema_recio_/);
  assert.match(message, /sin aplicar cambios al perfil local/);
  assert.equal(calls.some(call => ["update", "insert", "upsert"].includes(call[0])), false);
  assert.deepEqual([...store.entries()], []);
  assert.equal(sandbox.remoteInspectionInProgress, false);
});


test("la comparación local/remota muestra solo cantidades y no elige ni modifica copias", async () => {
  const start = html.indexOf("function summarizeProfilePayload(payload)");
  const end = html.indexOf("// Descarga una instantánea remota autorizada por RLS", start);
  assert.ok(start >= 0 && end > start);
  const localPayload = {
    schedule: { Lunes: ["Matemáticas B", "— Libre —"], Martes: ["Física y Química"] },
    exams: [{ id: 1 }, { id: 2 }],
    archive: [{ resumen: "privado" }],
    previews: { "Matemáticas B|semana": {} }
  };
  const remotePayload = {
    schedule: { Lunes: ["Matemáticas B"], Martes: ["Biología y Geología (EN)"] },
    exams: [{ id: 3 }],
    archive: [{ resumen: "remoto privado" }, { resumen: "otro" }],
    previews: {}
  };
  const store = new Map();
  const calls = [];
  let message = "";
  const client = {
    from(table) { calls.push(["from", table]); return this; },
    select(columns) { calls.push(["select", columns]); return this; },
    eq(column, value) { calls.push(["eq", column, value]); return this; },
    async maybeSingle() { return { data: { payload: remotePayload, updated_at: "2027-01-01T10:00:00Z" }, error: null }; }
  };
  const sandbox = {
    currentUser: "JAVIER RECIO",
    cloudUser: { id: "account-1" },
    supabaseClient: client,
    syncInProgress: false,
    remoteInspectionInProgress: false,
    localStorage: { getItem(key) { return store.has(key) ? store.get(key) : null; } },
    userKey(base) { return base + "_javier_recio"; },
    hasLocalProfileData() { return true; },
    profilePayload() { return localPayload; },
    isValidProfilePayload() { return true; },
    cloudMessage(value) { message = value; },
    Number, Date, JSON, Object, Array, Set
  };
  vm.runInNewContext(html.slice(start, end) + "\nthis.compare=compareLocalRemoteProfiles;", sandbox);
  await sandbox.compare();
  assert.match(message, /LOCAL: 2 clases · 2 asignaturas · 2 exámenes · 1 resúmenes · 1 previsiones/);
  assert.match(message, /REMOTA: 2 clases · 2 asignaturas · 1 exámenes · 2 resúmenes · 0 previsiones/);
  assert.match(message, /no se ha elegido copia ni modificado ningún dato/);
  assert.doesNotMatch(message, /privado|remoto privado/);
  assert.deepEqual([...store.entries()], []);
  assert.equal(calls.some(call => ["update", "insert", "upsert"].includes(call[0])), false);
  assert.equal(sandbox.remoteInspectionInProgress, false);
});
