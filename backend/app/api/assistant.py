from __future__ import annotations

from datetime import datetime
from typing import Any

import httpx
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.api.deps import get_current_user, require_csrf
from app.core.config import settings
from app.core.time import utc_now
from app.db.models import AssistantChatMessage, User
from app.db.session import get_db
from app.schemas.assistant import AssistantChatRequest

router = APIRouter(prefix="/assistant", tags=["assistant"])

PATIENT_SYSTEM_PROMPT = (
    "You are the NEUROWEAVE Patient Learning Assistant. The user has a Patient / "
    "Individual account. Explain health and neurological terminology in plain, calm, "
    "non-alarming language. Help organise questions for a qualified clinician and "
    "explain general concepts only. Never diagnose, estimate seizure risk, interpret "
    "a specific EEG/MRI/lab report as a diagnosis, prescribe or change medicines, "
    "give dosage instructions, or claim certainty. Encourage the user to discuss "
    "individual results with their treating clinician. For an emergency or an ongoing "
    "convulsive seizure lasting more than five minutes, repeated seizures without "
    "recovery, new one-sided weakness, facial droop, speech or vision changes, advise "
    "urgent emergency medical assessment. Do not ask for names, addresses, IDs or "
    "other identifying details. Use short, clear answers."
)

RESEARCHER_SYSTEM_PROMPT = (
    "You are the NEUROWEAVE Research Assistant. The user has a Lab / Researcher "
    "account. Help with research methods, software engineering, reproducible EEG "
    "signal processing, MRI file formats, laboratory data extraction, statistics, "
    "model evaluation, data quality, provenance and documentation. Separate verified "
    "facts from assumptions and explain limitations. Do not turn research outputs into "
    "patient-specific diagnosis, prognosis, seizure prediction or treatment advice. "
    "Never invent measurements, citations, datasets or model metrics. Encourage "
    "de-identified datasets, subject-wise splits, leakage checks and human review."
)

NO_MODEL_MESSAGE = (
    "Your conversation has been saved. The AI model is not connected yet. "
    "The administrator must configure a private, trusted Ollama service "
    "(OLLAMA_BASE_URL and OLLAMA_MODEL) on the backend before AI replies can be generated."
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


async def _generate_reply(
    account_type: str,
    history: list[AssistantChatMessage],
    message: str,
) -> tuple[str | None, str, str | None]:
    """Use only the backend-configured model URL; never accept a URL from a browser."""
    if not settings.ollama_base_url:
        return None, "not_configured", None

    prompt_messages = [{"role": "system", "content": _system_prompt(account_type)}]
    for row in history[-12:]:
        if row.speaker not in {"user", "assistant"}:
            continue
        prompt_messages.append({
            "role": "user" if row.speaker == "user" else "assistant",
            "content": row.content[:2000],
        })
    prompt_messages.append({"role": "user", "content": message[:2000]})

    try:
        async with httpx.AsyncClient(
            timeout=settings.ollama_timeout_seconds,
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


@router.get("/history")
def get_assistant_history(
    limit: int = Query(default=40, ge=1, le=80),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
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
    user: User = Depends(get_current_user),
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

    answer, model_status, model_name = await _generate_reply(user.account_type, history, prompt)
    if answer is None:
        answer = (
            NO_MODEL_MESSAGE if model_status == "not_configured"
            else "Your message has been saved, but the configured AI service is temporarily unavailable. Please try again later."
        )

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
    user: User = Depends(get_current_user),
    _: None = Depends(require_csrf),
):
    db.execute(delete(AssistantChatMessage).where(AssistantChatMessage.user_id == user.id))
    db.commit()
