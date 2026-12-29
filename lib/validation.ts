import { z } from 'zod';

export const uuidSchema = z.string().uuid();
export const orderCodeSchema = z.string().regex(/^KZ-[A-F0-9]{4}-[A-F0-9]{4}$/);
export const createOrderSchema = z.object({ productId: uuidSchema, idempotencyKey: uuidSchema });
export const eventSchema = z.object({ productId: uuidSchema, eventType: z.enum(['view','click']) });
export const manualConfirmSchema = z.object({
  checkedStatement: z.literal(true),
  reference: z.string().trim().min(3).max(120),
  note: z.string().trim().max(1000).optional(),
  totpCode: z.string().regex(/^\d{6,8}$/),
});
export const refuseSchema = z.object({ reason: z.string().trim().min(5).max(500) });
export const productSchema = z.object({
  id: uuidSchema.optional(),
  slug: z.string().trim().min(2).max(80).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  titleSegments: z.array(z.object({ text: z.string().max(120), color: z.string().regex(/^#[0-9a-fA-F]{6}$/).nullable().optional() })).max(20),
  descriptionSegments: z.array(z.object({ text: z.string().max(1000), color: z.string().regex(/^#[0-9a-fA-F]{6}$/).nullable().optional() })).max(30),
  priceCents: z.number().int().min(0).max(100000000),
  oldPriceCents: z.number().int().min(0).max(100000000).nullable().optional(),
  badge: z.string().max(40).nullable().optional(),
  buttonText: z.string().trim().min(2).max(40).default('Comprar agora'),
  theme: z.object({ background: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(), text: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(), border: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(), borderWidth: z.number().min(0).max(12).optional(), glow: z.number().min(0).max(1).optional(), barColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(), barPosition: z.enum(['top','bottom']).default('top'), buttonColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(), badgeColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional() }).default({}),
  previewCoverPath: z.string().max(500).nullable().optional(),
  previewVideoPath: z.string().max(500).nullable().optional(),
  previewFrames: z.array(z.string().max(500)).max(12).default([]),
  isFeatured: z.boolean().default(false),
  stock: z.number().int().min(0).nullable().optional(),
  status: z.enum(['draft','published','archived']).default('draft'),
  displayOrder: z.number().int().min(-10000).max(10000).default(0),
});
export const teamInviteSchema = z.object({ email: z.string().email().max(254).transform(v => v.toLowerCase()), role: z.enum(['staff','admin']) });
export const teamChangeSchema = z.object({ userId: uuidSchema, role: z.enum(['customer','staff','admin','owner']), status: z.enum(['active','blocked','pending_deletion']) });
