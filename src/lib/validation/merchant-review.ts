import { z } from "zod";
import { cleanText, UNSAFE_TEXT } from "@/lib/validation/merchant";
import { REVIEW_TRANSITIONS, type MerchantReviewAction } from "@/server/domain/merchant";

export const REASON_MIN = 10;
export const REASON_MAX = 500;

const ACTIONS = Object.keys(REVIEW_TRANSITIONS) as [MerchantReviewAction, ...MerchantReviewAction[]];

/**
 * Admin decision on a merchant application (US-07). `seen` is the profile's updatedAt when the
 * admin opened it, so a decision is never made on content that changed meanwhile. The reason is
 * required to reject or suspend and ignored otherwise. `.strict()` rejects any other field.
 */
export const merchantReviewSchema = z
  .object({
    id: z.uuid(),
    action: z.enum(ACTIONS),
    seen: z.iso.datetime(),
    reason: z.string().optional(),
  })
  .strict()
  .transform(({ id, action, seen, reason }, ctx) => {
    if (!REVIEW_TRANSITIONS[action].needsReason) return { id, action, seen: new Date(seen), reason: null };
    const text = cleanText(reason ?? "");
    const message = !text
      ? "Enter a reason."
      : text.length < REASON_MIN
        ? `Use at least ${REASON_MIN} characters.`
        : text.length > REASON_MAX
          ? `Use at most ${REASON_MAX} characters.`
          : UNSAFE_TEXT.test(text)
            ? "Do not use < or > in the reason."
            : null;
    if (message) {
      ctx.addIssue({ code: "custom", path: ["reason"], message });
      return z.NEVER;
    }
    return { id, action, seen: new Date(seen), reason: text };
  });

export type MerchantReview = z.infer<typeof merchantReviewSchema>;
