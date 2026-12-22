/**
 * Veritas Architecture 3.0 — Shared Versioned Domain Event Contracts.
 * Compatible with the existing SQLite `transactional_outbox` table and target
 * RabbitMQ / Kafka message brokers during migration.
 */
import crypto from 'node:crypto';

export const EVENT_SCHEMA_VERSION = '1.0.0';

export const DOMAIN_EVENTS = Object.freeze({
  REQUEST_SUBMITTED: 'veritas.request.submitted.v1',
  REQUEST_STATUS_CHANGED: 'veritas.request.status_changed.v1',
  REQUEST_ASSIGNED: 'veritas.request.assigned.v1',
  REQUEST_REPORT_COMPLETED: 'veritas.request.report_completed.v1',
  CONFIG_QUESTIONNAIRE_UPDATED: 'veritas.config.questionnaire_updated.v1',
  CONFIG_TRACK_UPDATED: 'veritas.config.track_updated.v1',
  INGESTION_JOB_REQUESTED: 'veritas.ingestion.job_requested.v1',
  INGESTION_JOB_COMPLETED: 'veritas.ingestion.job_completed.v1',
  PROFILE_PUBLISHED: 'veritas.intelligence.profile_published.v1',
  REVIEW_DECISION_RECORDED: 'veritas.intelligence.review_recorded.v1',
});

const ALLOWED_EVENTS = new Set(Object.values(DOMAIN_EVENTS));

/**
 * Create a standardized CloudEvents-inspired domain event envelope.
 */
export function createEventEnvelope({
  eventType,
  aggregateType,
  aggregateId,
  source,
  correlationId,
  traceId,
  payload = {},
  idempotencyKey,
}) {
  if (!ALLOWED_EVENTS.has(eventType)) {
    throw new Error(`Unregistered domain event type: ${eventType}`);
  }
  return {
    specVersion: EVENT_SCHEMA_VERSION,
    eventId: `evt_${crypto.randomUUID()}`,
    eventType,
    aggregateType: String(aggregateType || 'unknown'),
    aggregateId: String(aggregateId || ''),
    source: String(source || 'veritas-core'),
    occurredAt: new Date().toISOString(),
    correlationId: correlationId || crypto.randomUUID(),
    ...(traceId ? { traceId } : {}),
    ...(idempotencyKey ? { idempotencyKey } : {}),
    data: payload,
  };
}

/**
 * Validate minimal envelope invariants before publishing or consuming.
 */
export function validateEventEnvelope(envelope) {
  const errors = [];
  if (!envelope || typeof envelope !== 'object') {
    return { ok: false, errors: ['Envelope must be an object.'] };
  }
  if (!ALLOWED_EVENTS.has(envelope.eventType)) {
    errors.push('Invalid or unregistered eventType.');
  }
  if (!envelope.eventId || typeof envelope.eventId !== 'string') {
    errors.push('eventId is required.');
  }
  if (!envelope.aggregateType || typeof envelope.aggregateType !== 'string') {
    errors.push('aggregateType is required.');
  }
  if (!envelope.aggregateId || typeof envelope.aggregateId !== 'string') {
    errors.push('aggregateId is required.');
  }
  if (!envelope.occurredAt || Number.isNaN(Date.parse(envelope.occurredAt))) {
    errors.push('occurredAt must be a valid ISO-8601 timestamp.');
  }
  if (!envelope.correlationId || typeof envelope.correlationId !== 'string') {
    errors.push('correlationId is required.');
  }
  return { ok: errors.length === 0, errors };
}
