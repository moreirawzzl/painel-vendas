import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canTransitionOrder, assertOrderTransition } from '../lib/order-state.mjs';
import { safeCsvCell, toCsv } from '../lib/csv-core.mjs';
import { buildPixPayload, crc16Ccitt } from '../lib/pix-core.mjs';

test('order state machine accepts only documented transitions', () => {
  assert.equal(canTransitionOrder('aguardando_pagamento', 'em_analise'), true);
  assert.equal(canTransitionOrder('expirado', 'pago'), true);
  assert.equal(canTransitionOrder('pago', 'entregue'), true);
  assert.equal(canTransitionOrder('entregue', 'pago'), false);
  assert.equal(canTransitionOrder('reembolsado', 'pago'), false);
  assert.throws(() => assertOrderTransition('recusado', 'pago'), /Transição inválida/);
});

test('CSV neutralizes spreadsheet formulas and quotes separators', () => {
  assert.equal(safeCsvCell('=HYPERLINK("https://bad")'), '"\'=HYPERLINK(""https://bad"")"');
  assert.equal(safeCsvCell('linha\nquebrada;ok'), '"linha quebrada;ok"');
  assert.match(toCsv([{ value: '+cmd' }], ['value']), /\+cmd/);
});

test('Pix payload contains exact cents and valid CRC16', () => {
  const payload = buildPixPayload({ key: 'chave@example.com', receiver: 'Loja KZ', city: 'Sao Paulo', amountCents: 2590, txid: 'KZABCD1234' });
  assert.match(payload, /540525\.90/);
  assert.match(payload, /6304[0-9A-F]{4}$/);
  assert.equal(payload.slice(-4), crc16Ccitt(payload.slice(0, -4)));
  assert.throws(() => buildPixPayload({ key: 'pix', receiver: 'Loja', city: 'SP', amountCents: 1.5, txid: 'KZ' }), /Valor Pix inválido/);
});


import { detectReceiptBuffer } from '../bot-integration/kz-shop-bot.mjs';

test('receipt detector recognizes only allowed file signatures and size', () => {
  const jpeg = Buffer.from([0xff,0xd8,0xff,0xe0,0,0x10,0x4a,0x46]);
  const png = Buffer.from([137,80,78,71,13,10,26,10]);
  const webp = Buffer.from('RIFF0000WEBP','ascii');
  const pdf = Buffer.from('%PDF-1.7', 'ascii');
  assert.equal(detectReceiptBuffer(jpeg)?.mime, 'image/jpeg');
  assert.equal(detectReceiptBuffer(png)?.mime, 'image/png');
  assert.equal(detectReceiptBuffer(webp)?.mime, 'image/webp');
  assert.equal(detectReceiptBuffer(pdf)?.mime, 'application/pdf');
  assert.equal(detectReceiptBuffer(Buffer.from('not a file')), null);
  assert.equal(detectReceiptBuffer(Buffer.alloc(5 * 1024 * 1024 + 1)), null);
});
