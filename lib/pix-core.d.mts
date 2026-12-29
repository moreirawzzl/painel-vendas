export function crc16Ccitt(input: string): string;
export function buildPixPayload(input: { key: string; receiver: string; city: string; amountCents: number; txid: string; description?: string }): string;
