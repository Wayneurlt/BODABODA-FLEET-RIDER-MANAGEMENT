-- Integrity constraints Prisma cannot express (docs/DATABASE_SCHEMA.md §5).

-- One active assignment per rider (motorbikes may be shared by several riders).
CREATE UNIQUE INDEX "rider_assignment_one_active_per_rider"
  ON "RiderAssignment" ("riderId") WHERE "endsAt" IS NULL;

-- One active remittance schedule per rider.
CREATE UNIQUE INDEX "remittance_schedule_one_active_per_rider"
  ON "RemittanceSchedule" ("riderId") WHERE "effectiveTo" IS NULL;

-- Money sanity.
ALTER TABLE "Payment"
  ADD CONSTRAINT "payment_amount_positive" CHECK ("amount" > 0),
  ADD CONSTRAINT "payment_unallocated_range" CHECK ("unallocatedAmount" >= 0 AND "unallocatedAmount" <= "amount");

ALTER TABLE "PaymentAllocation"
  ADD CONSTRAINT "allocation_amount_positive" CHECK ("amount" > 0);

ALTER TABLE "PaymentObligation"
  ADD CONSTRAINT "obligation_amounts_valid" CHECK ("amountDue" >= 0 AND "amountSettled" >= 0);

ALTER TABLE "Expense"
  ADD CONSTRAINT "expense_amount_positive" CHECK ("amount" > 0);

ALTER TABLE "RemittanceSchedule"
  ADD CONSTRAINT "schedule_amount_positive" CHECK ("amount" > 0);
-- Note: effectiveTo may be effectiveFrom - 1, meaning "superseded before it took effect".

-- Date sanity.
ALTER TABLE "LeaveRequest"
  ADD CONSTRAINT "leave_dates_ordered" CHECK ("endDate" >= "startDate");

ALTER TABLE "SickOffRequest"
  ADD CONSTRAINT "sickoff_dates_ordered" CHECK ("expectedReturnDate" >= "startDate");

ALTER TABLE "RiderAssignment"
  ADD CONSTRAINT "assignment_dates_ordered" CHECK ("endsAt" IS NULL OR "endsAt" >= "startsAt");

-- A request attachment belongs to exactly one request.
ALTER TABLE "RequestAttachment"
  ADD CONSTRAINT "attachment_single_parent" CHECK (num_nonnulls("leaveRequestId", "sickOffRequestId") = 1);
