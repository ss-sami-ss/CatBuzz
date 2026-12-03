import { z } from "zod";
import { IsoDateTime, Uuid } from "./common";

export const FundingTarget = z.object({ targetKind: z.enum(["cat", "colony", "mission"]), targetId: Uuid });
const currency = z.string().regex(/^[A-Z]{3}$/);
const amount = z.number().int().positive().max(Number.MAX_SAFE_INTEGER);
export const FundraiserInput = FundingTarget.extend({
  title: z.string().trim().min(2).max(100),
  description: z.string().trim().max(1000).optional(),
  recipientDescription: z.string().trim().min(2).max(160),
  goalMinor: amount,
  currency,
  excessPolicy: z.string().trim().min(2).max(500),
}).strict().meta({ id: "FundraiserInput" });
export const ExpenseInput = FundingTarget.extend({
  targetKind: z.enum(["cat", "colony", "mission", "placement"]),
  catId: Uuid.optional(),
  fundraiserId: Uuid.optional(),
  amountMinor: amount,
  currency,
  category: z.string().trim().min(2).max(100),
  incurredAt: IsoDateTime,
  originalInvoiceMediaId: Uuid.optional(),
  redactedInvoiceMediaId: Uuid.optional(),
  missingInvoiceReason: z.string().trim().min(2).max(500).optional(),
}).strict().refine((input) => input.originalInvoiceMediaId
  ? !input.missingInvoiceReason && input.originalInvoiceMediaId.toLowerCase() !== input.redactedInvoiceMediaId?.toLowerCase()
  : !input.redactedInvoiceMediaId && Boolean(input.missingInvoiceReason),
).refine((input) => input.targetKind === "placement"
  ? Boolean(input.catId && input.originalInvoiceMediaId && !input.fundraiserId)
  : input.catId === undefined,
).meta({ id: "ExpenseInput" });
export const FundingReview = z.strictObject({
  decision: z.enum(["approve", "reject"]), reason: z.string().trim().min(2).max(500),
}).meta({ id: "FundingReview" });
export const FundingReceipt = z.object({ id: Uuid, status: z.string() }).meta({ id: "FundingReceipt" });

export const PublicFundraiser = z.object({
  id: Uuid, title: z.string(), description: z.string().nullable(), recipientDescription: z.string(),
  goalMinor: amount, currency, excessPolicy: z.string(), status: z.enum(["published", "closed"]),
  checkoutAvailable: z.literal(false),
}).meta({ id: "PublicFundraiser" });
export const PublicExpense = z.object({
  id: Uuid, fundraiserId: Uuid.nullable(), amountMinor: amount, currency, category: z.string().nullable(),
  day: z.iso.date(), reviewStatus: z.enum(["pending", "approved", "rejected"]),
  hasInvoice: z.boolean(), invoiceUrl: z.string().nullable(),
}).meta({ id: "PublicExpense" });
export const FundraiserReceipt = FundingReceipt.extend({ checkoutAvailable: z.literal(false) }).meta({ id: "FundraiserReceipt" });
