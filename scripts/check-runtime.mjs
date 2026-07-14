import assert from "node:assert/strict";

import {
  CHOICES,
  fallbackCards,
  normalizeCards,
  parseCardsJson,
  resolveLegacyProvider,
  selectAgentTarget
} from "../runtime/card-agent.mjs";

const agents = [
  { agentTargetId: "team:writer", providerId: "codex", available: true },
  { agentTargetId: "team:reviewer", providerId: "codex", available: true },
  { agentTargetId: "team:offline", providerId: "other", available: false }
];

assert.equal(selectAgentTarget(agents, "team:reviewer")?.agentTargetId, "team:reviewer");
assert.equal(selectAgentTarget(agents, "missing")?.agentTargetId, "team:writer");
assert.equal(selectAgentTarget([agents[2]], "")?.agentTargetId, undefined);
assert.throws(() => resolveLegacyProvider(agents, "codex"), /Multiple agents use provider/);
assert.equal(resolveLegacyProvider([agents[0]], "codex")?.agentTargetId, "team:writer");
assert.throws(
  () => resolveLegacyProvider([agents[0], { ...agents[1], available: false }], "codex"),
  /Multiple agents use provider/
);
assert.equal(resolveLegacyProvider([{ ...agents[0], available: false }], "codex"), null);

assert.equal(fallbackCards("今天吃什么", "zh-CN").length, CHOICES.length);
assert.equal(
  parseCardsJson('```json\n{"cards":[{"answer":"a"},{"answer":"b"},{"answer":"c"},{"answer":"d"},{"answer":"e"}]}\n```')?.length,
  CHOICES.length
);
assert.equal(
  normalizeCards([{ answer: "anything" }], "今天吃什么", "en")[0].choice,
  "A"
);

console.log("runtime checks passed");
