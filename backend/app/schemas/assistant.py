from pydantic import BaseModel, Field


class AssistantChatRequest(BaseModel):
    message: str = Field(min_length=2, max_length=2000)
    # This is per-message consent; no model request is made when false.
    allow_ai_processing: bool = False
