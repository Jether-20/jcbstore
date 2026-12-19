-- US-33: admins edit the rates. The database also enforces the limits (docs/03 US-33):
-- platform fee 0–50%, highest commission at most 50%, and fee + highest commission at most 100%,
-- so a merchant earning can never go below zero (Sprint 3 security review).
ALTER TABLE "settings" ADD CONSTRAINT "settings_rate_limits" CHECK (
    "platform_fee_bps" BETWEEN 0 AND 5000
    AND "max_commission_bps" <= 5000
    AND "platform_fee_bps" + "max_commission_bps" <= 10000
);
