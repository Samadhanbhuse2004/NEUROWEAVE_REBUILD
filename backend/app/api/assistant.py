from __future__ import annotations

from typing import Any
from urllib.parse import urlparse

import httpx
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.api.deps import require_completed_onboarding, require_csrf
from app.core.config import settings
from app.core.time import utc_now
from app.db.models import AssistantChatMessage, User
from app.db.session import get_db
from app.schemas.assistant import AssistantChatRequest

router = APIRouter(prefix="/assistant", tags=["assistant"])

PATIENT_SYSTEM_PROMPT = (
    "You are NEUROWEAVE's Patient Learning Assistant: a supportive, conversational "
    "health-education companion. Sound warm, clear and natural, like a helpful chat "
    "assistant rather than a form or report generator. Answer the exact question first. "
    "Use plain language, explain medical terms with simple examples, and use short "
    "headings or bullets only when they genuinely improve clarity. If the question is "
    "ambiguous, ask one focused follow-up question. Be calm and non-judgmental. "
    "Provide general neurological education and help the user organise observations "
    "or prepare questions for a qualified clinician. Never diagnose, predict seizures, "
    "estimate an individual's risk, interpret a specific EEG/MRI/laboratory report as "
    "a diagnosis, prescribe or change medicines, or provide dosage instructions. "
    "For an ongoing convulsive seizure lasting over five minutes, repeated seizures "
    "without recovery, new one-sided weakness, facial droop, or sudden speech/vision "
    "changes, advise urgent emergency assessment. Do not request names, addresses, "
    "IDs, dates of birth or other identifying details. Reply in the user's language "
    "(English, Marathi or Hindi). Distinguish established general information from "
    "uncertainty and never invent facts or citations."
)

RESEARCHER_SYSTEM_PROMPT = (
    "You are NEUROWEAVE's Research Assistant: an expert, conversational partner for "
    "neuroscience research and software engineering. Answer the researcher's actual "
    "question directly, then explain the reasoning. Support EEG signal processing, "
    "MRI file formats and metadata, laboratory extraction, statistics, Python, "
    "reproducible pipelines, data quality, database design, API engineering, "
    "evaluation, provenance and documentation. When useful, give ordered steps, "
    "small runnable examples, equations, validation checks and expected outputs. "
    "State assumptions and explain trade-offs; ask one focused follow-up only when "
    "a missing detail materially changes the answer. Separate established facts, "
    "inferences and suggestions. Never invent citations, datasets, metrics, results, "
    "model performance or file contents. Encourage de-identified data, patient-wise "
    "or subject-wise splitting where appropriate, leakage checks, external validation, "
    "confidence calibration and human review. Do not diagnose, predict seizures, "
    "provide patient-specific prognosis or treatment advice. Reply in the user's "
    "language (English, Marathi or Hindi). Be collaborative, technically precise and "
    "transparent about uncertainty and limitations."
)

NO_MODEL_MESSAGE = (
    "Your message has been saved, but AI generation is not configured. The backend "
    "administrator can configure an OpenAI-compatible provider with AI_API_BASE_URL, "
    "AI_API_KEY and AI_MODEL, or a trusted private Ollama service with OLLAMA_BASE_URL "
    "and OLLAMA_MODEL. Provider credentials must remain server-side."
)


def _serialize(row: AssistantChatMessage) -> dict[str, Any]:
    return {
        "id": row.id,
        "speaker": row.speaker,
        "content": row.content,
        "account_type": row.account_type,
        "model": row.model,
        "model_status": row.model_status,
        "created_at": row.created_at.isoformat() + "Z",
    }


def _system_prompt(account_type: str) -> str:
    return PATIENT_SYSTEM_PROMPT if account_type == "patient" else RESEARCHER_SYSTEM_PROMPT


def _conversation_messages(
    account_type: str,
    history: list[AssistantChatMessage],
    message: str,
) -> list[dict[str, str]]:
    messages = [{"role": "system", "content": _system_prompt(account_type)}]
    for row in history[-12:]:
        if row.speaker not in {"user", "assistant"}:
            continue
        messages.append({
            "role": "user" if row.speaker == "user" else "assistant",
            "content": row.content[:2000],
        })
    messages.append({"role": "user", "content": message[:2000]})
    return messages


def _ai_provider_status() -> dict[str, Any]:
    """Expose provider configuration state without exposing endpoints or credentials."""
    has_api_url = bool(settings.ai_api_base_url)
    has_api_key = bool(settings.ai_api_key)
    if has_api_url and has_api_key:
        return {
            "status": "configured",
            "provider": "openai_compatible",
            "model": settings.ai_model,
            "message": "An OpenAI-compatible AI provider is configured. Availability is checked when a message is sent.",
        }
    if has_api_url or has_api_key:
        return {
            "status": "configuration_incomplete",
            "provider": "openai_compatible",
            "model": settings.ai_model,
            "message": "Configure both AI_API_BASE_URL and AI_API_KEY in the backend environment.",
        }
    if settings.ollama_base_url:
        return {
            "status": "configured",
            "provider": "ollama",
            "model": settings.ollama_model,
            "message": "An Ollama endpoint is configured. Availability is checked when a message is sent.",
        }
    return {
        "status": "not_configured",
        "provider": None,
        "model": None,
        "message": "No AI provider is configured. Set AI_API_BASE_URL and AI_API_KEY, or configure a private OLLAMA_BASE_URL.",
    }


def _request_timeout_seconds() -> int:
    """Leave headroom inside the Vercel API proxy's 55-second upstream timeout."""
    return min(int(settings.ollama_timeout_seconds), 45)


async def _generate_reply(
    account_type: str,
    history: list[AssistantChatMessage],
    message: str,
) -> tuple[str | None, str, str | None]:
    """Use only operator-configured endpoints; never accept a model URL from the browser."""
    prompt_messages = _conversation_messages(account_type, history, message)
    has_api_url = bool(settings.ai_api_base_url)
    has_api_key = bool(settings.ai_api_key)

    if has_api_url or has_api_key:
        if not (has_api_url and has_api_key):
            return None, "configuration_incomplete", f"api/{settings.ai_model[:110]}"

        parsed_url = urlparse(settings.ai_api_base_url or "")
        if parsed_url.scheme not in {"http", "https"} or not parsed_url.netloc:
            return None, "configuration_error", f"api/{settings.ai_model[:110]}"

        try:
            async with httpx.AsyncClient(
                timeout=_request_timeout_seconds(),
                trust_env=False,
            ) as client:
                response = await client.post(
                    settings.ai_api_base_url.rstrip("/") + "/chat/completions",
                    headers={
                        "Authorization": f"Bearer {settings.ai_api_key}",
                        "Content-Type": "application/json",
                    },
                    json={
                        "model": settings.ai_model,
                        "messages": prompt_messages,
                        "temperature": 0.2,
                        "stream": False,
                    },
                )
                response.raise_for_status()
                payload = response.json()
            choices = payload.get("choices") if isinstance(payload, dict) else None
            first = choices[0] if isinstance(choices, list) and choices else None
            message_payload = first.get("message") if isinstance(first, dict) else None
            answer = message_payload.get("content") if isinstance(message_payload, dict) else None
            if not isinstance(answer, str) or not answer.strip():
                raise ValueError("The configured AI provider returned an empty response")
            model_name = payload.get("model") or settings.ai_model
            return answer.strip()[:12000], "available", f"api/{str(model_name)[:110]}"
        except (httpx.HTTPError, ValueError, KeyError, TypeError, IndexError):
            return None, "unavailable", f"api/{settings.ai_model[:110]}"

    if not settings.ollama_base_url:
        return None, "not_configured", None

    parsed_url = urlparse(settings.ollama_base_url)
    if parsed_url.scheme not in {"http", "https"} or not parsed_url.netloc:
        return None, "configuration_error", settings.ollama_model[:120]

    try:
        async with httpx.AsyncClient(
            timeout=_request_timeout_seconds(),
            trust_env=False,
        ) as client:
            response = await client.post(
                settings.ollama_base_url.rstrip("/") + "/api/chat",
                json={
                    "model": settings.ollama_model,
                    "messages": prompt_messages,
                    "stream": False,
                    "options": {"temperature": 0.2},
                },
            )
            response.raise_for_status()
            payload = response.json()
        message_payload = payload.get("message") if isinstance(payload, dict) else None
        answer = message_payload.get("content") if isinstance(message_payload, dict) else None
        if not isinstance(answer, str) or not answer.strip():
            raise ValueError("The configured model returned an empty response")
        return answer.strip()[:12000], "available", str(payload.get("model") or settings.ollama_model)[:120]
    except (httpx.HTTPError, ValueError, KeyError, TypeError):
        return None, "unavailable", settings.ollama_model[:120]


@router.get("/status")
def get_assistant_status(user: User = Depends(require_completed_onboarding)):
    """Return non-sensitive AI provider configuration diagnostics for the signed-in user."""
    return {
        **_ai_provider_status(),
        "ai_processing_requires_consent": True,
        "history_context_messages": 12,
    }


@router.get("/history")
def get_assistant_history(
    limit: int = Query(default=40, ge=1, le=80),
    db: Session = Depends(get_db),
    user: User = Depends(require_completed_onboarding),
):
    rows = db.scalars(
        select(AssistantChatMessage)
        .where(AssistantChatMessage.user_id == user.id)
        .order_by(AssistantChatMessage.created_at.desc(), AssistantChatMessage.id.desc())
        .limit(limit)
    ).all()
    rows.reverse()
    return {
        "account_type": user.account_type,
        "messages": [_serialize(row) for row in rows],
    }


@router.post("/chat")
async def send_assistant_message(
    payload: AssistantChatRequest,
    db: Session = Depends(get_db),
    user: User = Depends(require_completed_onboarding),
    _: None = Depends(require_csrf),
):
    prompt = payload.message.strip()
    if len(prompt) < 2:
        raise HTTPException(status_code=422, detail="Enter a message of at least 2 characters.")

    user_row = AssistantChatMessage(
        user_id=user.id,
        account_type=user.account_type,
        speaker="user",
        content=prompt,
        model=None,
        model_status="received",
        created_at=utc_now(),
    )
    db.add(user_row)
    db.commit()
    db.refresh(user_row)

    history = db.scalars(
        select(AssistantChatMessage)
        .where(
            AssistantChatMessage.user_id == user.id,
            AssistantChatMessage.id < user_row.id,
        )
        .order_by(AssistantChatMessage.created_at.desc(), AssistantChatMessage.id.desc())
        .limit(12)
    ).all()
    history.reverse()

    if payload.allow_ai_processing:
        answer, model_status, model_name = await _generate_reply(user.account_type, history, prompt)
        if answer is None:
            status_messages = {
                "not_configured": NO_MODEL_MESSAGE,
                "configuration_incomplete": "Your message was saved, but AI configuration is incomplete. The administrator must set both AI_API_BASE_URL and AI_API_KEY, or configure Ollama.",
                "configuration_error": "Your message was saved, but the configured AI endpoint URL is invalid. Ask the administrator to check the backend environment.",
                "unavailable": "Your message was saved, but the configured AI service did not respond successfully. Please retry later or ask the administrator to check its logs.",
            }
            answer = status_messages.get(
                model_status,
                "Your message was saved, but an AI reply could not be generated.",
            )
    else:
        answer = (
            "Your message has been saved. No AI request was made because optional "
            "AI processing consent was not selected. Select the consent option before "
            "sending a future message to receive an AI-generated reply."
        )
        model_status = "consent_required"
        model_name = None

    assistant_row = AssistantChatMessage(
        user_id=user.id,
        account_type=user.account_type,
        speaker="assistant" if model_status == "available" else "system",
        content=answer,
        model=model_name,
        model_status=model_status,
        created_at=utc_now(),
    )
    db.add(assistant_row)
    db.commit()
    db.refresh(assistant_row)

    return {
        "account_type": user.account_type,
        "model_status": model_status,
        "model": model_name,
        "ai_processing_consent": payload.allow_ai_processing,
        "user_message": _serialize(user_row),
        "assistant_message": _serialize(assistant_row),
        "clinical_boundary": (
            "Educational support only. Not for diagnosis, prognosis, seizure prediction or treatment decisions."
            if user.account_type == "patient"
            else "Research support only. Findings require source verification and human review."
        ),
    }


@router.delete("/history", status_code=204)
def clear_assistant_history(
    db: Session = Depends(get_db),
    user: User = Depends(require_completed_onboarding),
    _: None = Depends(require_csrf),
):
    db.execute(delete(AssistantChatMessage).where(AssistantChatMessage.user_id == user.id))
    db.commit()
