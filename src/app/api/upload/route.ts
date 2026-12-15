import { NextRequest, NextResponse } from "next/server";
import { requireCurrentRestaurant } from "@/lib/tenant";
import { uploadImage, isConfigured } from "@/lib/cloudinary";
import { assertPermission } from "@/lib/rbac";
import { rateLimit, RateLimitError } from "@/lib/rate-limit";

const MAX_SIZE = 5 * 1024 * 1024; // 5 MB
const ALLOWED_TYPES = ["image/jpeg", "image/png", "image/webp", "image/avif"];

export async function POST(req: NextRequest) {
  try {
    await assertPermission("menu.edit");
  } catch {
    return NextResponse.json({ error: "Sin permiso para subir archivos" }, { status: 403 });
  }

  try {
    rateLimit("upload:global", { windowMs: 60_000, max: 20 });
  } catch (e) {
    if (e instanceof RateLimitError) {
      return NextResponse.json({ error: e.message }, { status: 429 });
    }
    throw e;
  }

  if (!isConfigured) {
    return NextResponse.json(
      { error: "Cloudinary no está configurado. Usá URLs directas por ahora." },
      { status: 501 },
    );
  }

  const { restaurant } = await requireCurrentRestaurant();

  const formData = await req.formData();
  const file = formData.get("file") as File | null;

  if (!file) {
    return NextResponse.json({ error: "No se envió archivo" }, { status: 400 });
  }

  if (!ALLOWED_TYPES.includes(file.type)) {
    return NextResponse.json(
      { error: "Formato no soportado. Usá JPG, PNG o WebP." },
      { status: 400 },
    );
  }

  if (file.size > MAX_SIZE) {
    return NextResponse.json(
      { error: "La imagen no puede superar 5 MB." },
      { status: 400 },
    );
  }

  const arrayBuffer = await file.arrayBuffer();
  const buffer = Buffer.from(arrayBuffer);
  const folder = `baryresto/${restaurant.slug}`;

  const { url, publicId } = await uploadImage(buffer, folder);

  return NextResponse.json({ url, publicId });
}
