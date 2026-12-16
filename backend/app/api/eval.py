"""Honest Accuracy & Failure Lab Router (`GET /api/eval`)."""

from __future__ import annotations

from fastapi import APIRouter

from app.ml.eval_benchmark import run_honest_benchmark
from app.schemas.contracts import EvalBenchmarkOut

router = APIRouter(prefix="/api", tags=["eval"])


@router.get("/eval", response_model=EvalBenchmarkOut)
def get_eval_benchmark() -> EvalBenchmarkOut:
    return run_honest_benchmark()
