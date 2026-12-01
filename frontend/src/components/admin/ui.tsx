import Link from "next/link";
import type { ReactNode } from "react";

export const inputCls =
  "w-full rounded-lg border border-brand-sand bg-white px-3 py-2 text-sm text-brand-dark outline-none focus:border-brand-bronze";
export const btnPrimary =
  "rounded-lg bg-brand-dark px-4 py-2 text-sm font-medium text-brand-cream transition-colors hover:bg-brand-deep disabled:opacity-50";
export const btnGhost =
  "rounded-lg border border-brand-sand bg-white px-3 py-1.5 text-xs text-brand-dark transition-colors hover:bg-brand-sand/40 disabled:opacity-50";
export const btnDanger =
  "rounded-lg border border-red-300 bg-white px-3 py-1.5 text-xs text-red-700 transition-colors hover:bg-red-50 disabled:opacity-50";
export const tableCls = "w-full text-right text-sm";
export const thCls =
  "whitespace-nowrap border-b border-brand-sand px-3 py-2 text-xs font-semibold text-brand-deep";
export const tdCls = "border-b border-brand-sand/60 px-3 py-2 align-middle";

export function PageTitle({
  title,
  subtitle,
  actions,
}: {
  title: string;
  subtitle?: string;
  actions?: ReactNode;
}) {
  return (
    <div className="mb-6 flex flex-
