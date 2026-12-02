import type { BookingStatus } from "../types/api";
import { useText } from "../i18n";

const statusClass: Record<BookingStatus, string> = {
  Draft: "badge-neutral",
  "Awaiting payment": "badge-warning",
  Confirmed: "badge-success",
  Completed: "badge-info",
  Cancelled: "badge-danger",
};

export function StatusBadge({ status }: { status: BookingStatus }) {
  const t = useText();
  return <span className={`badge ${statusClass[status]}`}>{t(`common.status.${status}`)}</span>;
}
