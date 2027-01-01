const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

const html = fs.readFileSync("Excelencia_4ESO.html", "utf8");
const start = html.indexOf("    function isValidIsoDate(");
const end = html.indexOf("    function collectDataBackup()", start);
assert.ok(start >= 0 && end > start, "No se encontró el bloque de validación de copias.");

const DAYS = ["Lunes", "Martes", "Miércoles", "Jueves", "Viernes"];
const HOURS = ["1", "2", "3", "4", "5", "6", "7"];
const subjectNames = [
  "Matemáticas B", "Física y Química", "Biología y Geología (EN)",
  "Lengua y Literatura", "Inglés B2+", "INGLÉS B2 – EOI COMUNIDAD DE MADRID",
  "Geografía e Historia (EN)", "Educación Física", "Debate", "ERASMUS PARIS",
  "CONTROL", "Plástica", "Atención Educativa", "— Libre —"
];
const SUBJECTS = subjectNames.map(id => ({ id }));
const USERS = ["GEMA RECIO", "SOFÍA RECIO", "JAVIER RECIO"];
const sandbox = { DAYS, HOURS, SUBJECTS, USERS, Date, Number, JSON, Set, Object, Array };
vm.runInNewContext(html.slice(start, end) + "\nthis.api={isValidIsoDate,isValidIsoTimestamp,isValidBackupData,applyBackupData};", sandbox);
const { isValidIsoDate, isValidIsoTimestamp, isValidBackupData, applyBackupData } = sandbox.api;

const makeSchedule = subject => Object.fromEntries(DAYS.map(day => [day, Array(7).fill(subject)]));
const validData = () => ({
  eso_active_user: "JAVIER RECIO",
  eso_schedule_gema_recio: JSON.stringify(makeSchedule("Matemáticas B")),
  eso_schedule_sof_a_recio: JSON.stringify(makeSchedule("Inglés B2+")),
  eso_schedule_javier_recio: JSON.stringify(makeSchedule("Física y Química")),
  eso_exams_javier_recio: JSON.stringify([{ id: 1798800000000, subject: "Matemáticas B", topic: "Logaritmos", date: "2027-02-15" }]),
  eso_archive_javier_recio: JSON.stringify([{ id: 1798800000001, date: "01/01/2027", subject: "Matemáticas B", resumen: "Resumen", preguntas: [{ pregunta: "Explica", dificultad: "Básica", rubrica: "Respuesta" }] }]),
  eso_learning_previews_javier_recio: JSON.stringify({ "Matemáticas B|semana": { forecast: "Previsión orientativa", sourceLevel: "Previsión curricular", prerequisites: ["Potencias"], essential: ["Logaritmos"], plus: ["Reto"], plan: ["Repasar"], generatedAt: "2027-01-01T10:00:00+00:00" } }),
  eso_sync_updated_at_javier_recio: "2027-01-01T10:00:00+00:00",
  eso_sync_remote_version_javier_recio: "2027-01-01T10:00:00+00:00",
  eso_sync_dirty_javier_recio: "false",
  eso_sync_change_seq_javier_recio: "5",
  eso_sync_owner_id_javier_recio: "test-user-id",
  excelencia_schedule_repair_backup_v1: JSON.stringify({ createdAt: "2027-01-01T10:00:00Z", schedules: {} }),
  excelencia_schedule_repair_review_v1: JSON.stringify({ acknowledged: true, raw: JSON.stringify({ createdAt: "2027-01-01T10:00:00Z", schedules: {} }), acknowledgedAt: "2027-01-01T10:00:00Z" })
});

class MemoryStorage {
  constructor(entries = []) { this.values = new Map(entries); this.failKey = null; this.failOnce = false; }
  getItem(key) { return this.values.has(key) ? this.values.get(key) : null; }
  setItem(key, value) {
    if (this.failOnce && key === this.failKey) { this.failOnce = false; throw new Error("storage full"); }
    this.values.set(key, String(value));
  }
  removeItem(key) { this.values.delete(key); }
}

test("acepta copias válidas y conserva horarios personalizados independientes", () => {
  const data = validData();
  assert.equal(isValidBackupData(data), true);
  assert.equal(isValidIsoDate("2028-02-29"), true);
  assert.equal(isValidIsoDate("2027-02-29"), false);
  assert.equal(isValidIsoTimestamp("2027-01-01T10:00:00+00:00"), true);
  assert.equal(isValidIsoTimestamp("2027-01-01T25:00:00Z"), false);
});

test("rechaza datos anidados dañados, fechas imposibles y claves EXCELENCIA desconocidas", () => {
  const invalid = [];
  let data = validData(); data.eso_schedule_javier_recio = "{";
  invalid.push(data);
  data = validData(); data.eso_schedule_gema_recio = JSON.stringify({ ...makeSchedule("Matemáticas B"), Lunes: ["Matemáticas B"] });
  invalid.push(data);
  data = validData(); data.eso_exams_javier_recio = JSON.stringify([{ id: 1, subject: "No es una asignatura", topic: "X", date: "2027-02-15" }]);
  invalid.push(data);
  data = validData(); data.eso_exams_javier_recio = JSON.stringify([{ id: 1, subject: "Matemáticas B", topic: "X", date: "2027-02-29" }]);
  invalid.push(data);
  data = validData(); data.eso_archive_javier_recio = JSON.stringify([{ id: 1, date: "01/01/2027", subject: "Matemáticas B", resumen: "R", preguntas: [{ pregunta: "P", rubrica: 7 }] }]);
  invalid.push(data);
  data = validData(); data.eso_learning_previews_javier_recio = JSON.stringify({ x: { forecast: "F", essential: "no es lista", plus: [] } });
  invalid.push(data);
  data = validData(); data.eso_sync_updated_at_javier_recio = "2027-13-01T10:00:00Z";
  invalid.push(data);
  data = validData(); data.eso_unknown_javier_recio = "{}";
  invalid.push(data);
  data = validData(); data.eso_active_user = "PERFIL DESCONOCIDO";
  invalid.push(data);
  data = validData(); data.eso_sync_dirty_javier_recio = "yes";
  invalid.push(data);
  data = validData(); data.eso_sync_change_seq_javier_recio = "-1";
  invalid.push(data);
  data = validData(); data.eso_sync_remote_version_javier_recio = "fecha imposible";
  invalid.push(data);
  data = validData(); data.eso_sync_owner_id_javier_recio = " ";
  invalid.push(data);
  for (const candidate of invalid) assert.equal(isValidBackupData(candidate), false);
});

test("restaura solo claves válidas incluidas y conserva el resto del dispositivo", () => {
  const storage = new MemoryStorage([
    ["eso_active_user", "GEMA RECIO"],
    ["eso_schedule_javier_recio", "horario anterior"],
    ["clave_ajena", "no tocar"]
  ]);
  const data = { eso_active_user: "JAVIER RECIO", eso_schedule_gema_recio: JSON.stringify(makeSchedule("Matemáticas B")) };
  const result = applyBackupData(data, storage);
  assert.deepEqual({ ok: result.ok, rollbackFailed: result.rollbackFailed }, { ok: true, rollbackFailed: false });
  assert.equal(storage.getItem("eso_active_user"), "JAVIER RECIO");
  assert.equal(storage.getItem("eso_schedule_gema_recio"), data.eso_schedule_gema_recio);
  assert.equal(storage.getItem("eso_schedule_javier_recio"), "horario anterior");
  assert.equal(storage.getItem("clave_ajena"), "no tocar");
  assert.equal(storage.getItem("eso_sync_dirty_gema_recio"), "true");
  assert.equal(storage.getItem("eso_sync_change_seq_gema_recio"), "1");
  assert.equal(isValidIsoTimestamp(storage.getItem("eso_sync_updated_at_gema_recio")), true);
});

test("no escribe nada cuando una copia contiene datos inválidos", () => {
  const storage = new MemoryStorage([["eso_active_user", "GEMA RECIO"], ["clave_ajena", "intacta"]]);
  const result = applyBackupData({ eso_active_user: "PERFIL DESCONOCIDO" }, storage);
  assert.equal(result.ok, false);
  assert.equal(result.invalid, true);
  assert.equal(storage.getItem("eso_active_user"), "GEMA RECIO");
  assert.equal(storage.getItem("clave_ajena"), "intacta");
});

test("revierte las escrituras si localStorage falla durante la restauración", () => {
  const storage = new MemoryStorage([
    ["eso_active_user", "GEMA RECIO"],
    ["eso_schedule_javier_recio", "horario anterior"]
  ]);
  storage.failKey = "eso_schedule_javier_recio";
  storage.failOnce = true;
  const result = applyBackupData({
    eso_active_user: "JAVIER RECIO",
    eso_schedule_javier_recio: JSON.stringify(makeSchedule("Física y Química"))
  }, storage);
  assert.equal(result.ok, false);
  assert.equal(result.rollbackFailed, false);
  assert.equal(storage.getItem("eso_active_user"), "GEMA RECIO");
  assert.equal(storage.getItem("eso_schedule_javier_recio"), "horario anterior");
});

test("el JavaScript inline de la aplicación mantiene sintaxis válida", () => {
  const scripts = [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)]
    .map(match => match[1]).filter(source => source.trim());
  assert.ok(scripts.length > 0, "No se encontraron scripts inline.");
  scripts.forEach((source, index) => new vm.Script(source, { filename: "inline-script-" + index }));
});

test("ninguna rutina copia automáticamente el horario de Gema a otros perfiles", () => {
  assert.doesNotMatch(html, /repairProfilesFromGemaSchedule/);
  assert.doesNotMatch(html, /alignProfileSchedules/);
  assert.match(html, /Cada perfil conserva su horario independiente/);
});

test("escribir un perfil solo modifica las claves de ese perfil", () => {
  const start = html.indexOf("function writeProfilePayload(payload)");
  const end = html.indexOf("function markProfileChanged()", start);
  assert.ok(start >= 0 && end > start, "No se encontró writeProfilePayload.");
  const source = html.slice(start, end);
  for (const [profile, slug] of [["GEMA RECIO", "gema_recio"], ["SOFÍA RECIO", "sof_a_recio"], ["JAVIER RECIO", "javier_recio"]]) {
    const writes = [];
    const sandbox = {
      currentUser: profile,
      userKey(base) { return base + "_" + slug; },
      localStorage: { setItem(key, value) { writes.push([key, value]); } },
      loadUserData() {}, renderTodaySubjects() {}, renderSchedule() {}, renderExams() {}, renderArchive() {},
      JSON, Date
    };
    vm.runInNewContext(source + "\nwriteProfilePayload({schedule:{},exams:[],archive:[],previews:{},updatedAt:'2027-01-01T00:00:00Z'});", sandbox);
    assert.ok(writes.length > 0);
    assert.ok(writes.every(([key]) => key.endsWith("_" + slug)), profile + " modificó claves de otro perfil.");
  }
});
