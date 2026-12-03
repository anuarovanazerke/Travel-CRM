import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useSearchParams } from "react-router-dom";
import { EmptyState, Feedback, PageHeading } from "../components/Feedback";
import { Icon } from "../components/Icons";
import { api, errorMessage } from "../services/api";
import type { Client, Page } from "../types/api";
import { useAuth } from "../services/AuthContext";
import { allResults } from "../services/api";
import type { Agent } from "../types/api";
import { agentDisplayName } from "../utils/agentIdentity";
import { localeFor, useText } from "../i18n";

const sources = ["Phone", "Instagram", "WhatsApp", "Walk-in"] as const;
const bookingOptions = ["all", "has", "none", "unpaid"] as const;
const sourceKeys: Record<string, string> = { Phone: "source.phone", Instagram: "source.instagram", WhatsApp: "source.whatsapp", "Walk-in": "source.walkIn" };
const bookingKeys: Record<string, string> = { all: "common.bookingFilters.all", has: "common.bookingFilters.has", none: "common.bookingFilters.none", unpaid: "common.bookingFilters.unpaid" };
const sortKeys: Record<string, string> = { name: "common.sortOptions.name", newest: "common.sortOptions.newest", bookings: "common.sortOptions.bookings", spent: "common.sortOptions.spent" };

export function ClientsPage() {
  const tx = useText();
  const { i18n } = useTranslation();
  const { user } = useAuth();
  const isManager = user?.role === "manager" || user?.role === "admin" || user?.is_staff;
  const canDelete = user?.role === "admin" || user?.is_staff;
  const [searchParams, setSearchParams] = useSearchParams();
  const [page, setPage] = useState<Page<Client> | null>(null);
  const [agents, setAgents] = useState<Agent[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [refreshVersion, setRefreshVersion] = useState(0);
  const query = searchParams.toString();
  const currentSearch = searchParams.get("search") ?? "";
  const selectedSources = searchParams.getAll("source");
  const bookingFilter = searchParams.get("bookings") ?? "all";
  const fromDate = searchParams.get("created_from") ?? "";
  const toDate = searchParams.get("created_to") ?? "";
  const agentFilter = searchParams.get("agent") ?? "";
  const includeArchived = searchParams.get("archived") === "true";
  const sort = searchParams.get("sort") ?? "newest";
  const pageNumber = Number(searchParams.get("page") ?? "1") || 1;
  const sourceLabel = (value: string) => tx(sourceKeys[value] ?? value);
  const bookingLabel = (value: string) => tx(bookingKeys[value] ?? value);
  const sortLabel = (value: string) => tx(sortKeys[value] ?? value);
  const displayDate = (value: string) => new Date(value).toLocaleDateString(localeFor(i18n.language), { day: "numeric", month: "short", year: "numeric" });

  function updateParams(updates: Record<string, string | string[] | null>, replace = false) {
    const next = new URLSearchParams(searchParams);
    Object.entries(updates).forEach(([key, value]) => {
      next.delete(key);
      if (Array.isArray(value)) value.forEach((item) => next.append(key, item));
      else if (value) next.set(key, value);
    });
    if (!("page" in updates)) next.delete("page");
    setSearchParams(next, { replace });
  }

  useEffect(() => {
    if (!isManager) { setAgents([]); return; }
    allResults((pageIndex) => api.agents({ page: pageIndex })).then(setAgents).catch(() => setAgents([]));
  }, [isManager]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setLoading(true);
      setError("");
      api.clients({
        page: pageNumber,
        search: currentSearch,
        source: selectedSources,
        bookings: bookingFilter,
        created_from: fromDate,
        created_to: toDate,
        ...(isManager ? { agent: agentFilter, archived: includeArchived } : {}),
        sort,
      }).then(setPage).catch((reason) => setError(errorMessage(reason))).finally(() => setLoading(false));
    }, currentSearch ? 250 : 0);
    return () => window.clearTimeout(timer);
  }, [query, isManager, refreshVersion]);

  const activeFilters = useMemo(() => {
    const chips: { id: string; label: string; remove: () => void }[] = [];
    if (currentSearch) chips.push({ id: "search", label: tx("common.searchPrefix", { value: currentSearch }), remove: () => updateParams({ search: null }) });
    selectedSources.forEach((source) => chips.push({ id: `source-${source}`, label: tx("common.sourcePrefix", { value: sourceLabel(source) }), remove: () => updateParams({ source: selectedSources.filter((item) => item !== source) }) }));
    if (bookingFilter !== "all") chips.push({ id: "bookings", label: bookingLabel(bookingFilter), remove: () => updateParams({ bookings: null }) });
    if (fromDate) chips.push({ id: "from", label: tx("common.fromPrefix", { value: fromDate }), remove: () => updateParams({ created_from: null }) });
    if (toDate) chips.push({ id: "to", label: tx("common.toPrefix", { value: toDate }), remove: () => updateParams({ created_to: null }) });
    if (isManager && agentFilter) chips.push({ id: "agent", label: tx("common.agentPrefix", { value: agentDisplayName(agents.find((item) => item.agent_id === Number(agentFilter))?.full_name) }), remove: () => updateParams({ agent: null }) });
    if (isManager && includeArchived) chips.push({ id: "archived", label: tx("common.archived"), remove: () => updateParams({ archived: null }) });
    if (sort !== "newest") chips.push({ id: "sort", label: tx("common.sortPrefix", { value: sortLabel(sort) }), remove: () => updateParams({ sort: null }) });
    return chips;
  }, [query, agents, isManager]);

  async function remove(client: Client) {
    if (!window.confirm(tx("pages.clients.deleteConfirm", { name: client.full_name }))) return;
    setNotice("");
    try {
      await api.deleteClient(client.client_id);
      setNotice(tx("pages.clients.deleted"));
      setRefreshVersion((version) => version + 1);
    } catch (reason) { setError(errorMessage(reason)); }
  }

  return <>
    <PageHeading title={tx("pages.clients.title")} description={tx("pages.clients.description", { count: page?.count ?? "—" })} action={<Link className="button button-primary" to="/clients/new">{tx("common.actions.newClient")}</Link>} />
    {notice && <Feedback tone="success">{notice}</Feedback>}
    {error && <Feedback>{error}</Feedback>}
    <section className="panel table-panel">
      <details className="client-filter-panel" open>
        <summary>{tx("pages.clients.filters")}</summary>
        <div className="client-filter-content">
          <label className="search-field client-search"><span className="sr-only">{tx("pages.clients.searchLabel")}</span><input value={currentSearch} onChange={(event) => updateParams({ search: event.target.value || null }, true)} placeholder={tx("pages.clients.searchPlaceholder")} /><Icon name="search" /></label>
          <label className="field"><span>{tx("pages.clients.source")}</span><select multiple value={selectedSources} onChange={(event) => updateParams({ source: Array.from(event.target.selectedOptions, (option) => option.value) })}>{sources.map((source) => <option key={source} value={source}>{sourceLabel(source)}</option>)}</select></label>
          <label className="field"><span>{tx("pages.clients.bookings")}</span><select value={bookingFilter} onChange={(event) => updateParams({ bookings: event.target.value === "all" ? null : event.target.value })}>{bookingOptions.map((value) => <option key={value} value={value}>{bookingLabel(value)}</option>)}</select></label>
          <label className="field"><span>{tx("pages.clients.createdFrom")}</span><input type="date" value={fromDate} onChange={(event) => updateParams({ created_from: event.target.value || null })} /></label>
          <label className="field"><span>{tx("pages.clients.createdTo")}</span><input type="date" value={toDate} onChange={(event) => updateParams({ created_to: event.target.value || null })} /></label>
          {isManager && <label className="field"><span>{tx("pages.clients.assignedAgent")}</span><select value={agentFilter} onChange={(event) => updateParams({ agent: event.target.value || null })}><option value="">{tx("pages.clients.allAgents")}</option>{agents.map((agent) => <option key={agent.agent_id} value={agent.agent_id}>{agentDisplayName(agent.full_name)}</option>)}</select></label>}
          {isManager && <label className="client-archived-toggle"><input type="checkbox" checked={includeArchived} onChange={(event) => updateParams({ archived: event.target.checked ? "true" : null })} />{tx("common.archivedToggle")}</label>}
          <label className="field"><span>{tx("pages.clients.sort")}</span><select value={sort} onChange={(event) => updateParams({ sort: event.target.value === "newest" ? null : event.target.value })}>{Object.entries(sortKeys).map(([value, key]) => <option key={value} value={value}>{tx(key)}</option>)}</select></label>
          <button className="button button-secondary client-reset" type="button" onClick={() => setSearchParams(new URLSearchParams(), { replace: true })}>{tx("common.actions.reset")}</button>
        </div>
        {activeFilters.length > 0 && <div className="active-filter-chips" aria-label={tx("common.activeFilters")}>{activeFilters.map((chip) => <button type="button" key={chip.id} className="filter-chip" onClick={chip.remove}>{chip.label}<span aria-hidden="true"> ×</span></button>)}</div>}
      </details>
      {loading ? <div className="loading-panel">{tx("pages.clients.loading")}</div> : page?.results.length ? <>
        <div className="table-scroll"><table><thead><tr><th>{tx("pages.clients.client")}</th><th>{tx("pages.clients.phone")}</th><th>{tx("pages.clients.email")}</th><th>{tx("pages.clients.sourceHeader")}</th><th>{tx("pages.clients.agent")}</th><th>{tx("pages.clients.added")}</th><th><span className="sr-only">{tx("pages.clients.actions")}</span></th></tr></thead>
          <tbody>{page.results.map((client) => <tr key={client.client_id}>
            <td><span className="person-name">{client.full_name}</span><span className="subline">{tx("common.clientNumber", { id: client.client_id })}</span></td>
            <td>{client.phone}</td><td>{client.email || tx("pages.clients.emailDash")}</td><td><span className="role-badge">{sourceLabel(client.source)}</span></td><td>{agentDisplayName(agents.find((agent) => agent.agent_id === client.agent)?.full_name)}</td><td>{displayDate(client.created_at)}</td>
            <td className="row-actions"><Link to={`/clients/${client.client_id}/edit`}>{tx("pages.clients.edit")}</Link>{canDelete && <button className="text-danger" onClick={() => void remove(client)}>{tx("pages.clients.delete")}</button>}</td>
          </tr>)}</tbody></table></div>
        <div className="pagination"><span>{tx("common.pagination.showing", { start: (pageNumber - 1) * 20 + 1, end: Math.min(pageNumber * 20, page.count), count: page.count })}</span><div><button className="button button-secondary button-small" disabled={!page.previous} onClick={() => updateParams({ page: String(pageNumber - 1) })}>{tx("common.actions.previous")}</button><button className="button button-secondary button-small" disabled={!page.next} onClick={() => updateParams({ page: String(pageNumber + 1) })}>{tx("common.actions.next")}</button></div></div>
      </> : <EmptyState>{tx("common.empty.clients")}</EmptyState>}
    </section>
  </>;
}
