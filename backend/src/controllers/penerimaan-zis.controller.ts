import { Request, Response } from 'express';
import prisma from '../utils/prisma';
import { Prisma } from '@prisma/client';
import { DEFAULT_FISCAL_YEAR, getFiscalYear } from '../middlewares/fiscalYear';

export const getPenerimaanZis = async (req: Request, res: Response) => {
  try {
    const fiscalYear = getFiscalYear(req);
    const page = parseInt(req.query.page as string) || 1;
    const limit = parseInt(req.query.limit as string) || 25;
    const isAll = req.query.all === 'true';
    const search = ((req.query.search as string) || '').trim();
    const startDate = req.query.startDate as string;
    const endDate = req.query.endDate as string;
    const kodeProgramFilter = (req.query.kodeProgram as string || '').trim();
    const rkatIdFilter = (req.query.rkatId as string || '').trim();
    const statusSimbaFilter = ((req.query.statusSimba || req.query.simbaFilter) as string || '').trim();

    const baseWhere: any = {
      tahun_anggaran: fiscalYear,
      status_simba: { not: 'FAILED' },
      NOT: [
        { no_kuitansi: { contains: 'Gagal' } },
        { AND: [{ keterangan: { not: null } }, { keterangan: { contains: 'Gagal Potong' } }] },
        { AND: [{ keterangan: { not: null } }, { keterangan: { contains: 'failed_deduction' } }] }
      ]
    };

    if (statusSimbaFilter && statusSimbaFilter !== 'all' && statusSimbaFilter !== 'Semua') {
      baseWhere.status_simba = statusSimbaFilter;
    }

    if (startDate || endDate) {
      baseWhere.tanggal_pembayaran = {};
      if (startDate) {
        baseWhere.tanggal_pembayaran.gte = new Date(`${startDate}T00:00:00.000Z`);
      }
      if (endDate) {
        baseWhere.tanggal_pembayaran.lte = new Date(`${endDate}T23:59:59.999Z`);
      }
    }

    if (kodeProgramFilter && kodeProgramFilter !== 'all' && kodeProgramFilter !== 'Semua') {
      baseWhere.kode_program = kodeProgramFilter;
    }

    if (rkatIdFilter && rkatIdFilter !== 'all' && rkatIdFilter !== 'Semua') {
      const matchedRkat = await prisma.rkatPengumpulan.findFirst({
        where: { tahun_anggaran: fiscalYear, OR: [{ id: rkatIdFilter }, { no: rkatIdFilter }] }
      });
      if (matchedRkat) {
        const mappedKodes = Object.keys(PROGRAM_KODE_TO_RKAT_MAP).filter(
          k => PROGRAM_KODE_TO_RKAT_MAP[k].rkat_no === matchedRkat.no
        );
        const rkatConditions = [
          { rkat_id: matchedRkat.id },
          { rkat_id: matchedRkat.no },
          ...(mappedKodes.length > 0 ? [{ kode_program: { in: mappedKodes } }] : [])
        ];

        if (baseWhere.OR) {
          const existingOr = baseWhere.OR;
          delete baseWhere.OR;
          baseWhere.AND = [
            ...(baseWhere.AND || []),
            { OR: existingOr },
            { OR: rkatConditions }
          ];
        } else {
          baseWhere.OR = rkatConditions;
        }
      } else {
        baseWhere.rkat_id = rkatIdFilter;
      }
    }

    if (search) {
      // Find if search keyword matches any UPZ in the database (by name or code)
      const matchedUpzs = await prisma.upz.findMany({
        where: {
          OR: [
            { nama_upz: { contains: search } },
            { id: { contains: search } }
          ]
        },
        select: { id: true, nama_upz: true }
      });
      const matchedUpzIds = matchedUpzs.map(u => u.id).filter(Boolean);

      const searchOrConditions = [
        { no_kuitansi: { contains: search } },
        { keterangan: { contains: search } },
        { kode_program: { contains: search } },
        { jenis_program: { contains: search } },
        { muzakki: { is: { nama: { contains: search } } } },
        { muzakki: { is: { upz: { contains: search } } } },
        { upz: { is: { nama_upz: { contains: search } } } },
        ...(matchedUpzIds.length > 0 ? [
          { upz_id: { in: matchedUpzIds } },
          { muzakki: { is: { upz: { in: matchedUpzIds } } } }
        ] : [])
      ];

      if (baseWhere.OR) {
        const existingOr = baseWhere.OR;
        delete baseWhere.OR;
        baseWhere.AND = [
          ...(baseWhere.AND || []),
          { OR: existingOr },
          { OR: searchOrConditions }
        ];
      } else {
        baseWhere.OR = searchOrConditions;
      }
    }

    const [totalRecords, aggregateSum, totalPendingSimba, list] = await Promise.all([
      prisma.penerimaanZis.count({ where: baseWhere }),
      prisma.penerimaanZis.aggregate({
        where: baseWhere,
        _sum: { nominal: true }
      }),
      prisma.penerimaanZis.count({
        where: {
          tahun_anggaran: fiscalYear,
          status_simba: 'PENDING',
          NOT: [
            { no_kuitansi: { contains: 'Gagal' } },
            { AND: [{ keterangan: { not: null } }, { keterangan: { contains: 'Gagal Potong' } }] },
            { AND: [{ keterangan: { not: null } }, { keterangan: { contains: 'failed_deduction' } }] }
          ]
        }
      }),
      prisma.penerimaanZis.findMany({
        where: baseWhere,
        include: {
          muzakki: true,
          rkat: true,
          upz: true,
          bankAccount: true
        } as any,
        orderBy: { tanggal_pembayaran: 'desc' },
        ...(isAll ? {} : { skip: (page - 1) * limit, take: limit })
      })
    ]);

    const totalPages = isAll ? 1 : Math.ceil(totalRecords / limit);
    const totalNominal = Number(aggregateSum._sum.nominal || 0);

    const allRkats = await prisma.rkatPengumpulan.findMany({
      where: { tahun_anggaran: fiscalYear }
    });
    const rkatMap = new Map<string, any>();
    allRkats.forEach(r => {
      rkatMap.set(r.id, r);
      rkatMap.set(r.no, r);
    });

    const trxIds = list.map((item: any) => item.transaksi_id).filter(Boolean);
    const coaMap = new Map<string, string>();
    if (trxIds.length > 0) {
      const chunkSize = 500;
      for (let i = 0; i < trxIds.length; i += chunkSize) {
        const chunk = trxIds.slice(i, i + chunkSize);
        const creditEntries = await prisma.journalEntry.findMany({
          where: {
            transaksi_id: { in: chunk },
            kredit: { gt: 0 }
          },
          select: {
            transaksi_id: true,
            coa_code: true
          },
          orderBy: {
            entry_id: 'asc'
          }
        });
        creditEntries.forEach(entry => {
          if (!entry.transaksi_id) return;
          const isAmilOrDebt = entry.coa_code.startsWith('43') || entry.coa_code.startsWith('21') || entry.coa_code.startsWith('51');
          if (!isAmilOrDebt) {
            coaMap.set(entry.transaksi_id, entry.coa_code);
          } else if (!coaMap.has(entry.transaksi_id)) {
            coaMap.set(entry.transaksi_id, entry.coa_code);
          }
        });
      }
    }

    const listWithCoa = list.map((item: any) => {
      let rkatObj = item.rkat;
      if (!rkatObj && item.rkat_id) {
        rkatObj = rkatMap.get(item.rkat_id) || null;
      }
      if (!rkatObj && item.kode_program && typeof item.kode_program === 'string' && PROGRAM_KODE_TO_RKAT_MAP[item.kode_program]) {
        const rNo = PROGRAM_KODE_TO_RKAT_MAP[item.kode_program].rkat_no;
        if (rNo) {
          rkatObj = rkatMap.get(rNo) || null;
        }
      }

      // Hierarchy: 1. DB column coa_code -> 2. Journal entry coaMap -> 3. RKAT coa_codes -> 4. Default by category
      const resolvedCoa = item.coa_code ||
                          (item.transaksi_id ? (coaMap.get(item.transaksi_id) || '') : '') ||
                          (rkatObj?.coa_codes ? rkatObj.coa_codes.split(',')[0].trim() : '') ||
                          (item.jenis_program && item.jenis_program.toLowerCase().includes('infak') ? '42010101' : '41010101');

      const simbaNoStr = item.no_transaksi_simba ? String(item.no_transaksi_simba).trim() : '';
      const hasRealSimbaNo = simbaNoStr.length > 0 && 
        !simbaNoStr.startsWith('SMB-Penerimaan') &&
        !simbaNoStr.startsWith('SMB-BSZ-') &&
        !simbaNoStr.startsWith('SMB-');

      const realSimbaNo = hasRealSimbaNo ? simbaNoStr : null;
      const statusSimba = item.status_simba === 'FAILED'
        ? 'FAILED'
        : (hasRealSimbaNo ? 'SYNCED' : 'PENDING');

      return {
        ...item,
        rkat: rkatObj,
        no_transaksi_simba: realSimbaNo,
        status_simba: statusSimba,
        coa_code: resolvedCoa
      };
    });

    const summarySource = isAll
      ? list
      : await prisma.penerimaanZis.findMany({
          where: baseWhere,
          select: {
            nominal: true,
            rkat_id: true,
            kode_program: true,
            jenis_program: true,
            rkat: { select: { kategori: true } }
          }
        });

    let totalZakat = 0;
    let totalInfak = 0;
    let totalDskl = 0;

    summarySource.forEach((item: any) => {
      const nom = Number(item.nominal || 0);
      let strKode = item.kode_program ? String(item.kode_program).trim() : '';

      // Check if strKode explicitly maps to Infak or Zakat
      const isInfakCode = ['101.8', '101.9', '101.10', '101.11', '101.12', '102.5', '102.6', '102.7', '102.7.1', '102.8', '102.9', '102.10'].includes(strKode);
      const isZakatCode = ['101.1', '101.2', '101.13', '102.1', '102.2', '102.3', '102.4', '102.11'].includes(strKode);

      let isZakat = false;
      let isInfak = false;

      if (isInfakCode) {
        isInfak = true;
      } else if (isZakatCode) {
        isZakat = true;
      } else {
        // Fallback to RKAT category or jenis_program string
        let cat = item.rkat?.kategori;
        if (!cat && item.rkat_id) {
          const r = rkatMap.get(item.rkat_id);
          if (r) cat = r.kategori;
        }
        const strKat = cat ? String(cat).toLowerCase() : '';
        const strJenis = item.jenis_program ? String(item.jenis_program).toLowerCase() : '';

        if (strKat.includes('infak') || strKat.includes('infaq') || strKat.includes('sedekah') || strJenis.includes('infak') || strJenis.includes('sedekah')) {
          isInfak = true;
        } else if (strKat.includes('zakat') || strJenis.includes('zakat')) {
          isZakat = true;
        }
      }

      if (isZakat) {
        totalZakat += nom;
      } else if (isInfak) {
        totalInfak += nom;
      } else {
        totalDskl += nom;
      }
    });

    res.status(200).json({
      status: 'success',
      data: listWithCoa,
      pagination: {
        total: totalRecords,
        page,
        limit: isAll ? totalRecords : limit,
        totalPages,
        totalPendingSimba
      },
      summary: {
        totalTransactions: totalRecords,
        totalNominal,
        totalZakat,
        totalInfak,
        totalDskl,
        totalPendingSimba
      }
    });
  } catch (error: any) {
    console.error(error);
    res.status(500).json({ error: error.message || String(error) });
  }
};

export const createPenerimaanZis = async (req: Request, res: Response) => {
  try {
    const fiscalYear = getFiscalYear(req);
    const {
      no_kuitansi, muzakki_id, rkat_id, upz_id, kode_program, jenis_program, bank_account_id, nominal,
      metode_pembayaran, tanggal_pembayaran, keterangan, coa_code, no_transaksi_simba
    } = req.body;

    if (!muzakki_id || (!rkat_id && !coa_code) || !bank_account_id || !nominal || Number(nominal) <= 0) {
      res.status(400).json({ error: 'Muzakki, program RKAT (atau COA jika di luar RKAT), rekening penerima, dan nominal harus diisi dengan benar' });
      return;
    }

    const tNominal = Number(nominal);
    const generatedKuitansi = no_kuitansi || `BSZ-${Date.now()}`;

    const result = await prisma.$transaction(async (tx) => {
      // 1. Check if kuitansi number is unique within fiscalYear
      const existingKuitansi = await tx.penerimaanZis.findUnique({
        where: { no_kuitansi_tahun_anggaran: { no_kuitansi: generatedKuitansi, tahun_anggaran: fiscalYear } }
      });
      if (existingKuitansi) {
        throw new Error(`Nomor kuitansi/BSZ ${generatedKuitansi} sudah terdaftar!`);
      }

      // 2. Fetch required entities
      const muzakki = await tx.muzakki.findUnique({ where: { id: muzakki_id } });
      if (!muzakki) throw new Error('Muzakki tidak ditemukan');

      let rkat = null;
      let effectiveRkatId = rkat_id !== undefined ? rkat_id : null;
      if (!effectiveRkatId && rkat_id === undefined && kode_program && PROGRAM_KODE_TO_RKAT_MAP[kode_program]) {
        const mapInfo = PROGRAM_KODE_TO_RKAT_MAP[kode_program];
        if (mapInfo.rkat_no) {
          const matchedRkat = await tx.rkatPengumpulan.findFirst({
            where: { tahun_anggaran: fiscalYear, OR: [{ no: mapInfo.rkat_no }, { id: mapInfo.rkat_no }] }
          });
          if (matchedRkat) effectiveRkatId = matchedRkat.id;
        }
      }
      if (effectiveRkatId) {
        rkat = await tx.rkatPengumpulan.findUnique({ where: { id: effectiveRkatId } });
        if (!rkat && rkat_id) throw new Error('Program RKAT Pengumpulan tidak ditemukan');
      }

      let upzObj: any = null;
      let bankAccount = await tx.bankAccount.findUnique({ where: { account_id: bank_account_id } });
      if (!bankAccount) throw new Error('Rekening penerima tidak ditemukan');

      const formattedKeterangan = keterangan || (
        rkat
          ? `Penerimaan ZIS program ${rkat.nama_program} via ${bankAccount.nama_akun} dari ${muzakki.nama}`
          : `Penerimaan ZIS di luar RKAT via ${bankAccount.nama_akun} dari ${muzakki.nama}`
      );

      // Update BankAccount balance (increment)
      await tx.bankAccount.update({
        where: { account_id: bank_account_id },
        data: {
          saldo: { increment: new Prisma.Decimal(tNominal) }
        }
      });

      // Fetch or create credit ChartOfAccounts
      let creditCoaCode = coa_code || '41010101';
      if (rkat) {
        creditCoaCode = coa_code || (rkat.coa_codes ? rkat.coa_codes.split(',')[0].trim() : '41010101');
      }

      const coaExists = await tx.chartOfAccounts.findUnique({ where: { coa_code: creditCoaCode } });
      if (!coaExists) {
        await tx.chartOfAccounts.create({
          data: {
            coa_code: creditCoaCode,
            nama_akun: rkat ? `Penerimaan ${rkat.nama_program}` : `Penerimaan di luar RKAT (${creditCoaCode})`,
            klasifikasi: 'Penerimaan',
            tipe_dana: (rkat && rkat.kategori.toUpperCase() === 'ZAKAT') ? 'ZAKAT' : 'INFAK_TIDAK_TERIKAT'
          }
        });
      }

      // Create Realisasi record
      const realisasiTrx = await tx.realisasi.create({
        data: {
          rkat_id: rkat_id || null,
          tanggal: tanggal_pembayaran ? new Date(tanggal_pembayaran) : new Date(),
          keterangan: formattedKeterangan,
          tahun_anggaran: fiscalYear
        }
      });

      // Create Debit entry (Cash/Bank account)
      await tx.journalEntry.create({
        data: {
          transaksi_id: realisasiTrx.transaksi_id,
          coa_code: bankAccount.coa_code,
          debit: new Prisma.Decimal(tNominal),
          kredit: new Prisma.Decimal(0.00),
          account_id: bank_account_id
        }
      });

      // Create Credit entry (Revenue COA)
      await tx.journalEntry.create({
        data: {
          transaksi_id: realisasiTrx.transaksi_id,
          coa_code: creditCoaCode,
          debit: new Prisma.Decimal(0.00),
          kredit: new Prisma.Decimal(tNominal),
          account_id: null
        }
      });

      // 4. Automated Hak Amil Calculations & Journal Entries
      let mappedKategori = '';
      if (rkat) {
        const cat = rkat.kategori.toUpperCase();
        if (cat === 'ZAKAT') {
          if (rkat.nama_program.toLowerCase().includes('fitrah')) {
            mappedKategori = 'Zakat Fitrah';
          } else {
            mappedKategori = 'Zakat Maal';
          }
        } else if (cat === 'INFAK') {
          mappedKategori = 'Infak';
        } else if (cat === 'SEDEKAH') {
          mappedKategori = 'Sedekah';
        }
      } else {
        if (creditCoaCode.startsWith('41')) {
          if (creditCoaCode.includes('fitrah')) {
            mappedKategori = 'Zakat Fitrah';
          } else {
            mappedKategori = 'Zakat Maal';
          }
        } else if (creditCoaCode.startsWith('42')) {
          mappedKategori = 'Infak';
        }
      }

      if (mappedKategori) {
        // Determine the rule category based on muzakki UPZ and type
        let mappedKategoriRule = '';
        let isPembantuan = false;
        upzObj = null;

        if (muzakki && muzakki.upz) {
          upzObj = await tx.upz.findFirst({
            where: {
              OR: [
                { id: muzakki.upz },
                { nama_upz: muzakki.upz }
              ]
            }
          });

          if (upzObj) {
            isPembantuan = ((upzObj.metadata as any)?.type === 'On-Balance') &&
              ((upzObj.metadata as any)?.metadata?.onBalanceType === 'Pembantuan Pendistribusian dan Pendayagunaan');
          }
        }

        if (mappedKategori.startsWith('Zakat')) {
          if (!muzakki || !muzakki.upz) {
            mappedKategoriRule = 'Zakat - Mandiri';
          } else if (isPembantuan) {
            mappedKategoriRule = 'Zakat - UPZ Pembantuan';
          } else {
            mappedKategoriRule = 'Zakat - UPZ Pengumpulan';
          }
        } else if (mappedKategori === 'Infak' || mappedKategori === 'Sedekah') {
          if (!muzakki || !muzakki.upz) {
            mappedKategoriRule = 'Infak/Sedekah Tidak Terikat - Mandiri';
          } else if (isPembantuan) {
            mappedKategoriRule = 'Infak/Sedekah Tidak Terikat - UPZ Pembantuan';
          } else {
            mappedKategoriRule = 'Infak/Sedekah Tidak Terikat - UPZ Pengumpulan';
          }
        }

        if (mappedKategoriRule) {
          // Query all mapping rules for active fiscalYear to find matches
          const mappings = await tx.penerimaanMapping.findMany({
            where: { tahun_anggaran: fiscalYear }
          });
          let mapping = mappings.find(m => {
            if (!m.coa_codes) return false;
            const codes = m.coa_codes.split(',').map(c => c.trim());
            return codes.includes(creditCoaCode);
          });

          // Fallback to channel-based category if no direct COA mapping exists
          if (!mapping) {
            mapping = mappings.find(m => m.kategori === mappedKategoriRule);
          }

          if (mapping) {
            const hakAmilPct = Number(mapping.persentase_amil);
            const upzAmilPct = Number(mapping.persentase_upz);
            const baznasAmilPct = Number(mapping.persentase_baznas);
            const coaDebitBeban = mapping.coa_debit_beban;
            const coaKreditAmil = mapping.coa_kredit_amil;
            const coaKreditUtang = mapping.coa_kredit_utang;

            if (hakAmilPct > 0) {
              const amilDebit = tNominal * (hakAmilPct / 100);
              const amilBaznasCredit = tNominal * (baznasAmilPct / 100);
              const amilUpzCredit = tNominal * (upzAmilPct / 100);

              // Create Journal Entries for Hak Amil if amilDebit > 0
              if (amilDebit > 0) {
                const ensureCoaExists = async (code: string, name: string, klasifikasi: string, tipeDana: string) => {
                  const exists = await tx.chartOfAccounts.findUnique({ where: { coa_code: code } });
                  if (!exists) {
                    await tx.chartOfAccounts.create({
                      data: {
                        coa_code: code,
                        nama_akun: name,
                        klasifikasi: klasifikasi,
                        tipe_dana: tipeDana
                      }
                    });
                  }
                };

                await ensureCoaExists(coaDebitBeban, `Beban Hak Amil ${mappedKategoriRule}`, 'Beban', 'AMIL');
                await ensureCoaExists(coaKreditAmil, `Pendapatan Hak Amil ${mappedKategoriRule}`, 'Pendapatan', 'AMIL');
                await ensureCoaExists(coaKreditUtang, `Utang Bagian Hak Amil UPZ ${mappedKategoriRule}`, 'Kewajiban', 'AMIL');

                // Debit: Beban Hak Amil
                await tx.journalEntry.create({
                  data: {
                    transaksi_id: realisasiTrx.transaksi_id,
                    coa_code: coaDebitBeban,
                    debit: new Prisma.Decimal(amilDebit),
                    kredit: new Prisma.Decimal(0.00),
                    account_id: null
                  }
                });

                // Credit: Pendapatan Hak Amil (Baznas portion)
                if (amilBaznasCredit > 0) {
                  await tx.journalEntry.create({
                    data: {
                      transaksi_id: realisasiTrx.transaksi_id,
                      coa_code: coaKreditAmil,
                      debit: new Prisma.Decimal(0.00),
                      kredit: new Prisma.Decimal(amilBaznasCredit),
                      account_id: null
                    }
                  });
                }

                // Credit: Utang UPZ (UPZ portion)
                if (amilUpzCredit > 0) {
                  await tx.journalEntry.create({
                    data: {
                      transaksi_id: realisasiTrx.transaksi_id,
                      coa_code: coaKreditUtang,
                      debit: new Prisma.Decimal(0.00),
                      kredit: new Prisma.Decimal(amilUpzCredit),
                      account_id: null
                    }
                  });
                }
              }
            }
          }
        }
      }


      let targetKodeProgram = kode_program || req.body.kodeProgram || null;
      let targetJenisProgram = jenis_program || req.body.jenisProgram || null;

      if (rkat) {
        const foundKode = Object.keys(PROGRAM_KODE_TO_RKAT_MAP).find(
          k => PROGRAM_KODE_TO_RKAT_MAP[k].rkat_no === rkat.no
        );
        if (foundKode) {
          targetKodeProgram = targetKodeProgram || foundKode;
          targetJenisProgram = targetJenisProgram || PROGRAM_KODE_TO_RKAT_MAP[foundKode].jenis;
        } else {
          targetJenisProgram = targetJenisProgram || rkat.nama_program;
        }
      }

      let finalMetodePembayaran = metode_pembayaran;
      if (!finalMetodePembayaran) {
        const isNonKas = bankAccount.account_id === 'non_kas' || bankAccount.tipe_kas === 'NON_KAS' || bankAccount.nama_akun.toLowerCase().includes('non kas') || bankAccount.nama_akun.toLowerCase().includes('non-kas');
        const isKas = !isNonKas && (bankAccount.tipe_kas === 'TUNAI' || bankAccount.tipe_kas === 'KAS' || bankAccount.nama_akun.toLowerCase().includes('kas'));
        finalMetodePembayaran = isNonKas ? 'NON_KAS' : isKas ? 'TUNAI' : 'TRANSFER';
      }

      let resolvedUpzId = req.body.upz_id || null;
      if (!resolvedUpzId && upzObj?.id) {
        resolvedUpzId = upzObj.id;
      }

      // 3. Create PenerimaanZis record in PENDING state (but with transaksi_id set)
      const penerimaan = await tx.penerimaanZis.create({
        data: {
          no_kuitansi: generatedKuitansi,
          muzakki_id,
          upz_id: resolvedUpzId,
          rkat_id: effectiveRkatId || null,
          coa_code: creditCoaCode,
          kode_program: targetKodeProgram,
          jenis_program: targetJenisProgram,
          bank_account_id,
          nominal: new Prisma.Decimal(tNominal),
          metode_pembayaran: finalMetodePembayaran,
          no_transaksi_simba: no_transaksi_simba || null,
          tanggal_pembayaran: tanggal_pembayaran ? new Date(tanggal_pembayaran) : new Date(),
          keterangan: formattedKeterangan,
          status_simba: (no_transaksi_simba && String(no_transaksi_simba).trim().length > 0) ? 'SYNCED' : 'PENDING',
          transaksi_id: realisasiTrx.transaksi_id,
          tahun_anggaran: fiscalYear
        },
        include: {
          muzakki: true,
          rkat: true,
          bankAccount: true
        }
      });

      return penerimaan;
    });

    res.status(200).json({ status: 'success', data: result });
  } catch (error: any) {
    console.error(error);
    res.status(500).json({ error: error.message || String(error) });
  }
};

export const updateSimbaStatus = async (req: Request, res: Response) => {
  try {
    const id = String(req.params.id);
    const { status_simba, keterangan, no_transaksi_simba } = req.body;

    if (!['PENDING', 'SYNCED'].includes(status_simba)) {
      res.status(400).json({ error: 'Status SIMBA tidak valid' });
      return;
    }

    const existing = await prisma.penerimaanZis.findUnique({
      where: { id }
    });

    if (!existing) {
      res.status(404).json({ error: 'Data penerimaan tidak ditemukan' });
      return;
    }

    if (status_simba === 'SYNCED' && existing.metode_pembayaran === 'TUNAI' && (!no_transaksi_simba || !no_transaksi_simba.trim())) {
      res.status(400).json({ error: 'No Transaksi SIMBA wajib diisi untuk metode pembayaran Kas Tunai!' });
      return;
    }

    const dataToUpdate: any = { status_simba };
    if (keterangan !== undefined) {
      dataToUpdate.keterangan = keterangan;
    }
    if (no_transaksi_simba !== undefined) {
      dataToUpdate.no_transaksi_simba = no_transaksi_simba;
    }

    const updated = await prisma.penerimaanZis.update({
      where: { id },
      data: dataToUpdate,
      include: {
        muzakki: true,
        rkat: true,
        bankAccount: true
      }
    });

    res.status(200).json({ status: 'success', data: updated });
  } catch (error: any) {
    console.error(error);
    res.status(500).json({ error: error.message || String(error) });
  }
};

export const bulkUpdateSimbaStatus = async (req: Request, res: Response): Promise<void> => {
  try {
    const { updates } = req.body;
    if (!Array.isArray(updates) || updates.length === 0) {
      res.status(400).json({ error: 'Data updates tidak boleh kosong' });
      return;
    }

    const updatedRecords = [];
    for (const item of updates) {
      const simbaNo = item.no_transaksi_simba ? String(item.no_transaksi_simba).trim() : null;
      const statusSimba = (simbaNo && simbaNo.length > 0) ? 'SYNCED' : 'PENDING';

      const updated = await prisma.penerimaanZis.update({
        where: { id: item.id },
        data: {
          no_transaksi_simba: simbaNo,
          status_simba: statusSimba
        },
        include: {
          muzakki: true,
          rkat: true,
          bankAccount: true
        }
      });
      updatedRecords.push(updated);
    }

    res.status(200).json({ status: 'success', message: `Berhasil meng-update SIMBA untuk ${updatedRecords.length} transaksi!`, data: updatedRecords });
  } catch (error: any) {
    console.error('Error bulk updating SIMBA status:', error);
    res.status(500).json({ error: error.message || String(error) });
  }
};

export const updatePenerimaanZis = async (req: Request, res: Response) => {
  try {
    const id = String(req.params.id);
    const {
      muzakki_id, rkat_id, bank_account_id, nominal,
      metode_pembayaran, tanggal_pembayaran, keterangan, coa_code, no_transaksi_simba
    } = req.body;

    const existing = await prisma.penerimaanZis.findUnique({
      where: { id }
    });

    if (!existing) {
      res.status(404).json({ error: 'Data penerimaan tidak ditemukan' });
      return;
    }

    const tNominal = Number(nominal || 0);
    if (!muzakki_id || (!rkat_id && !coa_code) || !bank_account_id || tNominal <= 0) {
      res.status(400).json({ error: 'Muzakki, program RKAT (atau COA jika di luar RKAT), rekening penerima, dan nominal harus diisi dengan benar' });
      return;
    }

    const updated = await prisma.$transaction(async (tx) => {
      let upzObj: any = null;
      let bankAccount = await tx.bankAccount.findUnique({ where: { account_id: bank_account_id } });
      if (!bankAccount) throw new Error('Rekening penerima tidak ditemukan');

      let rkat = null;
      if (rkat_id) {
        rkat = await tx.rkatPengumpulan.findUnique({ where: { id: rkat_id } });
        if (!rkat) throw new Error('Program RKAT tidak ditemukan');
      }

      const muzakki = await tx.muzakki.findUnique({ where: { id: muzakki_id } });
      if (!muzakki) throw new Error('Muzakki tidak ditemukan');

      const formattedKeterangan = keterangan || (
        rkat
          ? `Penerimaan ZIS program ${rkat.nama_program} via ${bankAccount.nama_akun} dari ${muzakki.nama}`
          : `Penerimaan ZIS di luar RKAT via ${bankAccount.nama_akun} dari ${muzakki.nama}`
      );

      let creditCoaCode = coa_code || existing.coa_code || '41010101';
      if (rkat) {
        creditCoaCode = coa_code || (rkat.coa_codes ? rkat.coa_codes.split(',')[0].trim() : (existing.coa_code || '41010101'));
      }

      // If already synced, we need to adjust the balance and recreate journal entries
      if (existing.transaksi_id) {
        // 1. Revert old bank account balance
        await tx.bankAccount.update({
          where: { account_id: existing.bank_account_id },
          data: {
            saldo: { decrement: existing.nominal }
          }
        });

        // 2. Add new bank account balance
        bankAccount = await tx.bankAccount.update({
          where: { account_id: bank_account_id },
          data: {
            saldo: { increment: new Prisma.Decimal(tNominal) }
          }
        });

        // 3. Update Realisasi record
        await tx.realisasi.update({
          where: { transaksi_id: existing.transaksi_id },
          data: {
            rkat_id: rkat_id || null,
            tanggal: tanggal_pembayaran ? new Date(tanggal_pembayaran) : new Date(),
            keterangan: formattedKeterangan
          }
        });

        // 4. Recreate Journal entries
        await tx.journalEntry.deleteMany({
          where: { transaksi_id: existing.transaksi_id }
        });

        // Create Debit entry
        await tx.journalEntry.create({
          data: {
            transaksi_id: existing.transaksi_id,
            coa_code: bankAccount.coa_code,
            debit: new Prisma.Decimal(tNominal),
            kredit: new Prisma.Decimal(0.00),
            account_id: bank_account_id
          }
        });

        const coaExists = await tx.chartOfAccounts.findUnique({ where: { coa_code: creditCoaCode } });
        if (!coaExists) {
          await tx.chartOfAccounts.create({
            data: {
              coa_code: creditCoaCode,
              nama_akun: rkat ? `Penerimaan ${rkat.nama_program}` : `Penerimaan di luar RKAT (${creditCoaCode})`,
              klasifikasi: 'Penerimaan',
              tipe_dana: (rkat && rkat.kategori.toUpperCase() === 'ZAKAT') ? 'ZAKAT' : 'INFAK_TIDAK_TERIKAT'
            }
          });
        }

        // Create Credit entry
        await tx.journalEntry.create({
          data: {
            transaksi_id: existing.transaksi_id,
            coa_code: creditCoaCode,
            debit: new Prisma.Decimal(0.00),
            kredit: new Prisma.Decimal(tNominal),
            account_id: null
          }
        });
      }

      let finalUpdateMetode = metode_pembayaran;
      if (!finalUpdateMetode) {
        const isNonKas = bankAccount.account_id === 'non_kas' || bankAccount.tipe_kas === 'NON_KAS' || bankAccount.nama_akun.toLowerCase().includes('non kas') || bankAccount.nama_akun.toLowerCase().includes('non-kas');
        const isKas = !isNonKas && (bankAccount.tipe_kas === 'TUNAI' || bankAccount.tipe_kas === 'KAS' || bankAccount.nama_akun.toLowerCase().includes('kas'));
        finalUpdateMetode = isNonKas ? 'NON_KAS' : isKas ? 'TUNAI' : 'TRANSFER';
      }

      let targetKodeProgram = req.body.kode_program !== undefined ? req.body.kode_program : existing.kode_program;
      let targetJenisProgram = req.body.jenis_program !== undefined ? req.body.jenis_program : existing.jenis_program;
      let targetRkatId = req.body.rkat_id !== undefined ? req.body.rkat_id : existing.rkat_id;

      if (targetKodeProgram && PROGRAM_KODE_TO_RKAT_MAP[targetKodeProgram]) {
        const mapInfo = PROGRAM_KODE_TO_RKAT_MAP[targetKodeProgram];
        targetJenisProgram = targetJenisProgram || mapInfo.jenis;
        if (!targetRkatId && req.body.rkat_id === undefined && mapInfo.rkat_no) {
          const matchedRkat = await tx.rkatPengumpulan.findFirst({
            where: { tahun_anggaran: existing.tahun_anggaran, OR: [{ no: mapInfo.rkat_no }, { id: mapInfo.rkat_no }] }
          });
          if (matchedRkat) targetRkatId = matchedRkat.id;
        }
      } else if (rkat) {
        const foundKode = Object.keys(PROGRAM_KODE_TO_RKAT_MAP).find(
          k => PROGRAM_KODE_TO_RKAT_MAP[k].rkat_no === rkat.no
        );
        if (foundKode) {
          if (!targetKodeProgram) targetKodeProgram = foundKode;
          targetJenisProgram = targetJenisProgram || PROGRAM_KODE_TO_RKAT_MAP[foundKode].jenis;
        } else {
          targetJenisProgram = targetJenisProgram || rkat.nama_program;
        }
      }

      const finalUpzId = req.body.upz_id !== undefined ? (req.body.upz_id || null) : existing.upz_id;
      const finalSimbaNo = no_transaksi_simba !== undefined ? (no_transaksi_simba ? String(no_transaksi_simba).trim() : null) : existing.no_transaksi_simba;
      const finalStatusSimba = (finalSimbaNo && finalSimbaNo.length > 0) ? 'SYNCED' : existing.status_simba;

      // 5. Update PenerimaanZis record
      const updatedPenerimaan = await tx.penerimaanZis.update({
        where: { id },
        data: {
          muzakki_id,
          upz_id: finalUpzId,
          rkat_id: targetRkatId,
          coa_code: creditCoaCode,
          kode_program: targetKodeProgram || existing.kode_program,
          jenis_program: targetJenisProgram || existing.jenis_program,
          bank_account_id,
          nominal: new Prisma.Decimal(tNominal),
          metode_pembayaran: finalUpdateMetode,
          no_transaksi_simba: finalSimbaNo,
          status_simba: finalStatusSimba,
          tanggal_pembayaran: tanggal_pembayaran ? new Date(tanggal_pembayaran) : existing.tanggal_pembayaran,
          keterangan: formattedKeterangan
        },
        include: {
          muzakki: true,
          rkat: true,
          upz: true,
          bankAccount: true
        }
      });

      return updatedPenerimaan;
    });

    res.status(200).json({ status: 'success', data: updated });
  } catch (error: any) {
    console.error(error);
    res.status(500).json({ error: error.message || String(error) });
  }
};

export const deletePenerimaanZis = async (req: Request, res: Response) => {
  try {
    const id = String(req.params.id);

    const existing = await prisma.penerimaanZis.findUnique({
      where: { id }
    });

    if (!existing) {
      res.status(404).json({ error: 'Data penerimaan tidak ditemukan' });
      return;
    }

    let linkedNrm: string | null = null;
    if (existing.transaksi_id) {
      const realisasiRec = await prisma.realisasi.findUnique({
        where: { transaksi_id: existing.transaksi_id },
        select: { nrm: true }
      });
      linkedNrm = realisasiRec?.nrm || null;
    }

    await prisma.$transaction(async (tx) => {
      // 1. Decrement BankAccount balance if bank_account_id is present
      if (existing.bank_account_id && existing.nominal && existing.status_simba !== 'FAILED') {
        await tx.bankAccount.update({
          where: { account_id: existing.bank_account_id },
          data: {
            saldo: { decrement: existing.nominal }
          }
        });
      }

      // 2. Delete PenerimaanZis record
      await tx.penerimaanZis.delete({
        where: { id }
      });

      // 3. Delete Realisasi record (cascades journal entries)
      if (existing.transaksi_id) {
        await tx.realisasi.delete({
          where: { transaksi_id: existing.transaksi_id }
        });
      }
    });

    // 4. If transaction was linked to a transit mutation (nrm), update mutations.json state
    if (linkedNrm) {
      try {
        const fs = require('fs');
        const path = require('path');
        const jsonPath = path.join(__dirname, '../data/mutations.json');
        if (fs.existsSync(jsonPath)) {
          const muts = JSON.parse(fs.readFileSync(jsonPath, 'utf-8') || '[]');
          
          // Scan DB for any remaining receipts linked to this mutation ID
          const remainingRealisasi = await prisma.realisasi.findMany({
            where: { nrm: linkedNrm },
            select: { transaksi_id: true }
          });
          const remainingTxIds = remainingRealisasi.map(r => r.transaksi_id);

          const remainingReceipts = remainingTxIds.length > 0
            ? await prisma.penerimaanZis.aggregate({
                where: {
                  transaksi_id: { in: remainingTxIds },
                  status_simba: { not: 'FAILED' }
                },
                _sum: { nominal: true }
              })
            : { _sum: { nominal: null } };

          const remainingAllocated = Number(remainingReceipts._sum?.nominal || 0);

          let updated = false;
          const newMuts = muts.map((m: any) => {
            if (m.id === linkedNrm) {
              updated = true;
              const sisa = Math.max(0, Number(m.nominal || 0) - remainingAllocated);
              return {
                ...m,
                allocatedNominal: remainingAllocated,
                status: remainingAllocated <= 0.01 ? 'PENDING' : (sisa <= 0.01 ? 'RECONCILED' : 'PARTIAL')
              };
            }
            return m;
          });

          if (updated) {
            fs.writeFileSync(jsonPath, JSON.stringify(newMuts, null, 2), 'utf-8');
          }
        }
      } catch (mErr) {
        console.error('Error updating mutations.json on deletePenerimaanZis:', mErr);
      }
    }

    res.status(200).json({ status: 'success', message: 'Penerimaan ZIS berhasil dihapus' });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: String(error) });
  }
};

export const PROGRAM_KODE_TO_RKAT_MAP: Record<string, { rkat_no: string | null; jenis: string; isUpz: boolean }> = {
  '101.1': { rkat_no: '2', jenis: 'Zakat Maal Perorangan', isUpz: false },
  '101.2': { rkat_no: '5', jenis: 'Penerimaan Zakat Fitrah Perorangan', isUpz: false },
  '101.3': { rkat_no: '16', jenis: 'CSR/PKBL', isUpz: false },
  '101.4': { rkat_no: '14', jenis: 'Qurban', isUpz: false },
  '101.5': { rkat_no: '15', jenis: 'Fidyah Perorangan', isUpz: false },
  '101.8': { rkat_no: '7', jenis: 'Penerimaan Infak/Sedekah Tidak Terikat', isUpz: false },
  '101.9': { rkat_no: '10', jenis: 'Penerimaan Infak Sedekah Terikat Kas', isUpz: false },
  '101.10': { rkat_no: '11', jenis: 'Penerimaan Infak Sedekah Terikat Natura', isUpz: false },
  '101.11': { rkat_no: '13', jenis: 'Infak/Sedekah Terikat Operasional Amil', isUpz: false },
  '101.12': { rkat_no: '17', jenis: 'Infak dan Sedekah Terikat DSK Lainnya', isUpz: false },
  '101.13': { rkat_no: '1', jenis: 'Zakat Maal Entitas', isUpz: false },
  '101.14': { rkat_no: null, jenis: 'Belum Diketahui', isUpz: false },

  '102.1': { rkat_no: '3', jenis: 'Zakat Maal UPZ Kota (UPZ Pengumpulan)', isUpz: true },
  '102.2': { rkat_no: '3', jenis: 'Zakat Maal UPZ Kecamatan (UPZ Pengumpulan)', isUpz: true },
  '102.3': { rkat_no: '4', jenis: 'Zakat Maal UPZ Penyaluran', isUpz: true },
  '102.4': { rkat_no: '5', jenis: 'Penerimaan Zakat Fitrah via UPZ', isUpz: true },
  '102.5': { rkat_no: '8', jenis: 'Penerimaan Infak/Sedekah Tidak Terikat via UPZ Kota (UPZ Pengumpulan)', isUpz: true },
  '102.6': { rkat_no: '8', jenis: 'Penerimaan Infak/Sedekah Tidak Terikat via UPZ Kecamatan (UPZ Pengumpulan)', isUpz: true },
  '102.7': { rkat_no: '8', jenis: 'Penerimaan Infak/Sedekah Tidak Terikat via UPZ Pengumpulan', isUpz: true },
  '102.7.1': { rkat_no: '9', jenis: 'Penerimaan Infak/Sedekah Tidak Terikat via UPZ Penyaluran', isUpz: true },
  '102.8': { rkat_no: '14', jenis: 'Qurban Via UPZ', isUpz: true },
  '102.9': { rkat_no: '15', jenis: 'Fidyah Via UPZ', isUpz: true },
  '102.10': { rkat_no: '17', jenis: 'DSKL Lainnya Via UPZ', isUpz: true },
  '102.11': { rkat_no: '3', jenis: 'Zakat Maal UPZ Pengumpulan', isUpz: true }
};

export const getRekapitulasiBulananZis = async (req: Request, res: Response) => {
  try {
    const fiscalYear = getFiscalYear(req);
    const month = req.query.month ? Number(req.query.month) : (req.query.bulan ? Number(req.query.bulan) : new Date().getMonth() + 1);
    const year = req.query.year ? Number(req.query.year) : (req.query.tahun ? Number(req.query.tahun) : fiscalYear);

    const startDate = new Date(year, month - 1, 1, 0, 0, 0);
    const endDate = new Date(year, month, 0, 23, 59, 59);

    const list = await prisma.penerimaanZis.findMany({
      where: {
        tahun_anggaran: fiscalYear,
        tanggal_pembayaran: {
          gte: startDate,
          lte: endDate
        },
        status_simba: { not: 'FAILED' }
      },
      include: {
        upz: true,
        rkat: true
      } as any
    });

    const allUpzs = await prisma.upz.findMany({
      orderBy: { nama_upz: 'asc' }
    });

    const categories: Record<string, any[]> = {
      'UNIT PENGUMPUL ZAKAT SETDA': [],
      'UNIT PENGUMPUL ZAKAT BADAN': [],
      'UNIT PENGUMPUL ZAKAT DINAS': [],
      'UNIT PENGUMPUL ZAKAT BUMD': [],
      'UNIT PENGUMPUL ZAKAT INSTANSI VERTIKAL': [],
      'UNIT PENGUMPUL ZAKAT KECAMATAN': [],
      'UNIT PENGUMPUL ZAKAT SEKOLAH / MADRASAH': [],
      'UNIT PENGUMPUL ZAKAT (PENGUMPULAN)': []
    };

    const upzTotalsMap = new Map<string, { zakat: number; infak: number }>();

    // Track non-UPZ / general ZIS items
    const umumTotals = {
      individu: { zakat: 0, infak: 0 },
      infakTerikatKas: { zakat: 0, infak: 0 },
      infakTerikatNatura: { zakat: 0, infak: 0 },
      zakatFitrah: { zakat: 0, infak: 0 },
      fidyah: { zakat: 0, infak: 0 },
      kurban: { zakat: 0, infak: 0 },
      infakOpAmil: { zakat: 0, infak: 0 },
      hibahCsr: { zakat: 0, infak: 0 }
    };

    list.forEach((tx: any) => {
      // Check if attached UPZ is Off-Balance
      let isOffBalance = false;
      if (tx.upz?.metadata) {
        const meta = typeof tx.upz.metadata === 'string' ? JSON.parse(tx.upz.metadata) : tx.upz.metadata;
        if (meta && meta.type === 'Off-Balance') {
          isOffBalance = true;
        }
      }
      if (isOffBalance) return; // Skip Off-Balance transactions from Laporan Bulanan Rekap ZIS

      const nom = Number(tx.nominal || 0);
      const kp = String(tx.kode_program || '');
      const programName = String(tx.jenis_program || tx.rkat?.nama_program || '').toLowerCase();
      const isZakat = kp.startsWith('101.1') || kp.startsWith('101.2') || kp.startsWith('101.13') ||
        kp.startsWith('102.1') || kp.startsWith('102.2') || kp.startsWith('102.3') ||
        kp.startsWith('102.4') || kp.startsWith('102.11') ||
        programName.includes('zakat');

      const upzIdKey = tx.upz_id ? String(tx.upz_id).toLowerCase().trim() : null;
      const upzNameKey = tx.upz?.nama_upz ? String(tx.upz.nama_upz).toLowerCase().trim() : (tx.muzakki?.upz ? String(tx.muzakki.upz).toLowerCase().trim() : null);

      if (upzIdKey || upzNameKey) {
        // UPZ transaction
        const primaryKey = upzIdKey || upzNameKey!;
        if (!upzTotalsMap.has(primaryKey)) {
          upzTotalsMap.set(primaryKey, { zakat: 0, infak: 0 });
        }
        const item = upzTotalsMap.get(primaryKey)!;
        if (isZakat) {
          item.zakat += nom;
        } else {
          item.infak += nom;
        }

        if (upzNameKey && upzNameKey !== primaryKey) {
          upzTotalsMap.set(upzNameKey, item);
        }
      } else {
        // General ZIS (Umum)
        if (kp === '101.9') {
          umumTotals.infakTerikatKas.infak += nom;
        } else if (kp === '101.10') {
          umumTotals.infakTerikatNatura.infak += nom;
        } else if (kp === '101.2') {
          if (isZakat) umumTotals.zakatFitrah.zakat += nom;
          else umumTotals.zakatFitrah.infak += nom;
        } else if (kp === '101.5') {
          umumTotals.fidyah.infak += nom;
        } else if (kp === '101.4') {
          umumTotals.kurban.infak += nom;
        } else if (kp === '101.11') {
          umumTotals.infakOpAmil.infak += nom;
        } else if (kp === '101.3') {
          umumTotals.hibahCsr.infak += nom;
        } else {
          // ZIS Individu / Masyarakat
          if (isZakat) umumTotals.individu.zakat += nom;
          else umumTotals.individu.infak += nom;
        }
      }
    });

    // Populate all On-Balance UPZs into their respective categories
    allUpzs.forEach((u: any) => {
      const meta = typeof u.metadata === 'string' ? JSON.parse(u.metadata || '{}') : (u.metadata || {});
      const upzType = meta.type || 'On-Balance';
      if (upzType === 'Off-Balance') {
        return; // Exclude Off-Balance UPZ from Laporan Bulanan Rekap ZIS
      }

      let catName = 'UNIT PENGUMPUL ZAKAT (PENGUMPULAN)';
      const nama = u.nama_upz.toUpperCase();

      if (nama.includes('BAGIAN') || nama.includes('SETDA') || nama.includes('SEKRETARIAT DPRD')) {
        catName = 'UNIT PENGUMPUL ZAKAT SETDA';
      } else if (nama.includes('BADAN') || nama.includes('BAPPEDA') || nama.includes('INSPEKTORAT') || nama.includes('SATPOL') || nama.includes('BPBD')) {
        catName = 'UNIT PENGUMPUL ZAKAT BADAN';
      } else if (nama.includes('DINAS') || nama.includes('DISPENDUK') || nama.includes('DISCOM') || nama.includes('PUSKESMAS')) {
        catName = 'UNIT PENGUMPUL ZAKAT DINAS';
      } else if (nama.includes('PDAM') || nama.includes('BPR') || nama.includes('PERUSDA') || nama.includes('BUMD')) {
        catName = 'UNIT PENGUMPUL ZAKAT BUMD';
      } else if (nama.includes('KEMENTERIAN') || nama.includes('KEMENAG') || nama.includes('BPS') || nama.includes('VERTIKAL')) {
        catName = 'UNIT PENGUMPUL ZAKAT INSTANSI VERTIKAL';
      } else if (nama.includes('KECAMATAN')) {
        catName = 'UNIT PENGUMPUL ZAKAT KECAMATAN';
      } else if (nama.includes('SD ') || nama.includes('SDN') || nama.includes('SMP') || nama.includes('SMA') || nama.includes('MI ') || nama.includes('MTS') || nama.includes('MAN ') || nama.includes('SEKOLAH')) {
        catName = 'UNIT PENGUMPUL ZAKAT SEKOLAH / MADRASAH';
      }

      const totals = upzTotalsMap.get(String(u.id).toLowerCase().trim()) || upzTotalsMap.get(String(u.nama_upz).toLowerCase().trim()) || { zakat: 0, infak: 0 };

      if (!categories[catName]) categories[catName] = [];
      categories[catName].push({
        id: u.id,
        nama_upz: u.nama_upz,
        zakat: totals.zakat,
        infak: totals.infak,
        total: totals.zakat + totals.infak
      });
    });

    const umumItems = [
      { id: 'u1', nama_upz: 'ZIS Individu (Masyarakat)', zakat: umumTotals.individu.zakat, infak: umumTotals.individu.infak, total: umumTotals.individu.zakat + umumTotals.individu.infak },
      { id: 'u2', nama_upz: 'Infak/Sedekah Terikat (Kas)', zakat: umumTotals.infakTerikatKas.zakat, infak: umumTotals.infakTerikatKas.infak, total: umumTotals.infakTerikatKas.zakat + umumTotals.infakTerikatKas.infak },
      { id: 'u3', nama_upz: 'Infak/Sedekah Terikat (Natura)', zakat: umumTotals.infakTerikatNatura.zakat, infak: umumTotals.infakTerikatNatura.infak, total: umumTotals.infakTerikatNatura.zakat + umumTotals.infakTerikatNatura.infak },
      { id: 'u4', nama_upz: 'Zakat Fitrah', zakat: umumTotals.zakatFitrah.zakat, infak: umumTotals.zakatFitrah.infak, total: umumTotals.zakatFitrah.zakat + umumTotals.zakatFitrah.infak },
      { id: 'u5', nama_upz: 'Fidyah', zakat: umumTotals.fidyah.zakat, infak: umumTotals.fidyah.infak, total: umumTotals.fidyah.zakat + umumTotals.fidyah.infak },
      { id: 'u6', nama_upz: 'Kurban', zakat: umumTotals.kurban.zakat, infak: umumTotals.kurban.infak, total: umumTotals.kurban.zakat + umumTotals.kurban.infak },
      { id: 'u7', nama_upz: 'Infak/Sedekah Terikat Operasional Amil', zakat: umumTotals.infakOpAmil.zakat, infak: umumTotals.infakOpAmil.infak, total: umumTotals.infakOpAmil.zakat + umumTotals.infakOpAmil.infak },
      { id: 'u8', nama_upz: 'Hibah Perusahaan/TJSL/CSR', zakat: umumTotals.hibahCsr.zakat, infak: umumTotals.hibahCsr.infak, total: umumTotals.hibahCsr.zakat + umumTotals.hibahCsr.infak }
    ];

    res.status(200).json({
      status: 'success',
      period: { month, year },
      categories,
      umumItems
    });
  } catch (error: any) {
    console.error(error);
    res.status(500).json({ error: error.message || String(error) });
  }
};

export const migratePenerimaanZis = async (req: Request, res: Response) => {
  try {
    const fiscalYear = getFiscalYear(req);
    const { transactions, options } = req.body;

    if (!transactions || !Array.isArray(transactions) || transactions.length === 0) {
      res.status(400).json({ error: 'Array transactions wajib diisi' });
      return;
    }

    const skipJournal = options?.skipJournal !== false;

    let successCount = 0;
    let failedCount = 0;
    const errors: any[] = [];

    let bankAccounts = await prisma.bankAccount.findMany({
      where: { tahun_anggaran: fiscalYear }
    });
    if (!bankAccounts || bankAccounts.length === 0) {
      // Create fallback default BankAccount if table is empty for this fiscalYear
      const defaultBank = await prisma.bankAccount.create({
        data: {
          account_id: fiscalYear === DEFAULT_FISCAL_YEAR ? 'kas_utama' : `kas_utama_${fiscalYear}`,
          nama_akun: 'Kas Utama / Penerimaan ZIS',
          tipe_kas: 'TUNAI',
          kelompok_dana: 'AMIL',
          no_rekening: '0000000000',
          coa_code: '11010101',
          saldo: new Prisma.Decimal(0),
          tahun_anggaran: fiscalYear
        }
      });
      bankAccounts = [defaultBank];
    }

    const muzakkis = await prisma.muzakki.findMany();
    const rkats = await prisma.rkatPengumpulan.findMany({
      where: { tahun_anggaran: fiscalYear }
    });
    const upzs = await prisma.upz.findMany();

    // Cache existing ChartOfAccounts codes to ensure JournalEntry relation never fails
    const existingCoaRecords = await prisma.chartOfAccounts.findMany({ select: { coa_code: true } });
    const coaSet = new Set(existingCoaRecords.map(c => c.coa_code));

    const ensureCoaExists = async (code: string, name: string) => {
      if (!code) return;
      if (!coaSet.has(code)) {
        try {
          await prisma.chartOfAccounts.create({
            data: {
              coa_code: code,
              nama_akun: name || `COA ${code}`,
              klasifikasi: code.startsWith('1') ? 'Aset' : code.startsWith('4') ? 'Penerimaan' : 'Lainnya',
              tipe_dana: 'ZAKAT',
              saldo_awal: new Prisma.Decimal(0)
            }
          });
          coaSet.add(code);
        } catch (e) {
          // Ignore if already created or existing
        }
      }
    };

    const bankAccountMap = new Map<string, string>();
    bankAccounts.forEach(acc => {
      bankAccountMap.set(acc.account_id, acc.account_id);
      bankAccountMap.set(acc.nama_akun.toLowerCase(), acc.account_id);
      if (acc.no_rekening) bankAccountMap.set(acc.no_rekening.trim(), acc.account_id);
    });

    const muzakkiNikMap = new Map<string, string>();
    const muzakkiNamaMap = new Map<string, string>();
    muzakkis.forEach(m => {
      if (m.nik) muzakkiNikMap.set(m.nik.trim(), m.id);
      muzakkiNamaMap.set(m.nama.toLowerCase().trim(), m.id);
    });

    const getVal = (obj: any, keys: string[]) => {
      if (!obj) return null;
      for (const k of Object.keys(obj)) {
        const cleanK = k.trim().toLowerCase();
        for (const targetKey of keys) {
          if (cleanK === targetKey.trim().toLowerCase()) {
            const val = obj[k];
            if (val !== undefined && val !== null && String(val).trim() !== '') {
              return val;
            }
          }
        }
      }
      return null;
    };

    const parseNominalVal = (val: any): number => {
      if (val === null || val === undefined) return 0;
      if (typeof val === 'number') return isNaN(val) ? 0 : val;
      let str = String(val).trim();
      if (!str) return 0;
      
      str = str.replace(/^(Rp|IDR)\.?\s*/i, '').trim();

      if (str.includes(',') && str.includes('.')) {
        if (str.indexOf('.') < str.indexOf(',')) {
          str = str.replace(/\./g, '').replace(',', '.');
        } else {
          str = str.replace(/,/g, '');
        }
      } else if (str.includes('.') && !str.includes(',')) {
        const parts = str.split('.');
        if (parts.length > 2 || (parts.length === 2 && parts[1].length === 3)) {
          str = str.replace(/\./g, '');
        }
      } else if (str.includes(',') && !str.includes('.')) {
        const parts = str.split(',');
        if (parts.length > 2 || (parts.length === 2 && parts[1].length === 3)) {
          str = str.replace(/,/g, '');
        } else if (parts.length === 2 && (parts[1].length === 1 || parts[1].length === 2)) {
          str = str.replace(',', '.');
        }
      }

      str = str.replace(/[^0-9.-]+/g, '');
      const num = parseFloat(str);
      return isNaN(num) ? 0 : num;
    };

    for (let i = 0; i < transactions.length; i++) {
      const txData = transactions[i];
      const rowNum = txData.rowNum || (i + 1);

      try {
        const rawNominalVal = getVal(txData, [
          'Nominal', 'nominal', 'NOMINAL', 'Nominal_Rp', 'Nominal (Rp)', 'Nominal(Rp)',
          'Jumlah', 'Total', 'Jumlah Rp', 'Jumlah (Rp)', 'Jumlah (Rp.)', 'Kredit', 'kredit', 'Debet', 'debet', 'Nilai', 'NILAI'
        ]);
        const nominal = parseNominalVal(rawNominalVal);
        if (nominal <= 0) {
          throw new Error(`Nominal transaksi (${rawNominalVal || 0}) tidak valid / harus lebih besar dari 0`);
        }

        let bankAccountId = txData.bank_account_id;
        const sourceQuery = String(getVal(txData, ['Sumber Dana', 'sumber_dana', 'bank_account_name', 'Bank', 'Rekening', 'Kas & Bank']) || '').toLowerCase().trim();

        if (!bankAccountId && sourceQuery) {
          bankAccountId = bankAccountMap.get(sourceQuery);
          if (!bankAccountId) {
            const matched = bankAccounts.find(acc =>
              acc.nama_akun.toLowerCase().includes(sourceQuery) ||
              sourceQuery.includes(acc.nama_akun.toLowerCase()) ||
              (acc.no_rekening && sourceQuery.includes(acc.no_rekening.toLowerCase()))
            );
            if (matched) bankAccountId = matched.account_id;
          }
        }

        if (!bankAccountId) bankAccountId = bankAccounts[0]?.account_id;
        if (!bankAccountId) throw new Error('Rekening bank/kas tidak ditemukan di database');

        const rawMetodeVal = getVal(txData, ['metode_pembayaran', 'Metode Pembayaran', 'Metode', 'Metode Trx', 'Via', 'Jenis Pembayaran', 'Cara Pembayaran', 'Metode Bayar']);
        let determinedMetodePembayaran = txData.metode_pembayaran;
        if (rawMetodeVal) {
          const strMetode = String(rawMetodeVal).trim().toUpperCase();
          if (strMetode.includes('NON') || strMetode.includes('NON_KAS') || strMetode.includes('NON KAS') || strMetode.includes('NATURA')) {
            determinedMetodePembayaran = 'NON_KAS';
          } else if (strMetode.includes('TUNAI') || strMetode.includes('KAS')) {
            determinedMetodePembayaran = 'TUNAI';
          } else if (strMetode.includes('QRIS')) {
            determinedMetodePembayaran = 'QRIS';
          } else {
            determinedMetodePembayaran = 'TRANSFER';
          }
        }
        
        if (!determinedMetodePembayaran) {
          const targetBankAcc = bankAccounts.find(b => b.account_id === bankAccountId);
          if (targetBankAcc) {
            const isNonKas = targetBankAcc.account_id === 'non_kas' || targetBankAcc.tipe_kas === 'NON_KAS' || targetBankAcc.nama_akun.toLowerCase().includes('non kas') || targetBankAcc.nama_akun.toLowerCase().includes('non-kas');
            const isKas = !isNonKas && (targetBankAcc.tipe_kas === 'TUNAI' || targetBankAcc.tipe_kas === 'KAS' || targetBankAcc.nama_akun.toLowerCase().includes('kas'));
            determinedMetodePembayaran = isNonKas ? 'NON_KAS' : isKas ? 'TUNAI' : 'TRANSFER';
          } else if (sourceQuery.includes('non')) {
            determinedMetodePembayaran = 'NON_KAS';
          } else if (sourceQuery.includes('kas') || sourceQuery.includes('tunai')) {
            determinedMetodePembayaran = 'TUNAI';
          } else {
            determinedMetodePembayaran = 'TRANSFER';
          }
        }

        let muzakkiId = txData.muzakki_id || null;
        const rawMuzakki = getVal(txData, ['Nama Muzakki', 'nama_muzakki', 'Nama', 'Muzakki', 'Penyetor', 'Nama Penyetor', 'Donatur', 'Nama Donatur', 'Nama Munfiq', 'Nama Muzakki/Penyetor']);
        const inputNamaMuzakki = String(rawMuzakki || '').trim();
        const rawNik = getVal(txData, ['nik_muzakki', 'nik', 'NIK']);
        const inputNikMuzakki = String(rawNik || '').trim();
        const rawNpwz = getVal(txData, ['npwz', 'NPWZ', 'no_npwz', 'No NPWZ', 'No Registrasi (NPWZ)']);
        const rawNpwzStr = String(rawNpwz || '').trim();
        const invalidNpwzValues = ['-', '--', '---', 'none', 'null', 'undefined', 'n/a', 'tidak ada', 'tanpa npwz'];
        const inputNpwzMuzakki = (rawNpwzStr && !invalidNpwzValues.includes(rawNpwzStr.toLowerCase())) ? rawNpwzStr : null;

        if (!muzakkiId && inputNikMuzakki) muzakkiId = muzakkiNikMap.get(inputNikMuzakki) || null;
        if (!muzakkiId && inputNamaMuzakki) muzakkiId = muzakkiNamaMap.get(inputNamaMuzakki.toLowerCase()) || null;

        const rowKeterangan = String(getVal(txData, ['Keterangan', 'keterangan', 'Uraian', 'uraian', 'Deskripsi', 'deskripsi', 'Catatan', 'catatan', 'Detail', 'detail', 'Keterangan Transaksi', 'Peruntukan', 'Rincian']) || '').trim();
        if (!muzakkiId && rowKeterangan) {
          const match = rowKeterangan.match(/(?:a\.n|an\.|dari|bapak|ibu)\s+([A-Za-z\s]+)/i);
          if (match && match[1]) {
            const extractedName = match[1].trim().toLowerCase();
            muzakkiId = muzakkiNamaMap.get(extractedName) || null;
          }
        }

        if (!muzakkiId && inputNamaMuzakki && inputNamaMuzakki.length >= 2 && !['-', '--', 'null', 'undefined', 'hamba allah', 'anonim'].includes(inputNamaMuzakki.toLowerCase())) {
          const cleanNik = (inputNikMuzakki && inputNikMuzakki.length >= 5 && !invalidNpwzValues.includes(inputNikMuzakki.toLowerCase())) ? inputNikMuzakki : null;
          try {
            const newMuz = await prisma.muzakki.create({
              data: {
                nama: inputNamaMuzakki,
                nik: cleanNik,
                npwz: inputNpwzMuzakki,
                kategori: 'Perorangan',
                telepon: '-',
                alamat: '-'
              }
            });
            muzakkiId = newMuz.id;
            muzakkiNamaMap.set(inputNamaMuzakki.toLowerCase(), newMuz.id);
          } catch (e) {
            // Unique constraint fallback: lookup existing Muzakki by NIK, NPWZ, or Nama
            const existingMuz = await prisma.muzakki.findFirst({
              where: {
                OR: [
                  ...(cleanNik ? [{ nik: cleanNik }] : []),
                  ...(inputNpwzMuzakki ? [{ npwz: inputNpwzMuzakki }] : []),
                  { nama: inputNamaMuzakki }
                ]
              }
            });
            if (existingMuz) {
              muzakkiId = existingMuz.id;
              muzakkiNamaMap.set(inputNamaMuzakki.toLowerCase(), existingMuz.id);
            }
          }
        }

        let rawKodeProgram = getVal(txData, [
          'Kode Program', 'kode_program', 'Kode_Program', 'Kode', 'Kode Prog',
          'Kode_COA', 'Kode COA', 'COA', 'No_COA', 'No COA', 'Akun COA', 'Kode Akun',
          'COA Penerimaan', 'Kode SIMBA', 'SIMBA Code', 'Rekening COA', 'Akun'
        ]);
        if (typeof rawKodeProgram === 'number') rawKodeProgram = String(rawKodeProgram);
        let kodeProgram = rawKodeProgram ? String(rawKodeProgram).trim() : null;

        let rawJenisProgram = getVal(txData, ['Jenis Program', 'jenis_program', 'Jenis_Program', 'Program', 'Nama Program', 'Kategori ZIS', 'Kategori']);
        let jenisProgram = rawJenisProgram ? String(rawJenisProgram).trim() : null;

        let rawRkatId = txData.rkat_id || getVal(txData, ['rkat_id', 'Kode RKAT', 'Kode_RKAT', 'No RKAT', 'No_RKAT', 'RKAT']);
        let rkatId: string | null = null;
        if (rawRkatId) {
          const strRkat = String(rawRkatId).trim();
          const matchedRkat = rkats.find(r => r.id === strRkat || r.no === strRkat || (r.coa_codes && r.coa_codes.includes(strRkat)));
          if (matchedRkat) rkatId = matchedRkat.id;
        }

        // COA & SIMBA Map Matching
        if (kodeProgram) {
          if (PROGRAM_KODE_TO_RKAT_MAP[kodeProgram]) {
            const mapItem = PROGRAM_KODE_TO_RKAT_MAP[kodeProgram];
            if (!jenisProgram) jenisProgram = mapItem.jenis;
            if (!rkatId && mapItem.rkat_no) {
              const matchedRkat = rkats.find(r => r.no === mapItem.rkat_no || r.id === mapItem.rkat_no);
              if (matchedRkat) rkatId = matchedRkat.id;
            }
          } else {
            // Direct lookup in RkatPengumpulan by coa_codes, no, or nama_program
            const matchedRkat = rkats.find(r => 
              (r.coa_codes && r.coa_codes.includes(kodeProgram!)) ||
              r.no === kodeProgram ||
              (r.nama_program && r.nama_program.toLowerCase().includes(kodeProgram!.toLowerCase()))
            );
            if (matchedRkat) {
              if (!rkatId) rkatId = matchedRkat.id;
              if (!jenisProgram) jenisProgram = matchedRkat.nama_program;
            }
          }
        } else if (rkatId) {
          const matchedRkat = rkats.find(r => r.id === rkatId);
          if (matchedRkat) {
            if (matchedRkat.coa_codes) kodeProgram = matchedRkat.coa_codes;
            if (!jenisProgram) jenisProgram = matchedRkat.nama_program;
          }
        }

        // Mandatory COA Fallback Guarantee (Ensures kode_program is NEVER left null or unmapped)
        if (!kodeProgram) {
          const textToCheck = `${jenisProgram || ''} ${rowKeterangan || ''}`.toLowerCase();
          if (textToCheck.includes('infak') || textToCheck.includes('sedekah')) {
            kodeProgram = '42020101';
            if (!jenisProgram) jenisProgram = 'Infak/Sedekah Tidak Terikat via UPZ Pengumpulan';
          } else if (textToCheck.includes('zakat')) {
            kodeProgram = '41020201';
            if (!jenisProgram) jenisProgram = 'Zakat Maal Perorangan via UPZ Pengumpulan';
          } else {
            kodeProgram = '49000001';
            if (!jenisProgram) jenisProgram = 'Penerimaan ZIS Belum Teridentifikasi (Transit)';
          }
        }

        // Re-verify rkatId link with the mandatory COA
        if (!rkatId && kodeProgram) {
          const matchedRkat = rkats.find(r => r.coa_codes && r.coa_codes.includes(kodeProgram!));
          if (matchedRkat) rkatId = matchedRkat.id;
        }

        let upzId = txData.upz_id || null;
        const rawUpz = getVal(txData, ['Nama UPZ', 'nama_upz', 'upz_nama', 'UPZ', 'Nama OPD / UPZ', 'OPD']);
        const upzQuery = String(rawUpz || '').toLowerCase().trim();
        const invalidUpzValues = ['-', '--', '---', 'none', 'null', 'undefined', 'n/a', 'tidak ada', 'tanpa upz', 'umum'];

        if (!upzId && upzQuery && !invalidUpzValues.includes(upzQuery) && upzQuery.length >= 3) {
          const cleanQuery = upzQuery.replace(/upz/gi, '').trim();
          if (cleanQuery.length >= 3) {
            const matchedUpz = upzs.find(u => {
              const cleanDb = u.nama_upz.toLowerCase().replace(/upz/gi, '').trim();
              return cleanDb === cleanQuery || (cleanDb.length >= 4 && cleanDb.includes(cleanQuery)) || (cleanQuery.length >= 4 && cleanQuery.includes(cleanDb));
            });
            if (matchedUpz) upzId = matchedUpz.id;
          }
        }

        const simbaNo = String(getVal(txData, ['no_transaksi_simba', 'No Transaksi', 'no_transaksi', 'No. Transaksi', 'No Transaksi SIMBA']) || '').trim() || null;
        let kuitansiNo = String(getVal(txData, ['no_kuitansi', 'No Transaksi', 'no_transaksi', 'No Kuitansi', 'Kuitansi']) || '').trim() || null;
        if (!kuitansiNo) {
          kuitansiNo = simbaNo || `PZ-HIST-${Date.now()}-${i + 1}-${Math.floor(Math.random() * 10000)}`;
        }

        const existingKuitansi = await prisma.penerimaanZis.findUnique({
          where: { no_kuitansi_tahun_anggaran: { no_kuitansi: kuitansiNo, tahun_anggaran: fiscalYear } }
        });
        if (existingKuitansi) {
          kuitansiNo = `${kuitansiNo}-DUP-${i + 1}-${Math.floor(Math.random() * 1000)}`;
        }

        const statusSimba = (simbaNo && simbaNo.length > 0) ? 'SYNCED' : (txData.status_simba || 'PENDING');

        let tanggalTrx = new Date();
        const rawDateVal = getVal(txData, ['Tanggal Trx', 'tanggal_pembayaran', 'tanggal_trx', 'Tanggal', 'Tgl']);
        if (rawDateVal !== null && rawDateVal !== undefined && rawDateVal !== '') {
          if (typeof rawDateVal === 'number') {
            tanggalTrx = new Date(Math.round((rawDateVal - 25569) * 86400 * 1000));
          } else {
            const rawDateStr = String(rawDateVal).trim();
            const dmYMatch = rawDateStr.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
            const yMdMatch = rawDateStr.match(/^(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})$/);
            if (dmYMatch) {
              const d = dmYMatch[1].padStart(2, '0');
              const m = dmYMatch[2].padStart(2, '0');
              const y = dmYMatch[3];
              tanggalTrx = new Date(`${y}-${m}-${d}T00:00:00.000Z`);
            } else if (yMdMatch) {
              const y = yMdMatch[1];
              const m = yMdMatch[2].padStart(2, '0');
              const d = yMdMatch[3].padStart(2, '0');
              tanggalTrx = new Date(`${y}-${m}-${d}T00:00:00.000Z`);
            } else {
              tanggalTrx = new Date(rawDateStr);
            }
          }
        }
        if (isNaN(tanggalTrx.getTime())) {
          tanggalTrx = new Date();
        }

        const bankAcc = bankAccounts.find(b => b.account_id === bankAccountId);
        const debitCoa = bankAcc?.coa_code || '11010101';
        const foundRkat = rkatId ? rkats.find(r => r.id === rkatId) : null;
        const creditCoa = txData.coa_code || (foundRkat?.coa_codes ? foundRkat.coa_codes.split(',')[0].trim() : (kodeProgram || (jenisProgram?.toLowerCase().includes('infak') ? '42010101' : '41010101')));

        // Ensure both COA codes exist in ChartOfAccounts before creating JournalEntries
        await ensureCoaExists(debitCoa, bankAcc?.nama_akun || 'Kas / Rekening Bank');
        await ensureCoaExists(creditCoa, jenisProgram || 'Penerimaan ZIS');

        await prisma.$transaction(async (tx) => {
          const createdRecord = await tx.penerimaanZis.create({
            data: {
              no_kuitansi: kuitansiNo,
              no_transaksi_simba: simbaNo,
              status_simba: statusSimba,
              muzakki_id: muzakkiId,
              upz_id: upzId,
              rkat_id: rkatId,
              coa_code: creditCoa,
              kode_program: kodeProgram,
              jenis_program: jenisProgram,
              bank_account_id: bankAccountId,
              nominal: new Prisma.Decimal(nominal),
              metode_pembayaran: determinedMetodePembayaran,
              tanggal_pembayaran: tanggalTrx,
              keterangan: rowKeterangan || txData.keterangan || 'Migrasi Historis Pengumpulan ZIS',
              tahun_anggaran: fiscalYear
            } as any
          });

          if (!skipJournal) {
            await tx.bankAccount.update({
              where: { account_id: bankAccountId },
              data: { saldo: { increment: new Prisma.Decimal(nominal) } }
            });

            const realisasi = await tx.realisasi.create({
              data: {
                rkat_id: rkatId || null,
                tanggal: tanggalTrx,
                keterangan: txData.keterangan || 'Penerimaan ZIS',
                tahun_anggaran: fiscalYear
              }
            });

            await tx.penerimaanZis.update({
              where: { id: createdRecord.id },
              data: { transaksi_id: realisasi.transaksi_id }
            });

            await tx.journalEntry.createMany({
              data: [
                {
                  transaksi_id: realisasi.transaksi_id,
                  coa_code: debitCoa,
                  debit: new Prisma.Decimal(nominal),
                  kredit: new Prisma.Decimal(0),
                  account_id: bankAccountId
                },
                {
                  transaksi_id: realisasi.transaksi_id,
                  coa_code: creditCoa,
                  debit: new Prisma.Decimal(0),
                  kredit: new Prisma.Decimal(nominal),
                  account_id: null
                }
              ]
            });
          }
        });

        successCount++;
      } catch (err: any) {
        console.error(`[MIGRATE ERROR] Baris ${rowNum}:`, err.message || err);
        failedCount++;
        errors.push({
          rowNum,
          keterangan: txData.keterangan || 'N/A',
          error: err.message || String(err)
        });
      }
    }

    res.status(200).json({
      status: 'success',
      totalCount: transactions.length,
      successCount,
      failedCount,
      errors,
      summary: {
        total: transactions.length,
        success: successCount,
        failed: failedCount,
        errors
      }
    });
  } catch (error: any) {
    console.error('Migrate Penerimaan ZIS Error:', error);
    res.status(500).json({ error: error.message || 'Gagal memproses migrasi data Penerimaan ZIS' });
  }
};

export const getZisSummaryForUpz = async (req: Request, res: Response) => {
  try {
    const fiscalYear = getFiscalYear(req);
    const list = await prisma.penerimaanZis.findMany({
      where: {
        tahun_anggaran: fiscalYear,
        status_simba: { not: 'FAILED' }
      },
      select: {
        id: true,
        upz_id: true,
        nominal: true,
        no_kuitansi: true,
        status_simba: true,
        keterangan: true,
        tanggal_pembayaran: true,
        upz: { select: { id: true, nama_upz: true } },
        muzakki: { select: { upz: true } }
      }
    });

    res.status(200).json({ status: 'success', data: list });
  } catch (error) {
    console.error('Error fetching ZIS summary for UPZ:', error);
    res.status(500).json({ status: 'error', error: String(error) });
  }
};
