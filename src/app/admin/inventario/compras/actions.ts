"use server";

import { createPurchaseOrder, receivePurchaseOrder } from "@/modules/inventory/purchase-actions";

export async function createAndReceivePurchase(data: {
  supplierId?: string;
  invoiceNumber?: string;
  notes?: string;
  items: Array<{
    rawMaterialId: string;
    quantity: number;
    unit: "KG" | "G" | "LT" | "ML" | "UNIT";
    unitCostCents: number;
  }>;
}) {
  const poId = await createPurchaseOrder(data);
  await receivePurchaseOrder(poId);
  return poId;
}
