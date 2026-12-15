from typing import Literal

from pydantic import BaseModel, Field


class LoginRequest(BaseModel):
    password: str = Field(min_length=1, max_length=256)


class SimulationRequest(BaseModel):
    condition: Literal["empty", "stationary", "moving", "walking"] = "walking"


class ExperimentRequest(BaseModel):
    label: str = Field(default="Lab experiment", min_length=1, max_length=100)
    mode: Literal["simulation", "live"] = "simulation"
    consent_confirmed: bool = False
