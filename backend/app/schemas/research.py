from pydantic import BaseModel, Field


class ResearchQuestion(BaseModel):
    question: str = Field(min_length=3, max_length=1200)
    file_ids: list[int] | None = Field(default=None, max_length=10)
    sample_rate_hz: float | None = Field(default=None, ge=2.0, le=4096.0)
    # AI processing is opt-in for every request; evidence retrieval still works without consent.
    allow_ai_processing: bool = False
