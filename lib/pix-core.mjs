const normalizeAscii = (value, max) => String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9 .-]/g, ' ').replace(/\s+/g, ' ').trim().toUpperCase().slice(0, max);
const tlv = (id, value) => `${id}${String(value.length).padStart(2, '0')}${value}`;

export function crc16Ccitt(input) {
  let crc = 0xffff;
  for (const byte of new TextEncoder().encode(input)) {
    crc ^= byte << 8;
    for (let i = 0; i < 8; i += 1) crc = (crc & 0x8000) ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

export function buildPixPayload({ key, receiver, city, amountCents, txid, description = 'Pedido KZ' }) {
  if (!key || key.length > 100) throw new Error('Chave Pix inválida.');
  if (!Number.isSafeInteger(amountCents) || amountCents < 1) throw new Error('Valor Pix inválido.');
  if (!/^[A-Za-z0-9]{1,25}$/.test(txid)) throw new Error('TXID inválido.');
  const merchant = normalizeAscii(receiver, 25);
  const merchantCity = normalizeAscii(city, 15);
  if (!merchant || !merchantCity) throw new Error('Nome e cidade do recebedor precisam estar configurados.');
  const account = tlv('00', 'BR.GOV.BCB.PIX') + tlv('01', key.trim()) + (description ? tlv('02', normalizeAscii(description, 72)) : '');
  const additional = tlv('05', txid);
  const amount = (amountCents / 100).toFixed(2);
  const body = tlv('00', '01') + tlv('01', '12') + tlv('26', account) + tlv('52', '0000') + tlv('53', '986') + tlv('54', amount) + tlv('58', 'BR') + tlv('59', merchant) + tlv('60', merchantCity) + tlv('62', additional) + '6304';
  return body + crc16Ccitt(body);
}
