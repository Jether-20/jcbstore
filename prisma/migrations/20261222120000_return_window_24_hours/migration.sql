-- US-44 (Product Owner decision, Dec 22): the return window is 24 hours after delivery, not 7 days.
-- Earnings and commissions become approvable 24 hours after delivery, and a refund is refused once
-- the window has passed. The one settings row (id 1) is changed too; nothing else reads this value.
ALTER TABLE "settings" ALTER COLUMN "return_window_days" SET DEFAULT 1;
UPDATE "settings" SET "return_window_days" = 1 WHERE "id" = 1;
