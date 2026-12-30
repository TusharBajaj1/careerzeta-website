ALTER TYPE "public"."payment_type" ADD VALUE 'advance';--> statement-breakpoint
-- Registration now needs at least Rs. 3,000 paid in total (lib/admission.ts).
-- Anyone currently marked registered with less than that goes back to pending.
UPDATE "enrollments" SET "status" = 'pending' WHERE "status" = 'registration_paid' AND "amount_paid" < 300000 AND "amount_paid" < "total_fee";
