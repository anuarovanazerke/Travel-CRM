import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { FollowupChip, FollowupRow, Modal, Toast } from "../components/CrmUI";
import { EmptyState, Feedback, PageHeading } from "../components/Feedback";
import { api, allResults, errorMessage } from "../services/api";
import type { Client, Interaction } from "../types/api";
import { agentDisplayName } from "../utils/agentIdentity";
import { useText } from "../i18n";

const tabs = ["all", "overdue", "today", "upcoming", "done"] as const;
type Bucket = (typeof tabs)[number];
const tabKeys: Record<Bucket, string> = { all: "all", overdue: "overdue", today: "today", upcoming: "upcoming", done: "completed" };
function followupState(item: Interaction): "overdue" | "today" | "upcoming" | "done" {
  if (item.follow_up_done_at) return "done";
  const due = item.follow_up_date;
  if (due && due < new Date().toISOString().slice(0, 10)) return "overdue";
  if (due === new Date().toISOString().slice(0, 10)) return "today";
  return "upcoming";
}

export function FollowupsPage() {
  const tx = useText();
  const [bucket, setBucket] = useState<Bucket>("all");
  const [items, setItems] = useState<Interaction[]>([]);
  const [counts, setCounts] = useState<Record<Bucket, number>>({ all: 0, overdue: 0, today: 0, upcoming: 0, done: 0 });
  const [clients, setClients] = useState<Client[]>([]);
  const [client, setClient] = useState(""); const [note, setNote] = useState(""); const [due, setDue] = useState("");
  const [search, setSearch] = useState("");
  const [error, setError] = useState(""); const [notice, setNotice] = useState("");
  const [createOpen, setCreateOpen] = useState(false); const [reschedule, setReschedule] = useState<Interaction | null>(null); const [newDue, setNewDue] = useState("");

  async function refresh() {
    try {
      const [rows, ...totals] = await Promise.all([
        allResults((page) => api.interactions({ page, bucket: bucket === "all" ? undefined : bucket })),
        ...tabs.map((tab) => api.interactions({ page: 1, bucket: tab === "all" ? undefined : tab })),
      ]);
      setItems(rows);
      setCounts(Object.fromEntries(tabs.map((tab, index) => [tab, totals[index].count])) as Record<Bucket, number>);
    } catch (reason) { setError(errorMessage(reason)); }
  }
  useEffect(() => { void refresh(); }, [bucket]);
  useEffect(() => { allResults((page) => api.clients({ page })).then(setClients).catch((reason) => setError(errorMessage(reason))); }, []);

  const visibleItems = useMemo(() => items.filter((item) => `${item.client_name} ${item.note} ${agentDisplayName(item.agent_name)}`.toLowerCase().includes(search.toLowerCase())), [items, search]);

  async function create(event: FormEvent) {
    event.preventDefault(); setError("");
    try {
      const selectedClient = clients.find((item) => item.client_id === Number(client));
      await api.createInteraction({ client: Number(client), agent: selectedClient?.agent, type: "Call", note, interaction_date: new Date().toISOString(), follow_up_date: due });
      setNotice(tx("pages.followups.created")); setCreateOpen(false); setClient(""); setNote(""); setDue(""); await refresh();
    } catch (reason) { setError(errorMessage(reason)); }
  }
  async function markDone(id: number) {
    try { await api.markFollowupDone(id); setNotice(tx("pages.followups.markedDone")); await refresh(); } catch (reason) { setError(errorMessage(reason)); }
  }
  async function saveReschedule(event: FormEvent) {
    event.preventDefault(); if (!reschedule || !newDue) return;
    try { await api.updateInteraction(reschedule.interaction_id, { follow_up_date: newDue }); setReschedule(null); setNotice(tx("pages.followups.rescheduled")); await refresh(); }
    catch (reason) { setError(errorMessage(reason)); }
  }

  return <>
    <PageHeading title={tx("pages.followups.title")} description={tx("pages.followups.description")} action={<button className="button button-primary" onClick={() => setCreateOpen(true)}>{tx("common.actions.newFollowup")}</button>} />
    {error && <Feedback>{error}</Feedback>}
    <section className="panel followups-panel">
      <div className="followup-tabbar" role="tablist" aria-label={tx("pages.followups.status")}>{tabs.map((tab) => <button role="tab" aria-selected={bucket === tab} key={tab} className={`followup-tab ${bucket === tab ? "active" : ""}`} onClick={() => setBucket(tab)}>{tx(`pages.followups.${tabKeys[tab]}`)}<span>{counts[tab]}</span></button>)}</div>
      <div className="followup-toolbar"><label className="search-field"><span aria-hidden="true">⌕</span><input aria-label={tx("pages.followups.searchLabel")} value={search} onChange={(event) => setSearch(event.target.value)} placeholder={tx("pages.followups.searchPlaceholder")} /></label><span className="followup-result-count">{tx("pages.followups.count", { count: visibleItems.length })}</span></div>
      {visibleItems.length ? <div className="followup-list">{visibleItems.map((item) => {
        const state = followupState(item);
        return <FollowupRow key={item.interaction_id} name={item.client_name} detail={`${item.note || item.type} · ${item.follow_up_date ?? "No date"}`} chip={<FollowupChip state={state} />}
          actions={<><button className="button button-secondary button-small" onClick={() => { setReschedule(item); setNewDue(item.follow_up_date ?? ""); }}>{tx("pages.followups.reschedule")}</button><Link className="button button-secondary button-small" to="/clients">{tx("pages.followups.open")}</Link>{state !== "done" && <button className="button button-primary button-small" onClick={() => void markDone(item.interaction_id)}>{tx("pages.followups.done")}</button>}</>} />;
      })}</div> : <EmptyState>{tx("pages.followups.empty")}</EmptyState>}
    </section>
    {createOpen && <Modal title={tx("pages.followups.newTitle")} onClose={() => setCreateOpen(false)}><form className="crm-modal-form" onSubmit={(event) => void create(event)}>
      <label className="field"><span>{tx("pages.followups.client")}</span><select value={client} required onChange={(event) => setClient(event.target.value)}><option value="">{tx("pages.followups.selectClient")}</option>{clients.map((item) => <option key={item.client_id} value={item.client_id}>{item.full_name}</option>)}</select></label>
      <label className="field"><span>{tx("pages.followups.date")}</span><input type="date" required value={due} onChange={(event) => setDue(event.target.value)} /></label>
      <label className="field"><span>{tx("pages.followups.note")}</span><textarea value={note} onChange={(event) => setNote(event.target.value)} placeholder={tx("pages.followups.notePlaceholder")} rows={3} /></label>
      {error && <Feedback>{error}</Feedback>}<div className="form-actions"><button type="button" className="button button-secondary" onClick={() => setCreateOpen(false)}>{tx("pages.followups.cancel")}</button><button className="button button-primary">{tx("pages.followups.create")}</button></div>
    </form></Modal>}
    {reschedule && <Modal title={tx("pages.followups.rescheduleTitle")} onClose={() => setReschedule(null)}><form className="crm-modal-form" onSubmit={(event) => void saveReschedule(event)}>
      <p className="muted">{tx("pages.followups.chooseDate", { name: reschedule.client_name })}</p><label className="field"><span>{tx("pages.followups.newDate")}</span><input type="date" required value={newDue} onChange={(event) => setNewDue(event.target.value)} /></label>
      {error && <Feedback>{error}</Feedback>}<div className="form-actions"><button type="button" className="button button-secondary" onClick={() => setReschedule(null)}>{tx("pages.followups.cancel")}</button><button className="button button-primary">{tx("pages.followups.saveDate")}</button></div>
    </form></Modal>}
    {notice && <Toast onClose={() => setNotice("")}>{notice}</Toast>}
  </>;
}
