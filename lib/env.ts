import { z } from 'zod';

const envSchema = z.object({
  SUPABASE_URL: z.preprocess(v => v === '' ? undefined : v, z.string().url().optional()),
  SUPABASE_PUBLISHABLE_KEY: z.preprocess(v => v === '' ? undefined : v, z.string().min(1).optional()),
  SUPABASE_SERVICE_ROLE_KEY: z.preprocess(v => v === '' ? undefined : v, z.string().min(1).optional()),
  NEXT_PUBLIC_SITE_URL: z.string().url().default('http://localhost:3000'),
  NEXT_PUBLIC_SITE_NAME: z.string().min(1).max(60).default('KZ CHEATS'),
  NEXT_PUBLIC_SITE_MARK: z.string().min(1).max(8).default('KZ'),
  KZ_OWNER_EMAIL: z.preprocess(v => v === '' ? undefined : v, z.string().email().optional()),
  KZ_REQUIRE_2FA_CHECKOUT: z.enum(['true','false']).default('true'),
  KZ_ORDER_EXPIRY_MINUTES: z.coerce.number().int().min(5).max(180).default(60),
  KZ_SECRET: z.preprocess(v => v === '' ? undefined : v, z.string().min(32).optional()),
  KZ_CRON_SECRET: z.preprocess(v => v === '' ? undefined : v, z.string().min(32).optional()),
  CRON_SECRET: z.preprocess(v => v === '' ? undefined : v, z.string().min(32).optional()),
  KZ_PIX_KEY: z.string().max(100).optional(),
  KZ_PIX_RECEIVER: z.string().max(25).optional(),
  KZ_PIX_CITY: z.string().max(15).optional(),
  KZ_PIX_DESCRIPTION: z.string().max(72).default('Pedido KZ'),
  KZ_PIX_TXID_PREFIX: z.string().max(8).default('KZ'),
  KZ_BOT_WHATSAPP: z.string().optional(),
  KZ_SUPPORT_WHATSAPP: z.string().default('5511978912732'),
  KZ_PAYMENT_PROVIDER: z.enum(['manual','efi','asaas','mercado_pago','openpix']).default('manual'),
  KZ_ALLOWED_ORIGINS: z.string().default('http://localhost:3000'),
});

export const env = envSchema.parse(process.env);
export const isProduction = process.env.NODE_ENV === 'production';
export const isCheckout2FARequired = env.KZ_REQUIRE_2FA_CHECKOUT !== 'false';

export function hasSupabaseConfig(): boolean {
  return Boolean(env.SUPABASE_URL && env.SUPABASE_PUBLISHABLE_KEY);
}

export function hasAdminSupabaseConfig(): boolean {
  return Boolean(hasSupabaseConfig() && env.SUPABASE_SERVICE_ROLE_KEY);
}
