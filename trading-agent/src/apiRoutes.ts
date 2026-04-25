import express from 'express';
import { PrismaClient } from '@prisma/client';
import type { Request, Response } from 'express';

// BigInt is not natively serialisable by JSON.stringify – patch it globally
(BigInt.prototype as unknown as { toJSON: () => string }).toJSON = function () {
  return this.toString();
};

const prisma = new PrismaClient();
const router = express.Router();

// GET /api/predictions?limit=20&before=<contextEndTime ms>
router.get('/predictions', async (req: Request, res: Response) => {
  const limit = Math.min(Number(req.query.limit ?? 20), 500);
  const before = req.query.before ? Number(req.query.before) : null;
  const predictions = await prisma.prediction.findMany({
    where: before != null ? { contextEndTime: { lt: before } } : undefined,
    orderBy: { contextEndTime: 'desc' },
    take: limit,
  });
  res.json(predictions);
});

// GET /api/predictions/:id
router.get('/predictions/:id', async (req: Request, res: Response) => {
  const id = Number(req.params.id);
  if (isNaN(id)) {
    res.status(400).json({ error: 'Invalid id' });
    return;
  }
  const record = await prisma.prediction.findUnique({ where: { id } });
  if (!record) {
    res.status(404).json({ error: 'Not found' });
    return;
  }
  res.json(record);
});

export function createApiRouter(): express.Router {
  return router;
}
