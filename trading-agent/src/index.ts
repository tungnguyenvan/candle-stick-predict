import express from 'express';
import cors from 'cors';
import { startJobs } from './jobs';
import { createApiRouter } from './apiRoutes';

const app = express();
const PORT = process.env.PORT ?? 3001;

app.use(cors());
app.use(express.json());
app.use('/api', createApiRouter());

app.get('/health', (_req, res) => res.json({ status: 'ok' }));

app.listen(PORT, () => {
  console.log(`Trading agent API listening on port ${PORT}`);
  startJobs();
});
