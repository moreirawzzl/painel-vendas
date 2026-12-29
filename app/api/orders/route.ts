import { NextRequest, NextResponse } from 'next/server';
import { createOrderSchema } from '@/lib/validation';
import { assertSameOrigin, consumeRateLimit, tooManyRequests } from '@/lib/http';
import { getCurrentUser } from '@/lib/auth';
import { createAdminSupabase } from '@/lib/supabase/admin';
import { getPaymentProvider } from '@/lib/payments';
import { env, isCheckout2FARequired } from '@/lib/env';

export async function POST(request: NextRequest) {
  const originError = assertSameOrigin(request); if (originError) return originError;
  const current = await getCurrentUser();
  if (!current) return NextResponse.json({ login: true }, { status: 401 });
  if (isCheckout2FARequired) {
    const { data: aal } = await current.supabase.auth.mfa.getAuthenticatorAssuranceLevel();
    if (aal.currentLevel !== 'aal2') return NextResponse.json({ mfaRequired: true, error: 'Configure ou confirme o TOTP antes de gerar o pagamento.' }, { status: 403 });
  }
  const limited = await consumeRateLimit(request, 'create_order', 5, 600, current.user.id);
  if (!limited.allowed) return tooManyRequests(limited.retry_after);
  const parsed = createOrderSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'Produto ou chave de idempotência inválidos.' }, { status: 400 });
  const admin = createAdminSupabase();
  const { data: order, error } = await admin.rpc('kz_create_order', {
    p_user_id: current.user.id,
    p_product_id: parsed.data.productId,
    p_client_key: parsed.data.idempotencyKey,
    p_expiration_minutes: env.KZ_ORDER_EXPIRY_MINUTES,
  });
  if (error || !order?.id) return NextResponse.json({ error: 'Não foi possível criar o pedido. Confira a disponibilidade do produto.' }, { status: 409 });
  try {
    const payment = await getPaymentProvider().createCharge({ orderCode: order.code, amountCents: Number(order.total_cents), expiresAt: order.expires_at });
    const txid = payment.txid ?? `MAN${order.code.replace(/[^A-Z0-9]/g, '')}`.slice(0, 25);
    const { error: paymentError } = await admin.from('kz_payments').upsert({
      order_id: order.id, provider: payment.provider, txid, amount_cents: Number(order.total_cents), status: 'pending',
      payload: { automatic: payment.automatic, txid },
    }, { onConflict: 'txid', ignoreDuplicates: true });
    if (paymentError) throw paymentError;
    return NextResponse.json({ ...order, payment: { ...payment, txid } }, { status: 201 });
  } catch {
    return NextResponse.json({ error: 'Pedido criado, mas não foi possível preparar a instrução Pix. Procure o suporte e informe o código do pedido.', id: order.id, code: order.code }, { status: 503 });
  }
}
