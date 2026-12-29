import { NextRequest, NextResponse } from 'next/server';
import { assertSameOrigin } from '@/lib/http';
import { getCurrentUser } from '@/lib/auth';
import { env } from '@/lib/env';
import { consumeRateLimit, tooManyRequests } from '@/lib/http';

export async function POST(request: NextRequest) {
  const originError = assertSameOrigin(request); if (originError) return originError;
  const current = await getCurrentUser();
  if (!current) return NextResponse.json({ login: true, error: 'Faça login primeiro.' }, { status: 401 });
  const limited = await consumeRateLimit(request, 'mfa_enroll', 5, 300, current.user.id);
  if (!limited.allowed) return tooManyRequests(limited.retry_after);
  const supabase = current.supabase;
  const { data: factors, error: listError } = await supabase.auth.mfa.listFactors();
  if (listError) return NextResponse.json({ error: 'Não foi possível consultar o autenticador.' }, { status: 400 });
  const verified = factors.totp.find(f => f.status === 'verified');
  if (verified) return NextResponse.json({ alreadyEnrolled: true, factorId: verified.id });
  const pending = factors.totp.find(f => f.status === 'unverified');
  if (pending) return NextResponse.json({ pending: true, factorId: pending.id, message: 'Existe um cadastro TOTP pendente. Remova-o para começar novamente.' });
  const { data, error } = await supabase.auth.mfa.enroll({ factorType: 'totp', friendlyName: `${env.NEXT_PUBLIC_SITE_NAME} — TOTP`, issuer: env.NEXT_PUBLIC_SITE_NAME });
  if (error || !data) return NextResponse.json({ error: 'Não foi possível iniciar o TOTP.' }, { status: 400 });
  return NextResponse.json({ factorId: data.id, qrCode: data.totp.qr_code, secret: data.totp.secret, uri: data.totp.uri });
}
