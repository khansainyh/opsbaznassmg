import { Request, Response } from 'express';
import prisma from '../utils/prisma';
import { getFiscalYear } from '../middlewares/fiscalYear';

const DEFAULT_CATEGORIES = [
  'Operasional Kantor',
  'Alat Tulis Kantor (ATK)',
  'Listrik & Air',
  'Transport & Perjalanan',
  'Kegiatan / Acara',
  'Pemeliharaan Gedung/Inventaris',
  'Lain-lain'
];

export const getKategoriBiaya = async (req: Request, res: Response) => {
  try {
    const fiscalYear = getFiscalYear(req);
    const count = await prisma.kategoriBiaya.count({
      where: { tahun_anggaran: fiscalYear }
    });
    
    // Seed default categories if empty for this year
    if (count === 0) {
      await prisma.kategoriBiaya.createMany({
        data: DEFAULT_CATEGORIES.map(nama => ({ nama, tahun_anggaran: fiscalYear })),
        skipDuplicates: true
      });
    }

    const list = await prisma.kategoriBiaya.findMany({
      where: { tahun_anggaran: fiscalYear },
      orderBy: { created_at: 'asc' }
    });

    res.status(200).json({ status: 'success', data: list });
  } catch (error) {
    console.error('Get Kategori Biaya Error:', error);
    res.status(500).json({ error: String(error) });
  }
};

export const createKategoriBiaya = async (req: Request, res: Response) => {
  try {
    const fiscalYear = getFiscalYear(req);
    const { nama } = req.body;

    if (!nama || !nama.trim()) {
      res.status(400).json({ error: 'Nama kategori wajib diisi.' });
      return;
    }

    const existing = await prisma.kategoriBiaya.findUnique({
      where: {
        nama_tahun_anggaran: { nama: nama.trim(), tahun_anggaran: fiscalYear }
      }
    });

    if (existing) {
      res.status(400).json({ error: 'Kategori biaya dengan nama tersebut sudah ada.' });
      return;
    }

    const created = await prisma.kategoriBiaya.create({
      data: { nama: nama.trim(), tahun_anggaran: fiscalYear }
    });

    res.status(201).json({ status: 'success', data: created });
  } catch (error) {
    console.error('Create Kategori Biaya Error:', error);
    res.status(500).json({ error: String(error) });
  }
};

export const deleteKategoriBiaya = async (req: Request, res: Response) => {
  try {
    const id = req.params.id as string;

    const existing = await prisma.kategoriBiaya.findUnique({
      where: { id }
    });

    if (!existing) {
      res.status(404).json({ error: 'Kategori biaya tidak ditemukan.' });
      return;
    }

    await prisma.kategoriBiaya.delete({
      where: { id }
    });

    res.status(200).json({ status: 'success', message: 'Kategori biaya berhasil dihapus.' });
  } catch (error) {
    console.error('Delete Kategori Biaya Error:', error);
    res.status(500).json({ error: String(error) });
  }
};
