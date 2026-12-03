import React, { useState, useRef } from 'react';
import { 
  ChevronRight, 
  Search, 
  Plus, 
  Eye, 
  Edit2, 
  ChevronLeft, 
  ChevronRight as ChevronRightIcon,
  FileText,
  Newspaper,
  Clock,
  Calendar,
  X,
  History,
  AlertCircle,
  FileCheck,
  ClipboardList,
  Link,
  Upload,
  Trash2,
  ExternalLink,
  FileSearch,
  Monitor,
  Download,
  FileSpreadsheet,
  Printer,
  Hash
} from 'lucide-react';
import * as XLSX from 'xlsx';
import { motion, AnimatePresence } from 'motion/react';
import axios from 'axios';
import { cn } from '../lib/utils';
import { LOGO_BAZNAS_BASE64 } from '../utils/logoBase64';
import { formatTanggalIndo } from '../utils/dateUtils';

export interface Surat {
  id: string;
  agendaNo: number;
  tanggalMasuk: string;
  namaInstansi?: string;
  pimpinanOrganisasi?: string;
  alamat?: string;
  kelurahan?: string;
  kecamatan?: string;
  keperluan: string;
  noTelpon?: string;
  no_telpon?: string;
  jamPengajuan?: string;
  yangMengajukan?: string;
  yang_mengajukan?: string;
  arsip?: string;
  status: 'Registrasi' | 'Scan Surat' | 'Review Kabag Admin' | 'Review Kepala Pelaksana' | 'Review Pimpinan' | 'Penugasan Kepala Pelaksana' | 'Selesai' | 'Arsip' | 'Ditolak';
  tahunAnggaran?: number;
  processedYear?: number | null;
  fileGdriveId?: string;
  fileGdriveLink?: string;
  file_gdrive_link?: string;
  linkSuratKeluar?: string;
  link_surat_keluar?: string;
  catatanKepala?: string;
  catatanPimpinan?: string;
  kategori?: string;
  tanggalAcara?: string;
  jamAcara?: string;
  assigned_staff?: string[];
}

function toGDriveEmbedUrl(link: string): string | null {
  if (!link || !link.trim()) return null;
  const fileMatch = link.match(/\/file\/d\/([^/?#]+)/);
  if (fileMatch) return `https://drive.google.com/file/d/${fileMatch[1]}/preview`;
  const openMatch = link.match(/[?&]id=([^&]+)/);
  if (openMatch) return `https://drive.google.com/file/d/${openMatch[1]}/preview`;
  return null;
}

interface InputSuratProps {
  data: Surat[];          // Hanya surat status Registrasi
  allData: Surat[];       // Semua surat
  onUpdate: (data: Surat[]) => void;
}

export default function InputSurat({ data, allData }: InputSuratProps) {
  const [searchTerm, setSearchTerm] = useState('');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isDetailModalOpen, setIsDetailModalOpen] = useState(false);
  const [selectedSurat, setSelectedSurat] = useState<Surat | null>(null);
  
  const [editingSurat, setEditingSurat] = useState<Surat | null>(null);
  const [agendaNoInput, setAgendaNoInput] = useState<string>('');
  const [selectedKategori, setSelectedKategori] = useState<string>('');
  const [isKategoriDropdownOpen, setIsKategoriDropdownOpen] = useState(false);
  const [tanggalAcaraInput, setTanggalAcaraInput] = useState('');
  const [jamAcaraInput, setJamAcaraInput] = useState('');

  const suggestedNextAgenda = React.useMemo(() => {
    const listToCheck = allData && allData.length > 0 ? allData : data;
    if (!listToCheck || listToCheck.length === 0) return 1;
    const sorted = [...listToCheck].sort((a, b) => {
      const dateA = new Date(a.tanggalMasuk).getTime();
      const dateB = new Date(b.tanggalMasuk).getTime();
      if (!isNaN(dateA) && !isNaN(dateB) && dateB !== dateA) return dateB - dateA;
      return Number(b.agendaNo || (b as any).agenda_no || 0) - Number(a.agendaNo || (a as any).agenda_no || 0);
    });
    const firstItem = sorted[0];
    const num = typeof firstItem.agendaNo === 'number' ? firstItem.agendaNo : parseInt(String(firstItem.agendaNo || (firstItem as any).agenda_no || ''), 10);
    return !isNaN(num) && num > 0 ? num + 1 : 1;
  }, [data, allData]);

  const duplicateSurat = React.useMemo(() => {
    if (!agendaNoInput || !agendaNoInput.trim()) return null;
    const targetNum = parseInt(agendaNoInput.trim(), 10);
    if (isNaN(targetNum) || targetNum <= 0) return null;
    
    const listToCheck = allData && allData.length > 0 ? allData : data;
    return listToCheck.find(s => {
      if (editingSurat && s.id === editingSurat.id) return false;
      const num = typeof s.agendaNo === 'number' ? s.agendaNo : parseInt(String(s.agendaNo || (s as any).agenda_no || ''), 10);
      return num === targetNum;
    }) || null;
  }, [editingSurat, agendaNoInput, allData, data]);

  const handleOpenAddModal = () => {
    setEditingSurat(null);
    setAgendaNoInput(String(suggestedNextAgenda));
    setSelectedKategori('');
    setTanggalAcaraInput('');
    setJamAcaraInput('');
    setIsModalOpen(true);
  };

  // Scan modal state
  const [isScanModalOpen, setIsScanModalOpen] = useState(false);
  const [scanTarget, setScanTarget] = useState<Surat | null>(null);
  const [scanTabMode, setScanTabMode] = useState<'file' | 'link'>('file');
  const [scanLinkInput, setScanLinkInput] = useState('');
  const [scanFile, setScanFile] = useState<File | null>(null);
  const [isScanning, setIsScanning] = useState(false);
  const [isFabOpen, setIsFabOpen] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  
  const [isMigrationModalOpen, setIsMigrationModalOpen] = useState(false);
  const [loading, setLoading] = useState(false);

  const downloadSuratTemplate = () => {
    const ws = XLSX.utils.json_to_sheet([
      {
        no_agenda: 101,
        tanggal_masuk: '2026-01-15',
        jam_pengajuan: '09:00',
        nama_instansi: 'Masjid Agung',
        pimpinan_organisasi: 'H. Ahmad',
        alamat: 'Jl. Gajah Mada No. 10',
        kelurahan: 'Kembangsari',
        kecamatan: 'Semarang Tengah',
        keperluan: 'Bantuan Dana Pembangunan',
        no_telpon: '08123456789',
        yang_mengajukan: 'Ahmad Fauzi',
        arsip: 'Box A-1',
        kategori: 'Permohonan',
        status: 'Selesai',
        catatan_kepala: 'Disetujui untuk survei lokasi.',
        catatan_pimpinan: 'Bantu Rp 5.000.000,-',
        tanggal_acara: '',
        jam_acara: '',
        link_scan: 'https://drive.google.com/file/d/example_link'
      }
    ]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Template_Surat");
    XLSX.writeFile(wb, "Template_Migrasi_Surat_Masuk.xlsx");
  };

  const handleSuratFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setLoading(true);
    const reader = new FileReader();
    reader.onload = async (evt) => {
      try {
        const bstr = evt.target?.result;
        const wb = XLSX.read(bstr, { type: 'binary', cellDates: true });
        const wsname = wb.SheetNames[0];
        const ws = wb.Sheets[wsname];
        const data = XLSX.utils.sheet_to_json(ws);
        
        let successCount = 0;
        let failCount = 0;

        for (const row of data as any[]) {
          if (!row.tanggal_masuk || !row.keperluan) continue;

          let rawTanggalMasuk = row.tanggal_masuk;
          if (rawTanggalMasuk instanceof Date) {
            rawTanggalMasuk = rawTanggalMasuk.toISOString().split('T')[0];
          } else {
            rawTanggalMasuk = String(rawTanggalMasuk).trim();
          }

          let rawTanggalAcara = row.tanggal_acara || null;
          if (rawTanggalAcara instanceof Date) {
            rawTanggalAcara = rawTanggalAcara.toISOString().split('T')[0];
          } else if (rawTanggalAcara) {
            rawTanggalAcara = String(rawTanggalAcara).trim();
          }

          const gdriveLink = row.link_scan ? String(row.link_scan).trim() : (row.file_gdrive_link ? String(row.file_gdrive_link).trim() : null);
          const agendaNo = row.no_agenda ? Number(row.no_agenda) : undefined;
          try {
            await axios.post('/api/surats', {
              agenda_no: agendaNo,
              tanggal_masuk: rawTanggalMasuk,
              jam_pengajuan: row.jam_pengajuan ? String(row.jam_pengajuan).trim() : null,
              nama_instansi: row.nama_instansi ? String(row.nama_instansi).trim() : null,
              pimpinan_organisasi: row.pimpinan_organisasi ? String(row.pimpinan_organisasi).trim() : null,
              keperluan: String(row.keperluan).trim(),
              alamat: row.alamat ? String(row.alamat).trim() : null,
              kelurahan: row.kelurahan ? String(row.kelurahan).trim() : null,
              kecamatan: row.kecamatan ? String(row.kecamatan).trim() : null,
              no_telpon: row.no_telpon ? String(row.no_telpon).trim() : null,
              yang_mengajukan: row.yang_mengajukan ? String(row.yang_mengajukan).trim() : null,
              arsip: row.arsip ? String(row.arsip).trim() : null,
              kategori: row.kategori ? String(row.kategori).trim() : null,
              status: row.status ? String(row.status).trim() : 'Registrasi',
              catatanKepala: row.catatan_kepala ? String(row.catatan_kepala).trim() : null,
              catatanPimpinan: row.catatan_pimpinan ? String(row.catatan_pimpinan).trim() : null,
              tanggal_acara: rawTanggalAcara,
              jam_acara: row.jam_acara ? String(row.jam_acara).trim() : null,
              file_gdrive_link: gdriveLink
            });
            successCount++;
          } catch (err) {
            console.error('Gagal mengimpor surat:', err, row);
            failCount++;
          }
        }
        
        alert(`Berhasil mengimpor ${successCount} data surat. Gagal: ${failCount}`);
        setIsMigrationModalOpen(false);
        window.location.reload();
      } catch (err) {
        alert('Gagal memproses file Excel.');
      } finally {
        setLoading(false);
        e.target.value = '';
      }
    };
    reader.readAsBinaryString(file);
  };

  // Report modal state
  const [isReportModalOpen, setIsReportModalOpen] = useState(false);
  const [selectedDate, setSelectedDate] = useState(new Date().toISOString().split('T')[0]);
  const [reportType, setReportType] = useState<'print' | 'excel'>('print');
  const [startDate, setStartDate] = useState(new Date().toISOString().split('T')[0]);
  const [endDate, setEndDate] = useState(new Date().toISOString().split('T')[0]);
  const [users, setUsers] = useState<any[]>([]);
  const [signatories, setSignatories] = useState({
    kepalaPelaksana: 'H. Muhammad Asyhar, S.Sos.I.',
    kabagAdministrasi: 'H. Moch. Afif, S.H.I.',
    stafAdministrasi: ''
  });

  React.useEffect(() => {
    if (isReportModalOpen) {
      axios.get('/api/users')
        .then(res => {
          setUsers(res.data || []);
        })
        .catch(err => console.error('Error fetching users:', err));
    }
  }, [isReportModalOpen]);

  React.useEffect(() => {
    if (users.length > 0) {
      const kepalaPelaksanaUser = users.find(u => u.role === 'Kepala_Pelaksana');
      const kabagUser = users.find(u => u.role === 'Kabag_Administrasi');
      const stafUser = users.find(u => u.role === 'Staf_Administrasi') || users.find(u => u.role.startsWith('Staf_'));

      setSignatories(prev => ({
        kepalaPelaksana: kepalaPelaksanaUser ? kepalaPelaksanaUser.name : (prev.kepalaPelaksana || 'H. Muhammad Asyhar, S.Sos.I.'),
        kabagAdministrasi: kabagUser ? kabagUser.name : (prev.kabagAdministrasi || 'H. Moch. Afif, S.H.I.'),
        stafAdministrasi: stafUser ? stafUser.name : prev.stafAdministrasi
      }));
    }
  }, [users]);

  const handlePrintReport = () => {
    const filtered = allData.filter(item => item.tanggalMasuk === selectedDate);

    const formatIndonesianDateStr = (dateStr: string) => {
      if (!dateStr) return '';
      const date = new Date(dateStr);
      if (isNaN(date.getTime())) return dateStr;
      const months = [
        'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
        'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'
      ];
      return `${String(date.getDate()).padStart(2, '0')} ${months[date.getMonth()]} ${date.getFullYear()}`;
    };

    const title = `REKAP SURAT MASUK ${formatIndonesianDateStr(selectedDate).toUpperCase()}`;
    const semarangDate = formatIndonesianDateStr(selectedDate);

    const contentHtml = `
      <h2 style="font-size: 18px; text-align: center; font-family: 'Times New Roman', Times, serif; font-weight: bold; margin-bottom: 12px; line-height: 1.3;">
        ${title}
      </h2>
      <table style="width: 100%; border-collapse: collapse; font-family: 'Times New Roman', Times, serif; font-size: 11px; margin-bottom: 12px; page-break-inside: auto;">
        <thead>
          <tr style="background-color: #ffffff; height: 28px;">
            <th style="border: 1px solid #000; padding: 4px 2px; text-align: center; width: 3%;">No</th>
            <th style="border: 1px solid #000; padding: 4px 2px; text-align: center; width: 5%;">No Agenda</th>
            <th style="border: 1px solid #000; padding: 4px 2px; text-align: center; width: 8%;">Tanggal Proposal Masuk</th>
            <th style="border: 1px solid #000; padding: 4px 2px; text-align: center; width: 12%;">Nama Instansi</th>
            <th style="border: 1px solid #000; padding: 4px 2px; text-align: center; width: 10%;">Pimpinan Organisasi</th>
            <th style="border: 1px solid #000; padding: 4px 2px; text-align: center; width: 15%;">Alamat</th>
            <th style="border: 1px solid #000; padding: 4px 2px; text-align: center; width: 8%;">Kelurahan</th>
            <th style="border: 1px solid #000; padding: 4px 2px; text-align: center; width: 8%;">Kecamatan</th>
            <th style="border: 1px solid #000; padding: 4px 2px; text-align: center; width: 15%;">Keperluan</th>
            <th style="border: 1px solid #000; padding: 4px 2px; text-align: center; width: 8%;">No Telpon</th>
            <th style="border: 1px solid #000; padding: 4px 2px; text-align: center; width: 5%;">Jam Pengajuan</th>
            <th style="border: 1px solid #000; padding: 4px 2px; text-align: center; width: 8%;">Yang Mengajukan</th>
            <th style="border: 1px solid #000; padding: 4px 2px; text-align: center; width: 5%;">Keterangan</th>
          </tr>
        </thead>
        <tbody>
          ${filtered.length === 0 ? `
            <tr style="height: 32px;">
              <td colspan="13" style="border: 1px solid #000; padding: 6px; text-align: center; color: #555; height: 32px;">Tidak ada data surat masuk</td>
            </tr>
          ` : filtered.map((item, index) => `
            <tr style="height: 32px;">
              <td style="border: 1px solid #000; padding: 4px 2px; text-align: center;">${index + 1}</td>
              <td style="border: 1px solid #000; padding: 4px 2px; text-align: center;">${item.agendaNo}</td>
              <td style="border: 1px solid #000; padding: 4px 2px; text-align: center;">${formatIndonesianDateStr(item.tanggalMasuk)}</td>
              <td style="border: 1px solid #000; padding: 4px 2px;">${item.namaInstansi || '-'}</td>
              <td style="border: 1px solid #000; padding: 4px 2px;">${item.pimpinanOrganisasi || '-'}</td>
              <td style="border: 1px solid #000; padding: 4px 2px;">${item.alamat || '-'}</td>
              <td style="border: 1px solid #000; padding: 4px 2px;">${item.kelurahan || '-'}</td>
              <td style="border: 1px solid #000; padding: 4px 2px;">${item.kecamatan || '-'}</td>
              <td style="border: 1px solid #000; padding: 4px 2px;">${item.keperluan || '-'}</td>
              <td style="border: 1px solid #000; padding: 4px 2px; text-align: center;">${item.noTelpon || '-'}</td>
              <td style="border: 1px solid #000; padding: 4px 2px; text-align: center;">${item.jamPengajuan || '-'}</td>
              <td style="border: 1px solid #000; padding: 4px 2px; text-align: center;">${item.yangMengajukan || '-'}</td>
              <td style="border: 1px solid #000; padding: 4px 2px; text-align: center;">${item.arsip || '-'}</td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    `;

    const formatSignatureName = (name: string | undefined) => {
      if (!name || !name.trim()) return '................................';
      return name.trim();
    };

    const signatureHtml = `
      <table style="width: 96%; margin-top: 20px; margin-left: 2%; border: none; border-collapse: collapse; font-family: 'Times New Roman', Times, serif; font-size: 14px; page-break-inside: avoid; break-inside: avoid;">
        <tr style="border: none;">
          <td style="border: none; width: 33%; padding-right: 10px;"></td>
          <td style="border: none; width: 33%; padding-right: 10px;"></td>
          <td style="border: none; width: 34%; text-align: left; padding-bottom: 4px;">
            Semarang, ${semarangDate}
          </td>
        </tr>
        <tr style="border: none;">
          <td style="border: none; width: 33%; text-align: left; vertical-align: top; padding-right: 10px;">
            Kepala Pelaksana
          </td>
          <td style="border: none; width: 33%; text-align: left; vertical-align: top; padding-right: 10px;">
            Kepala Bagian<br>
            Administrasi, SDM, dan Umum
          </td>
          <td style="border: none; width: 34%; text-align: left; vertical-align: top;">
            Staff Administrasi, SDM, dan Umum
          </td>
        </tr>
        <tr style="border: none; height: 55px;">
          <td style="border: none;"></td>
          <td style="border: none;"></td>
          <td style="border: none;"></td>
        </tr>
        <tr style="border: none;">
          <td style="border: none; width: 33%; text-align: left; vertical-align: top; padding-right: 10px; line-height: 1.3;">
            <strong>${formatSignatureName(signatories.kepalaPelaksana)}</strong>
          </td>
          <td style="border: none; width: 33%; text-align: left; vertical-align: top; padding-right: 10px; line-height: 1.3;">
            <strong>${formatSignatureName(signatories.kabagAdministrasi)}</strong>
          </td>
          <td style="border: none; width: 34%; text-align: left; vertical-align: top; line-height: 1.3;">
            <strong>${formatSignatureName(signatories.stafAdministrasi)}</strong>
          </td>
        </tr>
      </table>
    `;

    const printWindow = window.open('', '_blank');
    if (!printWindow) {
      alert('Gagal membuka jendela print preview. Pastikan popup tidak diblokir oleh browser.');
      return;
    }

    printWindow.document.write(`
      <html>
        <head>
          <title>${title}</title>
          <style>
            @page {
              size: A4 landscape;
              margin: 10mm 12mm;
            }
            body {
              font-family: 'Times New Roman', Times, serif;
              color: #000;
              margin: 0;
              padding: 0;
            }
            table {
              page-break-inside: auto;
            }
            tr {
              page-break-inside: avoid;
              page-break-after: auto;
            }
            thead {
              display: table-header-group;
            }
            tfoot {
              display: table-footer-group;
            }
          </style>
        </head>
        <body>
          ${contentHtml}
          ${signatureHtml}
          <script>
            window.onload = function() {
              setTimeout(function() {
                window.print();
                window.close();
              }, 500);
            }
          </script>
        </body>
      </html>
    `);
    printWindow.document.close();
  };

  const handleDownloadExcel = () => {
    const filtered = allData.filter(item => {
      if (!item.tanggalMasuk) return false;
      return item.tanggalMasuk >= startDate && item.tanggalMasuk <= endDate;
    });

    const dataToExport = filtered.map((item, index) => ({
      'No': index + 1,
      'No Agenda': item.agendaNo,
      'Tanggal Proposal Masuk': item.tanggalMasuk,
      'Nama Instansi': item.namaInstansi || '-',
      'Pimpinan Organisasi': item.pimpinanOrganisasi || '-',
      'Alamat': item.alamat || '-',
      'Kelurahan': item.kelurahan || '-',
      'Kecamatan': item.kecamatan || '-',
      'Keperluan': item.keperluan || '-',
      'No Telpon': item.noTelpon || '-',
      'Jam Pengajuan': item.jamPengajuan || '-',
      'Yang Mengajukan': item.yangMengajukan || '-',
      'Keterangan': item.arsip || '-'
    }));

    const ws = XLSX.utils.json_to_sheet(dataToExport);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Laporan_Surat");
    XLSX.writeFile(wb, `Laporan_Surat_${startDate}_to_${endDate}.xlsx`);
  };

  const handlePrintDisposisi = (surat: Surat) => {
    const printWindow = window.open('', '_blank');
    if (!printWindow) return;

    const kat = (surat.kategori || '').toLowerCase().trim();
    const perihalText = (surat.keperluan || '').toLowerCase().trim();

    const isUndangan = kat.includes('undangan') || perihalText.includes('undangan');
    const isIzinKerja = kat.includes('izin kerja') || kat.includes('izin tidak masuk') || perihalText.includes('izin kerja') || perihalText.includes('izin tidak masuk');

    let suratDari = '';
    let alamatTampil = '';
    let kelurahanTampil = '';
    let kecamatanTampil = '';

    if (isUndangan) {
      // 1. DISPOSISI SURAT 1 (Format Ringkas - Undangan)
      suratDari = surat.namaInstansi || surat.pimpinanOrganisasi || '-';
      alamatTampil = '';
      kelurahanTampil = '';
      kecamatanTampil = '';
    } else if (isIzinKerja) {
      // 2A. DISPOSISI SURAT 2 (Format Khusus - Izin Kerja)
      // Surat Dari = Nama Pimpinan/Pemohon (e.g. Andini Ari Wardani)
      // Alamat = Nama Instansi/Jabatan/Divisi (e.g. Staff Bagian Keuangan)
      suratDari = surat.pimpinanOrganisasi || surat.namaInstansi || '-';
      alamatTampil = surat.namaInstansi && surat.namaInstansi !== suratDari ? surat.namaInstansi : (surat.alamat || '');
      kelurahanTampil = '';
      kecamatanTampil = '';
    } else {
      // 2B. DISPOSISI SURAT 2 (Format Lengkap - Permohonan, Penelitian, Laporan, dll)
      suratDari = surat.namaInstansi || surat.pimpinanOrganisasi || '-';
      alamatTampil = surat.alamat || '';
      kelurahanTampil = surat.kelurahan || '';
      kecamatanTampil = surat.kecamatan || '';
    }

    printWindow.document.write(`
      <!DOCTYPE html>
      <html lang="id">
      <head>
          <meta charset="UTF-8">
          <meta name="viewport" content="width=device-width, initial-scale=1.0">
          <title>Disposisi Surat - ${surat.agendaNo}</title>
          <style>
              @page {
                  size: A5 landscape;
                  margin: 0.11in 0.4in 0.11in 0.4in;
              }
              
              * {
                  box-sizing: border-box;
              }

              html, body {
                  height: 100%;
                  margin: 0;
                  padding: 0;
                  box-sizing: border-box;
              }

              body {
                  font-family: 'Times New Roman', Times, serif;
                  background-color: #ffffff;
                  color: #000000;
                  display: flex;
                  justify-content: center;
              }

              .container {
                  width: 100%;
                  height: 100%;
                  display: flex;
                  flex-direction: column;
                  justify-content: flex-start;
                  background: white;
                  margin: 0 auto;
                  box-sizing: border-box;
              }

              @media print {
                  @page {
                      size: A5 landscape;
                      margin: 0.11in 0.4in 0.11in 0.4in;
                  }
                  html, body {
                      height: 100% !important;
                      max-height: 100vh !important;
                      margin: 0 !important;
                      padding: 0 !important;
                      overflow: hidden !important;
                  }
                  .container {
                      width: 100% !important;
                      height: auto !important;
                      max-height: 100% !important;
                      box-shadow: none !important;
                      overflow: hidden !important;
                      justify-content: flex-start !important;
                      page-break-after: avoid !important;
                      page-break-before: avoid !important;
                      page-break-inside: avoid !important;
                  }
                  table, tr, td, th, div {
                      page-break-after: avoid !important;
                      page-break-before: avoid !important;
                      page-break-inside: avoid !important;
                  }
              }

              .header {
                  text-align: center;
                  margin-bottom: -10px;
                  flex-shrink: 0;
              }
              
              .logo-img {
                  height: 110px;
                  max-width: 100%;
                  object-fit: contain;
              }

              table {
                  width: 100%;
                  border-collapse: collapse;
                  font-family: 'Times New Roman', Times, serif;
                  color: #000000;
              }

              th, td {
                  border: 2px solid #000000 !important;
                  padding: 5px 8px;
                  font-size: 18px;
                  line-height: 1.3;
                  vertical-align: middle;
                  box-sizing: border-box;
              }

              .label-text {
                  font-weight: bold;
                  font-size: 18px;
              }

              .colon-sep {
                  font-weight: bold;
                  text-align: center;
                  width: 12px;
                  padding-left: 0;
                  padding-right: 0;
                  font-size: 18px;
              }

              .value-text {
                  font-weight: bold;
                  font-size: 18px;
              }

              .surat-dari-cell {
                  padding: 6px 10px;
                  height: 52px;
                  min-height: 52px;
                  vertical-align: middle;
              }

              .no-surat-cell {
                  padding: 4px 10px;
                  height: 32px;
                  min-height: 32px;
                  vertical-align: middle;
              }

              .perihal-cell {
                  padding: 8px 12px;
                  vertical-align: middle;
                  height: 135px;
                  min-height: 135px;
              }

              .perihal-wrapper {
                  display: flex;
                  flex-direction: column;
                  justify-content: space-between;
                  gap: 8px;
                  height: 100%;
                  min-height: 120px;
                  padding: 4px 0;
                  box-sizing: border-box;
              }

              .perihal-header {
                  font-weight: bold;
                  font-size: 18px;
                  line-height: 1.35;
                  word-break: break-word;
                  margin-bottom: auto;
              }

              .perihal-locations {
                  display: flex;
                  justify-content: space-between;
                  align-items: flex-end;
                  font-weight: bold;
                  font-size: 17px;
                  line-height: 1.25;
                  width: 100%;
                  margin-top: auto;
                  padding-top: 6px;
                  gap: 12px;
                  box-sizing: border-box;
              }

              .location-col {
                  box-sizing: border-box;
                  word-break: break-word;
              }

              .location-alamat {
                  flex: 1 1 ${(kelurahanTampil || kecamatanTampil) ? '50%' : '100%'};
                  max-width: ${(kelurahanTampil || kecamatanTampil) ? '52%' : '100%'};
                  text-align: left;
                  white-space: normal;
              }

              .location-kelurahan {
                  flex: 0 0 24%;
                  max-width: 25%;
                  text-align: left;
              }

              .location-kecamatan {
                  flex: 0 0 24%;
                  max-width: 25%;
                  text-align: left;
              }

              .disposisi-table-container {
                  margin-top: 5px;
                  flex-shrink: 0;
              }

              .disposisi-header {
                  text-align: center;
                  font-weight: bold;
                  font-size: 20px;
                  letter-spacing: 0.5px;
                  padding: 4px 0;
                  background-color: #ffffff;
              }

              .disposisi-title {
                  text-align: center;
                  font-weight: bold;
                  font-size: 18px;
                  margin-bottom: 4px;
              }

              .disposisi-box {
                  height: 130px;
                  min-height: 130px;
                  vertical-align: top;
                  padding-top: 6px;
              }
          </style>
      </head>
      <body>

          <div class="container">
              
              <!-- Header Logo -->
              <div class="header">
                  <img class="logo-img" src="${window.location.origin}/LogoBAZNASSMG.png" onerror="this.onerror=null; this.src='${LOGO_BAZNAS_BASE64}';" alt="Logo BAZNAS" />
              </div>

              <!-- Info Surat Table -->
              <table>
                  <tbody>
                      <tr>
                          <td style="width: 18%;" class="label-text surat-dari-cell">Surat dari</td>
                          <td class="colon-sep surat-dari-cell">:</td>
                          <td style="width: 32%;" class="value-text surat-dari-cell">${suratDari}</td>
                          <td style="width: 22%;" class="label-text surat-dari-cell">Diterima tanggal</td>
                          <td class="colon-sep surat-dari-cell">:</td>
                          <td style="width: 23%;" class="value-text surat-dari-cell">${formatTanggalIndo(surat.tanggalMasuk)}</td>
                      </tr>
                      <tr>
                          <td class="label-text no-surat-cell">Nomor Surat</td>
                          <td class="colon-sep no-surat-cell">:</td>
                          <td class="value-text no-surat-cell">${(surat as any).noSurat || ''}</td>
                          <td class="label-text no-surat-cell">No. Agenda</td>
                          <td class="colon-sep no-surat-cell">:</td>
                          <td class="value-text no-surat-cell">${surat.agendaNo || ''}</td>
                      </tr>
                      <tr>
                          <td class="label-text" style="vertical-align: middle;">Perihal</td>
                          <td class="colon-sep" style="vertical-align: middle;">:</td>
                          <td colspan="4" class="perihal-cell">
                              <div class="perihal-wrapper">
                                  <div class="perihal-header">
                                      ${surat.keperluan || ''}
                                  </div>
                                  ${(alamatTampil || kelurahanTampil || kecamatanTampil) ? `
                                  <div class="perihal-locations">
                                      <div class="location-col location-alamat">${(alamatTampil || '').replace(/\r?\n/g, '<br/>')}</div>
                                      ${kelurahanTampil ? `<div class="location-col location-kelurahan">${kelurahanTampil}</div>` : ''}
                                      ${kecamatanTampil ? `<div class="location-col location-kecamatan">${kecamatanTampil}</div>` : ''}
                                  </div>
                                  ` : ''}
                              </div>
                          </td>
                      </tr>
                  </tbody>
              </table>

              <!-- ISI DISPOSISI Table -->
              <div class="disposisi-table-container">
                  <table>
                      <thead>
                          <tr>
                              <th colspan="3" class="disposisi-header">ISI DISPOSISI</th>
                          </tr>
                      </thead>
                      <tbody>
                          <tr>
                              <td style="width: 35%;" class="disposisi-box">
                                  <div class="disposisi-title"><u>Ketua</u></div>
                              </td>
                              <td style="width: 45%;" class="disposisi-box">
                                  <div class="disposisi-title"><u>Kepala Pelaksana</u></div>
                              </td>
                              <td style="width: 20%;" class="disposisi-box">
                                  <div class="disposisi-title"><u>Kabag. Administrasi</u></div>
                              </td>
                          </tr>
                      </tbody>
                  </table>
              </div>

          </div>

          <script>
              function triggerPrint() {
                  window.focus();
                  window.print();
                  setTimeout(function() { window.close(); }, 500);
              }
              window.onload = function() {
                  const img = document.querySelector('.logo-img');
                  if (img && !img.complete) {
                      img.onload = triggerPrint;
                      img.onerror = triggerPrint;
                  } else {
                      triggerPrint();
                  }
              };
          </script>

      </body>
      </html>
    `);
    printWindow.document.close();
  };

  // Sorted: terbaru di atas
  const filteredData = data
    .filter(item => {
      const searchStr = searchTerm.toLowerCase();
      const matchesSearch = item.agendaNo.toString().includes(searchStr) || 
                            (item.namaInstansi && item.namaInstansi.toLowerCase().includes(searchStr)) ||
                            (item.pimpinanOrganisasi && item.pimpinanOrganisasi.toLowerCase().includes(searchStr));
      return matchesSearch;
    })
    .sort((a, b) => {
      const dateA = new Date(a.tanggalMasuk).getTime();
      const dateB = new Date(b.tanggalMasuk).getTime();
      if (dateB !== dateA) return dateB - dateA;
      return Number(b.agendaNo) - Number(a.agendaNo);
    });

  // Stat values
  const now = new Date();
  const suratBulanIni = allData.filter(d => {
    const dt = new Date(d.tanggalMasuk);
    return dt.getMonth() === now.getMonth() && dt.getFullYear() === now.getFullYear();
  }).length;
  const menungguScan = data.length; // data = hanya Registrasi
  const sudahSelesai = allData.filter(d => d.status === 'Selesai' || d.status === 'Review Kabag Admin').length;

  const handleAddData = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const get = (name: string) => String(fd.get(name) ?? '');

    if (duplicateSurat) {
      const confirmSave = window.confirm(
        `⚠️ Peringatan No. Agenda Terduplikasi:\n\nNo. Agenda ${agendaNoInput} saat ini sudah digunakan oleh surat lain atas nama:\n• ${duplicateSurat.namaInstansi || duplicateSurat.pimpinanOrganisasi || duplicateSurat.yangMengajukan || 'Tanpa Nama'} (${duplicateSurat.kategori || 'Surat Masuk'})\n\nApakah Anda yakin ingin TETAP MENYIMPAN nomor agenda ini?`
      );
      if (!confirmSave) return;
    }

    const agendaNoVal = get('agendaNo') || agendaNoInput;

    const payload: Record<string, any> = {
      agenda_no:           parseInt(agendaNoVal, 10),
      tanggal_masuk:       get('tanggalMasuk'),
      jam_pengajuan:       get('jamPengajuan'),
      nama_instansi:       get('namaInstansi') || null,
      pimpinan_organisasi: get('pimpinanOrganisasi') || null,
      keperluan:           get('keperluan'),
      alamat:              get('alamat') || null,
      kelurahan:           get('kelurahan') || null,
      kecamatan:           get('kecamatan') || null,
      no_telpon:           get('noTelpon') || null,
      yang_mengajukan:     get('yangMengajukan') || null,
      arsip:               get('arsip') || null,
      kategori:            get('kategori') || null,
      tanggal_acara:       get('tanggalAcara') || null,
      jam_acara:           get('jamAcara') || null,
      status:              'Registrasi'
    };

    try {
      if (editingSurat) {
        const { status: _, ...updatePayload } = payload;
        await axios.put(`/api/surats/${editingSurat.id}`, updatePayload);
      } else {
        await axios.post('/api/surats', payload);
      }
      window.location.reload();
    } catch (err: any) {
      console.error(err);
      alert(err.response?.data?.error || err.response?.data?.message || 'Gagal menyimpan ke database');
    }
  };

  const handleEditClick = (surat: Surat) => {
    setEditingSurat(surat);
    setAgendaNoInput(String(surat.agendaNo || (surat as any).agenda_no || ''));
    setSelectedKategori(surat.kategori || '');
    setTanggalAcaraInput(surat.tanggalAcara ? surat.tanggalAcara.split('T')[0] : '');
    setJamAcaraInput(surat.jamAcara || '');
    setIsModalOpen(true);
  };

  const handleDetailClick = (surat: Surat) => {
    setSelectedSurat(surat);
    setIsDetailModalOpen(true);
  };

  const handleOpenScanModal = (surat: Surat) => {
    setScanTarget(surat);
    setScanTabMode('file');
    setScanLinkInput('');
    setScanFile(null);
    setIsScanModalOpen(true);
  };

  const handleScanSubmit = async () => {
    if (!scanTarget) return;
    setIsScanning(true);
    try {
      const formData = new FormData();
      if (scanTabMode === 'file' && scanFile) {
        if (scanFile.size > 10 * 1024 * 1024) {
          alert('Ukuran file melebihi batas 10MB. Harap kompres atau pilih file yang lebih kecil.');
          setIsScanning(false);
          return;
        }
        formData.append('file', scanFile);
      } else if (scanTabMode === 'link' && scanLinkInput.trim()) {
        formData.append('gdrive_link', scanLinkInput.trim());
      } else {
        alert(scanTabMode === 'file' ? 'Pilih file terlebih dahulu.' : 'Masukkan link Google Drive.');
        setIsScanning(false);
        return;
      }
      await axios.post(`/api/surats/${scanTarget.id}/scan`, formData, {
        headers: { 'Content-Type': 'multipart/form-data' }
      });
      setIsScanModalOpen(false);
      window.location.reload();
    } catch (err: any) {
      alert(err.response?.data?.error || 'Gagal menyimpan scan surat.');
    } finally {
      setIsScanning(false);
    }
  };

  const handleDeleteData = async (suratId: string) => {
    if (window.confirm('Yakin ingin menghapus surat ini?')) {
      try {
        await axios.delete(`/api/surats/${suratId}`);
        window.location.reload();
      } catch (err) {
        console.error(err);
        alert('Gagal menghapus data');
      }
    }
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'Registrasi': return 'bg-slate-100 text-slate-600';
      case 'Review Kabag Admin': return 'bg-indigo-100 text-indigo-700';
      case 'Review Kepala Pelaksana': return 'bg-blue-100 text-blue-700';
      case 'Review Pimpinan': return 'bg-purple-100 text-purple-700';
      case 'Selesai': return 'bg-emerald-100 text-emerald-700';
      default: return 'bg-slate-100 text-slate-600';
    }
  };

  return (
    <div className="flex-1 overflow-y-auto custom-scrollbar p-4 md:p-8 space-y-8 min-h-screen bg-slate-50">
      <motion.div 
        initial={{ opacity: 0, y: -10 }}
        animate={{ opacity: 1, y: 0 }}
        className="space-y-2"
      >
        <nav className="flex text-sm gap-2 items-center overflow-x-auto whitespace-nowrap scrollbar-none py-0.5">
          <span className="text-slate-400 shrink-0">Administrasi</span>
          <ChevronRight className="size-4 text-slate-300 shrink-0" />
          <span className="text-primary font-bold shrink-0">Input Surat</span>
        </nav>
        <h2 className="text-3xl font-black text-slate-900 tracking-tight whitespace-nowrap overflow-x-auto scrollbar-none py-1">
          Input Surat
        </h2>
        <p className="text-slate-500 font-medium">
          Registrasi berkas surat masuk, baik berupa surat dinas maupun permohonan umum.
        </p>
      </motion.div>

      <motion.div 
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.1 }}
        className="grid grid-cols-1 md:grid-cols-3 gap-6"
      >
        <StatCard 
          title="Surat Baru"
          value={suratBulanIni.toString()}
          icon={<Newspaper className="size-5" />}
          color="emerald"
          subtitle="(Bulan Ini)"
          trend="Bulan Ini"
        />
        <StatCard 
          title="Menunggu Scan"
          value={menungguScan.toString()}
          icon={<Clock className="size-5" />}
          color="amber"
        />
        <StatCard 
          title="Sudah Diproses"
          value={sudahSelesai.toString()}
          icon={<History className="size-5" />}
          color="blue"
        />
      </motion.div>

      <motion.div 
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.2 }}
        className="bg-white rounded-xl border border-primary/10 shadow-sm overflow-hidden"
      >
        <div className="p-4 border-b border-slate-100 flex flex-wrap gap-4 items-center justify-between">
          <div className="flex flex-wrap gap-4 items-center">
            <div className="relative w-72">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 size-4" />
              <input 
                type="text"
                placeholder="Cari No. Agenda / Instansi / Pimpinan..."
                className="w-full text-sm bg-slate-50 border-slate-200 rounded-lg pl-10 py-2 focus:ring-primary focus:border-primary outline-none transition-all"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
              />
            </div>
            <div className="flex items-center gap-2 px-3 py-1.5 bg-slate-100 rounded-lg">
              <span className="w-2 h-2 rounded-full bg-slate-400 inline-block" />
              <span className="text-xs font-bold text-slate-500">Status: Registrasi</span>
            </div>
          </div>
          <div className="hidden md:flex gap-2">
            <button 
              onClick={() => setIsMigrationModalOpen(true)}
              className="bg-white hover:bg-slate-50 text-primary border border-primary px-4 py-2 rounded-lg text-sm font-bold flex items-center gap-2 transition-all shadow-sm active:scale-95 cursor-pointer"
            >
              <Upload className="size-4" />
              Migrasi Surat
            </button>
            <button 
              onClick={() => setIsReportModalOpen(true)}
              className="bg-amber-600 hover:bg-amber-700 text-white px-4 py-2 rounded-lg text-sm font-bold flex items-center gap-2 transition-all shadow-lg shadow-amber-600/20 active:scale-95"
            >
              <ClipboardList className="size-4" />
              Cetak Laporan / Rekap
            </button>
            <button 
              onClick={handleOpenAddModal}
              className="bg-primary hover:bg-primary/90 text-white px-4 py-2 rounded-lg text-sm font-bold flex items-center gap-2 transition-all shadow-lg shadow-primary/20 active:scale-95"
            >
              <Plus className="size-4" />
              Tambah Data Baru
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left">
            <thead>
              <tr className="bg-slate-50 text-slate-500 uppercase text-[11px] font-bold tracking-wider">
                <th className="px-6 py-4">No. Agenda</th>
                <th className="px-6 py-4">Tanggal Masuk</th>
                <th className="px-6 py-4">Instansi / Pimpinan</th>
                <th className="px-6 py-4">Keperluan</th>
                <th className="px-6 py-4">Status</th>
                <th className="px-6 py-4 text-center">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredData.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-6 py-16 text-center text-slate-400">
                    <FileText className="size-10 mx-auto mb-3 opacity-30" />
                    <p className="font-bold text-sm">Tidak ada surat yang menunggu scan</p>
                    <p className="text-xs mt-1">Tambah data baru atau semua sudah discan</p>
                  </td>
                </tr>
              ) : filteredData.map((item) => (
                <tr key={item.id} className="hover:bg-slate-50/50 transition-colors group">
                  <td className="px-6 py-4">
                    <span className="text-sm font-black text-slate-900 bg-slate-100 px-2 py-1 rounded-md">
                      {item.agendaNo}
                    </span>
                  </td>
                  <td className="px-6 py-4">
                    <p className="text-sm font-bold text-slate-900">{item.tanggalMasuk}</p>
                    <p className="text-[10px] text-slate-400 font-medium">{item.jamPengajuan}</p>
                  </td>
                  <td className="px-6 py-4">
                    <p className="text-sm font-bold text-slate-900">{item.namaInstansi || '-'}</p>
                    {item.pimpinanOrganisasi && (
                      <p className="text-[10px] text-slate-500 font-medium uppercase tracking-wider">{item.pimpinanOrganisasi}</p>
                    )}
                  </td>
                  <td className="px-6 py-4 text-sm text-slate-500 max-w-xs truncate font-medium">
                    {item.keperluan}
                  </td>
                  <td className="px-6 py-4">
                    <span className={cn(
                      "px-2 py-1 text-[10px] font-bold rounded-full uppercase whitespace-nowrap",
                      getStatusColor(item.status)
                    )}>
                      {item.status}
                    </span>
                  </td>
                  <td className="px-6 py-4">
                    <div className="flex items-center justify-center gap-1 md:opacity-0 md:group-hover:opacity-100 transition-opacity">
                      <button 
                        onClick={() => handleDetailClick(item)}
                        className="p-1.5 hover:bg-slate-100 text-slate-400 hover:text-primary rounded-xl transition-colors" 
                        title="Detail"
                      >
                        <Eye className="size-4" />
                      </button>
                      <button 
                        onClick={() => handlePrintDisposisi(item)}
                        className="p-1.5 hover:bg-slate-100 text-slate-400 hover:text-slate-700 rounded-xl transition-colors" 
                        title="Print Disposisi"
                      >
                        <Printer className="size-4" />
                      </button>
                      <button 
                        onClick={() => handleOpenScanModal(item)}
                        className="p-1.5 hover:bg-slate-100 text-slate-400 hover:text-blue-600 rounded-xl transition-colors" 
                        title="Scan Surat → Review Kabag"
                      >
                        <FileCheck className="size-4" />
                      </button>
                      <button 
                        onClick={() => handleEditClick(item)}
                        className="p-1.5 hover:bg-slate-100 text-slate-400 hover:text-primary rounded-xl transition-colors" 
                        title="Edit"
                      >
                        <Edit2 className="size-4" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="p-4 border-t border-slate-100 flex items-center justify-between bg-slate-50/30">
          <p className="text-xs text-slate-500 font-medium">
            Menampilkan {filteredData.length} dari {data.length} surat menunggu scan
          </p>
          <div className="flex gap-1">
            <button className="p-2 border border-slate-200 rounded-lg hover:bg-white transition-colors text-slate-400">
              <ChevronLeft className="size-4" />
            </button>
            <button className="w-8 h-8 bg-primary text-white rounded-lg font-bold text-xs">1</button>
            <button className="p-2 border border-slate-200 rounded-lg hover:bg-white transition-colors text-slate-400">
              <ChevronRightIcon className="size-4" />
            </button>
          </div>
        </div>
      </motion.div>

      {/* ─── Scan Modal ─── */}
      <AnimatePresence>
        {isScanModalOpen && scanTarget && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="absolute inset-0 bg-slate-900/60 backdrop-blur-sm"
              onClick={() => !isScanning && setIsScanModalOpen(false)}
            />
            <motion.div 
              initial={{ opacity: 0, scale: 0.95, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 20 }}
              className="relative bg-white w-full max-w-md rounded-2xl shadow-2xl overflow-hidden"
            >
              <div className="p-5 border-b border-slate-100 flex items-center justify-between bg-gradient-to-r from-blue-50 to-indigo-50">
                <div className="flex items-center gap-3">
                  <div className="p-2 bg-blue-100 rounded-xl">
                    <FileCheck className="size-5 text-blue-600" />
                  </div>
                  <div>
                    <h3 className="font-black text-slate-900">Scan Surat</h3>
                    <p className="text-[10px] text-slate-500 font-medium mt-0.5">
                      No. Agenda: <span className="font-bold text-blue-600">{scanTarget.agendaNo}</span> · {scanTarget.namaInstansi || 'Perorangan'}
                    </p>
                  </div>
                </div>
                <button 
                  onClick={() => !isScanning && setIsScanModalOpen(false)}
                  className="p-2 hover:bg-white/80 rounded-full transition-colors"
                >
                  <X className="size-4 text-slate-400" />
                </button>
              </div>

              <div className="p-5 space-y-4">
                <div className="p-3 bg-amber-50 border border-amber-100 rounded-xl flex items-start gap-2">
                  <AlertCircle className="size-4 text-amber-500 shrink-0 mt-0.5" />
                  <p className="text-xs text-amber-700 leading-relaxed">
                    Setelah scan berhasil, status surat otomatis berubah ke <span className="font-bold">Review Kabag Admin</span> dan diteruskan.
                  </p>
                </div>

                <div className="flex bg-slate-100 rounded-xl p-1 gap-1">
                  <button
                    onClick={() => setScanTabMode('file')}
                    className={cn(
                      "flex-1 flex items-center justify-center gap-2 py-2 rounded-lg text-xs font-bold transition-all",
                      scanTabMode === 'file' 
                        ? 'bg-white text-blue-600 shadow-sm' 
                        : 'text-slate-500 hover:text-slate-700'
                    )}
                  >
                    <Upload className="size-3.5" />
                    Upload File
                  </button>
                  <button
                    onClick={() => setScanTabMode('link')}
                    className={cn(
                      "flex-1 flex items-center justify-center gap-2 py-2 rounded-lg text-xs font-bold transition-all",
                      scanTabMode === 'link' 
                        ? 'bg-white text-blue-600 shadow-sm' 
                        : 'text-slate-500 hover:text-slate-700'
                    )}
                  >
                    <Link className="size-3.5" />
                    Insert Link
                  </button>
                </div>

                  <AnimatePresence mode="wait">
                    {scanTabMode === 'file' ? (
                      <motion.div
                        key="file-tab"
                        initial={{ opacity: 0, x: -8 }}
                        animate={{ opacity: 1, x: 0 }}
                        exit={{ opacity: 0, x: -8 }}
                        transition={{ duration: 0.15 }}
                        className="space-y-2"
                      >
                        <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest">
                          File Surat (PDF / Gambar)
                        </label>
                        <div
                          onClick={() => fileInputRef.current?.click()}
                          className={cn(
                            "border-2 border-dashed rounded-xl p-6 flex flex-col items-center justify-center gap-2 cursor-pointer transition-colors",
                            scanFile 
                              ? "border-blue-300 bg-blue-50" 
                              : "border-slate-200 bg-slate-50 hover:border-blue-300 hover:bg-blue-50/50"
                          )}
                        >
                          {scanFile ? (
                            <>
                              <FileCheck className="size-8 text-blue-500" />
                              <p className="text-xs font-bold text-blue-700 text-center break-all">{scanFile.name}</p>
                              <p className="text-[10px] text-blue-500">{(scanFile.size / 1024).toFixed(1)} KB</p>
                            </>
                          ) : (
                            <>
                              <Upload className="size-8 text-slate-300" />
                              <p className="text-xs font-bold text-slate-500">Klik untuk pilih file</p>
                              <p className="text-[10px] text-slate-400">PDF, JPG, PNG (maks. 10MB)</p>
                            </>
                          )}
                        </div>
                        <input
                          ref={fileInputRef}
                          type="file"
                          accept=".pdf,.jpg,.jpeg,.png"
                          className="hidden"
                          onChange={e => {
                            const f = e.target.files?.[0] || null;
                            if (f && f.size > 10 * 1024 * 1024) {
                              alert('Ukuran file melebihi batas 10MB. Harap kompres atau pilih file yang lebih kecil.');
                              e.target.value = '';
                              return;
                            }
                            setScanFile(f);
                          }}
                        />
                      </motion.div>
                    ) : (
                      <motion.div
                        key="link-tab"
                        initial={{ opacity: 0, x: 8 }}
                        animate={{ opacity: 1, x: 0 }}
                        exit={{ opacity: 0, x: 8 }}
                        transition={{ duration: 0.15 }}
                        className="space-y-3"
                      >
                        <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest">
                          Link Google Drive
                        </label>
                        <div className="relative">
                          <ExternalLink className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-slate-400" />
                          <input
                            type="url"
                            placeholder="https://drive.google.com/file/d/..."
                            className="w-full pl-10 pr-4 py-3 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:ring-2 focus:ring-blue-200 focus:border-blue-300 outline-none transition-all"
                            value={scanLinkInput}
                            onChange={e => setScanLinkInput(e.target.value)}
                          />
                        </div>
                        <p className="text-[10px] text-slate-400">
                          Pastikan link sudah di-set "Anyone with the link can view".
                        </p>
                        {toGDriveEmbedUrl(scanLinkInput) && (
                          <motion.div
                            initial={{ opacity: 0, y: 8 }}
                            animate={{ opacity: 1, y: 0 }}
                            className="space-y-1.5"
                          >
                            <div className="flex items-center gap-1.5">
                              <Monitor className="size-3 text-blue-500" />
                              <p className="text-[10px] font-black text-blue-600 uppercase tracking-widest">Preview Dokumen</p>
                            </div>
                            <div className="rounded-xl overflow-hidden border border-blue-200 bg-slate-100" style={{ height: '240px' }}>
                              <iframe
                                src={toGDriveEmbedUrl(scanLinkInput)!}
                                className="w-full h-full"
                                title="Preview dokumen surat"
                                allow="autoplay"
                              />
                            </div>
                          </motion.div>
                        )}
                      </motion.div>
                    )}
                  </AnimatePresence>
              </div>

              <div className="p-5 border-t border-slate-100 bg-slate-50 flex gap-3">
                <button
                  onClick={handleScanSubmit}
                  disabled={isScanning || (scanTabMode === 'file' ? !scanFile : !scanLinkInput.trim())}
                  className="w-full px-4 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-sm font-bold transition-all shadow-lg shadow-blue-500/20 disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
                >
                  {isScanning ? (
                    <>
                      <span className="size-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                      Menyimpan...
                    </>
                  ) : (
                    <>
                      <FileCheck className="size-4" />
                      Simpan & Teruskan
                    </>
                  )}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* ─── Detail Modal ─── */}
      <AnimatePresence>
        {isDetailModalOpen && selectedSurat && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="absolute inset-0 bg-slate-900/60 backdrop-blur-sm"
              onClick={() => setIsDetailModalOpen(false)}
            />
            <motion.div 
              initial={{ opacity: 0, scale: 0.95, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 20 }}
              className="relative bg-white w-full max-w-2xl rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
            >
              <div className="p-6 border-b border-slate-100 flex justify-between items-center shrink-0 bg-slate-50">
                <div>
                  <h3 className="text-xl font-black text-slate-900">Detail Surat</h3>
                  <p className="text-xs text-slate-500 font-medium mt-1">No. Agenda: {selectedSurat.agendaNo}</p>
                </div>
                <button 
                  onClick={() => setIsDetailModalOpen(false)} 
                  className="p-2 hover:bg-slate-200 rounded-full transition-colors"
                >
                  <X className="size-5 text-slate-400" />
                </button>
              </div>
              
              <div className="flex-1 overflow-y-auto p-8 custom-scrollbar space-y-8">
                <div className={cn(
                  "p-4 rounded-xl flex flex-col sm:flex-row gap-4 sm:items-center justify-between border",
                  getStatusColor(selectedSurat.status).replace('bg-', 'bg-opacity-20 bg-').replace('text-', 'border-')
                )}>
                  <div className="flex items-center gap-3">
                    <div className={cn("p-2 rounded-lg shrink-0", getStatusColor(selectedSurat.status))}>
                      <ClipboardList className="size-5" />
                    </div>
                    <div>
                      <p className="text-[10px] font-black uppercase tracking-widest opacity-60">Status Saat Ini</p>
                      <p className="font-bold text-slate-900">{selectedSurat.status}</p>
                    </div>
                  </div>
                  <div className="sm:text-right pl-11 sm:pl-0">
                    <p className="text-[10px] font-black uppercase tracking-widest opacity-60">Tanggal Masuk</p>
                    <p className="font-bold text-slate-900">{selectedSurat.tanggalMasuk}</p>
                  </div>
                </div>

                {selectedSurat.fileGdriveLink && toGDriveEmbedUrl(selectedSurat.fileGdriveLink) && (
                  <div className="space-y-2">
                    <div className="flex items-center gap-2">
                      <FileSearch className="size-4 text-blue-500" />
                      <h4 className="text-xs font-black text-blue-600 uppercase tracking-widest">Dokumen Surat</h4>
                    </div>
                    <div className="rounded-xl overflow-hidden border border-blue-200 shadow-sm" style={{ height: '380px' }}>
                      <iframe
                        src={toGDriveEmbedUrl(selectedSurat.fileGdriveLink)!}
                        className="w-full h-full bg-slate-100"
                        title="Dokumen surat"
                        allow="autoplay"
                      />
                    </div>
                  </div>
                )}

                <div className="space-y-8">
                  <div>
                    <h4 className="text-xs font-black text-primary uppercase tracking-widest border-b border-primary/10 pb-2 mb-4">Informasi Pengirim</h4>
                    <div className="space-y-4">
                      <DetailItem label="Nama Instansi" value={selectedSurat.namaInstansi || '-'} />
                      <DetailItem label="Pimpinan" value={selectedSurat.pimpinanOrganisasi || '-'} />
                      <DetailItem label="Kategori" value={selectedSurat.kategori || '-'} />
                      <DetailItem label="No. Telpon" value={selectedSurat.noTelpon || '-'} />
                      <DetailItem label="Yang Mengajukan" value={selectedSurat.yangMengajukan || '-'} />
                    </div>
                  </div>
                  
                  <div>
                    <h4 className="text-xs font-black text-primary uppercase tracking-widest border-b border-primary/10 pb-2 mb-4">Lokasi</h4>
                    <div className="space-y-4">
                      <DetailItem label="Alamat Lengkap" value={selectedSurat.alamat || '-'} />
                      <div className="grid grid-cols-2 gap-4">
                        <DetailItem label="Kelurahan" value={selectedSurat.kelurahan || '-'} />
                        <DetailItem label="Kecamatan" value={selectedSurat.kecamatan || '-'} />
                      </div>
                    </div>
                  </div>

                  <div>
                    <h4 className="text-xs font-black text-primary uppercase tracking-widest border-b border-primary/10 pb-2 mb-4">Isi & Keperluan</h4>
                    <div className="space-y-4">
                      <DetailItem label="Keperluan" value={selectedSurat.keperluan} />
                      {selectedSurat.kategori === 'Undangan' && (
                        <div className="grid grid-cols-2 gap-4">
                          <DetailItem label="Tanggal Acara" value={selectedSurat.tanggalAcara ? new Date(selectedSurat.tanggalAcara).toLocaleDateString('id-ID') : '-'} />
                          <DetailItem label="Jam Acara" value={selectedSurat.jamAcara || '-'} />
                        </div>
                      )}
                      <DetailItem label="Jam Pengajuan" value={selectedSurat.jamPengajuan || '-'} />
                      <DetailItem label="Arsip / Catatan" value={selectedSurat.arsip || '-'} />
                    </div>
                  </div>
                </div>
              </div>

              <div className="p-6 border-t border-slate-100 bg-slate-50 flex gap-3 shrink-0">
                {selectedSurat && (
                  <button 
                    onClick={() => handlePrintDisposisi(selectedSurat)}
                    className="flex-1 px-5 py-3 bg-slate-200 hover:bg-slate-300 text-slate-800 rounded-xl text-sm font-bold transition-all flex items-center justify-center gap-2"
                  >
                    <Printer className="size-4" />
                    <span className="hidden md:inline">Print Disposisi</span>
                  </button>
                )}
                <button 
                  onClick={() => {
                    setIsDetailModalOpen(false);
                    handleEditClick(selectedSurat);
                  }}
                  className="flex-1 px-6 py-3 bg-white border border-slate-200 rounded-xl text-sm font-bold text-slate-600 hover:bg-slate-50 transition-all flex items-center justify-center gap-2"
                >
                  <Edit2 className="size-4" />
                  <span className="hidden md:inline">Edit Data</span>
                </button>
                <button 
                  onClick={() => {
                    setIsDetailModalOpen(false);
                    handleOpenScanModal(selectedSurat);
                  }}
                  className="flex-1 px-6 py-3 bg-blue-600 text-white rounded-xl text-sm font-bold hover:bg-blue-700 shadow-lg shadow-blue-500/20 transition-all flex items-center justify-center gap-2"
                >
                  <FileCheck className="size-4" />
                  <span className="hidden md:inline">Scan Surat</span>
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* ─── Add / Edit Modal ─── */}
      <AnimatePresence>
        {isModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="absolute inset-0 bg-slate-900/60 backdrop-blur-sm"
              onClick={() => {
                setIsModalOpen(false);
                setEditingSurat(null);
                setSelectedKategori('');
              }}
            />
            <motion.div 
              initial={{ opacity: 0, scale: 0.95, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 20 }}
              className="relative bg-white w-full max-w-4xl rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
            >
              <div className="p-6 border-b border-slate-100 flex justify-between items-center shrink-0">
                <h3 className="text-xl font-black text-slate-900">
                  {editingSurat ? 'Edit Surat' : 'Input Surat Baru'}
                </h3>
                <button 
                  onClick={() => {
                    setIsModalOpen(false);
                    setEditingSurat(null);
                    setSelectedKategori('');
                  }} 
                  className="p-2 hover:bg-slate-100 rounded-full transition-colors"
                >
                  <X className="size-5 text-slate-400" />
                </button>
              </div>
              
              <form onSubmit={handleAddData} className="flex-1 overflow-y-auto p-6 custom-scrollbar">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  {/* Left Column */}
                  <div className="space-y-4">
                    <h4 className="text-xs font-black text-primary uppercase tracking-widest border-b border-primary/10 pb-2">Informasi Surat</h4>

                    {/* Input No. Agenda (Untuk Input Baru & Edit) */}
                    <div className="space-y-2 bg-amber-50/80 p-3.5 rounded-2xl border border-amber-200/90 shadow-xs">
                      <div className="flex items-center justify-between">
                        <label className="text-[10px] font-black text-amber-900 uppercase tracking-widest flex items-center gap-1.5">
                          <Hash className="size-3.5 text-amber-600" />
                          No. Agenda Surat *
                        </label>
                        <span className="text-[10px] text-amber-700 font-medium">
                          {editingSurat ? 'Ubah jika ada koreksi urutan agenda' : 'Nomor urut otomatis (bisa disesuaikan)'}
                        </span>
                      </div>
                      <input 
                        required 
                        name="agendaNo" 
                        type="number" 
                        min="1"
                        value={agendaNoInput}
                        onChange={(e) => setAgendaNoInput(e.target.value)}
                        className={cn(
                          "w-full bg-white border rounded-xl px-4 py-2.5 text-sm font-bold text-slate-900 focus:ring-2 outline-none transition-all shadow-xs",
                          duplicateSurat 
                            ? "border-amber-400 focus:ring-amber-400 bg-amber-50/20" 
                            : "border-amber-300 focus:ring-amber-400"
                        )}
                        placeholder="e.g. 959"
                      />
                      {duplicateSurat && (
                        <div className="p-3 bg-amber-100/90 border border-amber-300/80 rounded-xl text-xs text-amber-950 space-y-1">
                          <div className="flex items-center gap-1.5 font-bold text-amber-900">
                            <AlertCircle className="size-4 text-amber-600 shrink-0" />
                            <span>Perhatian: No. Agenda {agendaNoInput} sudah terdaftar</span>
                          </div>
                          <p className="text-[11px] text-amber-900">
                            Digunakan oleh: <span className="font-bold">{duplicateSurat.namaInstansi || duplicateSurat.pimpinanOrganisasi || duplicateSurat.yangMengajukan || 'Tanpa Nama'}</span> ({duplicateSurat.kategori || 'Surat Masuk'})
                            {duplicateSurat.tanggalMasuk ? ` · Tanggal Masuk: ${formatTanggalIndo(duplicateSurat.tanggalMasuk)}` : ''}.
                          </p>
                          <p className="text-[10px] text-amber-800 font-semibold italic">
                            * Anda tetap dapat menyimpannya jika nomor agenda ini memang sesuai.
                          </p>
                        </div>
                      )}
                    </div>
                    
                    <div className="grid grid-cols-2 gap-4">
                      <div className="space-y-1">
                        <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Tanggal Masuk</label>
                        <input name="tanggalMasuk" type="date" required className="w-full bg-slate-50 border-slate-200 rounded-xl px-4 py-3 text-sm focus:ring-2 focus:ring-primary/20 outline-none transition-all" defaultValue={editingSurat?.tanggalMasuk || new Date().toISOString().split('T')[0]} />
                      </div>
                      <div className="space-y-1">
                        <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Jam Pengajuan</label>
                        <input name="jamPengajuan" type="time" required className="w-full bg-slate-50 border-slate-200 rounded-xl px-4 py-3 text-sm focus:ring-2 focus:ring-primary/20 outline-none transition-all" defaultValue={editingSurat?.jamPengajuan || new Date().toTimeString().split(' ')[0].slice(0, 5)} />
                      </div>
                    </div>

                    <div className="space-y-1">
                      <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Nama Instansi</label>
                      <input required name="namaInstansi" type="text" className="w-full bg-slate-50 border-slate-200 rounded-xl px-4 py-3 text-sm focus:ring-2 focus:ring-primary/20 outline-none transition-all" placeholder="Nama instansi..." defaultValue={editingSurat?.namaInstansi || ""} />
                    </div>

                    <div className="space-y-1">
                      <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Kategori Surat</label>
                      <div className="relative">
                        <input type="hidden" name="kategori" value={selectedKategori} />
                        <button
                          type="button"
                          onClick={() => setIsKategoriDropdownOpen(!isKategoriDropdownOpen)}
                          className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 text-sm focus:ring-2 focus:ring-primary/20 outline-none transition-all text-left flex justify-between items-center"
                        >
                          <span className={selectedKategori ? "text-slate-800 font-medium" : "text-slate-400"}>
                            {selectedKategori || 'Pilih Kategori (Opsional)...'}
                          </span>
                          <span className="text-slate-400">▼</span>
                        </button>

                        {isKategoriDropdownOpen && (
                          <>
                            <div className="fixed inset-0 z-40" onClick={() => setIsKategoriDropdownOpen(false)} />
                            <div className="absolute left-0 right-0 mt-1 bg-white border border-slate-200 rounded-xl shadow-xl z-50 p-2 space-y-1 border-slate-100">
                              {['-- Kosongkan Kategori --', 'Undangan', 'Surat Izin Kerja', 'Surat Izin Penelitian/Magang', 'Permohonan', 'Laporan', 'Lain-Lain'].map(kategori => (
                                <button
                                  key={kategori}
                                  type="button"
                                  onClick={() => {
                                    setSelectedKategori(kategori.startsWith('--') ? '' : kategori);
                                    setIsKategoriDropdownOpen(false);
                                  }}
                                  className={cn(
                                    "w-full text-left px-3 py-2.5 rounded-lg text-xs transition-colors flex justify-between items-center",
                                    (kategori.startsWith('--') ? !selectedKategori : selectedKategori === kategori)
                                      ? "bg-primary text-white font-bold"
                                      : "text-slate-700 hover:bg-slate-100"
                                  )}
                                >
                                  {kategori}
                                </button>
                              ))}
                            </div>
                          </>
                        )}
                      </div>
                    </div>

                    {selectedKategori === 'Undangan' && (
                      <div className="grid grid-cols-2 gap-4">
                        <div className="space-y-1">
                          <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Tanggal Acara</label>
                          <div className="relative">
                            <input 
                              type="text" 
                              name="tanggalAcara" 
                              value={tanggalAcaraInput} 
                              onChange={(e) => setTanggalAcaraInput(e.target.value)} 
                              placeholder="YYYY-MM-DD"
                              required
                              className="w-full bg-slate-50 border border-slate-200 rounded-xl pl-4 pr-10 py-3 text-sm focus:ring-2 focus:ring-primary/20 outline-none transition-all"
                            />
                            <input 
                              type="date" 
                              value={tanggalAcaraInput}
                              onChange={(e) => setTanggalAcaraInput(e.target.value)}
                              className="absolute right-3 top-1/2 -translate-y-1/2 opacity-0 w-6 h-6 cursor-pointer"
                            />
                            <Calendar className="absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none text-slate-400 size-4" />
                          </div>
                        </div>
                        <div className="space-y-1">
                          <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Jam Acara</label>
                          <div className="relative">
                            <input 
                              type="text" 
                              name="jamAcara" 
                              value={jamAcaraInput} 
                              onChange={(e) => setJamAcaraInput(e.target.value)} 
                              placeholder="HH:MM"
                              required
                              className="w-full bg-slate-50 border border-slate-200 rounded-xl pl-4 pr-10 py-3 text-sm focus:ring-2 focus:ring-primary/20 outline-none transition-all"
                            />
                            <input 
                              type="time" 
                              value={jamAcaraInput}
                              onChange={(e) => setJamAcaraInput(e.target.value)}
                              className="absolute right-3 top-1/2 -translate-y-1/2 opacity-0 w-6 h-6 cursor-pointer"
                            />
                            <Clock className="absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none text-slate-400 size-4" />
                          </div>
                        </div>
                      </div>
                    )}

                    <div className="space-y-1">
                      <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Pimpinan Organisasi</label>
                      <input name="pimpinanOrganisasi" type="text" className="w-full bg-slate-50 border-slate-200 rounded-xl px-4 py-3 text-sm focus:ring-2 focus:ring-primary/20 outline-none transition-all" placeholder="Nama pimpinan (Opsional)..." defaultValue={editingSurat?.pimpinanOrganisasi || ""} />
                    </div>

                    <div className="space-y-1">
                      <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Keperluan</label>
                      <textarea required name="keperluan" rows={3} className="w-full bg-slate-50 border-slate-200 rounded-xl px-4 py-3 text-sm focus:ring-2 focus:ring-primary/20 outline-none transition-all" placeholder="Isi perihal surat..." defaultValue={editingSurat?.keperluan || ""} />
                    </div>
                  </div>

                  {/* Right Column */}
                  <div className="space-y-4">
                    <h4 className="text-xs font-black text-primary uppercase tracking-widest border-b border-primary/10 pb-2">Detail Pengirim & Lokasi</h4>
                    
                    <div className="space-y-1">
                      <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Alamat</label>
                      <input name="alamat" type="text" className="w-full bg-slate-50 border-slate-200 rounded-xl px-4 py-3 text-sm focus:ring-2 focus:ring-primary/20 outline-none transition-all" placeholder="Alamat lengkap (Opsional)..." defaultValue={editingSurat?.alamat || ""} />
                    </div>

                    <div className="space-y-1">
                      <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Kelurahan</label>
                      <input name="kelurahan" type="text" className="w-full bg-slate-50 border-slate-200 rounded-xl px-4 py-3 text-sm focus:ring-2 focus:ring-primary/20 outline-none transition-all" placeholder="Kelurahan (Opsional)..." defaultValue={editingSurat?.kelurahan || ""} />
                    </div>
                    <div className="space-y-1">
                      <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Kecamatan</label>
                      <input name="kecamatan" type="text" className="w-full bg-slate-50 border-slate-200 rounded-xl px-4 py-3 text-sm focus:ring-2 focus:ring-primary/20 outline-none transition-all" placeholder="Kecamatan (Opsional)..." defaultValue={editingSurat?.kecamatan || ""} />
                    </div>

                    <div className="space-y-1">
                      <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest">No Telpon</label>
                      <input name="noTelpon" type="text" className="w-full bg-slate-50 border-slate-200 rounded-xl px-4 py-3 text-sm focus:ring-2 focus:ring-primary/20 outline-none transition-all" placeholder="08xxx (Opsional)..." defaultValue={editingSurat?.noTelpon || ""} />
                    </div>
                    <div className="space-y-1">
                      <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Yang Mengajukan</label>
                      <input name="yangMengajukan" type="text" className="w-full bg-slate-50 border-slate-200 rounded-xl px-4 py-3 text-sm focus:ring-2 focus:ring-primary/20 outline-none transition-all" placeholder="Nama pengantar (Opsional)..." defaultValue={editingSurat?.yangMengajukan || ""} />
                    </div>

                    <div className="space-y-1">
                      <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Arsip / Catatan</label>
                      <input name="arsip" type="text" className="w-full bg-slate-50 border-slate-200 rounded-xl px-4 py-3 text-sm focus:ring-2 focus:ring-primary/20 outline-none transition-all" placeholder="Catatan arsip (Opsional)..." defaultValue={editingSurat?.arsip || ""} />
                    </div>
                  </div>
                </div>

                <div className="mt-8 pt-6 border-t border-slate-100 flex flex-col md:flex-row gap-3">
                  {editingSurat && (
                    <button 
                      type="button" 
                      onClick={() => handleDeleteData(editingSurat.id)}
                      className="px-6 py-3 bg-rose-50 border border-rose-200 text-rose-600 rounded-xl text-sm font-bold hover:bg-rose-100 transition-all flex items-center justify-center gap-2 md:flex-none"
                    >
                      <Trash2 className="size-4" />
                      Hapus Surat
                    </button>
                  )}
                  <button type="submit" className="flex-1 px-6 py-3 bg-primary text-white rounded-xl text-sm font-bold hover:bg-primary/90 shadow-lg shadow-primary/20 transition-all">
                    {editingSurat ? 'Simpan Perubahan' : 'Simpan Surat'}
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* ─── Cetak Laporan Modal ─── */}
      <AnimatePresence>
        {isReportModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="absolute inset-0 bg-slate-900/60 backdrop-blur-sm"
              onClick={() => setIsReportModalOpen(false)}
            />
            <motion.div 
              initial={{ opacity: 0, scale: 0.95, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 20 }}
              className="relative bg-white w-full max-w-xl rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh] z-10"
            >
              {/* Header */}
              <div className="p-5 border-b border-slate-100 flex items-center justify-between bg-gradient-to-r from-amber-50 to-orange-50">
                <div className="flex items-center gap-3">
                  <div className="p-2 bg-amber-100 rounded-xl">
                    <ClipboardList className="size-5 text-amber-700" />
                  </div>
                  <div>
                    <h3 className="font-black text-slate-900">Cetak Laporan Rekap Surat</h3>
                    <p className="text-[10px] text-slate-500 font-medium mt-0.5">
                      Modul khusus administrasi untuk rekap harian detail surat masuk.
                    </p>
                  </div>
                </div>
                <button 
                  onClick={() => setIsReportModalOpen(false)}
                  className="p-2 hover:bg-white/80 rounded-full transition-colors"
                >
                  <X className="size-4 text-slate-400" />
                </button>
              </div>

              {/* Body */}
              <div className="p-6 overflow-y-auto custom-scrollbar space-y-5">
                {/* Jenis Laporan */}
                <div className="p-4 bg-slate-50 rounded-xl border border-slate-100 space-y-4">
                  <h4 className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Jenis Laporan</h4>
                  <select 
                    value={reportType}
                    onChange={(e) => setReportType(e.target.value as 'print' | 'excel')}
                    className="w-full bg-white border border-slate-200 rounded-xl px-4 py-2 text-sm focus:ring-2 focus:ring-amber-200 outline-none transition-all font-semibold text-slate-700"
                  >
                    <option value="print">Cetak Rekap Surat</option>
                    <option value="excel">Download Laporan Excel</option>
                  </select>
                </div>

                {reportType === 'print' ? (
                  <>
                    {/* Filter Tanggal */}
                    <div className="p-4 bg-slate-50 rounded-xl border border-slate-100 space-y-4">
                      <h4 className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Filter Waktu & Periode</h4>
                      <div className="space-y-1">
                        <label className="text-[11px] font-semibold text-slate-600">Pilih Tanggal</label>
                        <input 
                          type="date"
                          value={selectedDate}
                          onChange={(e) => setSelectedDate(e.target.value)}
                          className="w-full bg-white border border-slate-200 rounded-xl px-4 py-2 text-sm focus:ring-2 focus:ring-amber-200 outline-none transition-all"
                        />
                      </div>
                    </div>

                    {/* Penandatangan (Signatories) */}
                    <div className="p-4 bg-slate-50 rounded-xl border border-slate-100 space-y-4">
                      {/* Kepala Pelaksana */}
                      <div className="space-y-2">
                        <label className="text-[11px] font-semibold text-slate-600">Nama Kepala Pelaksana</label>
                        <div className="flex gap-2">
                          <select
                            className="w-1/3 bg-white border border-slate-200 rounded-xl px-2 py-2 text-xs focus:ring-2 focus:ring-amber-200 outline-none transition-all"
                            onChange={(e) => {
                              if (e.target.value) {
                                setSignatories(prev => ({ ...prev, kepalaPelaksana: e.target.value }));
                              }
                            }}
                            value={users.some(u => u.name === signatories.kepalaPelaksana) ? signatories.kepalaPelaksana : ''}
                          >
                            <option value="">-- Pilih User --</option>
                            {users.filter(u => u.role === 'Kepala_Pelaksana').map(u => (
                              <option key={u.id} value={u.name}>{u.name}</option>
                            ))}
                          </select>
                          <input
                            type="text"
                            value={signatories.kepalaPelaksana}
                            onChange={(e) => setSignatories(prev => ({ ...prev, kepalaPelaksana: e.target.value }))}
                            placeholder="Nama Kepala Pelaksana..."
                            className="flex-1 bg-white border border-slate-200 rounded-xl px-4 py-2 text-sm focus:ring-2 focus:ring-amber-200 outline-none transition-all"
                          />
                        </div>
                      </div>

                      {/* Kabag Administrasi */}
                      <div className="space-y-2">
                        <label className="text-[11px] font-semibold text-slate-600">Nama Kabag Administrasi</label>
                        <div className="flex gap-2">
                          <select
                            className="w-1/3 bg-white border border-slate-200 rounded-xl px-2 py-2 text-xs focus:ring-2 focus:ring-amber-200 outline-none transition-all"
                            onChange={(e) => {
                              if (e.target.value) {
                                setSignatories(prev => ({ ...prev, kabagAdministrasi: e.target.value }));
                              }
                            }}
                            value={users.some(u => u.name === signatories.kabagAdministrasi) ? signatories.kabagAdministrasi : ''}
                          >
                            <option value="">-- Pilih User --</option>
                            {users.filter(u => u.role === 'Kabag_Administrasi').map(u => (
                              <option key={u.id} value={u.name}>{u.name}</option>
                            ))}
                          </select>
                          <input
                            type="text"
                            value={signatories.kabagAdministrasi}
                            onChange={(e) => setSignatories(prev => ({ ...prev, kabagAdministrasi: e.target.value }))}
                            placeholder="Nama Kabag Administrasi..."
                            className="flex-1 bg-white border border-slate-200 rounded-xl px-4 py-2 text-sm focus:ring-2 focus:ring-amber-200 outline-none transition-all"
                          />
                        </div>
                      </div>

                      {/* Staff Administrasi */}
                      <div className="space-y-2">
                        <label className="text-[11px] font-semibold text-slate-600">Nama Staff Administrasi</label>
                        <div className="flex gap-2">
                          <select
                            className="w-1/3 bg-white border border-slate-200 rounded-xl px-2 py-2 text-xs focus:ring-2 focus:ring-amber-200 outline-none transition-all"
                            onChange={(e) => {
                              if (e.target.value) {
                                setSignatories(prev => ({ ...prev, stafAdministrasi: e.target.value }));
                              }
                            }}
                            value={users.some(u => u.name === signatories.stafAdministrasi) ? signatories.stafAdministrasi : ''}
                          >
                            <option value="">-- Pilih User --</option>
                            {users.filter(u => u.role === 'Staf_Administrasi').map(u => (
                              <option key={u.id} value={u.name}>{u.name}</option>
                            ))}
                          </select>
                          <input
                            type="text"
                            value={signatories.stafAdministrasi}
                            onChange={(e) => setSignatories(prev => ({ ...prev, stafAdministrasi: e.target.value }))}
                            placeholder="Nama Staff Administrasi..."
                            className="flex-1 bg-white border border-slate-200 rounded-xl px-4 py-2 text-sm focus:ring-2 focus:ring-amber-200 outline-none transition-all"
                          />
                        </div>
                      </div>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="p-4 bg-slate-50 rounded-xl border border-slate-100 space-y-4">
                      <h4 className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Filter Rentang Waktu</h4>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div className="space-y-1">
                          <label className="text-[11px] font-semibold text-slate-600">Dari Tanggal</label>
                          <input 
                            type="date"
                            value={startDate}
                            onChange={(e) => setStartDate(e.target.value)}
                            className="w-full bg-white border border-slate-200 rounded-xl px-4 py-2 text-sm focus:ring-2 focus:ring-green-200 outline-none transition-all"
                          />
                        </div>
                        <div className="space-y-1">
                          <label className="text-[11px] font-semibold text-slate-600">Sampai Tanggal</label>
                          <input 
                            type="date"
                            value={endDate}
                            onChange={(e) => setEndDate(e.target.value)}
                            className="w-full bg-white border border-slate-200 rounded-xl px-4 py-2 text-sm focus:ring-2 focus:ring-green-200 outline-none transition-all"
                          />
                        </div>
                      </div>
                    </div>
                  </>
                )}
              </div>

              {/* Footer */}
              <div className="p-5 border-t border-slate-100 bg-slate-50 flex gap-3">
                {reportType === 'print' ? (
                  <button
                    onClick={handlePrintReport}
                    className="w-full px-4 py-2.5 bg-amber-600 hover:bg-amber-700 text-white rounded-xl text-sm font-bold transition-all shadow-lg shadow-amber-600/20 flex items-center justify-center gap-2"
                  >
                    <ClipboardList className="size-4" />
                    Cetak / Preview
                  </button>
                ) : (
                  <button
                    onClick={handleDownloadExcel}
                    className="w-full px-4 py-2.5 bg-green-600 hover:bg-green-700 text-white rounded-xl text-sm font-bold transition-all shadow-lg shadow-green-600/20 flex items-center justify-center gap-2"
                  >
                    <FileSpreadsheet className="size-4" />
                    Download Excel
                  </button>
                )}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Floating Action Button (FAB) for Mobile */}
      <div className="fixed bottom-6 right-6 z-40 md:hidden flex flex-col items-end gap-3 no-print">
        <AnimatePresence>
          {isFabOpen && (
            <motion.div
              initial={{ opacity: 0, y: 15, scale: 0.9 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 15, scale: 0.9 }}
              className="flex flex-col items-end gap-3"
            >
              <button
                onClick={() => {
                  setIsFabOpen(false);
                  setIsMigrationModalOpen(true);
                }}
                className="flex items-center gap-2.5 bg-white text-slate-700 px-4 py-3 rounded-xl shadow-xl border border-slate-100 text-xs font-bold whitespace-nowrap cursor-pointer"
              >
                <Upload className="size-4 text-slate-500" />
                Migrasi Surat
              </button>
              <button
                onClick={() => {
                  setIsFabOpen(false);
                  setIsReportModalOpen(true);
                }}
                className="flex items-center gap-2.5 bg-white text-slate-700 px-4 py-3 rounded-xl shadow-xl border border-slate-100 text-xs font-bold whitespace-nowrap"
              >
                <ClipboardList className="size-4 text-slate-500" />
                Cetak Laporan / Rekap
              </button>
              <button
                onClick={() => {
                  setIsFabOpen(false);
                  handleOpenAddModal();
                }}
                className="flex items-center gap-2.5 bg-primary text-white px-4 py-3 rounded-xl shadow-xl text-xs font-bold whitespace-nowrap"
              >
                <Plus className="size-4" />
                Tambah Surat
              </button>
            </motion.div>
          )}
        </AnimatePresence>
        <button
          onClick={() => setIsFabOpen(!isFabOpen)}
          className="size-14 bg-primary text-white rounded-full shadow-2xl flex items-center justify-center transition-transform hover:scale-105 active:scale-95"
        >
          <Plus className={cn("size-6 transition-transform duration-300", isFabOpen ? "rotate-45" : "rotate-0")} />
        </button>
      </div>

      {/* Migration Modal */}
      <AnimatePresence>
        {isMigrationModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div 
              initial={{ opacity: 0 }} 
              animate={{ opacity: 1 }} 
              exit={{ opacity: 0 }} 
              className="absolute inset-0 bg-slate-900/40 backdrop-blur-sm"
              onClick={() => setIsMigrationModalOpen(false)}
            />
            <motion.div 
              initial={{ opacity: 0, scale: 0.95, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 20 }}
              className="relative bg-white w-full max-w-md rounded-2xl shadow-2xl overflow-hidden"
            >
              <div className="p-6 border-b border-slate-100 flex justify-between items-center">
                <h3 className="text-xl font-black text-slate-900">Migrasi Data Surat Masuk</h3>
                <button onClick={() => setIsMigrationModalOpen(false)} className="p-2 hover:bg-slate-100 rounded-full transition-colors">
                  <X className="size-5 text-slate-400" />
                </button>
              </div>
              <div className="p-8 space-y-6">
                <div className="text-center space-y-2">
                  <div className="size-16 bg-primary/10 rounded-full flex items-center justify-center text-primary mx-auto mb-4">
                    <FileSpreadsheet className="size-8" />
                  </div>
                  <h4 className="font-bold text-slate-900 font-sans">Impor Data via Excel</h4>
                  <p className="text-xs text-slate-500 font-sans">Gunakan file Excel (.xlsx) dengan kolom tanggal_masuk, jam_pengajuan, nama_instansi, pimpinan_organisasi, keperluan, alamat, kelurahan, kecamatan, no_telpon, yang_mengajukan, arsip, kategori.</p>
                </div>

                <div className="space-y-3">
                  <button onClick={downloadSuratTemplate} className="w-full flex items-center justify-between p-4 border border-primary/20 bg-primary/5 rounded-xl group hover:bg-primary/10 transition-all">
                    <div className="flex items-center gap-3">
                      <Download className="size-5 text-primary" />
                      <div className="text-left">
                        <p className="text-sm font-bold text-primary font-sans">Download Format Template</p>
                        <p className="text-[10px] text-primary/70 font-medium font-sans">Format: .xlsx (Excel)</p>
                      </div>
                    </div>
                  </button>

                  <label className="w-full flex items-center justify-between p-4 border border-slate-200 border-dashed rounded-xl cursor-pointer hover:bg-slate-50 transition-all group">
                    <div className="flex items-center gap-3">
                      <Upload className="size-5 text-slate-400 group-hover:text-primary transition-colors" />
                      <div className="text-left">
                        <p className="text-sm font-bold text-slate-700 group-hover:text-primary transition-colors font-sans">Upload File Data Baru</p>
                        <p className="text-[10px] text-slate-400 font-medium font-sans">Pilih file .xlsx dari perangkat.</p>
                      </div>
                    </div>
                    <input 
                      type="file" 
                      className="hidden" 
                      accept=".xlsx,.xls,.csv" 
                      onChange={handleSuratFileUpload} 
                      disabled={loading}
                    />
                  </label>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}

function DetailItem({ label, value }: { label: string, value: string }) {
  return (
    <div className="space-y-1">
      <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest">{label}</p>
      <p className="text-sm font-bold text-slate-900 leading-relaxed">{value}</p>
    </div>
  );
}

function StatCard({ title, value, trend, icon, color, subtitle }: { 
  title: string, 
  value: string, 
  trend?: string, 
  icon: React.ReactNode,
  color: 'primary' | 'emerald' | 'amber' | 'blue',
  subtitle?: string
}) {
  const colorClasses = {
    primary: 'bg-primary/10 text-primary',
    emerald: 'bg-emerald-50 text-emerald-600',
    amber: 'bg-amber-50 text-amber-500',
    blue: 'bg-blue-50 text-blue-500'
  };

  return (
    <div className="bg-white p-6 rounded-xl border border-primary/10 shadow-sm relative overflow-hidden group">
      <div className="absolute -right-4 -bottom-4 size-24 bg-primary/5 rounded-full group-hover:scale-110 transition-transform" />
      <div className="flex justify-between items-start mb-4 relative z-10">
        <div className={cn("p-2 rounded-lg", colorClasses[color])}>
          {icon}
        </div>
        {trend && (
          <span className="text-[10px] font-bold px-2 py-1 rounded text-emerald-600 bg-emerald-50">
            {trend}
          </span>
        )}
      </div>
      <div className="relative z-10">
        <p className="text-slate-500 text-xs font-bold uppercase tracking-wider">{title}</p>
        <div className="flex items-baseline gap-2 mt-1">
          <h3 className="text-2xl font-black text-slate-900">{value}</h3>
          {subtitle && <span className="text-[10px] font-bold text-slate-400 uppercase">{subtitle}</span>}
        </div>
      </div>
    </div>
  );
}
