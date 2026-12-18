-- Stock committed/served model: add committedStock, quantityDelivered, SnapshotStatus, wasteReason, preparationDestination

-- CreateEnum
CREATE TYPE "SnapshotStatus" AS ENUM ('COMMITTED', 'CONSUMED', 'RELEASED', 'WASTED');

-- AlterTable: RawMaterial — add committedStock
ALTER TABLE "RawMaterial" ADD COLUMN "committedStock" DECIMAL(12,4) NOT NULL DEFAULT 0;

-- AlterTable: OrderItem — add quantityDelivered
ALTER TABLE "OrderItem" ADD COLUMN "quantityDelivered" INTEGER NOT NULL DEFAULT 0;

-- AlterTable: MenuItem — add preparationDestination
ALTER TABLE "MenuItem" ADD COLUMN "preparationDestination" TEXT;

-- AlterTable: OrderStockSnapshot — add status, consumedAt, index on orderItemId
ALTER TABLE "OrderStockSnapshot" ADD COLUMN "status" "SnapshotStatus" NOT NULL DEFAULT 'COMMITTED';
ALTER TABLE "OrderStockSnapshot" ADD COLUMN "consumedAt" TIMESTAMP(3);

-- Migrate existing snapshots: they were created at fire-time deduction, so they are already consumed
UPDATE "OrderStockSnapshot" SET "status" = 'CONSUMED', "consumedAt" = "createdAt";

-- AlterTable: StockMovement — add wasteReason
ALTER TABLE "StockMovement" ADD COLUMN "wasteReason" TEXT;

-- CreateIndex
CREATE INDEX "OrderStockSnapshot_orderItemId_idx" ON "OrderStockSnapshot"("orderItemId");
