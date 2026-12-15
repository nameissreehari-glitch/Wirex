import hashlib
import hmac
import secrets
import time

from fastapi import Header, HTTPException

from app.config import settings

TOKEN_TTL_SECONDS = 8 * 60 * 60


def _key() -> bytes:
    if not settings.auth_secret:
        raise HTTPException(status_code=503, detail="Admin authentication is not configured.")
    return settings.auth_secret.encode("utf-8")


def authenticate(password: str) -> str:
    if not settings.admin_password:
        raise HTTPException(status_code=503, detail="Set RUVIEW_ADMIN_PASSWORD before logging in.")
    supplied = hashlib.sha256(password.encode("utf-8")).digest()
    expected = hashlib.sha256(settings.admin_password.encode("utf-8")).digest()
    if not hmac.compare_digest(supplied, expected):
        raise HTTPException(status_code=401, detail="Invalid password.")
    expires = str(int(time.time()) + TOKEN_TTL_SECONDS)
    nonce = secrets.token_urlsafe(16)
    payload = f"{expires}.{nonce}"
    signature = hmac.new(_key(), payload.encode(), hashlib.sha256).hexdigest()
    return f"{payload}.{signature}"


def require_admin(authorization: str | None = Header(default=None)) -> None:
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="Admin login required.")
    parts = authorization[7:].split(".")
    if len(parts) != 3:
        raise HTTPException(status_code=401, detail="Invalid or expired admin session.")
    expires, nonce, signature = parts
    payload = f"{expires}.{nonce}"
    expected = hmac.new(_key(), payload.encode(), hashlib.sha256).hexdigest()
    try:
        valid_time = int(expires) >= int(time.time())
    except ValueError:
        valid_time = False
    if not valid_time or not hmac.compare_digest(signature, expected):
        raise HTTPException(status_code=401, detail="Invalid or expired admin session.")
