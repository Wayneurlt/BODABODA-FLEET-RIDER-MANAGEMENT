-- Per-bike billing, each bike on its own: a bike is paid for until its own date, and locked
-- after a short grace once that has passed. The business itself no longer runs out.

-- AlterTable
ALTER TABLE "BillingCheckout" ADD COLUMN     "motorbikeIds" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- AlterTable
ALTER TABLE "Motorbike" ADD COLUMN     "paidUntil" TIMESTAMP(3);

-- CreateIndex
CREATE INDEX "Motorbike_organizationId_paidUntil_idx" ON "Motorbike"("organizationId", "paidUntil");

-- Owners who paid on the per-bike price: the bikes they paid for (oldest first) keep the date they paid until.
WITH live AS (
  SELECT DISTINCT ON (s."organizationId") s."organizationId", s."currentPeriodEnd", s."bikes"
  FROM "Subscription" s JOIN "SubscriptionPlan" p ON p."id" = s."planId"
  WHERE p."code" = 'PER_BIKE' AND s."status" IN ('ACTIVE', 'PAST_DUE')
  ORDER BY s."organizationId", s."createdAt" DESC
), ranked AS (
  SELECT m."id", l."currentPeriodEnd", l."bikes",
         ROW_NUMBER() OVER (PARTITION BY m."organizationId" ORDER BY m."createdAt", m."id") AS n
  FROM "Motorbike" m JOIN live l ON l."organizationId" = m."organizationId"
  WHERE m."archivedAt" IS NULL AND m."status" NOT IN ('SOLD', 'RETIRED')
)
UPDATE "Motorbike" m SET "paidUntil" = r."currentPeriodEnd"
FROM ranked r WHERE m."id" = r."id" AND r.n <= r."bikes";

-- Owners still in a free trial move to the per-bike price; their trial ends when it was going to.
UPDATE "Subscription" SET "planId" = (SELECT "id" FROM "SubscriptionPlan" WHERE "code" = 'PER_BIKE'), "amount" = 0
WHERE "status" = 'TRIALING'
  AND EXISTS (SELECT 1 FROM "SubscriptionPlan" WHERE "code" = 'PER_BIKE')
  AND "planId" <> (SELECT "id" FROM "SubscriptionPlan" WHERE "code" = 'PER_BIKE');

-- On the per-bike price the business never lapses (bikes do): past-due or ended ones go back to active.
UPDATE "Subscription" s SET "status" = 'ACTIVE'
FROM "SubscriptionPlan" p
WHERE p."id" = s."planId" AND p."code" = 'PER_BIKE' AND s."status" IN ('PAST_DUE', 'EXPIRED')
  AND NOT EXISTS (
    SELECT 1 FROM "Subscription" n
    WHERE n."organizationId" = s."organizationId" AND n."status" <> 'CANCELLED' AND n."createdAt" > s."createdAt"
  );
