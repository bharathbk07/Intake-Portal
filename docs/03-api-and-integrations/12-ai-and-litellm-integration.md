# 12 — AI and LiteLLM Integration

**Last Reviewed:** 2026-12-22  
**Documentation Scope:** Architecture, runtime vs. environment configuration, mock fallback logic, public response sanitization, knowledge-base synthesis integration, and security gaps in `backend/litellmService.mjs`.

> **Verification Status:** **Partially Implemented.** The HTTP integration code exists and mock fallback is implemented, but **no live LiteLLM endpoint has been configured or tested in this snapshot**.

---

## Table of Contents

- [Purpose & Use Cases](#purpose--use-cases)
- [Configuration Split: Environment vs. Runtime SQLite](#configuration-split-environment-vs-runtime-sqlite)
- [Execution Flow & Fallback Modes](#execution-flow--fallback-modes)
- [Public vs. Internal Follow-Up Behavior](#public-vs-internal-follow-up-behavior)
- [Knowledge Base Synthesis Helper](#knowledge-base-synthesis-helper)
- [Strict Validation & Boolean Serialization](#strict-validation--boolean-serialization)
- [Security Analysis & Known Gaps](#security-analysis--known-gaps)

---

## Purpose & Use Cases

LiteLLM (`backend/litellmService.mjs`, 760 lines) powers two capabilities:

1. **Dynamic Intake Follow-Up Questions (`generateAiFollowUps`):** Reads the submitter's selected testing track and questionnaire answers, then generates targeted clarifying follow-up questions focused primarily on **Performance**, **End-to-End**, and **Resilience** (plus Security). Submitted answers are persisted in `requests.ai_followups_json`.
2. **Knowledge Base Synthesis (`synthesizeKnowledgeBaseWithLiteLlm`):** Optionally synthesizes retrieved Jira stories, acceptance criteria, and Confluence pages into a structured request-specific knowledge base summary.

---

## Configuration Split: Environment vs. Runtime SQLite

| Setting | Storage Location | Secret? | Default in Snapshot | Admin-Editable at Runtime? |
| :--- | :--- | :-: | :--- | :-: |
| `LITELLM_BASE_URL` | Server env (`process.env`) | Endpoint | Unset | No |
| `LITELLM_API_KEY` | Server env (`process.env`) | **Yes** | Unset | No |
| `enabled` | SQLite `litellm_settings.enabled` | No | `true` (`1`) | Yes (`PUT /api/ai/settings`) |
| `model` | SQLite `litellm_settings.model` | No | `""` | Yes |
| `timeoutMs` | SQLite `litellm_settings.timeout_ms` | No | `12000` | Yes |
| `mockFallbackEnabled` | SQLite `litellm_settings.mock_fallback_enabled` | No | `true` (`1`) | Yes |
| `maxQuestions` | SQLite `litellm_settings.max_questions` | No | `4` | Yes |

Non-secret runtime settings persist in SQLite singleton row `id = 1` and apply immediately to subsequent requests without restarting Node.js.

---

## Execution Flow & Fallback Modes

1. If `enabled === false` → immediately returns disabled status with empty `questions: []`.
2. If both `LITELLM_BASE_URL` and `LITELLM_API_KEY` are configured → issues `POST {baseUrl}/chat/completions` with `AbortSignal` timeout (`timeoutMs`), parses structured JSON questions, clamps count to `maxQuestions`.
3. If unconfigured, timed out, unreachable, or returns invalid JSON:
   - If `mockFallbackEnabled === true` → returns deterministic, track-aware mock follow-up questions clearly labeled as fallback/mock.
   - If `mockFallbackEnabled === false` → returns `unconfigured` or `error` status with empty questions.

---

## Public vs. Internal Follow-Up Behavior

| Endpoint | Caller | Rate Limit | Response Sanitization |
| :--- | :--- | :--- | :--- |
| `POST /api/public/intake/follow-ups` | Anonymous submitter | 12/10m IP, 60 global | Strips env var names (`LITELLM_BASE_URL`/`API_KEY`), hostnames, and raw upstream error text. |
| `POST /api/ai/follow-ups` | Authenticated staff | None | Shows configuration source & operational status flags (still never returns API keys). |

---

## Knowledge Base Synthesis Helper

`synthesizeKnowledgeBaseWithLiteLlm()` accepts untrusted source excerpts (Jira/Confluence) and synthesizes a concise request-specific summary with source citations. Notably, this function sets `redirect: 'error'` on `fetch`.

---

## Strict Validation & Boolean Serialization

`PUT /api/ai/settings` invokes Python-side `validate_litellm_settings_input()`:
- Rejects non-boolean values for `enabled` and `mockFallbackEnabled` (e.g., `"true"` or `1` returns HTTP `400`).
- Validates `timeoutMs` and `maxQuestions` as bounded integers.
- Row mapper explicitly casts SQLite `0`/`1` integers using `bool(...)` so the React admin form always receives true JSON booleans (resolving the historical `"enabled must be a boolean."` save issue).

---

## Security Analysis & Known Gaps

1. **SSRF Validation Gap (High):** Unlike `backend/mcpKnowledgeService.mjs`, `parseSafeBaseUrl()` in `backend/litellmService.mjs` checks only `http:`/`https:` scheme and absence of embedded credentials — it does **not** invoke `validateSafeOutboundUrl()` to block loopback, RFC1918 private IPs, or cloud metadata endpoints (`169.254.169.254`).
2. **Redirect Handling Inconsistency (Medium):** `generateAiFollowUps()` does **not** set `redirect: 'error'` on `fetch`, whereas `synthesizeKnowledgeBaseWithLiteLlm()` does.
3. **Untrusted Model Output:** Prompt responses are treated as structured JSON data and rendered safely via React JSX escaping (no raw HTML injection).
4. **No Cost / Token Quota Controls:** No per-user token accounting or daily spend ceiling is implemented beyond request rate limiting and `maxQuestions`.
5. **Unused `@google/genai` Dependency:** `package.json` includes `@google/genai` (`^2.4.0`), but it is never imported; all AI orchestration uses LiteLLM HTTP calls.
