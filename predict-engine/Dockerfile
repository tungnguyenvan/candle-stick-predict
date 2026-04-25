# syntax=docker/dockerfile:1
FROM python:3.12-slim

WORKDIR /app

# System deps
RUN apt-get update && apt-get install -y --no-install-recommends \
    build-essential git curl \
    && rm -rf /var/lib/apt/lists/*

# Clone Kronos source to get the `model` package (custom tokenizer/predictor)
RUN git clone --depth 1 https://github.com/shiyu-coder/Kronos.git /kronos

# Copy the Kronos `model` package into the workdir so `from model import ...` works
RUN cp -r /kronos/model ./model

COPY requirements.txt .

# Install PyTorch CPU build first (MPS only works on macOS host, not in Docker)
RUN pip install --no-cache-dir torch --index-url https://download.pytorch.org/whl/cpu \
    && pip install --no-cache-dir -r requirements.txt

COPY . .

EXPOSE 8000

CMD ["uvicorn", "main:app", "--host", "0.0.0.0", "--port", "8000"]

