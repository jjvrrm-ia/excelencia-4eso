const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

const html = fs.readFileSync('Excelencia_4ESO.html', 'utf8');

test('Gema and Sofía are identified as 4.º ESO students', () => {
  for (const profile of ['GEMA RECIO', 'SOFÍA RECIO']) {
    assert.match(html, new RegExp("'" + profile + "': \\{ label: 'Alumna · 4.º ESO'"));
  }
});

test('Javier is identified as teacher and project administrator, not as a student', () => {
  assert.match(html, /'JAVIER RECIO': \{ label: 'Docente · Administrador'/);
  assert.match(html, /No se considera un alumno de 4\.º ESO/);
});

test('profile role is descriptive and does not grant cloud permissions', () => {
  assert.match(html, /Roles descriptivos de los perfiles; no conceden permisos de nube/);
  assert.match(html, /function updateUserLabels\(\)/);
  assert.match(html, /roleBadge\.textContent = role\.label/);
  assert.match(html, /appVersionBadge[^>]*>3\.12/);
  assert.match(html, /resumen claro de los contenidos/);
});
