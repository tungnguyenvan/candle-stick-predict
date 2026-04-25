# syntax=docker/dockerfile:1
FROM node:20-slim

WORKDIR /app

RUN apt-get update && apt-get install -y --no-install-recommends openssl && \
    rm -rf /var/lib/apt/lists/*

COPY package*.json ./
RUN npm install

COPY prisma ./prisma
RUN npx prisma generate

COPY tsconfig.json ./
COPY src ./src

RUN npm run build

RUN mkdir -p db

ENV DATABASE_URL="file:./db/candle_predict.db"

CMD ["sh", "-c", "npx prisma db push --accept-data-loss && node dist/index.js"]

EXPOSE 3001
