import { Request, Response, NextFunction } from 'express';

export const DEFAULT_FISCAL_YEAR = 2026;

declare global {
  namespace Express {
    interface Request {
      fiscalYear?: number;
    }
  }
}

export function parseFiscalYearValue(val: unknown): number {
  if (val === undefined || val === null) return DEFAULT_FISCAL_YEAR;
  const parsed = parseInt(String(val).trim(), 10);
  if (isNaN(parsed) || parsed < 2000 || parsed > 2100) {
    return DEFAULT_FISCAL_YEAR;
  }
  return parsed;
}

export function getFiscalYear(req: Request): number {
  if (req.fiscalYear && !isNaN(req.fiscalYear)) {
    return req.fiscalYear;
  }
  const fromHeader = req.headers['x-fiscal-year'];
  const fromQuery = req.query?.fiscalYear;
  return parseFiscalYearValue(fromHeader ?? fromQuery);
}

export function fiscalYearMiddleware(req: Request, _res: Response, next: NextFunction): void {
  const raw = req.headers['x-fiscal-year'] ?? req.query?.fiscalYear;
  req.fiscalYear = parseFiscalYearValue(raw);
  next();
}

export const PROPOSAL_TERMINAL_STATUSES = [
  'Selesai & Arsip',
  'Selesai_&_Arsip',
  'Selesai',
  'Arsip',
  'Ditolak',
  'SELESAI',
  'DITOLAK',
];

export const SURAT_TERMINAL_STATUSES = [
  'Selesai',
  'Selesai & Arsip',
  'Arsip',
  'Ditolak',
  'SELESAI',
  'DITOLAK',
];

/**
 * Builds a Prisma `where` clause for records that belong to `fiscalYear` OR
 * are unfinished carry-over records from prior years (or already processed in `fiscalYear`).
 */
export function buildCarryOverWhere(fiscalYear: number, terminalStatuses: string[]) {
  if (fiscalYear <= DEFAULT_FISCAL_YEAR) {
    return { tahun_anggaran: fiscalYear };
  }
  return {
    OR: [
      { tahun_anggaran: fiscalYear },
      { processed_year: fiscalYear },
      {
        tahun_anggaran: { lt: fiscalYear },
        status: { notIn: terminalStatuses },
      },
    ],
  };
}
