import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Card, FollowupChip, FollowupRow, KpiCard } from "../components/CrmUI";
import { ClientSourceChart, MonthlyBookingsChart } from "../components/DashboardCharts";
import { EmptyState, Feedback, PageHeading } from "../components/Feedback";
import { StatusBadge } from "../components/StatusBadge";
import { api, errorMessage } from "../services/api";
import type { Agent, Booking, Client, DashboardSummary, Interaction, MyDaySummary, Tour } from "../types/api";
import { allResults } from "../services/api";
import { agentDisplayName } from "../utils/agentIdentity";
import { useAuth } from "../services/AuthContext";
import { useText, localeFor } from "../i18n";
import { useTranslation } from "react-i18next";


export function DashboardPage() {
  const tx = useText();
  const { i18n } = useTranslation();
  const locale = localeFor(i18n.language);
  const money = (value: string | number) => new Intl.NumberFormat(locale, { style: "currency", currency: "KZT", maximumFractionDigits: 0 }).format(Number(value));
  const date = (value: string) => new Date(`${value}T12:00:00`).toLocaleDateString(locale, { day: "numeric", month: "short", year: "numeric" });
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [myDay, setMyDay] = useState<MyDaySummary | null>(null);
  const [overdue, setOverdue] = useState<Interaction[]>([]);
  const [managerData, setManagerData] = useState<{ bookings: Booking[]; clients: Client[]; tours: Tour[]; agents: Agent[]; activity: Interaction[] } | null>(null);
  const { user } = useAuth();
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (user?.role === "agent" ? Promise.all([api.myDay(), api.interactions({ bucket: "overdue" })]).then(([day, late]) => { setMyDay(day); setOverdue(late.results); }) : Promise.all([
      api.dashboard(), allResults((page) => api.bookings({ page })), allResults((page) => api.clients({ page })), allResults((page) => api.tours({ page })), allResults((page) => api.agents({ page })), allResults((page) => api.interactions({ page })),
    ]).then(([dashboard, bookings, clients, tours, agents, activity]) => { setSummary(dashboard); setManagerData({ bookings, clients, tours, agents, activity }); })).catch((reason) => setError(errorMessage(reason))).finally(() => setLoading(false));
  }, [user?.role]);

  if (user?.role === "agent") return <>
    <PageHeading title={tx("pages.dashboard.myDay")} description={tx("pages.dashboard.myDayDescription")} action={<Link className="button button-primary" to="/bookings/new">{tx("common.actions.newBooking")}</Link>} />
    {error && <Feedback>{error}</Feedback>}{loading && <div className="panel loading-panel">{tx("pages.dashboard.loadingMyDay")}</div>}
    {myDay && <>
      <section className="metric-grid agent-kpi-grid">
        <KpiCard label={tx("pages.dashboard.todayFollowups")} value={myDay.today_followups.length} hint={tx("pages.dashboard.scheduledToday")} tone="blue" />
        <KpiCard label={tx("pages.dashboard.overdue")} value={overdue.length} hint={tx("pages.dashboard.attention")} tone="red" />
        <KpiCard label={tx("pages.dashboard.myUnpaid")} value={myDay.unpaid_bookings.length} hint={tx("common.status.Awaiting payment")} tone="orange" />
      </section>
      <section className="agent-day-grid">
        <div className="agent-day-column">
          <Card title={tx("pages.dashboard.overdueFollowups")} action={<Link to="/followups">{tx("common.actions.viewAll")}</Link>}>
            {overdue.length ? <div className="followup-list">{overdue.map((item) => <FollowupRow key={item.interaction_id} name={item.client_name} detail={item.note || item.type} chip={<FollowupChip state="overdue" />} />)}</div> : <EmptyState>{tx("pages.dashboard.nothingOverdue")}</EmptyState>}
          </Card>
          <Card title={tx("pages.dashboard.todayFollowups")} action={<Link to="/followups">{tx("common.actions.viewAll")}</Link>}>
            {myDay.today_followups.length ? <div className="followup-list">{myDay.today_followups.map((item) => <FollowupRow key={item.interaction_id} name={item.client_name} detail={item.note || item.type} chip={<FollowupChip state="today" />} />)}</div> : <EmptyState>{tx("pages.dashboard.noTodayFollowups")}</EmptyState>}
          </Card>
        </div>
        <Card title={tx("pages.dashboard.myUnpaid")} action={<Link to="/bookings">{tx("common.actions.viewAll")}</Link>}>
          {myDay.unpaid_bookings.length ? <div className="compact-list">{myDay.unpaid_bookings.map((booking) => <div className="compact-row" key={booking.booking_id}>
            <div><Link className="person-name" to={`/bookings/${booking.booking_id}/edit`}>Booking #{booking.booking_id}</Link><span>{booking.client_name}</span></div>
            <div className="compact-side"><StatusBadge status={booking.status} /><strong>{money(booking.total_price)}</strong></div>
          </div>)}</div> : <EmptyState>{tx("common.empty.unpaidBookings")}</EmptyState>}
          <div className="agent-quick-actions"><Link className="button button-primary" to="/clients/new">{tx("common.actions.newClient")}</Link><Link className="button button-secondary" to="/bookings/new">{tx("common.actions.newBooking")}</Link></div>
        </Card>
      </section>
    </>}
  </>;

  return (
    <>
      <PageHeading title={tx("pages.dashboard.dashboard")} description={tx("pages.dashboard.description")} action={<Link className="button button-primary" to="/bookings/new">{tx("common.actions.newBooking")}</Link>} />
      {error && <Feedback>{error}</Feedback>}
      {loading && <div className="panel loading-panel">{tx("pages.dashboard.loading")}</div>}
      {summary && managerData && (() => {
        const unpaid = managerData.bookings.filter((booking) => booking.status === "Awaiting payment").slice(0, 6);
        const byAgent = new Map<string, number>(); managerData.bookings.forEach((booking) => { const name = agentDisplayName(booking.agent_name); byAgent.set(name, (byAgent.get(name) ?? 0) + 1); });
        const topAgents = [...byAgent.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5);
        const filling = [...managerData.tours].sort((a, b) => (a.seats_left / Math.max(1, a.seats_total)) - (b.seats_left / Math.max(1, b.seats_total))).slice(0, 5);
        const sources = [{ key: "phone", value: "Phone" }, { key: "instagram", value: "Instagram" }, { key: "whatsapp", value: "WhatsApp" }, { key: "walkIn", value: "Walk-in" }].map(({ key, value }) => ({ source: tx(`source.${key}`), count: managerData.clients.filter((client) => client.source === value).length }));
        const activity = [...managerData.activity].sort((a, b) => b.interaction_date.localeCompare(a.interaction_date)).slice(0, 5);
        const monthLabels = Array.from({ length: 6 }, (_, index) => { const d = new Date(); d.setMonth(d.getMonth() - (5 - index), 1); return d.toLocaleDateString(locale, { month: "short" }); });
        const monthCounts = monthLabels.map((label, index) => { const d = new Date(); d.setMonth(d.getMonth() - (5 - index), 1); const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`; return { label, value: managerData.bookings.filter((booking) => booking.created_at.startsWith(key)).length }; });
        return <>
          <section className="metric-grid manager-kpis">
            <KpiCard label={tx("pages.dashboard.totalClients")} value={summary.clients_count} hint={tx("pages.dashboard.clientRecords")} />
            <KpiCard label={tx("pages.dashboard.totalBookings")} value={summary.bookings_count} hint={tx("pages.dashboard.acrossTeam")} />
            <KpiCard label={tx("pages.dashboard.confirmedValue")} value={money(summary.confirmed_completed_booking_value)} hint={tx("pages.dashboard.excludesUnpaid")} tone="blue" />
          </section>
          <section className="manager-dashboard-grid">
            <Card title={tx("pages.dashboard.byMonth")} action={<Link to="/bookings">{tx("pages.dashboard.allBookings")}</Link>}>
              <MonthlyBookingsChart labels={monthCounts.map((item) => item.label)} values={monthCounts.map((item) => item.value)} />
            </Card>
            <Card title={tx("pages.dashboard.clientsBySource")} action={<Link to="/clients">{tx("pages.dashboard.viewClients")}</Link>}>
              <div className="source-chart-layout"><ClientSourceChart labels={sources.map((item) => item.source)} values={sources.map((item) => item.count)} /><div className="source-chart-list">{sources.map((item, index) => <div className="source-chart-row" key={item.source}><span><i className={`source-dot source-${index}`} />{item.source}</span><b>{item.count}</b></div>)}</div></div>
            </Card>
            <Card title={tx("pages.dashboard.unpaid")} action={<Link to="/bookings">{tx("common.actions.viewAll")}</Link>}>
              {unpaid.length ? <div className="table-scroll"><table><thead><tr><th>{tx("common.labels.client")}</th><th>{tx("common.labels.departure")}</th><th>{tx("common.labels.agent")}</th><th>{tx("common.labels.total")}</th></tr></thead><tbody>{unpaid.map((booking) => <tr key={booking.booking_id}><td><Link to={`/bookings/${booking.booking_id}/edit`}>{booking.client_name}</Link></td><td>{date(booking.departure_date)}</td><td>{agentDisplayName(booking.agent_name)}</td><td>{money(booking.total_price)}</td></tr>)}</tbody></table></div> : <EmptyState>{tx("common.empty.unpaidBookings")}</EmptyState>}
            </Card>
            <Card title={tx("pages.dashboard.toursFilling")} action={<Link to="/tours">{tx("pages.dashboard.viewTours")}</Link>}>
              {filling.length ? <div className="tour-filling-list">{filling.map((tour) => { const filled = Math.max(0, tour.seats_total - tour.seats_left); const percent = Math.min(100, Math.round(filled / Math.max(1, tour.seats_total) * 100)); return <div className="tour-filling-row" key={tour.id}><div><strong>{tour.name}</strong><span>{tour.destination} · {tour.seats_left} seats left</span></div><div className="progress-track"><i style={{ width: `${percent}%` }} /></div><b>{percent}%</b></div>; })}</div> : <EmptyState>{tx("common.empty.activeTours")}</EmptyState>}
            </Card>
            <Card title={tx("pages.dashboard.topAgents")}><div className="ranked-list">{topAgents.map(([name, count], index) => <div className="ranked-row" key={name}><span className="rank-number">{index + 1}</span><strong>{name}</strong><span>{tx("pages.dashboard.bookingsSuffix", { count })}</span></div>)}</div></Card>
            <Card title={tx("pages.dashboard.recentActivity")}><div className="compact-list">{activity.length ? activity.map((item) => <div className="compact-row" key={item.interaction_id}><div><strong>{item.client_name}</strong><span>{item.type} · {item.note || tx("pages.dashboard.interactionRecorded")}</span></div><div className="compact-side"><span>{agentDisplayName(item.agent_name)}</span><small>{date(item.interaction_date.slice(0, 10))}</small></div></div>) : <EmptyState>{tx("common.empty.activity")}</EmptyState>}</div></Card>
          </section>
        </>;
      })()}
    </>
  );
}
