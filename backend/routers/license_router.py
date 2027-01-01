"""
License Keys Router — Assistente Moeda
Endpoints for license key validation, balance checks, and email recovery.
Zero Supabase dependency.
"""

import logging
import time
from fastapi import APIRouter, HTTPException, BackgroundTasks, Request, status
from pydantic import BaseModel, Field
from db.license_db import get_license_by_raw_key, get_licenses_by_email, hash_key
from services.email_service import send_license_key_email

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/license", tags=["License Management"])

_RECOVER_WINDOW_SEC = 900.0  # 15 minutes
_RECOVER_MAX_PER_IP = 5
_RECOVER_MAX_PER_EMAIL = 3
_recover_ip_buckets: dict[str, list[float]] = {}
_recover_email_buckets: dict[str, list[float]] = {}


def _enforce_recover_rate_limit(request: Request, email: str) -> None:
    now = time.monotonic()
    cutoff = now - _RECOVER_WINDOW_SEC
    ip = request.client.host if (request and request.client and request.client.host) else "unknown"
    email_key = email.strip().lower()

    for bucket_map in (_recover_ip_buckets, _recover_email_buckets):
        if len(bucket_map) > 1000:
            stale = [k for k, v in bucket_map.items() if not v or v[-1] < cutoff]
            for k in stale:
                bucket_map.pop(k, None)

    ip_hits = [t for t in _recover_ip_buckets.get(ip, []) if t > cutoff]
    if len(ip_hits) >= _RECOVER_MAX_PER_IP:
        _recover_ip_buckets[ip] = ip_hits
        raise HTTPException(status_code=429, detail="Muitas tentativas de recuperação. Aguarde 15 minutos.")
    em_hits = [t for t in _recover_email_buckets.get(email_key, []) if t > cutoff]
    if len(em_hits) >= _RECOVER_MAX_PER_EMAIL:
        _recover_email_buckets[email_key] = em_hits
        raise HTTPException(status_code=429, detail="Limite de recuperação para este e-mail atingido. Aguarde 15 minutos.")

    ip_hits.append(now)
    em_hits.append(now)
    _recover_ip_buckets[ip] = ip_hits
    _recover_email_buckets[email_key] = em_hits

class ValidateKeyRequest(BaseModel):
    license_key: str = Field(..., description="Chave de licença crua (ex: am_pro_...)")

class ValidateKeyResponse(BaseModel):
    valid: bool
    tier: str
    token_balance: int
    token_cap: int
    tokenBalance: int | None = None
    tokenCap: int | None = None
    expires_at: str | None = None
    message: str

class RecoverKeyRequest(BaseModel):
    email: str = Field(..., description="E-mail utilizado no Checkout do Stripe")

class RecoverKeyResponse(BaseModel):
    success: bool
    message: str

@router.post("/validate", response_model=ValidateKeyResponse)
async def validate_license_key(payload: ValidateKeyRequest):
    """
    Validates a raw license key string and returns tier and token quota.
    """
    key = payload.license_key.strip()
    if not key:
        raise HTTPException(status_code=400, detail="Chave de licença não fornecida.")
        
    rec = get_license_by_raw_key(key)
    if not rec:
        return ValidateKeyResponse(
            valid=False,
            tier="free",
            token_balance=0,
            token_cap=0,
            tokenBalance=0,
            tokenCap=0,
            message="Chave de licença inválida ou não encontrada."
        )
        
    t_bal = rec.get("token_balance", 0)
    t_cap = rec.get("token_cap", 0)
    return ValidateKeyResponse(
        valid=True,
        tier=rec.get("tier", "pro"),
        token_balance=t_bal,
        token_cap=t_cap,
        tokenBalance=t_bal,
        tokenCap=t_cap,
        expires_at=rec.get("expires_at"),
        message="Chave de licença válida."
    )

@router.post("/recover", response_model=RecoverKeyResponse)
async def recover_license_keys(payload: RecoverKeyRequest, request: Request, background_tasks: BackgroundTasks):
    """
    Sends all license keys associated with the email address to the user's inbox.
    Key recovery portal endpoint (rate-limited by IP & email to prevent email bombing).
    """
    email = payload.email.strip()
    if not email or "@" not in email or len(email) > 254:
        raise HTTPException(status_code=400, detail="E-mail inválido.")
    _enforce_recover_rate_limit(request, email)
        
    records = get_licenses_by_email(email)
    if not records:
        # Return generic message to prevent email enumeration
        return RecoverKeyResponse(
            success=True,
            message="Se existir alguma chave associada a este e-mail, ela foi enviada para sua caixa de entrada."
        )
        
    # Queue email sending in background
    for rec in records:
        raw_key = rec.get("license_key")
        tier = rec.get("tier", "pro").upper()
        if raw_key:
            background_tasks.add_task(send_license_key_email, email, raw_key, tier)
            
    return RecoverKeyResponse(
        success=True,
        message="Se existir alguma chave associada a este e-mail, ela foi enviada para sua caixa de entrada."
    )
