import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export const SUPPORTED_CURRENCIES = [
  { code: "ARS", label: "Peso argentino ($)", locale: "es-AR" },
  { code: "PEN", label: "Sol peruano (S/)", locale: "es-PE" },
  { code: "USD", label: "Dólar estadounidense (US$)", locale: "en-US" },
  { code: "CLP", label: "Peso chileno ($)", locale: "es-CL" },
  { code: "COP", label: "Peso colombiano ($)", locale: "es-CO" },
  { code: "MXN", label: "Peso mexicano ($)", locale: "es-MX" },
  { code: "BRL", label: "Real brasileño (R$)", locale: "pt-BR" },
  { code: "UYU", label: "Peso uruguayo ($)", locale: "es-UY" },
] as const;

export function formatMoney(cents: number, currencyCode = "ARS"): string {
  const config = SUPPORTED_CURRENCIES.find((c) => c.code === currencyCode);
  const locale = config?.locale ?? "es-AR";
  const currency = config?.code ?? "ARS";
  return new Intl.NumberFormat(locale, {
    style: "currency",
    currency,
    maximumFractionDigits: 0,
  }).format(cents / 100);
}

/** @deprecated Use formatMoney(cents, currency) */
export const formatMoneyArs = (cents: number) => formatMoney(cents, "ARS");
