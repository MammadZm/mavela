import type { ReactNode } from "react";

export const inputCls =
  "w-full rounded-lg border border-brand-sand bg-white px-3 py-2 text-sm text-brand-dark outline-none focus:border-brand-bronze";

export const labelCls =
  "mb-1 block text-sm font-medium text-brand-deep";

export const btnPrimary =
  "rounded-lg bg-brand-dark px-4 py-2 text-sm font-medium text-brand-cream transition-colors hover:bg-brand-deep disabled:opacity-50";

export const btnSecondary =
  "rounded-lg border border-brand-sand bg-brand-cream px-4 py-2 text-sm font-medium text-brand-dark transition-colors hover:bg-brand-sand/40 disabled:opacity-50";

export const btnGhost =
  "rounded-lg border border-brand-sand bg-white px-3 py-1.5 text-xs text-brand-dark transition-colors hover:bg-brand-sand/40 disabled:opacity-50";

export const btnDanger =
  "rounded-lg border border-red-300 bg-white px-3 py-1.5 text-xs text-red-700 transition-colors hover:bg-red-50 disabled:opacity-50";

export const tableCls = "w-full text-right text-sm";

export const thCls =
  "whitespace-nowrap border-b border-brand-sand px-3 py-2 text-xs font-semibold text-brand-deep";

export const tdCls =
  "border-b border-brand-sand/60 px-3 py-2 align-middle";

export function PageTitle({
  title,
  subtitle,
  action,
}: {
  title: string;
  subtitle?: string;
  action?: ReactNode;
}) {
  return (
    <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
      <div>
        <h1 className="text-xl font-bold text-brand-deep">{title}</h1>
        {subtitle && (
          <p className="mt-1 text-sm text-brand-bronze">{subtitle}</p>
        )}
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}

export function Card({
  title,
  action,
  children,
}: {
  title?: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="rounded-xl border border-brand-sand bg-white p-4 shadow-sm sm:p-5">
      {(title || action) && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          {title && (
            <h2 className="text-base font-semibold text-brand-deep">
              {title}
            </h2>
          )}
          {action && <div>{action}</div>}
        </div>
      )}
      {children}
    </section>
  );
}

const badgeStyles: Record<string, string> = {
  danger: "bg-red-100 text-red-700",
  warning: "bg-amber-100 text-amber-800",
  success: "bg-emerald-100 text-emerald-700",
  neutral: "bg-gray-100 text-gray-700",
  primary: "bg-brand-sand/50 text-brand-deep",
};

export function Badge({
  variant = "neutral",
  children,
}: {
  variant?: string;
  children: ReactNode;
}) {
  const style = badgeStyles[variant] ?? badgeStyles.neutral;

  return (
    <span
      className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${style}`}
    >
      {children}
    </span>
  );
}

export function ErrorBox({
  message,
}: {
  message?: string | null;
}) {
  if (!message) return null;

  return (
    <div
      role="alert"
      className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
    >
      {message}
    </div>
  );
}

export function Loading({
  text = "در حال بارگذاری...",
}: {
  text?: string;
}) {
  return (
    <div
      role="status"
      className="flex items-center justify-center gap-3 py-8 text-sm text-brand-bronze"
    >
      <span className="h-5 w-5 animate-spin rounded-full border-2 border-brand-sand border-t-brand-bronze" />
      <span>{text}</span>
    </div>
  );
}

export function StatCard({
  title,
  value,
  subtitle,
}: {
  title: string;
  value: ReactNode;
  subtitle?: ReactNode;
}) {
  return (
    <div className="rounded-xl border border-brand-sand bg-white p-4 shadow-sm">
      <p className="text-sm text-brand-bronze">{title}</p>

      <div className="mt-2 text-2xl font-bold text-brand-deep">
        {value}
      </div>

      {subtitle && (
        <p className="mt-1 text-xs text-brand-bronze">
          {subtitle}
        </p>
      )}
    </div>
  );
}
