-- Per-bike billing paid online through Paystack. Additive only.
-- AlterTable
ALTER TABLE "Subscription" ADD COLUMN     "bikes" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "customAnnualPrice" DECIMAL(14,2),
ADD COLUMN     "customMonthlyPrice" DECIMAL(14,2);

-- AlterTable
ALTER TABLE "SubscriptionPayment" ADD COLUMN     "bikes" INTEGER,
ADD COLUMN     "provider" TEXT;

-- CreateTable
CREATE TABLE "BillingCheckout" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "subscriptionId" TEXT NOT NULL,
    "reference" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "billingCycle" "BillingCycle" NOT NULL,
    "bikes" INTEGER NOT NULL,
    "unitPrice" DECIMAL(14,2) NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'KES',
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "channel" TEXT,
    "paidAt" TIMESTAMP(3),
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BillingCheckout_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "BillingCheckout_reference_key" ON "BillingCheckout"("reference");

-- CreateIndex
CREATE INDEX "BillingCheckout_organizationId_createdAt_idx" ON "BillingCheckout"("organizationId", "createdAt");

-- CreateIndex
CREATE INDEX "BillingCheckout_status_createdAt_idx" ON "BillingCheckout"("status", "createdAt");

-- AddForeignKey
ALTER TABLE "BillingCheckout" ADD CONSTRAINT "BillingCheckout_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BillingCheckout" ADD CONSTRAINT "BillingCheckout_subscriptionId_fkey" FOREIGN KEY ("subscriptionId") REFERENCES "Subscription"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- The per-bike price list. Prices are a starting point: the admin changes them under Pricing.
-- KES 150 per bike a month, KES 1,500 per bike a year (two months free).
INSERT INTO "SubscriptionPlan" ("id", "code", "name", "description", "monthlyPrice", "annualPrice", "currency", "maxMotorbikes", "maxRiders", "trialDays", "isActive", "sortOrder", "createdAt", "updatedAt")
VALUES ('plan_per_bike', 'PER_BIKE', 'Per bike', 'Pay for each bike in the fleet, monthly or yearly.', 150.00, 1500.00, 'KES', NULL, NULL, 14, true, 0, NOW(), NOW())
ON CONFLICT ("code") DO NOTHING;
