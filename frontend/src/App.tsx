import { useState, useEffect } from 'react';
import Sidebar from '@/src/components/Sidebar';
import InputProposalMemo from '@/src/pages/InputProposalMemo';
import UploadProposalHumas from '@/src/pages/UploadProposalHumas';
import InputSurat, { Surat } from '@/src/pages/InputSurat';
import PilarProgram from '@/src/pages/PilarProgram';
import DataMustahik from '@/src/pages/DataMustahik';
import DataMuzakki from '@/src/pages/DataMuzakki';
import DatabaseUPZ from '@/src/pages/DatabaseUPZ';
import UserManagement from '@/src/pages/UserManagement';
import GantiPassword from '@/src/pages/GantiPassword';
import type { ProposalMemo } from '@/src/data/proposalMemoData';
import axios from 'axios';
import Login from '@/src/pages/Login';
import { useAuth } from '@/src/context/AuthContext';
import { useFiscalYear } from '@/src/context/FiscalYearContext';
import ReviewKabag from '@/src/pages/ReviewKabag';
import MonitoringTugas from '@/src/pages/MonitoringTugas';
import TimSurvei from '@/src/pages/TimSurvei';
import PersetujuanKepala from '@/src/pages/PersetujuanKepala';
import ReviewPimpinan from '@/src/pages/ReviewPimpinan';
import PenentuanNominal from '@/src/pages/PenentuanNominal';
import AntreanPencairan from '@/src/pages/AntreanPencairan';
import ExecutiveDashboard from '@/src/pages/ExecutiveDashboard';
import TrackingProposal from '@/src/pages/TrackingProposal';
import TrackingSurat from '@/src/pages/TrackingSurat';
import NotificationBell from '@/src/components/NotificationBell';
import ParameterSistem from '@/src/pages/ParameterSistem';
import OffBalancing from '@/src/pages/OffBalancing';
import SurveiObs from '@/src/pages/SurveiObs';
import TargetRKAT from '@/src/pages/TargetRKAT';
import PengaturanKeuangan from '@/src/pages/PengaturanKeuangan';
import SimulatorPencairan from '@/src/pages/SimulatorPencairan';
import PemindahanDana from '@/src/pages/PemindahanDana';
import BukuBesar from '@/src/pages/BukuBesar';
import AntreanSimba from '@/src/pages/AntreanSimba';
import RealisasiBantuan from '@/src/pages/RealisasiBantuan';
import AntreanArsip from '@/src/pages/AntreanArsip';
import RekonsiliasiMutasi from '@/src/pages/RekonsiliasiMutasi';
import PengeluaranManual from '@/src/pages/PengeluaranManual';
import PenerimaanZis from '@/src/pages/PenerimaanZis';
import PenyaluranZis from '@/src/pages/PenyaluranZis';
import IdentifikasiMutasi from '@/src/pages/IdentifikasiMutasi';
import PenerimaanBankJateng from '@/src/pages/PenerimaanBankJateng';
import CatatMutasi from '@/src/pages/CatatMutasi';
import LaporanKinerja from '@/src/pages/LaporanKinerja';
import PengajuanOperasional from '@/src/pages/PengajuanOperasional';
import PersetujuanOperasional from '@/src/pages/PersetujuanOperasional';
import WorkspaceManagerModal from '@/src/components/WorkspaceManagerModal';
import { CalendarDays, ChevronDown, X } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { cn } from '@/src/lib/utils';


function App() {
  const { isAuthenticated, user } = useAuth();
  const { fiscalYear, workspaces } = useFiscalYear();
  const [showWorkspaceModal, setShowWorkspaceModal] = useState(false);
  const [showWorkspaceNotice, setShowWorkspaceNotice] = useState(false);
  const currentWorkspace = Array.isArray(workspaces)
    ? workspaces.find((w) => w.year === fiscalYear)
    : undefined;

  useEffect(() => {
    if (isAuthenticated && fiscalYear !== 2026) {
      setShowWorkspaceNotice(true);
      const timer = setTimeout(() => {
        setShowWorkspaceNotice(false);
      }, 5000);
      return () => clearTimeout(timer);
    }
    setShowWorkspaceNotice(false);
  }, [isAuthenticated, fiscalYear]);
  const [activeMenu, setActiveMenu] = useState(() => {
    return localStorage.getItem('activeMenu') || 'Input Proposal';
  });

  useEffect(() => {
    localStorage.setItem('activeMenu', activeMenu);
  }, [activeMenu]);
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [proposals, setProposals] = useState<ProposalMemo[]>([]);
  const [surats, setSurats] = useState<Surat[]>([]);
  const [obsMenuEnabled, setObsMenuEnabled] = useState(() => {
    return localStorage.getItem('obsMenuEnabled') === 'true';
  });
  const [obsParamLoaded, setObsParamLoaded] = useState(false);

  // Fetch obs_menu_enabled parameter on login/mount or fiscalYear switch
  useEffect(() => {
    if (isAuthenticated) {
      axios.defaults.headers.common['X-Fiscal-Year'] = String(fiscalYear);
      axios.get('/api/parameters/obs_menu_enabled')
        .then(res => {
          const isEnabled = res.data?.value === 'true';
          setObsMenuEnabled(isEnabled);
          localStorage.setItem('obsMenuEnabled', String(isEnabled));
        })
        .catch(() => {
          // Fallback: fetch all params if single key endpoint fails
          axios.get('/api/parameters')
            .then(res => {
              const obsParam = res.data?.find((p: any) => p.key === 'obs_menu_enabled');
              const isEnabled = obsParam?.value === 'true';
              setObsMenuEnabled(isEnabled);
              localStorage.setItem('obsMenuEnabled', String(isEnabled));
            })
            .catch(console.error);
        })
        .finally(() => {
          setObsParamLoaded(true);
        });
    }
  }, [isAuthenticated, fiscalYear]);

  useEffect(() => {
    if (isAuthenticated && user && obsParamLoaded) {
      const role = user.role;
      const allItems = [
        { name: "Dashboard", roles: ["Super_Admin", "Ketua", "Wakil_Ketua_I", "Wakil_Ketua_II", "Wakil_Ketua_III", "Wakil_Ketua_IV", "Kabag_Administrasi", "Kabag_Pelaporan", "Kabag_Pengumpulan", "Kabag_Pendistribusian", "Kabag_Pendayagunaan", "Kepala_Pelaksana", "Staf_Administrasi", "Staf_Pendistribusian", "Staf_Pendayagunaan", "Staf_Keuangan", "Kabag_Keuangan", "Staf_Pengumpulan", "Staf_Pelaporan", "Humas"] },
        { name: "Laporan Kinerja", roles: ["Super_Admin", "Ketua", "Wakil_Ketua_I", "Wakil_Ketua_II", "Wakil_Ketua_III", "Wakil_Ketua_IV", "Kabag_Administrasi", "Kabag_Pelaporan", "Kabag_Pengumpulan", "Kabag_Pendistribusian", "Kabag_Pendayagunaan", "Kabag_Keuangan", "Staf_Pelaporan"] },
        { name: "Program & Kegiatan", roles: ["Super_Admin", "Staf_Pendistribusian", "Staf_Pendayagunaan", "Kabag_Pendistribusian", "Kabag_Pendayagunaan"] },
        { name: "Database UPZ", roles: ["Super_Admin", "Staf_Administrasi", "Kabag_Pengumpulan", "Kabag_Pendistribusian", "Kabag_Pendayagunaan", "Staf_Pendistribusian", "Staf_Pendayagunaan", "Staf_Pengumpulan", "Staf_Pelaporan", "Kabag_Pelaporan", "Staf_Keuangan", "Kabag_Keuangan"] },
        { name: "Data Mustahik", roles: ["Super_Admin", "Kabag_Administrasi", "Staf_Administrasi", "Kabag_Pendistribusian", "Kabag_Pendayagunaan", "Staf_Pendistribusian", "Staf_Pendayagunaan", "Staf_Pelaporan"] },
        { name: "Data Muzakki", roles: ["Super_Admin", "Staf_Pelaporan", "Staf_Pengumpulan", "Kabag_Pengumpulan"] },
        { name: "Input Proposal", roles: ["Super_Admin", "Kabag_Administrasi", "Staf_Administrasi"] },
        { name: "Upload Proposal", roles: ["Super_Admin", "Humas"] },
        { name: "Input Surat", roles: ["Super_Admin", "Kabag_Administrasi", "Staf_Administrasi"] },
        { name: "Tracking Proposal", roles: ["Super_Admin", "Ketua", "Wakil_Ketua_I", "Wakil_Ketua_II", "Wakil_Ketua_III", "Wakil_Ketua_IV", "Kepala_Pelaksana", "Kabag_Administrasi", "Staf_Administrasi", "Humas", "Staf_Keuangan", "Kabag_Keuangan", "Kabag_Pendistribusian", "Kabag_Pendayagunaan", "Staf_Pendistribusian", "Staf_Pendayagunaan"] },
        { name: "Tracking Surat", roles: ["Super_Admin", "Kepala_Pelaksana", "Kabag_Administrasi", "Staf_Administrasi", "Staf_Keuangan"] },
        { name: "Persetujuan Kabag Administrasi", roles: ["Super_Admin", "Kabag_Administrasi"] },
        { name: "Persetujuan Kepala Pelaksana", roles: ["Super_Admin", "Kepala_Pelaksana"] },
        { name: "Persetujuan Ketua", roles: ["Super_Admin", "Ketua"] },
        { name: "Penentuan Nominal", roles: ["Super_Admin", "Wakil_Ketua_II"] },
        { name: "Penerimaan ZIS", roles: ["Super_Admin", "Staf_Pengumpulan", "Kabag_Pengumpulan"] },
        { name: "Penyaluran ZIS", roles: ["Super_Admin", "Staf_Pendistribusian", "Staf_Pendayagunaan", "Kabag_Pendistribusian", "Kabag_Pendayagunaan"] },
        { name: "Penerimaan Bank Jateng", roles: ["Super_Admin", "Staf_Pengumpulan", "Kabag_Pengumpulan"] },
        { name: "Identifikasi Mutasi", roles: ["Super_Admin", "Staf_Pengumpulan", "Kabag_Pengumpulan"] },
        { name: "Monitoring Tugas", roles: ["Super_Admin", "Staf_Pendistribusian", "Staf_Pendayagunaan", "Kabag_Pendistribusian", "Kabag_Pendayagunaan"] },
        { name: "Off-Balancing", roles: ["Super_Admin", "Kabag_Pelaporan", "Staf_Pelaporan", "Kabag_Pendistribusian"], requiresObs: true },
        { name: "Pelaporan OBS", roles: ["Super_Admin", "Relawan", "Relawan_Sementara", "Tim_Monev", "Kabag_Pendistribusian", "Kabag_Pelaporan", "Staf_Pelaporan"], requiresObs: true },
        { name: "Realisasi Bantuan", roles: ["Super_Admin", "Staf_Pendistribusian", "Staf_Pendayagunaan", "Kabag_Pendistribusian", "Kabag_Pendayagunaan"] },
        { name: "Antrean SIMBA", roles: ["Super_Admin", "Staf_Pendistribusian", "Staf_Pendayagunaan", "Kabag_Pendistribusian", "Kabag_Pendayagunaan"] },
        { name: "Antrean Arsip", roles: ["Super_Admin", "Staf_Pendistribusian", "Staf_Pendayagunaan", "Kabag_Pendistribusian", "Kabag_Pendayagunaan", "Staf_Pelaporan"] },
        { name: "Tim Survei", roles: ["Super_Admin", "Relawan", "Relawan_Sementara", "Tim_Monev", "Staf_Pendistribusian", "Staf_Pendayagunaan", "Kabag_Pendistribusian", "Kabag_Pendayagunaan"] },
        { name: "Antrean Pencairan", roles: ["Super_Admin", "Staf_Keuangan", "Kabag_Keuangan", "Kepala_Pelaksana", "Kabag_Pendistribusian", "Kabag_Pendayagunaan", "Staf_Pendistribusian", "Staf_Pendayagunaan"] },
        { name: "Simulator Pencairan", roles: ["Super_Admin", "Staf_Keuangan", "Kabag_Keuangan", "Kepala_Pelaksana"] },
        { name: "Pemindahan Dana", roles: ["Super_Admin", "Staf_Keuangan", "Kabag_Keuangan"] },
        { name: "Pengeluaran Manual", roles: ["Super_Admin", "Staf_Keuangan", "Kabag_Keuangan"] },
        { name: "Catat Mutasi", roles: ["Super_Admin", "Staf_Keuangan", "Kabag_Keuangan"] },
        { name: "Pengaturan Keuangan", roles: ["Super_Admin", "Staf_Keuangan", "Kabag_Keuangan", "Kabag_Pelaporan", "Staf_Pelaporan"] },
        { name: "Target RKAT", roles: ["Super_Admin", "Ketua", "Wakil_Ketua_I", "Wakil_Ketua_II", "Wakil_Ketua_III", "Wakil_Ketua_IV", "Kabag_Administrasi", "Kabag_Pelaporan", "Kabag_Pengumpulan", "Kabag_Pendistribusian", "Kepala_Pelaksana", "Staf_Administrasi", "Staf_Pendistribusian", "Staf_Pendayagunaan", "Staf_Keuangan", "Kabag_Keuangan", "Staf_Pengumpulan", "Staf_Pelaporan", "Humas"] },
        { name: "Pengajuan Operasional", roles: ["Super_Admin", "Ketua", "Wakil_Ketua_I", "Wakil_Ketua_II", "Wakil_Ketua_III", "Wakil_Ketua_IV", "Kabag_Administrasi", "Kabag_Pelaporan", "Kabag_Pengumpulan", "Kabag_Pendistribusian", "Kabag_Pendayagunaan", "Kepala_Pelaksana", "Staf_Administrasi", "Staf_Pendistribusian", "Staf_Pendayagunaan", "Staf_Keuangan", "Kabag_Keuangan", "Staf_Pengumpulan", "Staf_Pelaporan", "Humas"] },
        { name: "Persetujuan Operasional", roles: ["Super_Admin", "Ketua", "Wakil_Ketua_I", "Wakil_Ketua_II", "Wakil_Ketua_III", "Wakil_Ketua_IV", "Kepala_Pelaksana", "Kabag_Administrasi", "Kabag_Pelaporan", "Kabag_Pengumpulan", "Kabag_Pendistribusian", "Kabag_Pendayagunaan", "Kabag_Keuangan"] },
        { name: "Jurnal Buku Besar", roles: ["Super_Admin", "Kabag_Pelaporan", "Staf_Pelaporan", "Kabag_Keuangan", "Staf_Keuangan"] },
        { name: "Rekonsiliasi Mutasi", roles: ["Super_Admin", "Kabag_Pelaporan", "Staf_Pelaporan"] },
        { name: "Parameter Sistem", roles: ["Super_Admin", "Kabag_Pelaporan", "Staf_Pelaporan"] },
        { name: "User Management", roles: ["Super_Admin"] },
        // Temporarily hidden: Audit Logs
        { name: "Ganti Password", roles: [
          "Super_Admin", "Ketua", "Wakil_Ketua_I", "Wakil_Ketua_II", "Wakil_Ketua_III", "Wakil_Ketua_IV",
          "Kabag_Administrasi", "Kabag_Pelaporan", "Kabag_Pengumpulan", "Kabag_Pendistribusian", "Kabag_Pendayagunaan",
          "Kepala_Pelaksana", "Staf_Administrasi", "Staf_Pendistribusian", "Staf_Pendayagunaan", "Staf_Keuangan", "Kabag_Keuangan", "Staf_Pengumpulan",
          "Staf_Pelaporan", "Relawan", "Relawan_Sementara", "Tim_Monev", "Humas"
        ] }
      ];
      
      const currentAllowed = allItems.find(item => item.name === activeMenu && item.roles.includes(role));
      if (!currentAllowed || (currentAllowed.requiresObs && !obsMenuEnabled)) {
        const firstAllowed = allItems.find(item => {
          if (!item.roles.includes(role)) return false;
          if (item.requiresObs && !obsMenuEnabled) return false;
          return true;
        });
        if (firstAllowed) {
          setActiveMenu(firstAllowed.name);
        }
      }
    }
  }, [isAuthenticated, user, activeMenu, obsMenuEnabled, obsParamLoaded]);

  useEffect(() => {
    if (!isAuthenticated) return;
    axios.defaults.headers.common['X-Fiscal-Year'] = String(fiscalYear);
    axios.get('/api/pilars')
      .then(pilarRes => {
        const pilarList = pilarRes.data || [];
        axios.get('/api/proposals')
          .then(res => {
            const mappedData = res.data.map((item: any) => {
              const matchedPilar = pilarList.find((p: any) => p.code === item.program?.pilar_code);
              return {
                id: item.id,
                agendaNo: item.agenda_no,
                tanggalMasuk: item.tanggal_masuk ? new Date(item.tanggal_masuk).toISOString().split('T')[0] : '',
                namaInstansi: item.nama_instansi || '',
                pimpinanOrganisasi: item.pimpinan_organisasi || '',
                namaPemohon: item.nama_pemohon,
                namaAnak: item.nama_anak || '',
                nik: item.nik || '',
                no_kk: item.no_kk || item.mustahik?.no_kk || '',
                jenis_kelamin: item.jenis_kelamin || item.mustahik?.jenis_kelamin || '',
                tempat_lahir: item.tempat_lahir || item.mustahik?.tempat_lahir || '',
                tanggal_lahir: item.tanggal_lahir || item.mustahik?.tanggal_lahir || '',
                ttl: item.ttl || '',
                alamat: item.alamat || '',
                kelurahan: item.kelurahan || '',
                kecamatan: item.kecamatan || '',
                pekerjaan: item.pekerjaan || item.mustahik?.pekerjaan || '',
                email: item.email || '',
                catatan: item.catatan || item.keterangan || '',
                jenisPermohonan: item.program ? item.program.name : item.jenis_permohonan,
                programCode: item.jenis_permohonan || '',
                noTelpon: item.no_telpon || '',
                jamPengajuan: item.jam_pengajuan || '',
                yangMengajukan: item.yang_mengajukan || '',
                hasMemo: item.has_memo,
                memoSource: item.memo_source || '',
                jenisPengajuan: item.jenis_ajuan || item.jenis_pengajuan || '',
                status: item.status ? item.status.replace(/_/g, ' ') : 'Registrasi',
                keterangan: item.keterangan || item.catatan || '',
                rekomendasi: item.rekomendasi || '',
                fileGdriveLink: item.file_gdrive_link || '',
                surveyorName: item.surveyorName || undefined,
                isBeingSurveyed: item.isBeingSurveyed || false,
                urgencyLevel: item.urgencyLevel || undefined,
                score: item.score || 0,
                surveySubmittedAt: item.surveySubmittedAt || undefined,
                survey_data: item.survey_data || undefined,
                catatanKepala: item.catatanKepala || undefined,
                nominal: item.nominal,
                tipeBantuan: item.tipe_bantuan,
                alasanPerubahanNominal: item.alasan_perubahan_nominal,
                asnaf: item.asnaf || undefined,
                hasil_identifikasi: item.hasil_identifikasi || undefined,
                rekomendasi_kabag: item.rekomendasi_kabag || undefined,
                approval_kabag: item.approval_kabag !== null ? item.approval_kabag : undefined,
                rkatActivityId: item.rkat_activity_id || undefined,
                mustahik: item.mustahik || null,
                tahunAnggaran: item.tahun_anggaran ?? 2026,
                processedYear: item.processed_year ?? null,
                updatedAt: item.updated_at || '',
                tanggalPencairan: item.tanggal_pencairan_real ? new Date(item.tanggal_pencairan_real).toISOString().split('T')[0] : (item.tanggal_realisasi ? new Date(item.tanggal_realisasi).toISOString().split('T')[0] : (item.status && (item.status.toLowerCase().includes('cair') || item.status.toLowerCase().includes('realisasi') || item.status.toLowerCase().includes('simba') || item.status.toLowerCase().includes('arsip') || item.status.toLowerCase().includes('selesai')) && item.updated_at ? new Date(item.updated_at).toISOString().split('T')[0] : '')),
                tanggalRealisasi: item.tanggal_pencairan_real ? new Date(item.tanggal_pencairan_real).toISOString().split('T')[0] : (item.tanggal_realisasi ? new Date(item.tanggal_realisasi).toISOString().split('T')[0] : undefined),
                is_rutin: item.is_rutin ?? false,
                frekuensi_berulang: item.frekuensi_berulang ?? undefined,
                tanggal_pencairan: item.tanggal_pencairan ?? undefined,
                butuh_survei: item.butuh_survei ?? true,
                penerima_detail: item.penerima_detail || [],
                volume: item.volume || 1,
                rekomendasi_unit_cost: item.rekomendasi_unit_cost || undefined,
                program: item.program ? (
                  matchedPilar ? matchedPilar.name : (
                    item.program.pilar_code === '1100' || item.program.pilar_code === '2101' ? 'Semarang Peduli' :
                    item.program.pilar_code === '1200' || item.program.pilar_code === '2201' ? 'Semarang Sehat' :
                    item.program.pilar_code === '1300' || item.program.pilar_code === '2301' ? 'Semarang Cerdas' :
                    item.program.pilar_code === '1400' || item.program.pilar_code === '2501' ? 'Semarang Taqwa' :
                    item.program.pilar_code === '2100' || item.program.pilar_code === '2401' ? 'Semarang Makmur' :
                    undefined
                  )
                ) : undefined
              };
            });
            setProposals(mappedData);
          })
          .catch(console.error);
      })
      .catch(err => {
        console.error('Gagal mengambil data pilar:', err);
        axios.get('/api/proposals')
          .then(res => {
            const mappedData = res.data.map((item: any) => ({
              id: item.id,
              agendaNo: item.agenda_no,
              tanggalMasuk: item.tanggal_masuk ? new Date(item.tanggal_masuk).toISOString().split('T')[0] : '',
              namaInstansi: item.nama_instansi || '',
              pimpinanOrganisasi: item.pimpinan_organisasi || '',
              namaPemohon: item.nama_pemohon,
              namaAnak: item.nama_anak || '',
              nik: item.nik || '',
              no_kk: item.no_kk || item.mustahik?.no_kk || '',
              jenis_kelamin: item.jenis_kelamin || item.mustahik?.jenis_kelamin || '',
              tempat_lahir: item.tempat_lahir || item.mustahik?.tempat_lahir || '',
              tanggal_lahir: item.tanggal_lahir || item.mustahik?.tanggal_lahir || '',
              ttl: item.ttl || '',
              alamat: item.alamat || '',
              kelurahan: item.kelurahan || '',
              kecamatan: item.kecamatan || '',
              pekerjaan: item.pekerjaan || item.mustahik?.pekerjaan || '',
              email: item.email || '',
              catatan: item.catatan || item.keterangan || '',
              jenisPermohonan: item.program ? item.program.name : item.jenis_permohonan,
              programCode: item.jenis_permohonan || '',
              noTelpon: item.no_telpon || '',
              jamPengajuan: item.jam_pengajuan || '',
              yangMengajukan: item.yang_mengajukan || '',
              hasMemo: item.has_memo,
              memoSource: item.memo_source || '',
              jenisPengajuan: item.jenis_ajuan || item.jenis_pengajuan || '',
              status: item.status ? item.status.replace(/_/g, ' ') : 'Registrasi',
              keterangan: item.keterangan || item.catatan || '',
              rekomendasi: item.rekomendasi || '',
              fileGdriveLink: item.file_gdrive_link || '',
              surveyorName: item.surveyorName || undefined,
              isBeingSurveyed: item.isBeingSurveyed || false,
              urgencyLevel: item.urgencyLevel || undefined,
              score: item.score || 0,
              surveySubmittedAt: item.surveySubmittedAt || undefined,
              survey_data: item.survey_data || undefined,
              catatanKepala: item.catatanKepala || undefined,
              nominal: item.nominal,
              tipeBantuan: item.tipe_bantuan,
              alasanPerubahanNominal: item.alasan_perubahan_nominal,
              asnaf: item.asnaf || undefined,
              hasil_identifikasi: item.hasil_identifikasi || undefined,
              rekomendasi_kabag: item.rekomendasi_kabag || undefined,
              approval_kabag: item.approval_kabag !== null ? item.approval_kabag : undefined,
              rkatActivityId: item.rkat_activity_id || undefined,
              is_rutin: item.is_rutin ?? false,
              frekuensi_berulang: item.frekuensi_berulang ?? undefined,
              tanggal_pencairan: item.tanggal_pencairan ?? undefined,
              butuh_survei: item.butuh_survei ?? true,
              penerima_detail: item.penerima_detail || [],
              volume: item.volume || 1,
              rekomendasi_unit_cost: item.rekomendasi_unit_cost || undefined,
              mustahik_id: item.mustahik_id || null,
              tahunAnggaran: item.tahun_anggaran ?? 2026,
              processedYear: item.processed_year ?? null,
              updatedAt: item.updated_at || '',
              tanggalPencairan: item.tanggal_pencairan_real ? new Date(item.tanggal_pencairan_real).toISOString().split('T')[0] : (item.tanggal_realisasi ? new Date(item.tanggal_realisasi).toISOString().split('T')[0] : (item.status && (item.status.toLowerCase().includes('cair') || item.status.toLowerCase().includes('realisasi') || item.status.toLowerCase().includes('simba') || item.status.toLowerCase().includes('arsip') || item.status.toLowerCase().includes('selesai')) && item.updated_at ? new Date(item.updated_at).toISOString().split('T')[0] : '')),
              tanggalRealisasi: item.tanggal_pencairan_real ? new Date(item.tanggal_pencairan_real).toISOString().split('T')[0] : (item.tanggal_realisasi ? new Date(item.tanggal_realisasi).toISOString().split('T')[0] : undefined),
              program: item.program ? (
                item.program.pilar_code === '1100' || item.program.pilar_code === '2101' ? 'Semarang Peduli' :
                item.program.pilar_code === '1200' || item.program.pilar_code === '2201' ? 'Semarang Sehat' :
                item.program.pilar_code === '1300' || item.program.pilar_code === '2301' ? 'Semarang Cerdas' :
                item.program.pilar_code === '1400' || item.program.pilar_code === '2501' ? 'Semarang Taqwa' :
                item.program.pilar_code === '2100' || item.program.pilar_code === '2401' ? 'Semarang Makmur' :
                undefined
              ) : undefined
            }));
            setProposals(mappedData);
          })
          .catch(console.error);
      })

    axios.get('/api/surats')
      .then(res => {
        const mappedSurats = res.data.map((item: any) => ({
          id: item.id,
          agendaNo: item.agenda_no,
          tanggalMasuk: new Date(item.tanggal_masuk).toISOString().split('T')[0],
          namaInstansi: item.nama_instansi || '',
          pimpinanOrganisasi: item.pimpinan_organisasi || '',
          alamat: item.alamat || '',
          kelurahan: item.kelurahan || '',
          kecamatan: item.kecamatan || '',
          keperluan: item.keperluan || '',
          noTelpon: item.no_telpon || '',
          jamPengajuan: item.jam_pengajuan || '',
          yangMengajukan: item.yang_mengajukan || '',
          arsip: item.arsip || '',
          status: item.status.replace(/_/g, ' '),
          fileGdriveLink: item.file_gdrive_link || '',
          catatanKepala: item.catatanKepala || item.catatan_kepala || undefined,
          catatanPimpinan: item.catatanPimpinan || item.catatan_pimpinan || undefined,
          kategori: item.kategori || '',
          tanggalAcara: item.tanggal_acara || '',
          jamAcara: item.jam_acara || '',
          assigned_staff: item.assigned_staff || [],
          tahunAnggaran: item.tahun_anggaran ?? 2026,
          processedYear: item.processed_year ?? null
        }));
        setSurats(mappedSurats);
      })
      .catch(console.error);
  }, [isAuthenticated, fiscalYear]);

  const handleUpdateProposals = (newData: ProposalMemo[]) => {
    setProposals(newData);
  };

  const handleUpdateSurats = (newData: Surat[]) => {
    setSurats(newData);
  };

  if (!isAuthenticated) {
    return <Login />;
  }

  // Helper to filter out Direct Penyaluran (Jalur Direct) from Input Proposal
  const isDirectProposal = (item: any) => {
    if (!item) return false;
    const numAgenda = typeof item.agendaNo === 'number' ? item.agendaNo : parseInt(String(item.agendaNo || item.agenda_no || ''), 10);
    
    // 1. Explicit proposal agenda: 1 - 89,999 (e.g. 1 - 3000) is STRICTLY Jalur Proposal
    if (!isNaN(numAgenda)) {
      if (numAgenda > 0 && numAgenda < 90000) {
        return false;
      }
      if (numAgenda === 0 || numAgenda >= 90000) {
        return true;
      }
    }

    const memoSource = String(item.memoSource || item.memo_source || '');
    const keterangan = String(item.keterangan || '');
    const catatan = String(item.catatan || '');
    const yangMengajukan = String(item.yangMengajukan || item.yang_mengajukan || '');
    const asalData = String(item.asal_data || item.asalData || '');

    return (
      memoSource === 'DIRECT_PENYALURAN' ||
      memoSource === 'MIGRASI_PENYALURAN' ||
      keterangan.includes('[DIRECT PENYALURAN]') ||
      catatan.includes('Direct Penyaluran') ||
      catatan.includes('Didaftarkan via Direct Penyaluran') ||
      yangMengajukan === 'Direct Penyaluran' ||
      asalData === 'Jalur Direct'
    );
  };

  // Hanya proposal berstatus Registrasi atau Scan Proposal (Non-Direct) yang masuk ke tabel Input Proposal
  const registrasiProposals = proposals.filter(p => 
    (p.status === 'Registrasi' || p.status === 'Scan_Proposal' || p.status === 'Scan Proposal') && !isDirectProposal(p)
  );
  const registrasiSurats = surats.filter(s => s.status === 'Registrasi');

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-slate-50">
      <Sidebar 
        activeMenu={activeMenu} 
        onMenuChange={setActiveMenu} 
        isOpen={isSidebarOpen} 
        onClose={() => setIsSidebarOpen(false)} 
        obsMenuEnabled={obsMenuEnabled}
      />
      
      <main key={fiscalYear} className="flex-1 flex flex-col h-full overflow-hidden relative w-full">
        <AnimatePresence>
          {showWorkspaceNotice && fiscalYear !== 2026 && (
            <motion.div
              initial={{ opacity: 0, x: 100 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: 100 }}
              className="fixed top-20 right-6 z-[100] flex flex-col gap-2 shrink-0 w-80 shadow-2xl"
            >
              <div className="p-4 rounded-xl flex items-start gap-3 border shadow-sm bg-amber-50 border-amber-200 text-amber-800">
                <CalendarDays className="size-5 shrink-0 text-amber-600" />
                <div className="flex-1">
                  <p className="text-sm font-bold mb-1">Mode Ruang Tahun {fiscalYear}</p>
                  <p className="text-xs font-medium leading-relaxed">
                    Data transaksi, RKAT, &amp; saldo terpisah dari tahun sebelumnya (Proposal/Surat/Pengajuan 2026 yang belum selesai tetap tampil untuk dilanjutkan).
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowWorkspaceNotice(false)}
                  className="shrink-0 p-1 hover:bg-black/5 rounded-md cursor-pointer"
                  title="Tutup notifikasi"
                >
                  <X className="size-3" />
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
        <div className="relative flex-1 flex flex-col overflow-hidden">
          {/* Desktop Floating Ruang Tahun & Notification Controls */}
          <div className="absolute top-4 right-6 z-50 hidden xl:flex items-center gap-1.5 bg-white/95 backdrop-blur-md border border-slate-200/80 shadow-lg shadow-slate-900/5 rounded-2xl px-2 py-1">
            <button
              type="button"
              onClick={() => setShowWorkspaceModal(true)}
              title="Ganti Ruang Tahun Anggaran"
              className={cn(
                "inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-extrabold transition-all cursor-pointer",
                fiscalYear !== 2026
                  ? "bg-amber-50 text-amber-900 border border-amber-200 hover:bg-amber-100"
                  : "bg-slate-50/80 text-slate-700 border border-slate-200/80 hover:bg-primary/10 hover:text-primary hover:border-primary/20"
              )}
            >
              <CalendarDays className={cn("size-3.5", fiscalYear !== 2026 ? "text-amber-600" : "text-primary")} />
              <span>Ruang {fiscalYear}</span>
              {currentWorkspace && !currentWorkspace.is_active && (
                <span className="size-1.5 rounded-full bg-amber-500" title="Mode Persiapan" />
              )}
              <ChevronDown className="size-3.5 text-slate-400" />
            </button>
            <div className="h-5 w-px bg-slate-200" />
            <NotificationBell />
          </div>

          {/* Mobile Header */}
          <header className="xl:hidden bg-white border-b border-primary/10 px-4 py-3 flex items-center justify-between shrink-0">
            <div className="flex items-center gap-2">
              <img src="/LogoBAZNASHUB.svg" className="size-10 object-contain" alt="BAZNAS Logo" />
              <span className="font-bold text-slate-900 text-sm">BAZNAS OPERATIONAL HUB</span>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setShowWorkspaceModal(true)}
                title="Ganti Ruang Tahun Anggaran"
                className={cn(
                  "inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-extrabold border transition-all cursor-pointer",
                  fiscalYear !== 2026
                    ? "bg-amber-50 text-amber-900 border-amber-200"
                    : "bg-slate-50 text-slate-700 border-slate-200"
                )}
              >
                <CalendarDays className={cn("size-3.5", fiscalYear !== 2026 ? "text-amber-600" : "text-primary")} />
                <span>{fiscalYear}</span>
                <ChevronDown className="size-3 text-slate-400" />
              </button>
              <NotificationBell />
              <button 
                onClick={() => setIsSidebarOpen(true)}
                className="p-2 bg-slate-50 text-slate-600 rounded-lg"
              >
                <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="4" x2="20" y1="12" y2="12"/><line x1="4" x2="20" y1="6" y2="6"/><line x1="4" x2="20" y1="18" y2="18"/></svg>
              </button>
            </div>
          </header>

        {activeMenu === 'Dashboard' ? (
          <ExecutiveDashboard />
        ) : activeMenu === 'Pengajuan Operasional' ? (
          <PengajuanOperasional />
        ) : activeMenu === 'Persetujuan Operasional' ? (
          <PersetujuanOperasional />
        ) : activeMenu === 'Laporan Kinerja' ? (
          <LaporanKinerja />
        ) : activeMenu === 'Input Proposal' ? (
          <InputProposalMemo 
            data={registrasiProposals} 
            allData={proposals}
            onUpdate={handleUpdateProposals} 
          />
        ) : activeMenu === 'Upload Proposal' ? (
          <UploadProposalHumas 
            data={registrasiProposals} 
            allData={proposals}
            onUpdate={handleUpdateProposals} 
          />
        ) : activeMenu === 'Input Surat' ? (
          <InputSurat 
            data={registrasiSurats}
            allData={surats}
            onUpdate={setSurats}
          />
        ) : activeMenu === 'Persetujuan Kabag Administrasi' ? (
          <ReviewKabag
            data={proposals}
            onUpdate={handleUpdateProposals}
            suratData={surats}
            onUpdateSurat={setSurats}
          />
        ) : activeMenu === 'Monitoring Tugas' ? (
          <MonitoringTugas 
            data={proposals}
            onUpdate={handleUpdateProposals}
          />
        ) : activeMenu === 'Tim Survei' ? (
          <TimSurvei
            data={proposals}
            onUpdate={handleUpdateProposals}
          />
        ) : activeMenu === 'Persetujuan Kepala Pelaksana' ? (
          <PersetujuanKepala
            data={proposals}
            onUpdate={handleUpdateProposals}
            suratData={surats}
            onUpdateSurat={setSurats}
          />
        ) : activeMenu === 'Persetujuan Ketua' ? (
          <ReviewPimpinan
            data={proposals}
            onUpdate={handleUpdateProposals}
            suratData={surats}
            onUpdateSurat={setSurats}
          />
        ) : activeMenu === 'Penentuan Nominal' ? (
          <PenentuanNominal
            data={proposals}
            onUpdate={handleUpdateProposals}
          />
        ) : activeMenu === 'Antrean Pencairan' ? (
          <AntreanPencairan
            data={proposals}
            onUpdate={handleUpdateProposals}
          />
        ) : activeMenu === 'Tracking Proposal' ? (
          <TrackingProposal data={proposals} onUpdate={handleUpdateProposals} />
        ) : activeMenu === 'Tracking Surat' ? (
          <TrackingSurat data={surats} onUpdate={handleUpdateSurats} />
        ) : activeMenu === 'Target RKAT' ? (
          <TargetRKAT proposals={proposals} onUpdate={handleUpdateProposals} />
        ) : activeMenu === 'Simulator Pencairan' ? (
          <SimulatorPencairan
            data={proposals}
            onUpdate={handleUpdateProposals}
          />
        ) : activeMenu === 'Pengaturan Keuangan' ? (
          <PengaturanKeuangan />
        ) : activeMenu === 'Pemindahan Dana' ? (
          <PemindahanDana />
        ) : activeMenu === 'Pengeluaran Manual' ? (
          <PengeluaranManual />

        ) : activeMenu === 'Jurnal Buku Besar' ? (
          <BukuBesar />
        ) : activeMenu === 'Catat Mutasi' ? (
          <CatatMutasi />
        ) : activeMenu === 'Rekonsiliasi Mutasi' ? (
          <RekonsiliasiMutasi />
        ) : activeMenu === 'Antrean SIMBA' ? (
          <AntreanSimba data={proposals} onUpdate={handleUpdateProposals} />
        ) : activeMenu === 'Realisasi Bantuan' ? (
          <RealisasiBantuan data={proposals} onUpdate={handleUpdateProposals} />
        ) : activeMenu === 'Antrean Arsip' ? (
          <AntreanArsip data={proposals} onUpdate={handleUpdateProposals} />
        ) : activeMenu === 'Program & Kegiatan' ? (
          <PilarProgram />
        ) : activeMenu === 'Data Mustahik' ? (
          <DataMustahik />
        ) : activeMenu === 'Data Muzakki' ? (
          <DataMuzakki onNavigate={setActiveMenu} />
        ) : activeMenu === 'Penerimaan ZIS' ? (
          <PenerimaanZis />
        ) : activeMenu === 'Penyaluran ZIS' ? (
          <PenyaluranZis />
        ) : activeMenu === 'Penerimaan Bank Jateng' ? (
          <PenerimaanBankJateng />
        ) : activeMenu === 'Identifikasi Mutasi' ? (
          <IdentifikasiMutasi />
        ) : activeMenu === 'Database UPZ' ? (
          <DatabaseUPZ />
        ) : activeMenu === 'User Management' ? (
          <UserManagement />
        ) : activeMenu === 'Parameter Sistem' ? (
          <ParameterSistem onObsMenuToggle={setObsMenuEnabled} />
        ) : activeMenu === 'Off-Balancing' ? (
          <OffBalancing 
            data={proposals}
            onUpdate={handleUpdateProposals}
          />
        ) : activeMenu === 'Pelaporan OBS' ? (
          <SurveiObs 
            data={proposals}
            onUpdate={handleUpdateProposals}
          />
        ) : activeMenu === 'Ganti Password' ? (
          <GantiPassword />
        ) : (
          <div className="flex-1 overflow-y-auto p-8 flex flex-col items-center justify-center text-slate-400">
            <svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1" strokeLinecap="round" strokeLinejoin="round" className="mb-4 opacity-50"><path d="m16 16 3-8 3 8c-.87.65-1.92 1-3 1s-2.13-.35-3-1Z"/><path d="m2 16 3-8 3 8c-.87.65-1.92 1-3 1s-2.13-.35-3-1Z"/><path d="M7 21h10"/><path d="M12 3v18"/><path d="M3 7h2c2 0 5-1 7-2 2 1 5 2 7 2h2"/></svg>
            <h2 className="text-xl font-bold text-slate-600 mb-2">Modul {activeMenu}</h2>
            <p className="text-sm">Halaman ini masih dalam tahap pengembangan.</p>
          </div>
        )}
        </div>
      </main>
      <WorkspaceManagerModal
        isOpen={showWorkspaceModal}
        onClose={() => setShowWorkspaceModal(false)}
      />
    </div>
  );
}

export default App;
