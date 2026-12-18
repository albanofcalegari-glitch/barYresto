import { prisma } from "@/db/client";
import type { Prisma } from "@prisma/client";

type AuditParams = {
  action: string;
  entity: string;
  entityId: string;
  restaurantId: string;
  userId: string;
  diff?: Prisma.InputJsonValue;
};

export async function writeAuditLog(params: AuditParams) {
  await prisma.auditLog.create({ data: params });
}
