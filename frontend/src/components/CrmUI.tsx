import type { ReactNode } from "react";
import { useText } from "../i18n";

export function Card({ title, action, children, className = "" }: { title?: string; action?: ReactNode; children: ReactNode; className?: string }) {
  return <section className={`panel crm-card ${className}`}>
    {(title || action) && <header className="panel-heading"><h2>{title}</h2>{action}</header>}
    {children}
  </section>;
}

export function KpiCard({ label, value, hint, tone = "blue" }: { label: string; value: ReactNode; hint?: string; tone?: string }) {
  return <article className={`metric-card crm-kpi crm-kpi-${tone}`}><span className="metric-label">{label}</span><strong>{value}</strong>{hint && <span className="metric-note">{hint}</span>}</article>;
}

export function FollowupChip({ state, children }: { state: "overdue" | "today" | "upcoming" | "done"; children?: ReactNode }) {
  const t = useText();
  const icon = { overdue: "!", today: "◷", upcoming: "→", done: "✓" }[state];
  const label = children ?? t(`pages.followups.${state === "done" ? "completed" : state}`);
  return <span className={`followup-chip followup-chip-${state}`}><span aria-hidden="true">{icon}</span>{label}</span>;
}

export function FollowupRow({ name, detail, chip, actions }: { name: string; detail: string; chip?: ReactNode; actions?: ReactNode }) {
  return <article className="followup-row"><div className="followup-row-main"><div className="followup-row-title"><strong>{name}</strong>{chip}</div><span>{detail}</span></div>{actions && <div className="followup-row-actions">{actions}</div>}</article>;
}

export function Modal({ title, children, onClose }: { title: string; children: ReactNode; onClose: () => void }) {
  const t = useText();
  return <div className="crm-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <section className="crm-modal" role="dialog" aria-modal="true" aria-labelledby="crm-modal-title"><header><h2 id="crm-modal-title">{title}</h2><button className="icon-button" type="button" aria-label={t("common.actions.close")} onClick={onClose}>×</button></header>{children}</section>
  </div>;
}

export function Toast({ children, onClose }: { children: ReactNode; onClose: () => void }) {
  const t = useText();
  return <div className="crm-toast" role="status"><span aria-hidden="true">✓</span>{children}<button type="button" aria-label={t("common.actions.dismiss")} onClick={onClose}>×</button></div>;
}
