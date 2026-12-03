import { Request, Response } from 'express';
import { Prisma } from '@prisma/client';
import jwt from 'jsonwebtoken';
import prisma from '../utils/prisma';
import { DEFAULT_FISCAL_YEAR } from '../middlewares/fiscalYear';

const ADMIN_PELAPORAN_ROLES = new Set([
  'Super_Admin',
  'Kabag_Pelaporan',
  'Staf_Pelaporan',
]);

function extractRoleFromRequest(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    try {
      const decoded = jwt.verify(
        authHeader.slice(7),
        process.env.JWT_SECRET || 'rahasia_baznas_temp_secret'
      ) as { role?: string };
      if (decoded?.role) return decoded.role;
    } catch {
      // Fallback to header if token expired or invalid
    }
  }
  const roleHeader = req.headers['x-user-role'] || req.query.role;
  return roleHeader ? String(roleHeader) : null;
}

export async function ensureBaseWorkspaceExists(): Promise<void> {
  await prisma.fiscalWorkspace.upsert({
    where: { year: DEFAULT_FISCAL_YEAR },
    update: {},
    create: {
      year: DEFAULT_FISCAL_YEAR,
      label: `Tahun Anggaran ${DEFAULT_FISCAL_YEAR}`,
      is_active: true,
      is_locked: false,
    },
  });
}

/**
 * Clone missing template/master-config rows into `targetYear` from `sourceYear`
 * with budgets/balances initialized to 0.
 */
export async function cloneWorkspaceTemplates(
  targetYear: number,
  sourceYear: number = DEFAULT_FISCAL_YEAR
): Promise<void> {
  // 1. Ensure sourceYear ProgramRkat rows exist from Program base table
  const allPrograms = await prisma.program.findMany();
  if (allPrograms.length > 0) {
    const existingSourceProgRkats = await prisma.programRkat.findMany({
      where: { tahun_anggaran: sourceYear },
      select: { program_code: true },
    });
    const sourceProgSet = new Set(existingSourceProgRkats.map((p) => p.program_code));
    const missingSourceProgs = allPrograms.filter((p) => !sourceProgSet.has(p.code));
    if (missingSourceProgs.length > 0) {
      await prisma.programRkat.createMany({
        data: missingSourceProgs.map((p) => ({
          program_code: p.code,
          tahun_anggaran: sourceYear,
          name: p.name,
          tipe: p.tipe,
          budget_rkat: p.budget_rkat ?? 0,
          rkat_details: p.rkat_details === null ? Prisma.DbNull : (p.rkat_details as Prisma.InputJsonValue),
          is_active: true,
        })),
        skipDuplicates: true,
      });
    }

    // Clone Program structures into targetYear with budget_rkat = 0
    await prisma.programRkat.createMany({
      data: allPrograms.map((p) => ({
        program_code: p.code,
        tahun_anggaran: targetYear,
        name: p.name,
        tipe: p.tipe,
        budget_rkat: 0,
        rkat_details: Prisma.DbNull,
        is_active: true,
      })),
      skipDuplicates: true,
    });
  }

  // 2. ChartOfAccountsYear: ensure sourceYear exists, clone into targetYear with saldo_awal = 0
  const allCoas = await prisma.chartOfAccounts.findMany();
  if (allCoas.length > 0) {
    await prisma.chartOfAccountsYear.createMany({
      data: allCoas.map((c) => ({
        coa_code: c.coa_code,
        tahun_anggaran: sourceYear,
        nama_akun: c.nama_akun,
        klasifikasi: c.klasifikasi,
        tipe_dana: c.tipe_dana,
        saldo_awal: c.saldo_awal,
        is_active: true,
      })),
      skipDuplicates: true,
    });

    await prisma.chartOfAccountsYear.createMany({
      data: allCoas.map((c) => ({
        coa_code: c.coa_code,
        tahun_anggaran: targetYear,
        nama_akun: c.nama_akun,
        klasifikasi: c.klasifikasi,
        tipe_dana: c.tipe_dana,
        saldo_awal: new Prisma.Decimal(0),
        is_active: true,
      })),
      skipDuplicates: true,
    });
  }

  // 3. BankAccount: clone from sourceYear only if targetYear has none yet
  const existingTargetBanks = await prisma.bankAccount.count({
    where: { tahun_anggaran: targetYear },
  });
  if (existingTargetBanks === 0) {
    const sourceBanks = await prisma.bankAccount.findMany({
      where: { tahun_anggaran: sourceYear },
    });
    if (sourceBanks.length > 0) {
      await prisma.bankAccount.createMany({
        data: sourceBanks.map((b) => ({
          nama_akun: b.nama_akun,
          tipe_kas: b.tipe_kas,
          kelompok_dana: b.kelompok_dana,
          saldo: new Prisma.Decimal(0),
          no_rekening: b.no_rekening,
          kode_laci: b.kode_laci,
          coa_code: b.coa_code,
          tahun_anggaran: targetYear,
        })),
      });
    }
  }

  // 4. CoaMappingRule: clone from sourceYear if targetYear has none yet
  const existingTargetRules = await prisma.coaMappingRule.count({
    where: { tahun_anggaran: targetYear },
  });
  if (existingTargetRules === 0) {
    const sourceRules = await prisma.coaMappingRule.findMany({
      where: { tahun_anggaran: sourceYear },
    });
    if (sourceRules.length > 0) {
      await prisma.coaMappingRule.createMany({
        data: sourceRules.map((r) => ({
          program_code: r.program_code,
          asnaf_id: r.asnaf_id,
          tipe_kas: r.tipe_kas,
          sumber_dana_tag: r.sumber_dana_tag,
          debit_coa_code: r.debit_coa_code,
          kredit_coa_code: r.kredit_coa_code,
          tahun_anggaran: targetYear,
        })),
      });
    }
  }

  // 5. PenerimaanMapping
  const sourcePenerimaanMaps = await prisma.penerimaanMapping.findMany({
    where: { tahun_anggaran: sourceYear },
  });
  if (sourcePenerimaanMaps.length > 0) {
    await prisma.penerimaanMapping.createMany({
      data: sourcePenerimaanMaps.map((m) => ({
        kategori: m.kategori,
        persentase_amil: m.persentase_amil,
        persentase_upz: m.persentase_upz,
        persentase_baznas: m.persentase_baznas,
        persentase_salur_pembantuan: m.persentase_salur_pembantuan,
        coa_debit_beban: m.coa_debit_beban,
        coa_kredit_amil: m.coa_kredit_amil,
        coa_kredit_utang: m.coa_kredit_utang,
        coa_codes: m.coa_codes,
        tahun_anggaran: targetYear,
      })),
      skipDuplicates: true,
    });
  }

  // 6. LaporanKinerjaMapping
  const sourceLkMaps = await prisma.laporanKinerjaMapping.findMany({
    where: { tahun_anggaran: sourceYear },
  });
  if (sourceLkMaps.length > 0) {
    await prisma.laporanKinerjaMapping.createMany({
      data: sourceLkMaps.map((m) => ({
        tab: m.tab,
        row_key: m.row_key,
        row_label: m.row_label,
        coa_codes: m.coa_codes,
        tahun_anggaran: targetYear,
      })),
      skipDuplicates: true,
    });
  }

  // 7. KategoriBiaya
  const sourceKategori = await prisma.kategoriBiaya.findMany({
    where: { tahun_anggaran: sourceYear },
  });
  if (sourceKategori.length > 0) {
    await prisma.kategoriBiaya.createMany({
      data: sourceKategori.map((k) => ({
        nama: k.nama,
        tahun_anggaran: targetYear,
      })),
      skipDuplicates: true,
    });
  }

  // 8. SystemParameterYear
  const sourceParams =
    sourceYear === DEFAULT_FISCAL_YEAR
      ? await prisma.systemParameter.findMany()
      : await prisma.systemParameterYear.findMany({
          where: { tahun_anggaran: sourceYear },
        });
  if (sourceParams.length > 0) {
    await prisma.systemParameterYear.createMany({
      data: sourceParams.map((p) => ({
        key: p.key,
        value: p.value,
        description: p.description,
        tahun_anggaran: targetYear,
      })),
      skipDuplicates: true,
    });
  }
}

export const getWorkspaces = async (req: Request, res: Response): Promise<void> => {
  try {
    await ensureBaseWorkspaceExists();

    const allWorkspaces = await prisma.fiscalWorkspace.findMany({
      orderBy: { year: 'asc' },
    });

    const role = extractRoleFromRequest(req);
    const canManage = role ? ADMIN_PELAPORAN_ROLES.has(role) : false;

    const visibleWorkspaces = canManage
      ? allWorkspaces
      : allWorkspaces.filter((w) => w.is_active);

    res.status(200).json({
      status: 'success',
      data: visibleWorkspaces,
      canManage,
    });
  } catch (error) {
    console.error('Error fetching fiscal workspaces:', error);
    res.status(500).json({ status: 'error', error: String(error) });
  }
};

export const createWorkspace = async (req: Request, res: Response): Promise<void> => {
  try {
    await ensureBaseWorkspaceExists();
    const { year, label, is_active = false, sourceYear = DEFAULT_FISCAL_YEAR } = req.body;

    const parsedYear = parseInt(String(year), 10);
    if (isNaN(parsedYear) || parsedYear < 2020 || parsedYear > 2100) {
      res.status(400).json({ status: 'error', message: 'Tahun anggaran tidak valid.' });
      return;
    }

    const existing = await prisma.fiscalWorkspace.findUnique({
      where: { year: parsedYear },
    });
    if (existing) {
      res.status(409).json({
        status: 'error',
        message: `Ruang Tahun ${parsedYear} sudah tersedia.`,
      });
      return;
    }

    const workspace = await prisma.fiscalWorkspace.create({
      data: {
        year: parsedYear,
        label: label ? String(label).trim() : `Tahun Anggaran ${parsedYear}`,
        is_active: Boolean(is_active),
        is_locked: false,
      },
    });

    await cloneWorkspaceTemplates(parsedYear, Number(sourceYear) || DEFAULT_FISCAL_YEAR);

    res.status(201).json({
      status: 'success',
      message: `Ruang Tahun ${parsedYear} berhasil dibuat dengan template master & RKAT kosong.`,
      data: workspace,
    });
  } catch (error) {
    console.error('Error creating fiscal workspace:', error);
    res.status(500).json({ status: 'error', error: String(error) });
  }
};

export const updateWorkspace = async (req: Request, res: Response): Promise<void> => {
  try {
    const parsedYear = parseInt(String(req.params.year), 10);
    if (isNaN(parsedYear)) {
      res.status(400).json({ status: 'error', message: 'Tahun tidak valid.' });
      return;
    }

    const { is_active, is_locked, label } = req.body;
    const updated = await prisma.fiscalWorkspace.update({
      where: { year: parsedYear },
      data: {
        ...(is_active !== undefined && { is_active: Boolean(is_active) }),
        ...(is_locked !== undefined && { is_locked: Boolean(is_locked) }),
        ...(label !== undefined && { label: String(label).trim() }),
      },
    });

    res.status(200).json({ status: 'success', data: updated });
  } catch (error) {
    console.error('Error updating fiscal workspace:', error);
    res.status(500).json({ status: 'error', error: String(error) });
  }
};

export const syncWorkspaceTemplates = async (req: Request, res: Response): Promise<void> => {
  try {
    const parsedYear = parseInt(String(req.params.year), 10);
    const sourceYear = parseInt(String(req.body?.sourceYear || DEFAULT_FISCAL_YEAR), 10);
    if (isNaN(parsedYear)) {
      res.status(400).json({ status: 'error', message: 'Tahun tidak valid.' });
      return;
    }

    await cloneWorkspaceTemplates(parsedYear, sourceYear);
    res.status(200).json({
      status: 'success',
      message: `Template master untuk Ruang ${parsedYear} berhasil disinkronkan.`,
    });
  } catch (error) {
    console.error('Error syncing workspace templates:', error);
    res.status(500).json({ status: 'error', error: String(error) });
  }
};

export const carryForwardBalances = async (req: Request, res: Response): Promise<void> => {
  try {
    const targetYear = parseInt(String(req.params.year), 10);
    const sourceYear = parseInt(String(req.body?.sourceYear || targetYear - 1), 10);
    if (isNaN(targetYear) || isNaN(sourceYear) || targetYear <= sourceYear) {
      res.status(400).json({ status: 'error', message: 'Tahun sumber dan tujuan tidak valid.' });
      return;
    }

    const sourceBanks = await prisma.bankAccount.findMany({
      where: { tahun_anggaran: sourceYear },
    });
    const targetBanks = await prisma.bankAccount.findMany({
      where: { tahun_anggaran: targetYear },
    });

    let updatedBanks = 0;
    for (const tb of targetBanks) {
      const match = sourceBanks.find(
        (sb) =>
          (sb.no_rekening && tb.no_rekening && sb.no_rekening === tb.no_rekening) ||
          (sb.nama_akun === tb.nama_akun && sb.coa_code === tb.coa_code)
      );
      if (match) {
        await prisma.bankAccount.update({
          where: { account_id: tb.account_id },
          data: { saldo: match.saldo },
        });
        updatedBanks++;
      }
    }

    res.status(200).json({
      status: 'success',
      message: `Saldo akhir bank dari ${sourceYear} berhasil disalin ke saldo awal ${targetYear} (${updatedBanks} rekening).`,
    });
  } catch (error) {
    console.error('Error carrying forward balances:', error);
    res.status(500).json({ status: 'error', error: String(error) });
  }
};
