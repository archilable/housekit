-- CreateTable
CREATE TABLE "WebMetric" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "siteKey" TEXT NOT NULL,
    "date" TEXT NOT NULL,
    "visitors" INTEGER NOT NULL DEFAULT 0,
    "pageViews" INTEGER NOT NULL DEFAULT 0,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateIndex
CREATE UNIQUE INDEX "WebMetric_siteKey_date_key" ON "WebMetric"("siteKey", "date");

-- CreateIndex
CREATE INDEX "WebMetric_siteKey_date_idx" ON "WebMetric"("siteKey", "date");
