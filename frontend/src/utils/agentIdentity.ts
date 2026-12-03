import type { Agent } from "../types/api";

const legacyAgentNames: Record<string, string> = {
  "agent 1": "Aigerim Kasymova",
  "agent 2": "Yerlan Zhakupov",
  "agent 3": "Saule Ibraeva",
  "agent 4": "Bolat Serikov",
};

function normalizedName(name: string) {
  return name.trim().replace(/^demo\s+/i, "").replace(/\s+/g, " ").toLowerCase();
}

export function agentDisplayName(name: string | null | undefined) {
  if (!name) return "Unassigned";
  const normalized = normalizedName(name);
  return legacyAgentNames[normalized] ?? name.replace(/^demo\s+/i, "").trim();
}

export function consolidatedAgents(agents: Agent[]) {
  const groups = new Map<string, Agent[]>();
  agents.forEach((agent) => {
    const key = agentDisplayName(agent.full_name).toLowerCase();
    groups.set(key, [...(groups.get(key) ?? []), agent]);
  });
  return [...groups.values()].map((group) => {
    const canonicalName = agentDisplayName(group[0].full_name).toLowerCase();
    const primary = group.find((agent) => normalizedName(agent.full_name) === canonicalName);
    return (primary?.is_active ? primary : group.find((agent) => agent.is_active) ?? primary ?? group[0]);
  });
}

export function agentGroupIds(agentId: number, agents: Agent[]) {
  const selected = agents.find((agent) => agent.agent_id === agentId);
  if (!selected) return [agentId];
  const displayName = agentDisplayName(selected.full_name).toLowerCase();
  const ids = agents.filter((agent) => agentDisplayName(agent.full_name).toLowerCase() === displayName).map((agent) => agent.agent_id);
  return ids.length ? ids : [agentId];
}

export function canonicalAgentId(agentId: number, agents: Agent[]) {
  const selected = agents.find((agent) => agent.agent_id === agentId);
  if (!selected) return agentId;
  const displayName = agentDisplayName(selected.full_name).toLowerCase();
  const group = agents.filter((agent) => agentDisplayName(agent.full_name).toLowerCase() === displayName);
  const primary = group.find((agent) => normalizedName(agent.full_name) === displayName);
  return (primary?.is_active ? primary : group.find((agent) => agent.is_active) ?? primary ?? selected).agent_id;
}
