"use server";

import { createSafeAction } from "@/lib/action-utils";
import {
  openOrder,
  addItemToOrder,
  removeItemFromOrder,
  fireOrder,
  requestClose,
  registerPayment,
  cancelOrder,
  cancelOrderItem,
  markItemReady,
  markItemDelivered,
  acknowledgeComanda,
  markComandaPrinted,
  applyDiscount,
  applySurcharge,
  markUnpaid,
} from "./actions";

export const safeOpenOrder = createSafeAction(openOrder);
export const safeAddItemToOrder = createSafeAction(addItemToOrder);
export const safeRemoveItemFromOrder = createSafeAction(removeItemFromOrder);
export const safeFireOrder = createSafeAction(fireOrder);
export const safeRequestClose = createSafeAction(requestClose);
export const safeRegisterPayment = createSafeAction(registerPayment);
export const safeCancelOrder = createSafeAction(cancelOrder);
export const safeCancelOrderItem = createSafeAction(cancelOrderItem);
export const safeMarkItemReady = createSafeAction(markItemReady);
export const safeMarkItemDelivered = createSafeAction(markItemDelivered);
export const safeAcknowledgeComanda = createSafeAction(acknowledgeComanda);
export const safeMarkComandaPrinted = createSafeAction(markComandaPrinted);
export const safeApplyDiscount = createSafeAction(applyDiscount);
export const safeApplySurcharge = createSafeAction(applySurcharge);
export const safeMarkUnpaid = createSafeAction(markUnpaid);
