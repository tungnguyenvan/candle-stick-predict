import os
import sys
import logging
from contextlib import asynccontextmanager
from typing import List

import pandas as pd
import torch
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

# The Kronos `model` package lives in the cloned GitHub repo.
# Dockerfile copies it alongside this file.
sys.path.insert(0, os.path.dirname(__file__))
from model import Kronos, KronosTokenizer, KronosPredictor  # noqa: E402

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)


# ---------------------------------------------------------------------------
# Device selection – prefer MPS on Apple Silicon M-series
# ---------------------------------------------------------------------------
def get_device() -> str:
    if torch.backends.mps.is_available():
        logger.info("Using MPS (Apple Silicon GPU)")
        return "mps"
    if torch.cuda.is_available():
        device = "cuda:0"
        logger.info("Using CUDA GPU: %s", device)
        return device
    logger.info("Falling back to CPU")
    return "cpu"


DEVICE = get_device()
MODEL_NAME = os.getenv("KRONOS_MODEL", "NeoQuasar/Kronos-small")
TOKENIZER_NAME = os.getenv("KRONOS_TOKENIZER", "NeoQuasar/Kronos-Tokenizer-base")
MAX_CONTEXT = int(os.getenv("KRONOS_MAX_CONTEXT", "512"))
INTERVAL_MS = 5 * 60 * 1000  # 5-min candle in milliseconds

predictor: KronosPredictor | None = None


# ---------------------------------------------------------------------------
# Schemas
# ---------------------------------------------------------------------------
class Candle(BaseModel):
    open_time: int = Field(..., description="Unix ms timestamp of candle open")
    open: float
    high: float
    low: float
    close: float
    volume: float


class PredictRequest(BaseModel):
    candles: List[Candle] = Field(..., min_length=10)
    num_predictions: int = Field(default=10, ge=1, le=120)


class PredictedCandle(BaseModel):
    open_time: int
    open: float
    high: float
    low: float
    close: float
    volume: float


class PredictResponse(BaseModel):
    predicted_candles: List[PredictedCandle]
    model_name: str
    device: str


# ---------------------------------------------------------------------------
# Lifespan – load model once at startup
# ---------------------------------------------------------------------------
@asynccontextmanager
async def lifespan(app: FastAPI):
    global predictor

    logger.info("Loading tokenizer: %s", TOKENIZER_NAME)
    tokenizer = KronosTokenizer.from_pretrained(TOKENIZER_NAME)

    logger.info("Loading model: %s", MODEL_NAME)
    model = Kronos.from_pretrained(MODEL_NAME)
    model.to(DEVICE)
    model.eval()

    predictor = KronosPredictor(model, tokenizer, max_context=MAX_CONTEXT)
    logger.info("KronosPredictor ready on device=%s", DEVICE)

    yield

    del predictor
    logger.info("Model released.")


# ---------------------------------------------------------------------------
# App
# ---------------------------------------------------------------------------
app = FastAPI(title="Kronos Predict Engine", version="2.0.0", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


# ---------------------------------------------------------------------------
# Endpoints
# ---------------------------------------------------------------------------
@app.get("/health")
async def health():
    return {"status": "ok", "device": DEVICE, "model": MODEL_NAME, "ready": predictor is not None}


@app.post("/predict", response_model=PredictResponse)
async def predict(req: PredictRequest):
    if predictor is None:
        raise HTTPException(status_code=503, detail="Model not loaded yet")

    try:
        # Build historical DataFrame required by KronosPredictor
        df = pd.DataFrame([
            {
                "open": c.open,
                "high": c.high,
                "low": c.low,
                "close": c.close,
                "volume": c.volume,
                "amount": c.volume * c.close,  # approximate; Kronos accepts this
                "timestamps": pd.Timestamp(c.open_time, unit="ms"),
            }
            for c in req.candles
        ])

        x_timestamp = df["timestamps"]
        x_df = df[["open", "high", "low", "close", "volume", "amount"]]

        # Build future timestamps for prediction window
        last_ts = req.candles[-1].open_time
        future_ts = pd.Series([
            pd.Timestamp(last_ts + INTERVAL_MS * (i + 1), unit="ms")
            for i in range(req.num_predictions)
        ])

        pred_df: pd.DataFrame = predictor.predict(
            df=x_df,
            x_timestamp=x_timestamp,
            y_timestamp=future_ts,
            pred_len=req.num_predictions,
            T=1.0,
            top_p=0.9,
            sample_count=1,
        )

        predicted_candles: List[PredictedCandle] = []
        for i, row in enumerate(pred_df.itertuples()):
            predicted_candles.append(PredictedCandle(
                open_time=last_ts + INTERVAL_MS * (i + 1),
                open=round(float(row.open), 4),
                high=round(float(row.high), 4),
                low=round(float(row.low), 4),
                close=round(float(row.close), 4),
                volume=round(float(getattr(row, "volume", 0.0)), 4),
            ))

    except Exception as e:
        logger.error("Inference error: %s", e, exc_info=True)
        raise HTTPException(status_code=500, detail=f"Inference failed: {e}")

    return PredictResponse(
        predicted_candles=predicted_candles,
        model_name=MODEL_NAME,
        device=DEVICE,
    )
