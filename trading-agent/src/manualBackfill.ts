import { closeBackfillResources, runBackfillPredictions } from './backfillService';

interface CliArgs {
  fromMs: number;
  toMs: number;
}

function parseTime(value: string): number {
  const asNumber = Number(value);
  if (Number.isFinite(asNumber) && asNumber > 0) {
    return asNumber;
  }

  const asDate = Date.parse(value);
  if (!Number.isNaN(asDate)) {
    return asDate;
  }

  throw new Error(`Cannot parse time value: ${value}`);
}

function parseArgs(argv: string[]): CliArgs {
  const now = Date.now();
  let fromMs = now - 24 * 60 * 60 * 1000;
  let toMs = now;

  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token === '--from') {
      fromMs = parseTime(argv[i + 1]);
      i += 1;
      continue;
    }

    if (token === '--to') {
      toMs = parseTime(argv[i + 1]);
      i += 1;
      continue;
    }

    if (token === '--hours') {
      const hours = Number(argv[i + 1]);
      if (!Number.isFinite(hours) || hours <= 0) {
        throw new Error(`Invalid hours: ${argv[i + 1]}`);
      }
      fromMs = now - hours * 60 * 60 * 1000;
      toMs = now;
      i += 1;
      continue;
    }
  }

  return { fromMs, toMs };
}

async function main(): Promise<void> {
  const { fromMs, toMs } = parseArgs(process.argv.slice(2));

  console.log('Manual backfill started');
  console.log(`Range: ${new Date(fromMs).toISOString()} -> ${new Date(toMs).toISOString()}`);

  const result = await runBackfillPredictions({ fromMs, toMs });

  console.log('Manual backfill finished');
  console.log(JSON.stringify(result, null, 2));
}

main()
  .catch((err) => {
    console.error('Manual backfill failed:', err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await closeBackfillResources();
  });
