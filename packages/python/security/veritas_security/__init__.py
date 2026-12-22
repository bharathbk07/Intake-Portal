"""Veritas Architecture 4.0 — Zero Trust Security Utilities (Python-native).

Implements:
- Password hashing/verification (scrypt) matching existing Node.js credential format
- Constant-time passcode & metrics token verification
- Session token generation & SHA-256 hashing
- Demo token isolation (`vlab_` prefix strictly rejected on enterprise endpoints)
- Untrusted identity header stripping & security response headers
- SSRF destination validation blocking loopback/private/link-local/metadata IPs
- In-memory TTL Idempotency-Key store & sliding-window rate limiter
"""

from __future__ import annotations

import hashlib
import hmac
import ipaddress
import os
import re
import secrets
import threading
import time
from datetime import datetime, timedelta, timezone
from typing import Any, Final
from urllib.parse import urlparse

DEMO_TOKEN_PREFIX: Final[str] = "vlab_"
SCRYPT_KEY_LEN: Final[int] = 64
SCRYPT_N: Final[int] = 16384
SCRYPT_R: Final[int] = 8
SCRYPT_P: Final[int] = 1
DEFAULT_SESSION_HOURS: Final[int] = 12
IDEMPOTENCY_KEY_RE: Final[re.Pattern[str]] = re.compile(r"^[A-Za-z0-9._:-]{8,128}$")

UNTRUSTED_IDENTITY_HEADERS: Final[frozenset[str]] = frozenset(
    {
        "x-user-id",
        "x-user-email",
        "x-user-role",
        "x-user-name",
        "x-auth-user",
        "x-forwarded-user",
        "x-remote-user",
        "x-veritas-role",
        "x-veritas-user-id",
    }
)

BLOCKED_HOSTNAMES: Final[frozenset[str]] = frozenset(
    {"localhost", "localhost.localdomain", "metadata.google.internal"}
)


def is_demo_mode() -> bool:
    return os.environ.get("VERITAS_DEMO_MODE", "").lower() == "true"


def get_env_admin_passcode() -> str | None:
    val = os.environ.get("VERITAS_ADMIN_PASSCODE", "")
    return val if val.strip() else None


def is_source_authorization_configured() -> bool:
    # Fail closed until real per-user OAuth 3LO / scoped token exchange is wired.
    return False


def is_demo_token(token: str | None) -> bool:
    return isinstance(token, str) and token.startswith(DEMO_TOKEN_PREFIX)


def validate_password_input(raw: Any) -> tuple[bool, str]:
    if not isinstance(raw, str):
        return False, "Password is required."
    if len(raw) < 8:
        return False, "Password must be at least 8 characters long."
    if len(raw) > 128:
        return False, "Password must be 128 characters or fewer."
    return True, raw


def hash_password(password: str) -> tuple[str, str]:
    """Hash password with scrypt matching Node.js `crypto.scryptSync(pw, salt, 64)` format."""
    salt_hex = secrets.token_hex(16)
    derived = hashlib.scrypt(
        password.encode("utf-8"),
        salt=salt_hex.encode("utf-8"),
        n=SCRYPT_N,
        r=SCRYPT_R,
        p=SCRYPT_P,
        dklen=SCRYPT_KEY_LEN,
    )
    return salt_hex, derived.hex()


def verify_password(password: str, expected_hash_hex: str, salt_hex: str) -> bool:
    """Constant-time verification compatible with existing Node.js scrypt hashes."""
    if not password or not expected_hash_hex or not salt_hex:
        return False
    try:
        actual = hashlib.scrypt(
            password.encode("utf-8"),
            salt=salt_hex.encode("utf-8"),
            n=SCRYPT_N,
            r=SCRYPT_R,
            p=SCRYPT_P,
            dklen=SCRYPT_KEY_LEN,
        )
        expected = bytes.fromhex(expected_hash_hex)
        if len(actual) != len(expected):
            return False
        return hmac.compare_digest(actual, expected)
    except (ValueError, TypeError):
        return False


def verify_secret_constant_time(supplied: str, expected: str) -> bool:
    if not supplied or not expected:
        return False
    a = hashlib.sha256(supplied.encode("utf-8")).digest()
    b = hashlib.sha256(expected.encode("utf-8")).digest()
    return hmac.compare_digest(a, b)


def generate_session_token() -> str:
    return secrets.token_urlsafe(32)


def hash_session_token(token: str) -> str:
    return hashlib.sha256((token or "").encode("utf-8")).hexdigest()


def compute_session_expiry_iso(hours: int = DEFAULT_SESSION_HOURS) -> str:
    dt = datetime.now(timezone.utc) + timedelta(hours=hours)
    return dt.strftime("%Y-%m-%dT%H:%M:%SZ")


def extract_bearer_token(auth_header: str | None) -> str | None:
    if not auth_header or not auth_header.lower().startswith("bearer "):
        return None
    token = auth_header[7:].strip()
    if len(token) < 16 or len(token) > 512:
        return None
    return token


def sanitize_headers(headers: dict[str, str]) -> dict[str, str]:
    """Strip spoofed client-supplied identity headers at the Zero Trust boundary."""
    return {k: v for k, v in headers.items() if k.lower() not in UNTRUSTED_IDENTITY_HEADERS}


def security_response_headers() -> dict[str, str]:
    """Baseline HTTP security headers preserving iframe compatibility in preview."""
    enforce_hsts = os.environ.get("VERITAS_ENFORCE_HSTS", "").lower() == "true"
    frame_ancestors = os.environ.get("VERITAS_CSP_FRAME_ANCESTORS", "")
    headers: dict[str, str] = {
        "X-Content-Type-Options": "nosniff",
        "Referrer-Policy": "strict-origin-when-cross-origin",
        "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
    }
    if frame_ancestors:
        headers["Content-Security-Policy"] = f"frame-ancestors {frame_ancestors}"
    if enforce_hsts:
        headers["Strict-Transport-Security"] = "max-age=31536000; includeSubDomains"
    return headers


def validate_outbound_url(raw_url: str, *, allowlist: frozenset[str] | None = None) -> tuple[bool, str]:
    """Validate outbound integration URLs against SSRF (scheme, allowlist, private IP blocks)."""
    try:
        parsed = urlparse((raw_url or "").strip())
    except Exception:
        return False, "Malformed URL."
    if parsed.scheme not in {"http", "https"}:
        return False, "Only http and https URLs are permitted."
    host = (parsed.hostname or "").lower()
    if not host:
        return False, "URL hostname is required."
    if host in BLOCKED_HOSTNAMES or host.endswith(".local"):
        return False, "Access to loopback or local hostnames is blocked."
    try:
        ip = ipaddress.ip_address(host)
        if ip.is_private or ip.is_loopback or ip.is_link_local or ip.is_reserved or ip.is_multicast:
            return False, "Access to private, loopback, or metadata IP addresses is blocked."
    except ValueError:
        pass
    if allowlist is not None and host not in allowlist:
        return False, "Destination host is not on the approved allowlist."
    return True, raw_url.strip()


def validate_safe_href(raw_url: str) -> str:
    """Allow only http/https/relative links and reject javascript:/data: schemes."""
    s = (raw_url or "").strip()
    if not s:
        return ""
    if s.startswith("/"):
        return s
    parsed = urlparse(s)
    if parsed.scheme.lower() in {"http", "https"} and parsed.hostname:
        return s
    return ""


class SlidingWindowRateLimiter:
    """Thread-safe bounded sliding-window rate limiter."""

    def __init__(self, *, max_requests: int, window_seconds: int, max_keys: int = 4096) -> None:
        self._max_requests = max_requests
        self._window_seconds = window_seconds
        self._max_keys = max_keys
        self._hits: dict[str, list[float]] = {}
        self._lock = threading.Lock()

    def check(self, key: str) -> tuple[bool, int]:
        now = time.monotonic()
        cutoff = now - self._window_seconds
        with self._lock:
            if len(self._hits) >= self._max_keys and key not in self._hits:
                # Evict oldest bucket lazily to bound memory
                oldest_key = min(self._hits, key=lambda k: self._hits[k][-1] if self._hits[k] else 0.0)
                self._hits.pop(oldest_key, None)
            bucket = [t for t in self._hits.get(key, []) if t > cutoff]
            if len(bucket) >= self._max_requests:
                retry_after = max(1, int(self._window_seconds - (now - bucket[0])) + 1)
                self._hits[key] = bucket
                return False, retry_after
            bucket.append(now)
            self._hits[key] = bucket
            return True, 0


class IdempotencyStore:
    """Thread-safe bounded TTL store for Idempotency-Key deduplication."""

    def __init__(self, *, ttl_seconds: int = 900, max_entries: int = 500) -> None:
        self._ttl = ttl_seconds
        self._max = max_entries
        self._lock = threading.Lock()
        self._entries: dict[str, tuple[float, str, int, dict[str, Any]]] = {}

    @staticmethod
    def normalize_key(raw: str | None) -> str | None:
        if not raw:
            return None
        val = raw.strip()
        return val if IDEMPOTENCY_KEY_RE.match(val) else None

    @staticmethod
    def _fingerprint(body_json: str) -> str:
        return hashlib.sha256(body_json.encode("utf-8")).hexdigest()

    def check(self, key: str, body_json: str) -> dict[str, Any]:
        fp = self._fingerprint(body_json)
        now = time.monotonic()
        with self._lock:
            item = self._entries.get(key)
            if not item:
                return {"hit": False}
            expires_at, saved_fp, status, response = item
            if now > expires_at:
                self._entries.pop(key, None)
                return {"hit": False}
            if not hmac.compare_digest(saved_fp, fp):
                return {"hit": True, "conflict": True}
            return {"hit": True, "conflict": False, "status": status, "response": response}

    def save(self, key: str, body_json: str, status: int, response: dict[str, Any]) -> None:
        fp = self._fingerprint(body_json)
        now = time.monotonic()
        with self._lock:
            if len(self._entries) >= self._max:
                expired = [k for k, v in self._entries.items() if now > v[0]]
                for k in expired:
                    self._entries.pop(k, None)
                if len(self._entries) >= self._max:
                    first = next(iter(self._entries))
                    self._entries.pop(first, None)
            self._entries[key] = (now + self._ttl, fp, status, response)
