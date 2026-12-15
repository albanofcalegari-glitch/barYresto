-- CreateIndex: guarantee at most one APPROVED payment per order (DB-level idempotency)
CREATE UNIQUE INDEX "Payment_orderId_approved_unique"
  ON "Payment" ("orderId")
  WHERE status = 'APPROVED';
