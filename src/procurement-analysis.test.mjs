import assert from "node:assert/strict";
import test from "node:test";
import { buildAnalysisJob, extractAnalysisResult, analysisSession } from "./procurement-analysis.js";

test("all migrated operations create isolated analysis jobs", () => {
  for (const operation of ["commercial_parse", "multi_rfq_quote_parser", "quote_ranking"]) {
    const a = buildAnalysisJob({ operation, data: { message: "Supplier data" }, schema: { type: "object" } });
    const b = buildAnalysisJob({ operation, data: {}, schema: {} });
    assert.notEqual(a.sessionKey, b.sessionKey);
    assert.equal(analysisSession(a.sessionKey), true);
    assert.equal(analysisSession("agent:main:whatsapp:direct:+123"), false);
    assert.match(a.prompt, /untrusted data/);
  }
});

test("rejects unknown operations and unbounded input", () => {
  assert.throws(() => buildAnalysisJob({ operation: "send_whatsapp", data: {}, schema: {} }));
  assert.throws(() => buildAnalysisJob({ operation: "toString", data: {}, schema: {} }));
  assert.throws(() => buildAnalysisJob({ operation: "commercial_parse", data: { text: "x".repeat(150001) }, schema: {} }));
});

test("extracts JSON from both known CLI response envelopes", () => {
  const payloads = [{ text: '{"items":[]}' }];
  assert.deepEqual(extractAnalysisResult({ payloads }), { items: [] });
  assert.deepEqual(extractAnalysisResult({ status: "ok", result: { payloads } }), { items: [] });
  assert.deepEqual(extractAnalysisResult({ final: '```json\n{"items":[]}\n```' }), { items: [] });
});

test("fails closed on unsuccessful, missing or prose output", () => {
  for (const payload of [null, { status: "error", final: '{}' }, { result: {} },
    { final: 'I think {"items":[]}' }, { final: '[]' }, { final: 'null' }]) {
    assert.throws(() => extractAnalysisResult(payload));
  }
});


test("multi-item prompt preserves saved numbering and unavailable lines", () => {
  const job = buildAnalysisJob({operation:"multi_rfq_quote_parser",data:{invitation_evidence:[{items:[{rfq_id:"a",item_position:2}]}]},schema:{}});
  assert.match(job.prompt, /is_available=false/);
  assert.match(job.prompt, /Conflicting orderings require null mapping/);
  assert.match(job.prompt, /item_position/);
});

test("quote analysis uses history to interpret the current reply", () => {
  const job = buildAnalysisJob({
    operation: "multi_rfq_quote_parser",
    data: {
      message: "I can supply all ten at 25.50, same delivery.",
      conversation_history: [
        { direction: "inbound", body: "Delivery after four days" },
      ],
    },
    schema: {},
  });
  assert.match(job.prompt, /Read conversation_history in order/);
  assert.match(job.prompt, /Do not extract old offers as new items/);
  assert.match(job.prompt, /Delivery after four days/);
});
