import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { DomainEventBus, type DomainEvent } from "../src/index.ts";

describe("DomainEventBus & Background Job Runner", () => {
  it("dispatches matching handlers and deduplicates repeated event IDs", async () => {
    const bus = new DomainEventBus();
    let handledCount = 0;

    bus.register({
      id: "stock-alert-job",
      name: "Low Stock Handler",
      eventTypes: ["stock.low"],
      handle: async () => {
        handledCount += 1;
        return { success: true };
      },
    });

    const event: DomainEvent = {
      id: "evt-1001",
      name: "stock.low",
      organizationId: "org-1",
      timestamp: new Date().toISOString(),
      data: { sku: "SKU-1", available: 2 },
    };

    const first = await bus.publish(event);
    const second = await bus.publish(event);

    assert.equal(first.deduplicated, false);
    assert.equal(first.executedJobs.length, 1);
    assert.equal(first.executedJobs[0]?.success, true);
    assert.equal(second.deduplicated, true);
    assert.equal(handledCount, 1);
  });

  it("retries failed jobs and moves exhausted failures into dead-letter queue for replay", async () => {
    const bus = new DomainEventBus();
    let shouldFail = true;
    let attempts = 0;

    bus.register({
      id: "webhook-dispatch",
      name: "Outbound Webhook Job",
      eventTypes: ["order.placed"],
      maxRetries: 1,
      handle: async () => {
        attempts += 1;
        if (shouldFail) {
          throw new Error("Upstream 503");
        }
        return { success: true };
      },
    });

    const event: DomainEvent = {
      id: "evt-fail-1",
      name: "order.placed",
      organizationId: "org-1",
      timestamp: new Date().toISOString(),
      data: { orderId: "ord-99" },
    };

    const report = await bus.publish(event);
    assert.equal(attempts, 2);
    assert.equal(report.executedJobs[0]?.success, false);

    const dlq = bus.getDeadLetters("org-1");
    assert.equal(dlq.length, 1);
    assert.equal(dlq[0]?.lastError, "Upstream 503");

    shouldFail = false;
    const replay = await bus.replayDeadLetter(dlq[0].id);
    assert.equal(replay.replayed, true);
    assert.equal(replay.success, true);
    assert.equal(bus.getDeadLetters("org-1").length, 0);
  });
});
