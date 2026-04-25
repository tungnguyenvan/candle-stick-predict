# candle-predict

BTC/USDT 5-minute price forecasting system using the **Kronos** time-series model.

```
candle-predict/
├── predict-engine/    Python FastAPI + Kronos model
├── trading-agent/     TypeScript Node.js + Binance + SQLite
├── dashboard/         React + Vite + Tailwind + lightweight-charts
└── docker-compose.yml
```

---

## Quick start (Docker)

```bash
docker compose up --build
```

| Service | URL |
|---|---|
| Predict Engine (FastAPI) | http://localhost:8000 |
| Trading Agent API | http://localhost:3001 |
| Dashboard | http://localhost:8080 |

---

## Local development (macOS M4 – full MPS acceleration)

### 1. Predict Engine

```bash
cd predict-engine
python -m venv .venv && source .venv/bin/activate
# Install latest PyTorch with MPS support (built-in on arm64 macOS)
pip install torch torchvision
pip install -r requirements.txt
uvicorn main:app --reload --port 8000
```

The engine auto-detects MPS on Apple Silicon and loads the model there.

### 2. Trading Agent

```bash
cd trading-agent
cp .env.example .env       # edit if needed
npm install
npx prisma migrate dev --name init
npm run dev
```

### 3. Dashboard

```bash
cd dashboard
npm install
npm run dev                # http://localhost:5173
```

---

## Environment variables

### predict-engine
| Var | Default |
|---|---|
| `KRONOS_MODEL` | `NeoQuasar/Kronos-small` |
| `KRONOS_TOKENIZER` | `NeoQuasar/Kronos-Tokenizer-base` |

### trading-agent (`.env`)
| Var | Default |
|---|---|
| `DATABASE_URL` | `file:./db/candle_predict.db` |
| `PREDICT_ENGINE_URL` | `http://localhost:8000` |
| `SYMBOL` | `BTC/USDT` |
| `TIMEFRAME` | `5m` |
| `PORT` | `3001` |

---

## API

### `POST /predict` (predict-engine)

```json
{
  "candles": [
    { "open_time": 1700000000000, "open": 43000, "high": 43200, "low": 42900, "close": 43100, "volume": 120.5 }
  ],
  "num_predictions": 10
}
```

Returns 10 forecasted OHLCV candles.

### `GET /api/predictions?limit=20` (trading-agent)

Returns saved prediction records including MAE/RMSE after validation.

---

## Architecture

```
Binance ──(ccxt)──► trading-agent ──(HTTP)──► predict-engine (Kronos on MPS)
                         │                          │
                    SQLite (Prisma)          model cached in RAM/GPU
                         │
                    REST API (:3001)
                         │
                    dashboard (React)
```

Every 5 minutes the trading agent:
1. Fetches 512 historical candles from Binance.
2. Calls the predict engine for 10 forecast candles.
3. Stores the forecast in SQLite.
4. Validates previous forecasts against real prices and computes MAE/RMSE.
