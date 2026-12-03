import { describe, expect, it } from "vitest";
import { agentDisplayName, agentGroupIds, canonicalAgentId, consolidatedAgents } from "./agentIdentity";
import type { Agent } from "../types/api";

const agents: Agent[] = [
  { agent_id: 1, full_name: "Aigerim Kasymova", email: "", role: "agent", is_active: true, user: null },
  { agent_id: 2, full_name: "Yerlan Zhakupov", email: "", role: "agent", is_active: true, user: null },
  { agent_id: 3, full_name: "Saule Ibraeva", email: "", role: "manager", is_active: true, user: null },
  { agent_id: 4, full_name: "Bolat Serikov", email: "", role: "agent", is_active: false, user: null },
  { agent_id: 5, full_name: "Agent 1", email: "", role: "agent", is_active: true, user: 101 },
  { agent_id: 6, full_name: "Agent 2", email: "", role: "agent", is_active: true, user: 102 },
  { agent_id: 7, full_name: "Agent 3", email: "", role: "agent", is_active: true, user: 103 },
  { agent_id: 8, full_name: "Agent 4", email: "", role: "agent", is_active: true, user: 104 },
];

describe("consolidated front-end agent identities", () => {
  it("maps the four legacy labels to the matching real agents", () => {
    expect(agents.slice(4).map((agent) => agentDisplayName(agent.full_name))).toEqual([
      "Aigerim Kasymova", "Yerlan Zhakupov", "Saule Ibraeva", "Bolat Serikov",
    ]);
  });

  it("groups historical booking ids while keeping one option per person", () => {
    expect(agentGroupIds(1, agents)).toEqual([1, 5]);
    expect(consolidatedAgents(agents).map((agent) => agent.agent_id)).toEqual([1, 2, 3, 8]);
    expect(canonicalAgentId(5, agents)).toBe(1);
    expect(canonicalAgentId(8, agents)).toBe(8);
  });
});
