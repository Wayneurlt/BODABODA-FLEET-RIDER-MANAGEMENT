-- AlterTable
ALTER TABLE "OrganizationSettings" ADD COLUMN     "idleAlertHours" INTEGER,
ADD COLUMN     "trackingEnabled" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "trackingZoneLat" DOUBLE PRECISION,
ADD COLUMN     "trackingZoneLng" DOUBLE PRECISION,
ADD COLUMN     "trackingZoneRadiusKm" DOUBLE PRECISION;

-- AlterTable
ALTER TABLE "Rider" ADD COLUMN     "locationConsentAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "RiderLocation" (
    "riderId" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "motorbikeId" TEXT,
    "lat" DOUBLE PRECISION NOT NULL,
    "lng" DOUBLE PRECISION NOT NULL,
    "accuracyM" DOUBLE PRECISION,
    "speedKmh" DOUBLE PRECISION,
    "recordedAt" TIMESTAMP(3) NOT NULL,
    "outsideZone" BOOLEAN NOT NULL DEFAULT false,
    "idleAlertedAt" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RiderLocation_pkey" PRIMARY KEY ("riderId")
);

-- CreateTable
CREATE TABLE "LocationPing" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "riderId" TEXT NOT NULL,
    "motorbikeId" TEXT,
    "lat" DOUBLE PRECISION NOT NULL,
    "lng" DOUBLE PRECISION NOT NULL,
    "accuracyM" DOUBLE PRECISION,
    "speedKmh" DOUBLE PRECISION,
    "recordedAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LocationPing_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "RiderLocation_organizationId_idx" ON "RiderLocation"("organizationId");

-- CreateIndex
CREATE INDEX "LocationPing_organizationId_riderId_recordedAt_idx" ON "LocationPing"("organizationId", "riderId", "recordedAt");

-- CreateIndex
CREATE INDEX "LocationPing_organizationId_motorbikeId_recordedAt_idx" ON "LocationPing"("organizationId", "motorbikeId", "recordedAt");

-- CreateIndex
CREATE INDEX "LocationPing_recordedAt_idx" ON "LocationPing"("recordedAt");

-- AddForeignKey
ALTER TABLE "RiderLocation" ADD CONSTRAINT "RiderLocation_riderId_fkey" FOREIGN KEY ("riderId") REFERENCES "Rider"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LocationPing" ADD CONSTRAINT "LocationPing_riderId_fkey" FOREIGN KEY ("riderId") REFERENCES "Rider"("id") ON DELETE CASCADE ON UPDATE CASCADE;

