import { useEffect, useState } from "react";
import { Feedback, PageHeading } from "../components/Feedback";
import { allResults, api, errorMessage } from "../services/api";
import { useAuth } from "../services/AuthContext";
import type { Agent } from "../types/api";
import { agentDisplayName, consolidatedAgents } from "../utils/agentIdentity";
import { useText } from "../i18n";

export function TeamPage() {
  const tx = useText();
  const { user } = useAuth(); const [agents, setAgents] = useState<Agent[]>([]); const [error, setError] = useState(""); const [notice, setNotice] = useState("");
  async function load() { try { setAgents(await allResults((page) => api.agents({ page }))); } catch (reason) { setError(errorMessage(reason)); } }
  useEffect(() => { void load(); }, []);
  async function update(agent: Agent, data: Partial<Pick<Agent, "is_active" | "role">>) {
    try { await api.updateAgent(agent.agent_id, data); setNotice(tx("team.updated")); await load(); } catch (reason) { setError(errorMessage(reason)); }
  }
  if (user?.role !== "manager" && user?.role !== "admin" && !user?.is_staff) return <><PageHeading title={tx("team.title")} /><Feedback>{tx("team.noAccess")}</Feedback></>;
  const canManageAccounts = user?.role === "admin" || user?.is_staff;
  const visibleAgents = consolidatedAgents(agents).map((visible) => {
    const members = agents.filter((agent) => agentDisplayName(agent.full_name) === agentDisplayName(visible.full_name));
    // Keep the linked account as the action target, while displaying the real employee name.
    return members.find((agent) => agent.user !== null) ?? visible;
  });
  return <><PageHeading title={tx("team.accessTitle")} description={tx("team.description")} />{notice && <Feedback tone="success">{notice}</Feedback>}{error && <Feedback>{error}</Feedback>}
    {!canManageAccounts && <Feedback>{tx("team.managerNotice")}</Feedback>}
    <section className="panel table-panel"><div className="table-scroll"><table><thead><tr><th>{tx("team.employee")}</th><th>{tx("team.email")}</th><th>{tx("team.role")}</th><th>{tx("team.access")}</th>{canManageAccounts && <th>{tx("team.action")}</th>}</tr></thead><tbody>{visibleAgents.map((agent) => <tr key={agent.agent_id}><td>{agentDisplayName(agent.full_name)}</td><td>{agent.email}</td><td>{canManageAccounts ? <select value={agent.role} onChange={(event) => void update(agent, { role: event.target.value })}><option value="agent">{tx("common.roles.agent")}</option><option value="manager">{tx("common.roles.manager")}</option><option value="admin">{tx("common.roles.admin")}</option></select> : agent.role}</td><td>{agent.is_active ? tx("team.active") : agent.user ? tx("team.pending") : tx("team.inactive")}</td>{canManageAccounts && <td>{agent.user && <button className="button button-secondary button-small" onClick={() => void update(agent, { is_active: !agent.is_active })}>{agent.is_active ? tx("team.disable") : tx("team.approve")}</button>}</td>}</tr>)}</tbody></table></div></section>
  </>;
}
