-- SMS and email sending (additive): a log of every message, reset-code attempts, owner SMS reminders.

CREATE TABLE "OutboundMessage" (
    "id" TEXT NOT NULL,
    "channel" "NotificationChannel" NOT NULL,
    "purpose" TEXT NOT NULL,
    "recipient" TEXT NOT NULL,
    "userId" TEXT,
    "organizationId" TEXT,
    "status" "DeliveryStatus" NOT NULL DEFAULT 'QUEUED',
    "provider" TEXT,
    "providerMessageId" TEXT,
    "error" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "sentAt" TIMESTAMP(3),

    CONSTRAINT "OutboundMessage_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "OutboundMessage_createdAt_idx" ON "OutboundMessage"("createdAt");
CREATE INDEX "OutboundMessage_status_createdAt_idx" ON "OutboundMessage"("status", "createdAt");
CREATE INDEX "OutboundMessage_userId_purpose_createdAt_idx" ON "OutboundMessage"("userId", "purpose", "createdAt");

ALTER TABLE "UserToken" ADD COLUMN "attempts" INTEGER NOT NULL DEFAULT 0;

ALTER TABLE "OrganizationSettings" ADD COLUMN "smsReminders" BOOLEAN NOT NULL DEFAULT false;
