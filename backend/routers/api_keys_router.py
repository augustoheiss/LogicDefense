"""
Spreadsheet API Keys Router — Assistente Moeda / Sekundo Coin-Engine
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
Manages revocable API keys for external AI agents, MCP tools, and spreadsheet automation.
Zero Supabase dependency — links directly to License Keys in SQLite/Turso.

Hardening (Red-Team Wave 0 — C-02 & M-07):
- Strict `table_id` allowlist (`^[a-zA-Z0-9_-]{1,64}$`) preventing CSV / header injection.
- Server-side 128-bit CSPRNG `table_id` for new autonomous sessions.
- Anti-IDOR ownership enforcement: rotating or revoking an existing active `table_id`
  REQUIRES proof of possession via active `X-Spreadsheet-Key`, owning non-community
  `X-License-Key`, or Godmode key verified in constant time (`hmac.compare_digest`).
"""

import hmac
import logging
import re
import secrets
from fastapi import APIRouter, HTTPException, Header, status
from pydantic import BaseModel, Field
from db.license_db import (
    get_license_by_raw_key,
    get_active_spreadsheet_api_key_by_table,
    create_spreadsheet_api_key,
    get_spreadsheet_api_key,
    revoke_spreadsheet_api_key,
    hash_key,
    is_godmode_key,
)

log = logging.getLogger(__name__)

router = APIRouter(prefix="/api/v1/api-keys", tags=["API Keys Management"])

TABLE_ID_RE = re.compile(r"^[a-zA-Z0-9_-]{1,64}$")
FREE_COMMUNITY_HASH = hash_key("free_community_license")


def _validate_table_id(raw_tid: str) -> str:
    clean = (raw_tid or "").strip()
    if not TABLE_ID_RE.match(clean):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid tableId format. Use 1-64 alphanumeric, underscore, or hyphen characters.",
        )
    return clean


def _has_table_ownership_proof(
    existing_record: dict,
    provided_sheet_key: str | None,
    provided_license_key: str | None,
) -> bool:
    """Verify constant-time ownership over an existing active spreadsheet API key record."""
    if provided_license_key and is_godmode_key(provided_license_key.strip()):
        return True

    expected_key_hash = (existing_record.get("key_hash") or "").strip()
    if provided_sheet_key and provided_sheet_key.strip() and expected_key_hash:
        provided_hash = hash_key(provided_sheet_key.strip())
        if hmac.compare_digest(provided_hash, expected_key_hash):
            return True

    expected_lic_hash = (existing_record.get("license_key_hash") or "").strip()
    if (
        provided_license_key
        and provided_license_key.strip()
        and expected_lic_hash
        and not hmac.compare_digest(expected_lic_hash, FREE_COMMUNITY_HASH)
    ):
        lic_rec = get_license_by_raw_key(provided_license_key.strip())
        if lic_rec and lic_rec.get("key_hash"):
            if hmac.compare_digest(lic_rec["key_hash"], expected_lic_hash):
                return True

    return False


class GenerateKeyRequest(BaseModel):
    table_id: str | None = Field(
        default=None,
        alias="tableId",
        description="ID da planilha ou sessão do agente. Se omitido, uma sessão autônoma efêmera (128 bits) é gerada automaticamente.",
    )
    license_key: str | None = Field(
        default=None,
        alias="licenseKey",
        description="Sua Chave de Licença PRO (am_pro_...) ou omitida para Community",
    )
    current_api_key: str | None = Field(
        default=None,
        alias="currentApiKey",
        description="Chave ativa atual (obrigatória ao rotacionar um tableId que já possui chave ativa)",
    )
    permissions: str = Field(
        default="read:write",
        description="Permissões da chave: 'read-only' ou 'read:write'",
    )
    ttl_days: int = Field(
        default=1,
        alias="ttlDays",
        description="Validade da chave em dias: 1, 7 ou 30 (padrão 1)",
    )

    model_config = {"populate_by_name": True}


class GenerateKeyResponse(BaseModel):
    api_key: str = Field(..., alias="apiKey", description="Chave de API em texto puro (exibida apenas uma vez)")
    key_hint: str = Field(..., alias="keyHint", description="Dica visual da chave (últimos 4 caracteres)")
    table_id: str = Field(..., alias="tableId")
    permissions: str
    expires_at: str = Field(..., alias="expiresAt", description="Data/Hora ISO de expiração da chave")
    ttl_days: int = Field(default=1, alias="ttlDays")

    model_config = {"populate_by_name": True}


@router.post("/generate", response_model=GenerateKeyResponse)
async def generate_api_key(
    payload: GenerateKeyRequest = GenerateKeyRequest(),
    x_license_key: str | None = Header(None, alias="X-License-Key"),
    x_spreadsheet_key: str | None = Header(None, alias="X-Spreadsheet-Key"),
):
    """
    Generates a spreadsheet API key for external AI agents, MCP tools, or scripts.
    If `table_id` already has an active unexpired key, the caller MUST prove ownership
    via `X-Spreadsheet-Key` (or `currentApiKey`) or the owning `X-License-Key` (HTTP 409 otherwise).
    """
    raw_license = (payload.license_key or x_license_key or "").strip() or None
    provided_sheet_key = (x_spreadsheet_key or payload.current_api_key or "").strip() or None

    license_key_hash = None
    if raw_license:
        license_rec = get_license_by_raw_key(raw_license)
        if license_rec:
            license_key_hash = license_rec.get("key_hash")

    if not license_key_hash:
        license_key_hash = FREE_COMMUNITY_HASH

    if payload.table_id and payload.table_id.strip():
        table_id = _validate_table_id(payload.table_id)
        existing_active = get_active_spreadsheet_api_key_by_table(table_id)
        if existing_active is not None:
            if not _has_table_ownership_proof(existing_active, provided_sheet_key, raw_license):
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail="Table already has an active API key. Present the active X-Spreadsheet-Key or owning X-License-Key to rotate it.",
                )
    else:
        table_id = f"agent-session-{secrets.token_hex(16)}"

    perms = payload.permissions if payload.permissions in ("read:write", "read-only") else "read:write"
    ttl = payload.ttl_days if payload.ttl_days in (1, 7, 30) else 1

    try:
        api_key, hint, expires_at = create_spreadsheet_api_key(
            table_id=table_id,
            license_key_hash=license_key_hash,
            permissions=perms,
            raw_license=raw_license or "free_community_license",
            expires_in_days=ttl,
        )
    except RuntimeError as rate_err:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=str(rate_err),
        )
    except Exception:
        log.error("Failed to generate API key for table %s", table_id, exc_info=True)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Erro interno ao criar a chave de API.",
        )

    return GenerateKeyResponse(
        apiKey=api_key,
        keyHint=hint,
        tableId=table_id,
        permissions=perms,
        expiresAt=expires_at,
        ttlDays=ttl,
    )


class ValidateKeyRequest(BaseModel):
    api_key: str = Field(..., alias="apiKey", description="Chave de API a ser validada")

    model_config = {"populate_by_name": True}


class ValidateKeyResponse(BaseModel):
    valid: bool
    table_id: str = Field(..., alias="tableId")
    key_hint: str = Field(..., alias="keyHint")
    expires_at: str | None = Field(None, alias="expiresAt")

    model_config = {"populate_by_name": True}


@router.post("/validate", response_model=ValidateKeyResponse)
async def validate_api_key_endpoint(payload: ValidateKeyRequest):
    """
    Validates if an API key is active and not expired.
    Returns HTTP 401 Unauthorized with {"detail": "API Key Expired"} if key is expired.
    """
    raw_key = payload.api_key.strip()
    if not raw_key.startswith("am_sheet_live_"):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Formato de chave de API inválido.",
        )

    k_hash = hash_key(raw_key)
    record = get_spreadsheet_api_key(k_hash)
    if not record:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Chave de API inválida ou revogada.",
        )

    if record.get("is_expired"):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="API Key Expired",
        )

    return ValidateKeyResponse(
        valid=True,
        tableId=record.get("table_id", ""),
        keyHint=record.get("key_hint", f"...{raw_key[-4:]}"),
        expiresAt=record.get("expires_at"),
    )


class RevokeKeyRequest(BaseModel):
    table_id: str = Field(..., alias="tableId", description="ID da planilha cuja chave será revogada")
    api_key: str | None = Field(default=None, alias="apiKey", description="Chave de API ativa a ser revogada")

    model_config = {"populate_by_name": True}


class RevokeKeyResponse(BaseModel):
    success: bool
    already_inactive: bool = Field(default=False, alias="alreadyInactive")
    message: str
    table_id: str = Field(..., alias="tableId")

    model_config = {"populate_by_name": True}


@router.post("/revoke", response_model=RevokeKeyResponse)
async def revoke_api_key_endpoint(
    payload: RevokeKeyRequest,
    x_spreadsheet_key: str | None = Header(None, alias="X-Spreadsheet-Key"),
    x_license_key: str | None = Header(None, alias="X-License-Key"),
):
    """
    Kill-Switch: Revoga e desativa imediatamente a chave de API da planilha.
    Exige prova de posse (X-Spreadsheet-Key / apiKey correspondente ou X-License-Key proprietária).
    """
    table_id = _validate_table_id(payload.table_id)
    raw_key = (payload.api_key or x_spreadsheet_key or "").strip() or None
    raw_license = (x_license_key or "").strip() or None

    if not raw_key and not raw_license:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required: supply X-Spreadsheet-Key (or owning X-License-Key) to revoke.",
        )

    existing_active = get_active_spreadsheet_api_key_by_table(table_id)
    if existing_active is not None:
        if not _has_table_ownership_proof(existing_active, raw_key, raw_license):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Forbidden: provided credentials do not match the active key owner for this tableId.",
            )

    try:
        success, was_active = revoke_spreadsheet_api_key(table_id=table_id, raw_key=raw_key)

        from routers.public_api_router import TABLE_IN_MEMORY_STORAGE
        TABLE_IN_MEMORY_STORAGE.pop(table_id, None)

        if raw_key:
            from services.sync_broadcaster import broadcaster
            kh = hash_key(raw_key)
            if kh and broadcaster.has_subscribers(kh):
                broadcaster.broadcast(kh, {"event": "KEY_ROTATED", "tableId": table_id})

        msg = (
            "Chave de API revogada e desativada com sucesso."
            if was_active
            else "Nenhuma chave ativa encontrada (já revogada ou expirada)."
        )

        return RevokeKeyResponse(
            success=True,
            alreadyInactive=not was_active,
            message=msg,
            tableId=table_id,
        )
    except Exception:
        log.error("Erro ao revogar chave para table_id %s", table_id, exc_info=True)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Erro interno ao revogar a chave de API.",
        )
