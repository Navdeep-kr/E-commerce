/**
 * Storefront Ops Background Jobs & Event Bus Engine
 * Part 5: Typed event bus with idempotent dispatch, retries, dead-letter queue,
 * and optional Inngest cloud event forwarding.
 */

export type DomainEventType =
  | "order.placed"
  | "order.cancelled"
  | "order.shipped"
  | "stock.low"
  | "stock.synced"
  | "payment.failed"
  | "return.received"
  | "ticket.created"
  | "task.overdue";

export interface DomainEvent<T = Record<string, unknown>> {
  id: string;
  name: DomainEventType;
  organizationId: string;
  timestamp: string;
  data: T;
}

export interface JobDefinition<T = unknown> {
  id: string;
  name: string;
  eventTypes?: DomainEventType[];
  maxRetries?: number;
  handle: (event: DomainEvent<T>) => Promise<{ success: boolean; result?: unknown }>;
}

export interface JobDeadLetterRecord {
  id: string;
  jobId: string;
  event: DomainEvent;
  attempts: number;
  lastError: string;
  failedAt: string;
}

export interface DispatchReport {
  eventId: string;
  deduplicated: boolean;
  forwardedToInngest: boolean;
  executedJobs: Array<{ jobId: string; success: boolean; attempts: number; error?: string }>;
}

export class DomainEventBus {
  private jobs: Map<string, JobDefinition<Record<string, unknown>>> = new Map();
  private processedEventIds: Set<string> = new Set();
  private deadLetters: JobDeadLetterRecord[] = [];
  private readonly maxDedupeHistory = 5000;

  register<T = Record<string, unknown>>(job: JobDefinition<T>): void {
    this.jobs.set(job.id, job as unknown as JobDefinition<Record<string, unknown>>);
  }

  unregister(jobId: string): boolean {
    return this.jobs.delete(jobId);
  }

  listJobs(): Array<{ id: string; name: string; eventTypes?: DomainEventType[] }> {
    return Array.from(this.jobs.values()).map((j) => ({
      id: j.id,
      name: j.name,
      eventTypes: j.eventTypes,
    }));
  }

  getDeadLetters(organizationId?: string): JobDeadLetterRecord[] {
    if (!organizationId) return [...this.deadLetters];
    return this.deadLetters.filter((d) => d.event.organizationId === organizationId);
  }

  private markProcessed(eventId: string): void {
    this.processedEventIds.add(eventId);
    if (this.processedEventIds.size > this.maxDedupeHistory) {
      const oldest = this.processedEventIds.values().next().value;
      if (oldest) this.processedEventIds.delete(oldest);
    }
  }

  private async forwardToInngestAsync(event: DomainEvent): Promise<boolean> {
    const eventKey = process.env.INNGEST_EVENT_KEY;
    if (!eventKey || eventKey.startsWith("your-")) {
      return false;
    }
    try {
      const res = await fetch(`https://inn.gs/e/${encodeURIComponent(eventKey)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: event.id,
          name: `storefront/${event.name}`,
          ts: Date.parse(event.timestamp) || Date.now(),
          data: {
            organizationId: event.organizationId,
            ...event.data,
          },
        }),
      });
      return res.ok;
    } catch {
      return false;
    }
  }

  private async executeJobWithRetry(
    job: JobDefinition<Record<string, unknown>>,
    event: DomainEvent
  ): Promise<{ jobId: string; success: boolean; attempts: number; error?: string }> {
    const maxRetries = Math.max(0, job.maxRetries ?? 2);
    let lastError = "Unknown job execution error";

    for (let attempt = 1; attempt <= maxRetries + 1; attempt++) {
      try {
        const res = await job.handle(event);
        if (res.success) {
          return { jobId: job.id, success: true, attempts: attempt };
        }
        lastError = "Job handler returned success=false";
      } catch (err) {
        lastError = (err as Error)?.message || String(err);
      }

      if (attempt <= maxRetries) {
        await new Promise((resolve) => setTimeout(resolve, Math.min(50, attempt * 10)));
      }
    }

    this.deadLetters.unshift({
      id: `dlq_${event.id}_${job.id}`,
      jobId: job.id,
      event,
      attempts: maxRetries + 1,
      lastError,
      failedAt: new Date().toISOString(),
    });
    if (this.deadLetters.length > 500) {
      this.deadLetters.pop();
    }

    return { jobId: job.id, success: false, attempts: maxRetries + 1, error: lastError };
  }

  async publish<T extends Record<string, unknown> = Record<string, unknown>>(
    event: DomainEvent<T>
  ): Promise<DispatchReport> {
    if (this.processedEventIds.has(event.id)) {
      return {
        eventId: event.id,
        deduplicated: true,
        forwardedToInngest: false,
        executedJobs: [],
      };
    }
    this.markProcessed(event.id);

    const matchingJobs = Array.from(this.jobs.values()).filter(
      (job) => !job.eventTypes || job.eventTypes.includes(event.name)
    );

    const [forwardedToInngest, executedJobs] = await Promise.all([
      this.forwardToInngestAsync(event),
      Promise.all(matchingJobs.map((job) => this.executeJobWithRetry(job, event))),
    ]);

    return {
      eventId: event.id,
      deduplicated: false,
      forwardedToInngest,
      executedJobs,
    };
  }

  async replayDeadLetter(deadLetterId: string): Promise<{ replayed: boolean; success: boolean }> {
    const idx = this.deadLetters.findIndex((d) => d.id === deadLetterId);
    if (idx === -1) return { replayed: false, success: false };

    const record = this.deadLetters[idx];
    const job = this.jobs.get(record.jobId);
    if (!job) return { replayed: false, success: false };

    this.deadLetters.splice(idx, 1);
    const result = await this.executeJobWithRetry(job, record.event);
    return { replayed: true, success: result.success };
  }
}

export const defaultEventBus = new DomainEventBus();
