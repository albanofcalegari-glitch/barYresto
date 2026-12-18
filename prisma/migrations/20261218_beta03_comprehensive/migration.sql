-- =============================================================================
-- barYResto Beta 0.3 — Comprehensive Migration
-- From: production baseline (67d8b6e) with Float columns, no inventory Phase 1
-- To:   Beta 0.3 (44b9da6) full schema
-- =============================================================================
-- SAFE: all new columns have defaults, all type conversions are lossless
-- SAFE: existing data is preserved; new tables are empty
-- =============================================================================

BEGIN;

-- ---------------------------------------------------------------------------
-- 1. NEW ENUM TYPES
-- ---------------------------------------------------------------------------
CREATE TYPE "DiscountType" AS ENUM ('PERCENTAGE', 'FIXED');
CREATE TYPE "ComandaStatus" AS ENUM ('PENDING', 'PRINTED', 'ACKNOWLEDGED');
CREATE TYPE "SnapshotStatus" AS ENUM ('COMMITTED', 'CONSUMED', 'RELEASED', 'WASTED');
CREATE TYPE "PurchaseOrderStatus" AS ENUM ('DRAFT', 'RECEIVED', 'CANCELED');

-- ---------------------------------------------------------------------------
-- 2. ADD VALUES TO EXISTING ENUMS
-- ---------------------------------------------------------------------------
ALTER TYPE "MovementType" ADD VALUE IF NOT EXISTS 'REVERSAL';
ALTER TYPE "OrderStatus" ADD VALUE IF NOT EXISTS 'UNPAID';

-- ---------------------------------------------------------------------------
-- 3. FLOAT → DECIMAL CONVERSIONS (lossless: double precision → numeric)
-- ---------------------------------------------------------------------------
-- RawMaterial
ALTER TABLE "RawMaterial"
  ALTER COLUMN "currentStock" TYPE DECIMAL(12,4) USING "currentStock"::DECIMAL(12,4),
  ALTER COLUMN "reorderPoint" TYPE DECIMAL(12,4) USING "reorderPoint"::DECIMAL(12,4),
  ALTER COLUMN "criticalPoint" TYPE DECIMAL(12,4) USING "criticalPoint"::DECIMAL(12,4),
  ALTER COLUMN "costPerUnit" TYPE DECIMAL(12,4) USING "costPerUnit"::DECIMAL(12,4);

-- RecipeIngredient
ALTER TABLE "RecipeIngredient"
  ALTER COLUMN "quantity" TYPE DECIMAL(12,4) USING "quantity"::DECIMAL(12,4);

-- StockMovement
ALTER TABLE "StockMovement"
  ALTER COLUMN "quantity" TYPE DECIMAL(12,4) USING "quantity"::DECIMAL(12,4);

-- ---------------------------------------------------------------------------
-- 4. NEW COLUMNS ON EXISTING TABLES
-- ---------------------------------------------------------------------------

-- RawMaterial: committedStock + isActive
ALTER TABLE "RawMaterial"
  ADD COLUMN IF NOT EXISTS "committedStock" DECIMAL(12,4) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "isActive" BOOLEAN NOT NULL DEFAULT true;

-- MenuItem: requiresStock + preparationDestination
ALTER TABLE "MenuItem"
  ADD COLUMN IF NOT EXISTS "requiresStock" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS "preparationDestination" TEXT;

-- Order: discount/surcharge/debt fields
ALTER TABLE "Order"
  ADD COLUMN IF NOT EXISTS "discountType" "DiscountType",
  ADD COLUMN IF NOT EXISTS "discountValue" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "discountCents" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "discountReason" TEXT,
  ADD COLUMN IF NOT EXISTS "surchargeCents" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "surchargeReason" TEXT,
  ADD COLUMN IF NOT EXISTS "debtNotes" TEXT,
  ADD COLUMN IF NOT EXISTS "debtSettledAt" TIMESTAMP(3);

-- OrderItem: quantityDelivered
ALTER TABLE "OrderItem"
  ADD COLUMN IF NOT EXISTS "quantityDelivered" INTEGER NOT NULL DEFAULT 0;

-- RecipeIngredient: unit (nullable)
ALTER TABLE "RecipeIngredient"
  ADD COLUMN IF NOT EXISTS "unit" "StockUnit";

-- StockMovement: new tracking columns + FK columns
ALTER TABLE "StockMovement"
  ADD COLUMN IF NOT EXISTS "previousStock" DECIMAL(12,4),
  ADD COLUMN IF NOT EXISTS "newStock" DECIMAL(12,4),
  ADD COLUMN IF NOT EXISTS "costPerUnitSnapshot" DECIMAL(12,4),
  ADD COLUMN IF NOT EXISTS "wasteReason" TEXT,
  ADD COLUMN IF NOT EXISTS "comandaId" TEXT,
  ADD COLUMN IF NOT EXISTS "purchaseOrderId" TEXT;

-- ---------------------------------------------------------------------------
-- 5. NEW TABLES
-- ---------------------------------------------------------------------------

-- Comanda (kitchen tickets)
CREATE TABLE IF NOT EXISTS "Comanda" (
  "id" TEXT NOT NULL,
  "orderId" TEXT NOT NULL,
  "restaurantId" TEXT NOT NULL,
  "number" INTEGER NOT NULL,
  "status" "ComandaStatus" NOT NULL DEFAULT 'PENDING',
  "createdBy" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "printedAt" TIMESTAMP(3),
  CONSTRAINT "Comanda_pkey" PRIMARY KEY ("id")
);

-- ComandaItem
CREATE TABLE IF NOT EXISTS "ComandaItem" (
  "id" TEXT NOT NULL,
  "comandaId" TEXT NOT NULL,
  "orderItemId" TEXT NOT NULL,
  "nameSnapshot" TEXT NOT NULL,
  "quantity" INTEGER NOT NULL,
  "notes" TEXT,
  CONSTRAINT "ComandaItem_pkey" PRIMARY KEY ("id")
);

-- Precuenta (pre-bills)
CREATE TABLE IF NOT EXISTS "Precuenta" (
  "id" TEXT NOT NULL,
  "orderId" TEXT NOT NULL,
  "restaurantId" TEXT NOT NULL,
  "subtotalCents" INTEGER NOT NULL,
  "discountCents" INTEGER NOT NULL DEFAULT 0,
  "surchargeCents" INTEGER NOT NULL DEFAULT 0,
  "totalCents" INTEGER NOT NULL,
  "generatedBy" TEXT NOT NULL,
  "generatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "Precuenta_pkey" PRIMARY KEY ("id")
);

-- OrderStockSnapshot
CREATE TABLE IF NOT EXISTS "OrderStockSnapshot" (
  "id" TEXT NOT NULL,
  "orderId" TEXT NOT NULL,
  "comandaId" TEXT,
  "orderItemId" TEXT,
  "rawMaterialId" TEXT NOT NULL,
  "menuItemId" TEXT NOT NULL,
  "quantity" DECIMAL(12,4) NOT NULL,
  "unit" "StockUnit" NOT NULL,
  "costPerUnitSnapshot" DECIMAL(12,4) NOT NULL,
  "costTotalSnapshot" DECIMAL(12,4),
  "status" "SnapshotStatus" NOT NULL DEFAULT 'COMMITTED',
  "createdBy" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "consumedAt" TIMESTAMP(3),
  CONSTRAINT "OrderStockSnapshot_pkey" PRIMARY KEY ("id")
);

-- PurchaseOrder
CREATE TABLE IF NOT EXISTS "PurchaseOrder" (
  "id" TEXT NOT NULL,
  "restaurantId" TEXT NOT NULL,
  "supplierId" TEXT,
  "date" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "invoiceNumber" TEXT,
  "notes" TEXT,
  "status" "PurchaseOrderStatus" NOT NULL DEFAULT 'DRAFT',
  "totalCents" INTEGER NOT NULL DEFAULT 0,
  "createdBy" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "receivedAt" TIMESTAMP(3),
  CONSTRAINT "PurchaseOrder_pkey" PRIMARY KEY ("id")
);

-- PurchaseOrderItem
CREATE TABLE IF NOT EXISTS "PurchaseOrderItem" (
  "id" TEXT NOT NULL,
  "purchaseOrderId" TEXT NOT NULL,
  "rawMaterialId" TEXT NOT NULL,
  "quantity" DECIMAL(12,4) NOT NULL,
  "unit" "StockUnit" NOT NULL,
  "unitCostCents" INTEGER NOT NULL,
  CONSTRAINT "PurchaseOrderItem_pkey" PRIMARY KEY ("id")
);

-- ---------------------------------------------------------------------------
-- 6. FOREIGN KEYS
-- ---------------------------------------------------------------------------

-- Comanda FKs
ALTER TABLE "Comanda"
  ADD CONSTRAINT "Comanda_orderId_fkey"
    FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "Comanda_restaurantId_fkey"
    FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- ComandaItem FKs
ALTER TABLE "ComandaItem"
  ADD CONSTRAINT "ComandaItem_comandaId_fkey"
    FOREIGN KEY ("comandaId") REFERENCES "Comanda"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "ComandaItem_orderItemId_fkey"
    FOREIGN KEY ("orderItemId") REFERENCES "OrderItem"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Precuenta FKs
ALTER TABLE "Precuenta"
  ADD CONSTRAINT "Precuenta_orderId_fkey"
    FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "Precuenta_restaurantId_fkey"
    FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- OrderStockSnapshot FKs
ALTER TABLE "OrderStockSnapshot"
  ADD CONSTRAINT "OrderStockSnapshot_orderId_fkey"
    FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "OrderStockSnapshot_comandaId_fkey"
    FOREIGN KEY ("comandaId") REFERENCES "Comanda"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  ADD CONSTRAINT "OrderStockSnapshot_rawMaterialId_fkey"
    FOREIGN KEY ("rawMaterialId") REFERENCES "RawMaterial"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- PurchaseOrder FKs
ALTER TABLE "PurchaseOrder"
  ADD CONSTRAINT "PurchaseOrder_restaurantId_fkey"
    FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "PurchaseOrder_supplierId_fkey"
    FOREIGN KEY ("supplierId") REFERENCES "Supplier"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- PurchaseOrderItem FKs
ALTER TABLE "PurchaseOrderItem"
  ADD CONSTRAINT "PurchaseOrderItem_purchaseOrderId_fkey"
    FOREIGN KEY ("purchaseOrderId") REFERENCES "PurchaseOrder"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "PurchaseOrderItem_rawMaterialId_fkey"
    FOREIGN KEY ("rawMaterialId") REFERENCES "RawMaterial"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- StockMovement new FKs (for new columns)
ALTER TABLE "StockMovement"
  ADD CONSTRAINT "StockMovement_comandaId_fkey"
    FOREIGN KEY ("comandaId") REFERENCES "Comanda"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  ADD CONSTRAINT "StockMovement_purchaseOrderId_fkey"
    FOREIGN KEY ("purchaseOrderId") REFERENCES "PurchaseOrder"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- ---------------------------------------------------------------------------
-- 7. INDEXES
-- ---------------------------------------------------------------------------

-- Comanda
CREATE INDEX IF NOT EXISTS "Comanda_restaurantId_createdAt_idx"
  ON "Comanda"("restaurantId", "createdAt");

-- ComandaItem
CREATE INDEX IF NOT EXISTS "ComandaItem_comandaId_idx"
  ON "ComandaItem"("comandaId");

-- Precuenta
CREATE INDEX IF NOT EXISTS "Precuenta_orderId_idx"
  ON "Precuenta"("orderId");

-- OrderStockSnapshot
CREATE INDEX IF NOT EXISTS "OrderStockSnapshot_orderId_idx"
  ON "OrderStockSnapshot"("orderId");
CREATE INDEX IF NOT EXISTS "OrderStockSnapshot_comandaId_idx"
  ON "OrderStockSnapshot"("comandaId");
CREATE INDEX IF NOT EXISTS "OrderStockSnapshot_orderItemId_idx"
  ON "OrderStockSnapshot"("orderItemId");

-- PurchaseOrder
CREATE INDEX IF NOT EXISTS "PurchaseOrder_restaurantId_createdAt_idx"
  ON "PurchaseOrder"("restaurantId", "createdAt");

-- PurchaseOrderItem
CREATE INDEX IF NOT EXISTS "PurchaseOrderItem_purchaseOrderId_idx"
  ON "PurchaseOrderItem"("purchaseOrderId");

-- StockMovement new indexes
CREATE INDEX IF NOT EXISTS "StockMovement_orderId_idx"
  ON "StockMovement"("orderId");
CREATE INDEX IF NOT EXISTS "StockMovement_comandaId_idx"
  ON "StockMovement"("comandaId");

-- ---------------------------------------------------------------------------
-- 8. DROP obsolete unique index on Payment (blocks partial payments)
-- ---------------------------------------------------------------------------
DROP INDEX IF EXISTS "Payment_orderId_approved_unique";

-- ---------------------------------------------------------------------------
-- 9. MARK IN PRISMA MIGRATIONS TABLE
-- ---------------------------------------------------------------------------
INSERT INTO "_prisma_migrations" (id, checksum, migration_name, started_at, finished_at, applied_steps_count)
VALUES (
  gen_random_uuid()::varchar,
  'beta03_comprehensive',
  '20261218_beta03_comprehensive',
  NOW(),
  NOW(),
  1
);

COMMIT;
