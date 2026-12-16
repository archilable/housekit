-- 스테이 월별 매출·예약률 기록
CREATE TABLE "StayMetric" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "houseId" TEXT NOT NULL,
    "month" TEXT NOT NULL,
    "revenue" INTEGER NOT NULL,
    "occupancyRate" REAL,
    "nightsBooked" INTEGER,
    "notes" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "StayMetric_houseId_fkey" FOREIGN KEY ("houseId") REFERENCES "House" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "StayMetric_houseId_month_key" ON "StayMetric"("houseId", "month");
CREATE INDEX "StayMetric_houseId_idx" ON "StayMetric"("houseId");
