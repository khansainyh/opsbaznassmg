import { Request, Response } from 'express';
import { Prisma } from '@prisma/client';
import prisma from '../utils/prisma';
import { DEFAULT_FISCAL_YEAR, getFiscalYear } from '../middlewares/fiscalYear';

export const getPrograms = async (req: Request, res: Response) => {
  try {
    const fiscalYear = getFiscalYear(req);
    const [programs, programRkats] = await Promise.all([
      prisma.program.findMany({
        include: { pilar: true }
      }),
      prisma.programRkat.findMany({
        where: { tahun_anggaran: fiscalYear }
      })
    ]);

    const rkatMap = new Map(programRkats.map(r => [r.program_code, r]));
    const mapped = programs
      .map(prog => {
        const yr = rkatMap.get(prog.code);
        if (yr && yr.is_active === false) return null;
        if (fiscalYear === DEFAULT_FISCAL_YEAR) {
          return {
            ...prog,
            name: yr?.name || prog.name,
            tipe: yr?.tipe || prog.tipe,
            budget_rkat: yr ? yr.budget_rkat : (prog.budget_rkat ?? 0),
            rkat_details: yr ? yr.rkat_details : prog.rkat_details
          };
        }
        return {
          ...prog,
          name: yr?.name || prog.name,
          tipe: yr?.tipe || prog.tipe,
          budget_rkat: yr ? yr.budget_rkat : 0,
          rkat_details: yr ? yr.rkat_details : null
        };
      })
      .filter(Boolean);

    res.status(200).json(mapped);
  } catch (error) {
    res.status(500).json({ error: String(error) });
  }
};

export const createProgram = async (req: Request, res: Response) => {
  try {
    const fiscalYear = getFiscalYear(req);
    const { code, pilar_code, name, budget_rkat, rkat_details, tipe } = req.body;
    const parsedBudget = budget_rkat ? parseInt(budget_rkat) : 0;

    const existing = await prisma.program.findUnique({ where: { code } });
    const program = existing
      ? existing
      : await prisma.program.create({
          data: {
            code,
            pilar_code,
            name,
            budget_rkat: fiscalYear === DEFAULT_FISCAL_YEAR ? parsedBudget : 0,
            rkat_details: fiscalYear === DEFAULT_FISCAL_YEAR ? (rkat_details || null) : null,
            tipe: tipe || 'Konsumtif'
          }
        });

    const yearRkat = await prisma.programRkat.upsert({
      where: {
        program_code_tahun_anggaran: { program_code: code, tahun_anggaran: fiscalYear }
      },
      update: {
        name,
        tipe: tipe || 'Konsumtif',
        budget_rkat: parsedBudget,
        rkat_details: rkat_details === null || rkat_details === undefined ? Prisma.DbNull : rkat_details,
        is_active: true
      },
      create: {
        program_code: code,
        tahun_anggaran: fiscalYear,
        name,
        tipe: tipe || 'Konsumtif',
        budget_rkat: parsedBudget,
        rkat_details: rkat_details === null || rkat_details === undefined ? Prisma.DbNull : rkat_details,
        is_active: true
      }
    });

    res.status(201).json({
      ...program,
      name: yearRkat.name || program.name,
      tipe: yearRkat.tipe || program.tipe,
      budget_rkat: yearRkat.budget_rkat,
      rkat_details: yearRkat.rkat_details
    });
  } catch (error) {
    res.status(500).json({ error: String(error) });
  }
};

export const updateProgram = async (req: Request, res: Response) => {
  try {
    const fiscalYear = getFiscalYear(req);
    const code = req.params.code as string;
    const { pilar_code, name, budget_rkat, rkat_details, tipe } = req.body;
    const parsedBudget = budget_rkat !== undefined ? (budget_rkat ? parseInt(budget_rkat) : 0) : undefined;

    const baseProgram = await prisma.program.findUnique({ where: { code } });
    if (!baseProgram) {
      return res.status(404).json({ error: 'Program not found' });
    }

    let program = baseProgram;
    if (fiscalYear === DEFAULT_FISCAL_YEAR) {
      program = await prisma.program.update({
        where: { code },
        data: {
          pilar_code,
          name,
          budget_rkat: parsedBudget,
          rkat_details: rkat_details !== undefined ? rkat_details : undefined,
          tipe: tipe !== undefined ? tipe : undefined
        }
      });
    } else if (pilar_code !== undefined) {
      program = await prisma.program.update({
        where: { code },
        data: { pilar_code }
      });
    }

    const existingYr = await prisma.programRkat.findUnique({
      where: {
        program_code_tahun_anggaran: { program_code: code, tahun_anggaran: fiscalYear }
      }
    });

    const yearRkat = await prisma.programRkat.upsert({
      where: {
        program_code_tahun_anggaran: { program_code: code, tahun_anggaran: fiscalYear }
      },
      update: {
        ...(name !== undefined && { name }),
        ...(tipe !== undefined && { tipe }),
        ...(parsedBudget !== undefined && { budget_rkat: parsedBudget }),
        ...(rkat_details !== undefined && {
          rkat_details: rkat_details === null ? Prisma.DbNull : rkat_details
        }),
        is_active: true
      },
      create: {
        program_code: code,
        tahun_anggaran: fiscalYear,
        name: name ?? baseProgram.name,
        tipe: tipe ?? baseProgram.tipe,
        budget_rkat: parsedBudget ?? (fiscalYear === DEFAULT_FISCAL_YEAR ? (baseProgram.budget_rkat ?? 0) : 0),
        rkat_details:
          rkat_details !== undefined
            ? (rkat_details === null ? Prisma.DbNull : rkat_details)
            : existingYr?.rkat_details
              ? (existingYr.rkat_details as Prisma.InputJsonValue)
              : Prisma.DbNull,
        is_active: true
      }
    });

    res.status(200).json({
      ...program,
      name: yearRkat.name || program.name,
      tipe: yearRkat.tipe || program.tipe,
      budget_rkat: yearRkat.budget_rkat,
      rkat_details: yearRkat.rkat_details
    });
  } catch (error) {
    res.status(500).json({ error: String(error) });
  }
};

export const deleteProgram = async (req: Request, res: Response) => {
  try {
    const fiscalYear = getFiscalYear(req);
    const code = req.params.code as string;
    if (fiscalYear === DEFAULT_FISCAL_YEAR) {
      await prisma.program.delete({ where: { code } });
    } else {
      await prisma.programRkat.upsert({
        where: {
          program_code_tahun_anggaran: { program_code: code, tahun_anggaran: fiscalYear }
        },
        update: { is_active: false, budget_rkat: 0, rkat_details: Prisma.DbNull },
        create: {
          program_code: code,
          tahun_anggaran: fiscalYear,
          budget_rkat: 0,
          is_active: false
        }
      });
    }
    res.status(204).send();
  } catch (error) {
    res.status(500).json({ error: String(error) });
  }
};

const PILAR_NAME_MAP: Record<string, { name: string; category: string }> = {
  '1100': { name: 'Semarang Peduli', category: 'Kemanusiaan' },
  '1200': { name: 'Semarang Sehat', category: 'Kesehatan' },
  '1300': { name: 'Semarang Cerdas', category: 'Pendidikan' },
  '1400': { name: 'Semarang Taqwa', category: 'Dakwah & Advokasi' },
  '2100': { name: 'Semarang Makmur', category: 'Ekonomi' }
};

export const importPrograms = async (req: Request, res: Response): Promise<void> => {
  try {
    const fiscalYear = getFiscalYear(req);
    const rawData: any[] = req.body;
    if (!Array.isArray(rawData)) {
      res.status(400).json({ status: 'error', message: 'Payload must be an array of objects.' });
      return;
    }

    let insertedPilars = 0;
    let insertedPrograms = 0;
    let updatedPrograms = 0;

    for (const rawRow of rawData) {
      const row: any = {};
      for (const key in rawRow) {
        row[key.trim().toLowerCase()] = rawRow[key];
      }

      // Check pilar details
      const pilarCode = row.pilar_code || row['kode pilar'] || row['kodepilar'] || row['pilar code'] || row['kode program'] || row['kodeprogram'] || row['program_code'] || row['program code'];
      const pilarName = row.pilar_name || row['nama pilar'] || row['namapilar'] || row['pilar name'] || row['nama program'] || row['namaprogram'] || row['program_name'] || row['program name'];
      const pilarCategory = row.pilar_category || row['kategori pilar'] || row['kategoripilar'] || row['category'] || row['kategori program'] || row['kategoriprogram'] || row['program_category'] || row['program category'];

      if (!pilarCode) continue;

      const pilarCodeStr = String(pilarCode).trim();
      const defaultPilar = PILAR_NAME_MAP[pilarCodeStr] || { name: 'Program Baru', category: 'Kemanusiaan' };
      
      const pilarNameStr = pilarName ? String(pilarName).trim() : defaultPilar.name;
      const pilarCategoryStr = pilarCategory ? String(pilarCategory).trim() : defaultPilar.category;

      // 1. Ensure Pilar exists
      const existingPilar = await prisma.pilar.findUnique({
        where: { code: pilarCodeStr }
      });

      if (!existingPilar) {
        await prisma.pilar.create({
          data: {
            code: pilarCodeStr,
            name: pilarNameStr,
            category: pilarCategoryStr,
            status: 'Aktif'
          }
        });
        insertedPilars++;
      }

      // 2. Check program details
      const programCode = row.program_code || row['kode program'] || row['kodeprogram'] || row['program code'] || row['kode kegiatan'] || row['kodekegiatan'] || row['kegiatan_code'] || row['kegiatan code'];
      const programName = row.program_name || row['nama program'] || row['namaprogram'] || row['program name'] || row['nama kegiatan'] || row['namakegiatan'] || row['kegiatan_name'] || row['kegiatan name'];
      const budgetRkat = row.budget_rkat || row['pagu rkat'] || row['pagurkat'] || row['budget rkat'] || 0;
      const tipeProgram = row.tipe || row['tipe'] || row['klasifikasi'] || row['jenis'] || 'Konsumtif';

      if (!programCode) continue;

      const programCodeStr = String(programCode).trim();
      const programNameStr = programName ? String(programName).trim() : 'Kegiatan Baru';
      const parsedBudget = parseInt(String(budgetRkat).replace(/[^0-9]/g, '')) || 0;
      const tipeProgramStr = tipeProgram && String(tipeProgram).toLowerCase().includes('produktif') ? 'Produktif' : 'Konsumtif';

      // 3. Upsert Program
      const existingProgram = await prisma.program.findUnique({
        where: { code: programCodeStr }
      });

      if (existingProgram) {
        if (fiscalYear === DEFAULT_FISCAL_YEAR) {
          await prisma.program.update({
            where: { code: programCodeStr },
            data: {
              pilar_code: pilarCodeStr,
              name: programNameStr,
              budget_rkat: parsedBudget,
              tipe: tipeProgramStr
            }
          });
        }
        await prisma.programRkat.upsert({
          where: { program_code_tahun_anggaran: { program_code: programCodeStr, tahun_anggaran: fiscalYear } },
          update: { name: programNameStr, tipe: tipeProgramStr, budget_rkat: parsedBudget, is_active: true },
          create: { program_code: programCodeStr, tahun_anggaran: fiscalYear, name: programNameStr, tipe: tipeProgramStr, budget_rkat: parsedBudget, is_active: true }
        });
        updatedPrograms++;
      } else {
        await prisma.program.create({
          data: {
            code: programCodeStr,
            pilar_code: pilarCodeStr,
            name: programNameStr,
            budget_rkat: fiscalYear === DEFAULT_FISCAL_YEAR ? parsedBudget : 0,
            tipe: tipeProgramStr
          }
        });
        await prisma.programRkat.upsert({
          where: { program_code_tahun_anggaran: { program_code: programCodeStr, tahun_anggaran: fiscalYear } },
          update: { name: programNameStr, tipe: tipeProgramStr, budget_rkat: parsedBudget, is_active: true },
          create: { program_code: programCodeStr, tahun_anggaran: fiscalYear, name: programNameStr, tipe: tipeProgramStr, budget_rkat: parsedBudget, is_active: true }
        });
        insertedPrograms++;
      }
    }

    res.status(200).json({
      status: 'success',
      insertedPilars,
      insertedPrograms,
      updatedPrograms
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: String(error) });
  }
};

