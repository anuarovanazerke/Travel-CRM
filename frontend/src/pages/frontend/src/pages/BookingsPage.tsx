import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { EmptyState, Feedback, PageHeading } from "../components/Feedback";
import { Icon } from "../components/Icons";
import { StatusBadge } from "../components/StatusBadge";
import { allResults, api, errorMessage } from "../services/api";
import type { Agent, Booking, BookingStatus, Page } from "../types/api";
import { useAuth } from "../services/AuthContext";
import { agentDisplayName, agentGroupIds, consolidatedAgents } from "../utils/agentIdentity";
import { useText, localeFor } from "../i18n";
import { useTranslation } from "react-i18next";

const statuses: BookingStatus[] = ["Draft", "Awaiting payment", "Confirmed", "Completed", "Cancelled"];
export function BookingsPage() {
  const t = useText();
  const { i18n } = useTranslation();
  const money = (value: string) => new Intl.NumberFormat(localeFor(i18n.language), { style: "currency", currency: "KZT", maximumFractionDigits: 0 }).format(Number(value));
  const date = (value: string) => new Date(`${value}T12:00:00`).toLocaleDateString(localeFor(i18n.language), { day: "numeric", month: "short", year: "numeric" });
  const { user } = useAuth();
  const manager = user?.role === "manager" || user?.role === "admin";
  const [page, setPage] = useState<Page<Booking> | null>(null);
  const [agents, setAgents] = useState<Agent[]>([]);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [agent, setAgent] = useState("");
  const [pageNumber, setPageNumber] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    allResults((pageIndex) => api.agents({ page: pageIndex })).then((agentRows) => {
      setAgents(agentRows);
    }).catch((reason) => setError(errorMessage(reason)));
  }, []);

  async function loadBookingsPage(number = pageNumber, searchValue = search, statusValue = status, agentValue = agent) {
    if (!agentValue) return api.bookings({ page: number, search: searchValue, status: statusValue });
    const ids = agentGroupIds(Number(agentValue), agents);
    if (ids.length < 2) return api.bookings({ page: number, search: searchValue, status: statusValue, agent: Number(agentValue) });
    const groupedResults = await Promise.all(ids.map((id) => allResults((pageIndex) => api.bookings({ page: pageIndex, search: searchValue, status: statusValue, agent: id }))));
    const unique = new Map<number, Booking>();
    groupedResults.flat().forEach((booking) => unique.set(booking.booking_id, booking));
    const results = [...unique.values()].sort((a, b) => a.booking_id - b.booking_id);
    const start = (number - 1) * 20;
    return { count: results.length, previous: start > 0 ? "previous" : null, next: start + 20 < results.length ? "next" : null, results: results.slice(start, start + 20) };
  }

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setLoading(true);
      setError("");
      loadBookingsPage(pageNumber, search, status, agent)
        .then(setPage).catch((reason) => setError(errorMessage(reason))).finally(() => setLoading(false));
    }, search ? 250 : 0);
    return () => window.clearTimeout(timer);
  }, [pageNumber, search, status, agent, agents]);

  function changeFilter(setter: (value: string) => void, value: string) {
    setter(value);
    setPageNumber(1);
  }

  async function remove(booking: Booking) {
    if (!window.confirm(t("pages.bookings.deleteConfirm", { id: booking.booking_id }))) return;
    try {
      await api.deleteBooking(booking.booking_id);
      setNotice(t("pages.bookings.deleted"));
      setPageNumber(1);
      setLoading(true);
      setPage(await loadBookingsPage(1));
    } catch (reason) {
      setError(errorMessage(reason));
    } finally {
      setLoading(false);
    }
  }

  return <>
    <PageHeading title={t("pages.bookings.title")} description={t("pages.bookings.description", { count: page?.count ?? "—" })} action={<Link className="button button-primary" to="/bookings/new">{t("common.actions.newBooking")}</Link>} />
    {notice && <Feedback tone="success">{notice}</Feedback>}
    {error && <Feedback>{error}</Feedback>}
    <section className="panel table-panel">
      <div className="toolbar filter-toolbar">
        <label className="search-field"><span className="sr-only">{t("pages.bookings.searchLabel")}</span><input value={search} onChange={(event) => changeFilter(setSearch, event.target.value)} placeholder={t("pages.bookings.searchPlaceholder")} /><Icon name="search" /></label>
        <label className="filter-field"><span className="sr-only">{t("pages.bookings.filterStatus")}</span><select value={status} onChange={(event) => changeFilter(setStatus, event.target.value)}><option value="">{t("pages.bookings.allStatuses")}</option>{statuses.map((item) => <option key={item} value={item}>{t(`common.status.${item}`)}</option>)}</select></label>
        {manager && <label className="filter-field"><span className="sr-only">{t("pages.bookings.filterAgent")}</span><select value={agent} onChange={(event) => changeFilter(setAgent, event.target.value)}><option value="">{t("pages.bookings.allAgents")}</option>{consolidatedAgents(agents).map((item) => <option key={item.agent_id} value={item.agent_id}>{agentDisplayName(item.full_name)}</option>)}</select></label>}
      </div>
      {loading ? <div className="loading-panel">{t("pages.bookings.loading")}</div> : page?.results.length ? <>
        <div className="table-scroll"><table><thead><tr><th>Booking</th><th>Tour</th><th>Travel dates</th><th>Agent</th><th>Status</th><th>Total</th><th><span className="sr-only">Actions</span></th></tr></thead>
          <tbody>{page.results.map((booking) => <tr key={booking.booking_id}>
            <td><span className="person-name">{booking.client_name}</span><span className="subline">Booking #{booking.booking_id}</span></td>
            <td>{booking.tour_name ?? t("common.legacyBooking")}</td><td>{date(booking.departure_date)} – {date(booking.return_date)}</td><td>{agentDisplayName(booking.agent_name)}</td><td><StatusBadge status={booking.status} /></td><td>{money(booking.total_price)}</td>
            <td className="row-actions">{(manager || booking.status === "Draft" || booking.status === "Awaiting payment") && <Link to={`/bookings/${booking.booking_id}/edit`}>Edit</Link>}{manager && <button className="text-danger" onClick={() => void remove(booking)}>Delete</button>}</td>
          </tr>)}</tbody></table></div>
        <div className="pagination"><span>Showing {(pageNumber - 1) * 20 + 1}–{Math.min(pageNumber * 20, page.count)} of {page.count}</span><div><button className="button button-secondary button-small" disabled={!page.previous} onClick={() => setPageNumber((current) => current - 1)}>Previous</button><button className="button button-secondary button-small" disabled={!page.next} onClick={() => setPageNumber((current) => current + 1)}>Next</button></div></div>
      </> : <EmptyState>No bookings match your filters.</EmptyState>}
    </section>
  </>;
}
