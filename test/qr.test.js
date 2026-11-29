// El QR de la tarjeta de entrenador (src/qr.js). Estas matrices se comprobaron con un lector real (OpenCV): si cambian,
// hay que volver a comprobarlas con un lector antes de actualizar las huellas.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {qrMatrix, qrSvg} from '../src/qr.js';

const hash = m => createHash('sha256').update(m.map(r => r.map(Number).join('')).join('\n')).digest('hex').slice(0, 16);

test('el QR del código de entrenador es el mismo que se comprobó con un lector', () => {
  const m = qrMatrix('https://redle.pages.dev/?codigo=3f2a9c1e-8b7d-4e6f-9a1b-2c3d4e5f6a7b');
  assert.equal(m.length, 37); // versión 5
  assert.equal(hash(m), 'f9ef762058307bb7');
  assert.equal(hash(qrMatrix('x'.repeat(150))), '9782fa7f0642d3e6'); // versión 8: varios bloques y patrones de alineación
});

test('el QR tiene sus tres cuadros de esquina y un margen blanco en el SVG', () => {
  const m = qrMatrix('hola'), n = m.length;
  for (const [x, y] of [[0, 0], [n - 7, 0], [0, n - 7]]) {
    assert.ok(m[y][x] && m[y + 6][x + 6] && m[y + 3][x + 3], 'cuadro de esquina');
    assert.ok(!m[y + 1][x + 1], 'anillo blanco del cuadro');
  }
  assert.match(qrSvg('hola'), /^<svg viewBox="0 0 29 29"/); // 21 + 4 + 4
  assert.throws(() => qrMatrix('x'.repeat(300)));
});
