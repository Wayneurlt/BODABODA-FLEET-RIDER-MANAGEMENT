-- Owner-app sections an owner has switched off (additive).
ALTER TABLE "OrganizationSettings" ADD COLUMN "hiddenFeatures" TEXT[] DEFAULT ARRAY[]::TEXT[];
