-- Riders report incidents and maintenance from the Rider app, with photos as evidence (additive).

-- Evidence photos hang off the same attachment table as leave and sick-off documents.
ALTER TABLE "RequestAttachment" ADD COLUMN "incidentId" TEXT,
ADD COLUMN "maintenanceRecordId" TEXT;

ALTER TABLE "RequestAttachment" DROP CONSTRAINT "attachment_single_parent";
ALTER TABLE "RequestAttachment"
  ADD CONSTRAINT "attachment_single_parent" CHECK (num_nonnulls("leaveRequestId", "sickOffRequestId", "incidentId", "maintenanceRecordId") = 1);

CREATE INDEX "RequestAttachment_incidentId_idx" ON "RequestAttachment"("incidentId");
CREATE INDEX "RequestAttachment_maintenanceRecordId_idx" ON "RequestAttachment"("maintenanceRecordId");

ALTER TABLE "RequestAttachment" ADD CONSTRAINT "RequestAttachment_incidentId_fkey" FOREIGN KEY ("incidentId") REFERENCES "Incident"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "RequestAttachment" ADD CONSTRAINT "RequestAttachment_maintenanceRecordId_fkey" FOREIGN KEY ("maintenanceRecordId") REFERENCES "MaintenanceRecord"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- A maintenance record a rider logged. Its cost stays out of expenses until the owner adds it.
ALTER TABLE "MaintenanceRecord" ADD COLUMN "reportedByRiderId" TEXT;
CREATE INDEX "MaintenanceRecord_organizationId_reportedByRiderId_idx" ON "MaintenanceRecord"("organizationId", "reportedByRiderId");
ALTER TABLE "MaintenanceRecord" ADD CONSTRAINT "MaintenanceRecord_reportedByRiderId_fkey" FOREIGN KEY ("reportedByRiderId") REFERENCES "Rider"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
