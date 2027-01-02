const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const html = fs.readFileSync('Excelencia_4ESO.html', 'utf8');
const functionStart = html.indexOf('function reviewCurrentProfileSchedules()');
const functionEnd = html.indexOf('function scheduleCloudSave()', functionStart);
assert.ok(functionStart >= 0 && functionEnd > functionStart, 'la función de revisión debe existir');
const reviewFunction = html.slice(functionStart, functionEnd);
const syncStart = html.indexOf('async function syncNow()');
const syncEnd = html.indexOf('function reviewLegacyScheduleRepairBackup()', syncStart);
assert.ok(syncStart >= 0 && syncEnd > syncStart, 'syncNow debe existir');
const syncFunction = html.slice(syncStart, syncEnd);

const profiles = ['GEMA RECIO', 'SOFÍA RECIO', 'JAVIER RECIO'];
const days = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes'];
const subjects = ['Matemáticas B', 'Lengua y Literatura', 'Física y Química', '— Libre —'];
const makeSchedule = seed => Object.fromEntries(days.map((day, index) => [day, Array.from({ length: 7 }, (_, hour) => subjects[(seed + index + hour) % subjects.length])]));
const defaultSchedule = makeSchedule(0);

function runReview({ stored = {}, legacy = null, accept = true } = {}) {
  const values = new Map(Object.entries(stored));
  const prompts = [];
  const writes = [];
  const sandbox = {
    USERS: profiles,
    DAYS: days,
    DEFAULT_SCHEDULE: defaultSchedule,
    isValidSchedule(schedule) {
      return !!schedule && typeof schedule === 'object' && !Array.isArray(schedule) &&
        Object.keys(schedule).length === days.length &&
        days.every(day => Array.isArray(schedule[day]) && schedule[day].length === 7 &&
          schedule[day].every(subject => typeof subject === 'string' && subjects.includes(subject)));
    },
    localStorage: {
      getItem(key) { return values.has(key) ? values.get(key) : null; },
      setItem(key, value) { writes.push([key, String(value)]); values.set(key, String(value)); }
    },
    confirm(message) { prompts.push(message); return accept; },
    cloudMessage(message) { sandbox.message = message; },
    Date
  };
  if (legacy) values.set('excelencia_schedule_repair_backup_v1', JSON.stringify(legacy));
  vm.runInNewContext(reviewFunction + '\nreviewCurrentProfileSchedules()', sandbox);
  return { values, prompts, writes, message: sandbox.message };
}

test('la revisión es independiente por perfil y no escribe ni modifica horarios', () => {
  const customGema = makeSchedule(1);
  const customSofia = makeSchedule(2);
  const stored = {
    'eso_schedule_gema_recio': JSON.stringify(customGema),
    'eso_schedule_sof_a_recio': JSON.stringify(customSofia)
  };
  const result = runReview({ stored });
  assert.equal(result.prompts.length, 3);
  assert.match(result.prompts[0], /GEMA RECIO/);
  assert.match(result.prompts[1], /SOFÍA RECIO/);
  assert.match(result.prompts[2], /JAVIER RECIO/);
  assert.equal(result.values.get('eso_schedule_gema_recio'), JSON.stringify(customGema));
  assert.equal(result.values.get('eso_schedule_sof_a_recio'), JSON.stringify(customSofia));
  assert.equal(result.values.has('eso_schedule_javier_recio'), false, 'el horario predeterminado no debe materializarse en localStorage');
  for (const profile of profiles) {
    const slug = profile.toLowerCase().replace(/[^a-z0-9]/g, '_');
    const review = JSON.parse(result.values.get('excelencia_schedule_current_review_v1_' + slug));
    const expected = result.values.get('eso_schedule_' + slug) || JSON.stringify(defaultSchedule);
    assert.equal(review.acknowledged, true);
    assert.equal(review.raw, expected);
  }
  assert.equal(result.writes.length, 3, 'solo deben escribirse los marcadores de revisión');
  assert.ok(result.writes.every(([key]) => key.startsWith('excelencia_schedule_current_review_v1_')));
});

test('la revisión muestra el histórico solo como referencia y nunca lo restaura', () => {
  const historical = { schedules: { 'eso_schedule_gema_recio': JSON.stringify(makeSchedule(3)) } };
  const result = runReview({ legacy: historical });
  assert.ok(result.prompts.every(prompt => prompt.includes('HORARIO ACTUAL (se conservará)')));
  assert.ok(result.prompts.every(prompt => prompt.includes('HORARIO HISTÓRICO (solo referencia; nunca se restaura)')));
  assert.equal(result.values.get('excelencia_schedule_repair_backup_v1'), JSON.stringify(historical));
  assert.ok(result.writes.every(([key]) => key.startsWith('excelencia_schedule_current_review_v1_')));
});

test('un horario local mal formado no recibe confirmación', () => {
  const result = runReview({ stored: { 'eso_schedule_gema_recio': JSON.stringify({ Lunes: ['Matemáticas B'] }) } });
  assert.match(result.message, /no supera la validación/);
  assert.equal(result.values.has('excelencia_schedule_current_review_v1_gema_recio'), false);
  assert.equal(result.prompts.length, 2, 'los otros perfiles válidos pueden revisarse independientemente');
});

test('cancelar no guarda ninguna confirmación', () => {
  const result = runReview({ accept: false });
  assert.equal(result.writes.length, 0);
  assert.ok(result.message.includes('pendiente de revisión'));
});

test('sync exige revisar el horario exacto antes de consultar Supabase', () => {
  const reviewGuard = syncFunction.indexOf('currentScheduleReviewed');
  const remoteRead = syncFunction.indexOf(".from('excelencia_profiles').select('payload,updated_at')");
  assert.ok(reviewGuard >= 0 && remoteRead > reviewGuard);
  assert.ok(syncFunction.indexOf('currentScheduleRaw') < reviewGuard);
});

test('un horario remoto distinto bloquea antes de decidir descargar o subir', () => {
  const remoteValidation = syncFunction.indexOf('if(remote&&!isValidProfilePayload(remote.payload))');
  const mismatchGuard = syncFunction.indexOf('if(remote&&currentScheduleStored&&DAYS.some');
  const actionDecision = syncFunction.indexOf('const action=decideProfileSyncAction');
  assert.ok(remoteValidation >= 0 && mismatchGuard > remoteValidation && actionDecision > mismatchGuard);
  assert.match(syncFunction.slice(mismatchGuard, actionDecision), /return;/);
  assert.doesNotMatch(syncFunction, /\.upsert\s*\(/);
});

test('un dispositivo sin horario guardado puede descargar el horario remoto tras confirmar el predeterminado', () => {
  assert.match(syncFunction, /currentScheduleStored=localStorage\\.getItem\\(userKey\\('eso_schedule'\\)\\)!==null/);
  const mismatchGuard = syncFunction.indexOf('if(remote&&currentScheduleStored&&DAYS.some');
  const actionDecision = syncFunction.indexOf('const action=decideProfileSyncAction');
  assert.ok(mismatchGuard >= 0 && actionDecision > mismatchGuard);
  assert.match(syncFunction.slice(mismatchGuard, actionDecision), /currentScheduleStored/);
});

test('el botón de revisión de horarios está disponible junto a la sincronización', () => {
  assert.match(html, /onclick="reviewCurrentProfileSchedules\(\)"/);
  assert.match(html, /Revisar horarios de perfiles/);
});
