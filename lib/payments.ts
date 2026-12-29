import 'server-only';
import QRCode from 'qrcode';
import { env } from '@/lib/env';
import { buildPixPayload } from '@/lib/pix-core.mjs';

export type PaymentRequest = {
  orderCode: string;
  amountCents: number;
  expiresAt: string;
};

export type PaymentResult = {
  provider: string;
  automatic: boolean;
  copyPaste: string | null;
  qrDataUrl: string | null;
  txid: string | null;
  instructions: string;
};

export interface PaymentProvider {
  createCharge(request: PaymentRequest): Promise<PaymentResult>;
  verifyWebhook(request: Request): Promise<{ verified: false }>;
}

class ManualPixProvider implements PaymentProvider {
  async createCharge(request: PaymentRequest): Promise<PaymentResult> {
    if (!env.KZ_PIX_KEY || !env.KZ_PIX_RECEIVER || !env.KZ_PIX_CITY) {
      return {
        provider: 'manual', automatic: false, copyPaste: null, qrDataUrl: null, txid: null,
        instructions: 'O Pix ainda não foi configurado. O administrador precisa cadastrar a chave e os dados do recebedor antes de abrir pagamentos.',
      };
    }
    const txid = `${env.KZ_PIX_TXID_PREFIX}${request.orderCode.replace(/[^A-Z0-9]/g, '')}`.slice(0, 25);
    const copyPaste = buildPixPayload({
      key: env.KZ_PIX_KEY, receiver: env.KZ_PIX_RECEIVER, city: env.KZ_PIX_CITY,
      amountCents: request.amountCents, txid, description: env.KZ_PIX_DESCRIPTION,
    });
    const qrDataUrl = await QRCode.toDataURL(copyPaste, { errorCorrectionLevel: 'M', margin: 2, width: 360 });
    return {
      provider: 'manual', automatic: false, copyPaste, qrDataUrl, txid,
      instructions: 'Faça o Pix e envie o comprovante pelo WhatsApp. A imagem é somente evidência para análise; o pedido só será aprovado após conferência do extrato bancário.',
    };
  }

  async verifyWebhook(): Promise<{ verified: false }> {
    return { verified: false };
  }
}

export function getPaymentProvider(): PaymentProvider {
  // Until provider credentials and commercial terms are verified, manual mode is the only enabled adapter.
  if (env.KZ_PAYMENT_PROVIDER !== 'manual') {
    throw new Error('Provedor Pix automático ainda não está ativado. Configure manual até concluir a homologação do provedor.');
  }
  return new ManualPixProvider();
}
