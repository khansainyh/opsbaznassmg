import { Request, Response } from 'express';
import prisma from '../utils/prisma';
import { DEFAULT_FISCAL_YEAR, getFiscalYear } from '../middlewares/fiscalYear';

export const getPilars = async (req: Request, res: Response) => {
  try {
    const fiscalYear = getFiscalYear(req);
    const [pilars, programRkats] = await Promise.all([
      prisma.pilar.findMany({
        include: { programs: true }
      }),
      prisma.programRkat.findMany({
        where: { tahun_anggaran: fiscalYear }
      })
    ]);

    const rkatMap = new Map(programRkats.map(r => [r.program_code, r]));

    const mapped = pilars.map(pilar => ({
      ...pilar,
      programs: pilar.programs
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
        .filter(Boolean)
    }));

    res.status(200).json(mapped);
  } catch (error) {
    res.status(500).json({ error: String(error) });
  }
};

export const createPilar = async (req: Request, res: Response) => {
  try {
    const { code, name, category, status } = req.body;
    const pilar = await prisma.pilar.create({
      data: { code, name, category, status }
    });
    res.status(201).json(pilar);
  } catch (error) {
    res.status(500).json({ error: String(error) });
  }
};

export const updatePilar = async (req: Request, res: Response) => {
  try {
    const code = req.params.code as string;
    const { name, category, status } = req.body;
    const pilar = await prisma.pilar.update({
      where: { code },
      data: { name, category, status }
    });
    res.status(200).json(pilar);
  } catch (error) {
    res.status(500).json({ error: String(error) });
  }
};

export const deletePilar = async (req: Request, res: Response) => {
  try {
    const code = req.params.code as string;

    // Find all programs belonging to this pilar
    const programs = await prisma.program.findMany({
      where: { pilar_code: code }
    });
    const programCodes = programs.map(p => p.code);

    if (programCodes.length > 0) {
      // Set jenis_permohonan to null in proposals referencing these programs
      await prisma.proposal.updateMany({
        where: { jenis_permohonan: { in: programCodes } },
        data: { jenis_permohonan: null }
      });

      // Delete the programs
      await prisma.program.deleteMany({
        where: { code: { in: programCodes } }
      });
    }

    // Delete the pilar
    await prisma.pilar.delete({ where: { code } });
    res.status(204).send();
  } catch (error) {
    res.status(500).json({ error: String(error) });
  }
};
