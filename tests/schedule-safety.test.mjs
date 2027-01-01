import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const html = fs.readFileSync(new URL('../Excelencia_4ESO.html', import.meta.url), 'utf8');

test('inline JavaScript parses without syntax errors', () => {
  const scripts = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)];
  assert.ok(scripts.length > 0, 'expected inline script blocks');
  for (const [, attrs, source] of scripts) {
    if (/\bsrc\s*=/.test(attrs) || !source.trim()) continue;
    assert.doesNotThrow(() => new vm.Script(source), 'inline script should parse');
  }
});

test('automatic schedule repair and bulk alignment are absent', () => {
  assert.doesNotMatch(html, /repairProfilesFromGemaSchedule/);
  assert.doesNotMatch(html, /alignProfileSchedules/);
  assert.doesNotMatch(html, /Alinear horarios de los 3 perfiles/);
});

test('cloud writes no longer trigger schedule repair', () => {
  const start = html.indexOf('function writeProfilePayload(payload)');
  assert.notEqual(start, -1);
  const end = html.indexOf('\n    function markProfileChanged', start);
  const body = html.slice(start, end);
  assert.match(body, /loadUserData\(\)/);
  assert.doesNotMatch(body, /repair|alignProfile/i);
});

test('sync requires review of the exact active profile schedule before Supabase access', () => {
  const start = html.indexOf('async function syncNow()');
  assert.notEqual(start, -1);
  const end = html.indexOf('\n    function ', start + 10);
  const body = html.slice(start, end);
  const guard = body.indexOf('review.raw===scheduleRaw');
  const remoteRead = body.indexOf(".from('excelencia_profiles').select('payload,updated_at')");
  assert.ok(guard >= 0, 'exact schedule review check should exist');
  assert.ok(remoteRead > guard, 'review check must run before remote read');
  assert.match(body, /scheduleReviewKey=.*currentUser/);
});

test('different remote schedule blocks sync before download or upload decision', () => {
  const start = html.indexOf('async function syncNow()');
  const end = html.indexOf('\n    function ', start + 10);
  const body = html.slice(start, end);
  const remoteRead = body.indexOf(".from('excelencia_profiles').select('payload,updated_at')");
  const mismatch = body.indexOf('if(remote&&DAYS.some');
  const timestampDecision = body.indexOf('const remoteTime');
  assert.ok(remoteRead >= 0 && mismatch > remoteRead);
  assert.ok(timestampDecision > mismatch, 'mismatch must stop before timestamp-based overwrite logic');
  assert.match(body.slice(mismatch, timestampDecision), /return;/);
});

test('review is read-only for schedules and validates each weekday', () => {
  const start = html.indexOf('function reviewLegacyScheduleRepairBackup()');
  const end = html.indexOf('function scheduleCloudSave()', start);
  assert.ok(start >= 0 && end > start);
  const body = html.slice(start, end);
  assert.match(body, /current\[day\]\.length===7/);
  assert.match(body, /current\[day\]\.every\(value=>typeof value==='string'\)/);
  assert.match(body, /HORARIO HISTÓRICO.*nunca se restaura/s);
  assert.match(body, /localStorage\.setItem\('excelencia_schedule_current_review_v1_'/);
  assert.doesNotMatch(body, /localStorage\.setItem\(key,/);
  assert.doesNotMatch(body, /localStorage\.setItem\('eso_schedule_/);
});

test('manual backup exports and restores schedule review and legacy backup metadata', () => {
  const start = html.indexOf('function collectDataBackup()');
  const end = html.indexOf('function downloadDataBackup()', start);
  const collect = html.slice(start, end);
  assert.match(collect, /excelencia_schedule_repair_backup_v1/);
  assert.match(collect, /excelencia_schedule_current_review_v1_/);
  const restoreStart = html.indexOf('async function restoreDataBackup(file)');
  const restoreEnd = html.indexOf('function openUpdateModal()', restoreStart);
  const restore = html.slice(restoreStart, restoreEnd);
  assert.match(restore, /excelencia_schedule_repair_backup_v1/);
  assert.match(restore, /excelencia_schedule_current_review_v1_/);
});

test('the three profiles retain separate schedule storage keys', () => {
  assert.match(html, /const USERS = \['GEMA RECIO', 'SOFÍA RECIO', 'JAVIER RECIO'\]/);
  assert.match(html, /function userKey\(base\)/);
  assert.match(html, /return \x60\$\{base\}_\$\{slug\}\x60/);
});


function createSyncHarness({ schedule, reviewedRaw = null, remote = null }) {
  const values = new Map();
  const scheduleRaw = JSON.stringify(schedule);
  values.set('eso_schedule_gema_recio', scheduleRaw);
  values.set('eso_sync_updated_at_gema_recio', '2027-01-01T00:00:00.000Z');
  if (reviewedRaw !== null) {
    values.set('excelencia_schedule_current_review_v1_gema_recio',
      JSON.stringify({ acknowledged: true, raw: reviewedRaw, acknowledgedAt: '2027-01-01T00:00:00.000Z' }));
  }
  let remoteReads = 0;
  let remoteWrites = 0;
  let downloadedPayload = null;
  let message = '';
  const localStorage = {
    getItem: key => values.has(key) ? values.get(key) : null,
    setItem: (key, value) => values.set(key, String(value))
  };
  const supabaseClient = {
    from() {
      return {
        select() {
          return {
            eq() {
              return {
                async maybeSingle() {
                  remoteReads++;
                  return { data: remote, error: null };
                }
              };
            }
          };
        },
        upsert() {
          remoteWrites++;
          resolveUploadStarted();
          return uploadPromise;
        }
      };
    }
  };
  const context = vm.createContext({
    localStorage,
    supabaseClient,
    cloudUser: { email: 'test@example.invalid', id: 'test-user' },
    currentUser: 'GEMA RECIO',
    DAYS: ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes'],
    userKey: base => base + '_gema_recio',
    profilePayload: () => ({ schedule, updatedAt: '2027-01-01T00:00:00.000Z' }),
    hasLocalProfileData: () => true,
    writeProfilePayload: payload => { downloadedPayload = payload; },
    cloudMessage: value => { message = value; },
    cloudStatus: () => {},
    syncInProgress: false,
    syncQueued: false,
    setTimeout: () => {},
    Date,
    JSON
  });
  const start = html.indexOf('async function syncNow()');
  const end = html.indexOf('\n    function reviewLegacyScheduleRepairBackup()', start);
  assert.ok(start >= 0 && end > start, 'syncNow source should be present');
  vm.runInContext(html.slice(start, end), context);
  return {
    run: () => context.syncNow(),
    counts: () => ({ remoteReads, remoteWrites }),
    currentTimestamp: () => values.get('eso_sync_updated_at_gema_recio'),
    downloaded: () => downloadedPayload,
    message: () => message
  };
}

test('sync does not contact Supabase when the exact local schedule has not been reviewed', async () => {
  const schedule = {
    Lunes: ['Matemáticas B'], Martes: ['Física'], Miércoles: ['Química'],
    Jueves: ['Biología'], Viernes: ['Lengua']
  };
  const harness = createSyncHarness({ schedule });
  await harness.run();
  assert.deepEqual(harness.counts(), { remoteReads: 0, remoteWrites: 0 });
  assert.match(harness.message(), /No se ha consultado ni modificado Supabase/);
});

test('editing a schedule after review invalidates the review and blocks remote access', async () => {
  const schedule = {
    Lunes: ['Matemáticas B'], Martes: ['Física'], Miércoles: ['Química'],
    Jueves: ['Biología'], Viernes: ['Lengua']
  };
  const harness = createSyncHarness({ schedule, reviewedRaw: '{"horario":"anterior"}' });
  await harness.run();
  assert.deepEqual(harness.counts(), { remoteReads: 0, remoteWrites: 0 });
});

test('a different remote schedule blocks both download and upload', async () => {
  const schedule = {
    Lunes: ['Matemáticas B'], Martes: ['Física'], Miércoles: ['Química'],
    Jueves: ['Biología'], Viernes: ['Lengua']
  };
  const remoteSchedule = { ...schedule, Lunes: ['Historia'] };
  const harness = createSyncHarness({
    schedule,
    reviewedRaw: JSON.stringify(schedule),
    remote: { payload: { schedule: remoteSchedule }, updated_at: '2027-01-02T00:00:00.000Z' }
  });
  await harness.run();
  assert.deepEqual(harness.counts(), { remoteReads: 1, remoteWrites: 0 });
  assert.equal(harness.downloaded(), null);
  assert.match(harness.message(), /horario.*distinto/i);
});

test('a matching remote schedule can be downloaded only after exact local review', async () => {
  const schedule = {
    Lunes: ['Matemáticas B'], Martes: ['Física'], Miércoles: ['Química'],
    Jueves: ['Biología'], Viernes: ['Lengua']
  };
  const harness = createSyncHarness({
    schedule,
    reviewedRaw: JSON.stringify(schedule),
    remote: { payload: { schedule, exams: [] }, updated_at: '2027-01-02T00:00:00.000Z' }
  });
  await harness.run();
  assert.deepEqual(harness.counts(), { remoteReads: 1, remoteWrites: 0 });
  assert.ok(harness.downloaded(), 'newer matching remote payload should be downloaded');
});


test('schedule review confirms each profile independently without changing any schedule', () => {
  const profiles = ['GEMA RECIO', 'SOFÍA RECIO', 'JAVIER RECIO'];
  const values = new Map();
  const originalSchedules = new Map();
  profiles.forEach((profile, index) => {
    const slug = profile.toLowerCase().replace(/[^a-z0-9]/g, '_');
    const key = 'eso_schedule_' + slug;
    const schedule = Object.fromEntries(
      ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes'].map((day, dayIndex) =>
        [day, Array(7).fill('Perfil ' + (index + 1) + ' · Día ' + (dayIndex + 1))])
    );
    const raw = JSON.stringify(schedule);
    values.set(key, raw);
    originalSchedules.set(key, raw);
  });
  const localStorage = {
    getItem: key => values.has(key) ? values.get(key) : null,
    setItem: (key, value) => values.set(key, String(value))
  };
  const context = vm.createContext({
    USERS: profiles,
    localStorage,
    confirm: () => true,
    cloudMessage: () => {},
    Date,
    JSON
  });
  const start = html.indexOf('function reviewLegacyScheduleRepairBackup()');
  const end = html.indexOf('function scheduleCloudSave()', start);
  assert.ok(start >= 0 && end > start);
  vm.runInContext(html.slice(start, end), context);
  context.reviewLegacyScheduleRepairBackup();

  for (const profile of profiles) {
    const slug = profile.toLowerCase().replace(/[^a-z0-9]/g, '_');
    const scheduleKey = 'eso_schedule_' + slug;
    const reviewKey = 'excelencia_schedule_current_review_v1_' + slug;
    assert.equal(values.get(scheduleKey), originalSchedules.get(scheduleKey),
      profile + ' schedule must remain byte-for-byte unchanged');
    const review = JSON.parse(values.get(reviewKey));
    assert.equal(review.acknowledged, true);
    assert.equal(review.raw, originalSchedules.get(scheduleKey));
  }
});


function createRacingSyncHarness() {
  const schedule = {
    Lunes: Array(7).fill('Matemáticas B'),
    Martes: Array(7).fill('Física'),
    Miércoles: Array(7).fill('Química'),
    Jueves: Array(7).fill('Biología'),
    Viernes: Array(7).fill('Lengua')
  };
  const originalRaw = JSON.stringify(schedule);
  const values = new Map([
    ['eso_schedule_gema_recio', originalRaw],
    ['eso_sync_updated_at_gema_recio', '2027-01-01T00:00:00.000Z'],
    ['excelencia_schedule_current_review_v1_gema_recio',
      JSON.stringify({ acknowledged: true, raw: originalRaw, acknowledgedAt: '2027-01-01T00:00:00.000Z' })]
  ]);
  let resolveRemote;
  const remotePromise = new Promise(resolve => { resolveRemote = resolve; });
  let resolveUpload;
  const uploadPromise = new Promise(resolve => { resolveUpload = resolve; });
  let resolveUploadStarted;
  const uploadStarted = new Promise(resolve => { resolveUploadStarted = resolve; });
  let remoteReads = 0;
  let remoteWrites = 0;
  let downloadedPayload = null;
  let message = '';
  const localStorage = {
    getItem: key => values.has(key) ? values.get(key) : null,
    setItem: (key, value) => values.set(key, String(value))
  };
  let context;
  const supabaseClient = {
    from() {
      return {
        select() {
          return {
            eq() {
              return {
                maybeSingle() {
                  remoteReads++;
                  return remotePromise;
                }
              };
            }
          };
        },
        upsert() {
          remoteWrites++;
          resolveUploadStarted();
          return uploadPromise;
        }
      };
    }
  };
  context = vm.createContext({
    localStorage,
    supabaseClient,
    cloudUser: { email: 'test@example.invalid', id: 'test-user' },
    currentUser: 'GEMA RECIO',
    DAYS: ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes'],
    userKey: base => base + '_' + context.currentUser.toLowerCase().replace(/[^a-z0-9]/g, '_'),
    profilePayload: () => ({
      schedule: JSON.parse(localStorage.getItem('eso_schedule_' + context.currentUser.toLowerCase().replace(/[^a-z0-9]/g, '_')) || '{}'),
      updatedAt: localStorage.getItem('eso_sync_updated_at_' + context.currentUser.toLowerCase().replace(/[^a-z0-9]/g, '_')) || new Date(0).toISOString()
    }),
    hasLocalProfileData: () => true,
    writeProfilePayload: payload => { downloadedPayload = payload; },
    cloudMessage: value => { message = value; },
    cloudStatus: () => {},
    syncInProgress: false,
    syncQueued: false,
    setTimeout: () => {},
    Date,
    JSON
  });
  const start = html.indexOf('async function syncNow()');
  const end = html.indexOf('function reviewLegacyScheduleRepairBackup()', start);
  assert.ok(start >= 0 && end > start, 'syncNow source should be present');
  vm.runInContext(html.slice(start, end), context);
  return {
    run: () => context.syncNow(),
    resolveRemote,
    resolveUpload,
    waitForUpload: () => uploadStarted,
    switchProfile: () => { context.currentUser = 'SOFÍA RECIO'; },
    editSchedule: () => {
      const changed = { ...schedule, Lunes: ['Historia', ...schedule.Lunes.slice(1)] };
      values.set('eso_schedule_gema_recio', JSON.stringify(changed));
      values.set('eso_sync_updated_at_gema_recio', '2027-01-03T00:00:00.000Z');
    },
    originalSchedule: schedule,
    counts: () => ({ remoteReads, remoteWrites }),
    currentTimestamp: () => values.get('eso_sync_updated_at_gema_recio'),
    downloaded: () => downloadedPayload,
    message: () => message
  };
}

test('sync aborts rather than overwriting a schedule edited during the remote read', async () => {
  const harness = createRacingSyncHarness();
  const pending = harness.run();
  await Promise.resolve();
  harness.editSchedule();
  harness.resolveRemote({
    data: { payload: { schedule: harness.originalSchedule, exams: [] }, updated_at: '2027-01-02T00:00:00.000Z' },
    error: null
  });
  await pending;
  assert.deepEqual(harness.counts(), { remoteReads: 1, remoteWrites: 0 });
  assert.equal(harness.downloaded(), null);
  assert.match(harness.message(), /datos locales.*han cambiado/i);
});

test('sync aborts if the active profile changes during the remote read', async () => {
  const harness = createRacingSyncHarness();
  const pending = harness.run();
  await Promise.resolve();
  harness.switchProfile();
  harness.resolveRemote({
    data: { payload: { schedule: harness.originalSchedule, exams: [] }, updated_at: '2027-01-02T00:00:00.000Z' },
    error: null
  });
  await pending;
  assert.deepEqual(harness.counts(), { remoteReads: 1, remoteWrites: 0 });
  assert.equal(harness.downloaded(), null);
  assert.match(harness.message(), /perfil o la sesión.*han cambiado/i);
});


test('sync does not replace the local timestamp when edits occur during an upload', async () => {
  const harness = createRacingSyncHarness();
  const pending = harness.run();
  await Promise.resolve();
  harness.resolveRemote({ data: null, error: null });
  await harness.waitForUpload();
  harness.editSchedule();
  harness.resolveUpload({ error: null });
  await pending;
  assert.deepEqual(harness.counts(), { remoteReads: 1, remoteWrites: 1 });
  assert.equal(harness.currentTimestamp(), '2027-01-03T00:00:00.000Z');
  assert.match(harness.message(), /instantánea anterior.*cambios locales posteriores.*conservado/i);
});
