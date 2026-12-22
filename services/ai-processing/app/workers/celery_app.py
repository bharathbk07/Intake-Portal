"""Veritas Architecture 4.0 — Celery Worker Configuration (RabbitMQ + Redis).

Defines dedicated, independently scalable queues for asynchronous processing:
- jira.sync, confluence.sync, documents.process, embeddings.generate,
  ai.extract, evidence.validate, knowledge.publish, notifications.send, demo.cleanup
"""

from __future__ import annotations

import os

BROKER_URL = os.environ.get("VERITAS_AMQP_URL", "amqp://veritas:veritas@rabbitmq:5672//")
RESULT_BACKEND = os.environ.get("VERITAS_REDIS_URL", "redis://redis:6379/1")

QUEUES = (
    "jira.sync",
    "confluence.sync",
    "documents.process",
    "embeddings.generate",
    "ai.extract",
    "evidence.validate",
    "knowledge.publish",
    "notifications.send",
    "demo.cleanup",
)


def create_celery_app():
    """Instantiate configured Celery application (requires `celery[redis]`)."""
    from celery import Celery  # type: ignore[import-not-found]

    app = Celery("veritas_workers", broker=BROKER_URL, backend=RESULT_BACKEND)
    app.conf.update(
        task_serializer="json",
        accept_content=["json"],
        result_serializer="json",
        timezone="UTC",
        enable_utc=True,
        task_acks_late=True,
        worker_prefetch_multiplier=1,
        task_time_limit=180,
        task_soft_time_limit=150,
        task_reject_on_worker_lost=True,
        task_routes={
            "veritas.tasks.sync_jira": {"queue": "jira.sync"},
            "veritas.tasks.sync_confluence": {"queue": "confluence.sync"},
            "veritas.tasks.extract_knowledge": {"queue": "ai.extract"},
            "veritas.tasks.publish_knowledge": {"queue": "knowledge.publish"},
            "veritas.tasks.cleanup_demo_sandboxes": {"queue": "demo.cleanup"},
        },
        beat_schedule={
            "daily-intelligence-sync": {
                "task": "veritas.tasks.schedule_daily_sync",
                "schedule": 86400.0,
            },
            "demo-sandbox-ttl-cleanup": {
                "task": "veritas.tasks.cleanup_demo_sandboxes",
                "schedule": 300.0,
            },
        },
    )
    return app
