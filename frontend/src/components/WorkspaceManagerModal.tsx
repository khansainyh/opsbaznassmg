import { useState, useEffect, useRef } from 'react';
import axios from 'axios';
import {
  X,
  Plus,
  Calendar,
  Lock,
  Unlock,
  RefreshCw,
  ArrowRightLeft,
  CheckCircle2,
  AlertCircle,
  ChevronDown,
  Check,
  SlidersHorizontal,
} from 'lucide-react';
import { useFiscalYear } from '@/src/context/FiscalYearContext';
import { cn } from '@/src/lib/utils';

const getErrorMessage = (err: unknown, fallback: string): string => {
  if (axios.isAxiosError<{ message?: string }>(err)) {
    return err.response?.data?.message || fallback;
  }
  return fallback;
};

interface WorkspaceManagerModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export default function WorkspaceManagerModal({ isOpen, onClose }: WorkspaceManagerModalProps) {
  const {
    fiscalYear,
    workspaces,
    canManageWorkspaces,
    setFiscalYear,
    createWorkspace,
    toggleWorkspaceActive,
    syncWorkspaceTemplates,
    carryForwardBalances,
  } = useFiscalYear();

  const nextSuggestedYear = Math.max(2027, ...workspaces.map((w) => w.year + 1));
  const [selectedYear, setSelectedYear] = useState<number>(fiscalYear);
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  const [newYear, setNewYear] = useState<string>(String(nextSuggestedYear));
  const [newLabel, setNewLabel] = useState<string>(`Tahun Anggaran ${nextSuggestedYear}`);
  const [openToAllOnCreate, setOpenToAllOnCreate] = useState<boolean>(false);
  const [submitting, setSubmitting] = useState(false);
  const [busyYear, setBusyYear] = useState<number | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    if (isOpen) {
      setSelectedYear(fiscalYear);
      setIsDropdownOpen(false);
      setFeedback(null);
    }
  }, [isOpen, fiscalYear]);

  useEffect(() => {
    if (!isDropdownOpen) return;
    const handleClickOutside = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isDropdownOpen]);

  if (!isOpen) return null;

  const selectedWorkspace =
    workspaces.find((w) => w.year === selectedYear) ||
    workspaces[0] || { year: fiscalYear, label: `Tahun Anggaran ${fiscalYear}`, is_active: true };

  const handleApplyWorkspace = () => {
    if (selectedYear !== fiscalYear) {
      setFiscalYear(selectedYear);
    }
    onClose();
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsedYear = parseInt(newYear, 10);
    if (isNaN(parsedYear) || parsedYear < 2020 || parsedYear > 2100) {
      setFeedback({ type: 'error', text: 'Masukkan tahun yang valid (contoh: 2027).' });
      return;
    }

    setSubmitting(true);
    setFeedback(null);
    try {
      await createWorkspace(parsedYear, newLabel.trim() || `Tahun Anggaran ${parsedYear}`, openToAllOnCreate);
      setFiscalYear(parsedYear);
      setSelectedYear(parsedYear);
      setFeedback({
        type: 'success',
        text: `Ruang Tahun ${parsedYear} berhasil dibuat dan langsung aktif.`,
      });
      const next = parsedYear + 1;
      setNewYear(String(next));
      setNewLabel(`Tahun Anggaran ${next}`);
    } catch (err: unknown) {
      setFeedback({
        type: 'error',
        text: getErrorMessage(err, 'Gagal membuat ruang tahun baru.'),
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleActive = async (year: number, currentActive: boolean) => {
    setBusyYear(year);
    setFeedback(null);
    try {
      await toggleWorkspaceActive(year, !currentActive);
      setFeedback({
        type: 'success',
        text: !currentActive
          ? `Ruang ${year} kini dibuka untuk semua role.`
          : `Ruang ${year} kini dibatasi hanya untuk Super Admin & Pelaporan.`,
      });
    } catch (err: unknown) {
      setFeedback({
        type: 'error',
        text: getErrorMessage(err, 'Gagal mengubah status akses ruang.'),
      });
    } finally {
      setBusyYear(null);
    }
  };

  const handleSyncTemplates = async (year: number) => {
    setBusyYear(year);
    setFeedback(null);
    try {
      const msg = await syncWorkspaceTemplates(year, 2026);
      setFeedback({ type: 'success', text: msg });
    } catch (err: unknown) {
      setFeedback({
        type: 'error',
        text: getErrorMessage(err, 'Gagal menyinkronkan template.'),
      });
    } finally {
      setBusyYear(null);
    }
  };

  const handleCarryForward = async (targetYear: number) => {
    const sourceYear = targetYear - 1;
    if (
      !window.confirm(
        `Salin saldo akhir rekening bank dari Ruang ${sourceYear} menjadi saldo awal di Ruang ${targetYear}?`
      )
    ) {
      return;
    }
    setBusyYear(targetYear);
    setFeedback(null);
    try {
      const msg = await carryForwardBalances(targetYear, sourceYear);
      setFeedback({ type: 'success', text: msg });
    } catch (err: unknown) {
      setFeedback({
        type: 'error',
        text: getErrorMessage(err, 'Gagal menyalin saldo bank.'),
      });
    } finally {
      setBusyYear(null);
    }
  };

  return (
    <div className="fixed inset-0 z-[120] flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-slate-900/60 backdrop-blur-sm" onClick={onClose} />
      <div
        className={cn(
          'relative bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-h-[90vh] flex flex-col overflow-hidden',
          canManageWorkspaces ? 'max-w-2xl' : 'max-w-md'
        )}
      >
        {/* Header */}
        <div className="p-5 border-b border-slate-100 flex items-center justify-between bg-slate-50/70 shrink-0">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-primary/10 text-primary">
              <Calendar className="size-5" />
            </div>
            <div>
              <h3 className="text-base font-black text-slate-900">Ruang Tahun Anggaran</h3>
              <p className="text-xs text-slate-500">
                {canManageWorkspaces
                  ? 'Pilih ruang aktif atau buat dan atur ruang tahun anggaran baru.'
                  : 'Pilih ruang tahun anggaran yang ingin dibuka.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
          >
            <X className="size-5" />
          </button>
        </div>

        {/* Workspace Switcher Top Block (kept outside scroll so dropdown menu never clips) */}
        <div className="p-5 border-b border-slate-100 bg-white space-y-3 shrink-0 relative z-30">
          <div className="flex items-center justify-between">
            <label className="text-[10px] font-black text-slate-400 uppercase tracking-wider">
              Pilih Ruang Tahun Aktif
            </label>
            <span className="text-[11px] font-semibold text-slate-500">
              Sedang di ruang <span className="font-black text-slate-800">{fiscalYear}</span>
            </span>
          </div>

          <div className="flex flex-col sm:flex-row gap-2.5">
            {/* Custom Styled Dropdown matching app design */}
            <div className="relative flex-1" ref={dropdownRef}>
              <button
                type="button"
                onClick={() => setIsDropdownOpen((prev) => !prev)}
                className={cn(
                  'w-full bg-white border rounded-xl py-2.5 px-3.5 flex items-center justify-between text-xs font-semibold shadow-xs transition-all text-left outline-none cursor-pointer',
                  isDropdownOpen
                    ? 'border-primary ring-2 ring-primary/20'
                    : 'border-slate-200 hover:border-slate-300'
                )}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span className="font-mono text-primary font-black bg-primary/5 px-2 py-0.5 rounded border border-primary/15 shrink-0">
                    {selectedWorkspace.year}
                  </span>
                  <span className="text-slate-800 font-bold truncate">
                    {selectedWorkspace.label}
                  </span>
                  <span
                    className={cn(
                      'text-[10px] font-bold px-2 py-0.5 rounded-full border shrink-0',
                      selectedWorkspace.is_active
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                        : 'bg-amber-50 text-amber-700 border-amber-200'
                    )}
                  >
                    {selectedWorkspace.is_active ? 'Aktif' : 'Persiapan'}
                  </span>
                </div>
                <ChevronDown
                  className={cn(
                    'size-4 text-slate-400 shrink-0 ml-2 transition-transform duration-200',
                    isDropdownOpen && 'rotate-180'
                  )}
                />
              </button>

              {isDropdownOpen && (
                <div className="absolute left-0 right-0 mt-1.5 bg-white border border-slate-200 rounded-2xl shadow-2xl overflow-hidden z-50 animate-in fade-in zoom-in-95 duration-150">
                  <div className="px-3.5 py-2 border-b border-slate-100 bg-slate-50/70 flex items-center justify-between">
                    <span className="text-[10px] font-black text-slate-400 uppercase tracking-wider">
                      Daftar Ruang Tersedia
                    </span>
                    <span className="text-[10px] font-bold text-slate-400">
                      {workspaces.length} ruang
                    </span>
                  </div>
                  <div className="p-1.5 max-h-56 overflow-y-auto custom-scrollbar divide-y divide-slate-100/60">
                    {workspaces.map((ws) => {
                      const isPicked = ws.year === selectedYear;
                      const isCurrent = ws.year === fiscalYear;
                      return (
                        <button
                          key={ws.year}
                          type="button"
                          onClick={() => {
                            setSelectedYear(ws.year);
                            setIsDropdownOpen(false);
                          }}
                          className={cn(
                            'w-full text-left px-3 py-2.5 rounded-xl flex items-center justify-between gap-2 transition-colors cursor-pointer',
                            isPicked
                              ? 'bg-primary/5 text-primary'
                              : 'hover:bg-slate-50 text-slate-700'
                          )}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span
                              className={cn(
                                'font-mono text-xs font-black px-2 py-0.5 rounded border shrink-0',
                                isPicked
                                  ? 'bg-primary text-white border-primary'
                                  : 'bg-slate-100 text-slate-700 border-slate-200'
                              )}
                            >
                              {ws.year}
                            </span>
                            <div className="min-w-0">
                              <p className="text-xs font-bold text-slate-800 truncate">{ws.label}</p>
                              <p className="text-[10px] font-medium text-slate-400">
                                {ws.is_active
                                  ? 'Terbuka untuk semua role'
                                  : 'Khusus Super Admin & Pelaporan'}
                                {isCurrent ? ' · Ruang saat ini' : ''}
                              </p>
                            </div>
                          </div>
                          {isPicked && <Check className="size-4 text-primary shrink-0" />}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={handleApplyWorkspace}
              className={cn(
                'px-4 py-2.5 rounded-xl text-xs font-black uppercase tracking-wider transition-all shrink-0 cursor-pointer',
                selectedYear === fiscalYear
                  ? 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  : 'bg-primary hover:bg-primary/90 text-white shadow-sm shadow-primary/20'
              )}
            >
              {selectedYear === fiscalYear ? 'Tutup' : `Masuk ${selectedYear}`}
            </button>
          </div>

          {selectedYear > 2026 && (
            <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200/80 rounded-xl px-3 py-2 font-medium">
              Proposal, Surat, dan Pengajuan Operasional tahun sebelumnya yang belum selesai tetap tampil di ruang {selectedYear} untuk dilanjutkan.
            </p>
          )}
        </div>

        {/* Management Area (Super Admin & Pelaporan Only) */}
        {canManageWorkspaces && (
          <div className="p-5 overflow-y-auto custom-scrollbar space-y-5 bg-slate-50/40">
            {feedback && (
              <div
                className={cn(
                  'p-3.5 rounded-xl border text-xs font-semibold flex items-center gap-2.5',
                  feedback.type === 'success'
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                    : 'bg-rose-50 border-rose-200 text-rose-800'
                )}
              >
                {feedback.type === 'success' ? (
                  <CheckCircle2 className="size-4 shrink-0" />
                ) : (
                  <AlertCircle className="size-4 shrink-0" />
                )}
                <span>{feedback.text}</span>
              </div>
            )}

            {/* Create New Workspace Form */}
            <form
              onSubmit={handleCreate}
              className="p-4 rounded-xl border border-primary/15 bg-white shadow-xs space-y-3"
            >
              <h4 className="text-xs font-black text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                <SlidersHorizontal className="size-3.5 text-primary" /> Buat Ruang Tahun Baru
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="text-[11px] font-bold text-slate-600 block mb-1">Tahun</label>
                  <input
                    type="number"
                    min={2020}
                    max={2100}
                    value={newYear}
                    onChange={(e) => {
                      setNewYear(e.target.value);
                      setNewLabel(`Tahun Anggaran ${e.target.value}`);
                    }}
                    className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl font-bold text-slate-900 focus:bg-white focus:outline-none focus:border-primary"
                    required
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="text-[11px] font-bold text-slate-600 block mb-1">Label Ruang</label>
                  <input
                    type="text"
                    value={newLabel}
                    onChange={(e) => setNewLabel(e.target.value)}
                    placeholder="Contoh: Tahun Anggaran 2027"
                    className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl font-medium text-slate-900 focus:bg-white focus:outline-none focus:border-primary"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <label className="inline-flex items-center gap-2 text-xs text-slate-700 font-medium cursor-pointer">
                  <input
                    type="checkbox"
                    checked={openToAllOnCreate}
                    onChange={(e) => setOpenToAllOnCreate(e.target.checked)}
                    className="rounded border-slate-300 text-primary focus:ring-primary"
                  />
                  <span>Langsung buka ruang ini untuk semua role</span>
                </label>

                <button
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-2 bg-primary hover:bg-primary/90 disabled:opacity-50 text-white text-xs font-black uppercase tracking-wider rounded-xl transition-colors flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus className="size-3.5" />
                  {submitting ? 'Membuat Ruang...' : `Buat Ruang ${newYear || ''}`}
                </button>
              </div>
              <p className="text-[11px] text-slate-500 leading-relaxed">
                Ruang baru menyalin Program, COA, Bank, Mapping, dan Parameter dari 2026 dengan{' '}
                <strong>RKAT &amp; saldo awal 0</strong> serta penomoran reset dari 1. User, UPZ/SK, Mustahik, dan Muzakki tetap sinkron.
              </p>
            </form>

            {/* Manage Existing Workspaces */}
            <div className="space-y-2">
              <h4 className="text-[11px] font-black text-slate-500 uppercase tracking-wider">
                Kelola Akses &amp; Sinkronisasi Ruang
              </h4>
              <div className="space-y-2">
                {workspaces.map((ws) => {
                  const isCurrent = ws.year === fiscalYear;
                  const isBusy = busyYear === ws.year;
                  return (
                    <div
                      key={ws.year}
                      className={cn(
                        'p-3.5 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-colors bg-white',
                        isCurrent ? 'border-primary/40 ring-1 ring-primary/10' : 'border-slate-200'
                      )}
                    >
                      <div className="space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-black text-slate-900">{ws.year}</span>
                          <span className="text-xs font-semibold text-slate-600">— {ws.label}</span>
                          {isCurrent && (
                            <span className="px-2 py-0.5 rounded-full bg-primary text-white text-[10px] font-black uppercase tracking-wider">
                              Aktif
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] font-semibold">
                          {ws.is_active ? (
                            <span className="text-emerald-700 inline-flex items-center gap-1">
                              <Unlock className="size-3" /> Terbuka untuk semua role
                            </span>
                          ) : (
                            <span className="text-amber-700 inline-flex items-center gap-1">
                              <Lock className="size-3" /> Khusus Super Admin &amp; Pelaporan
                            </span>
                          )}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        {ws.year > 2026 && (
                          <>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleToggleActive(ws.year, ws.is_active)}
                              className={cn(
                                'px-2.5 py-1.5 rounded-lg text-[11px] font-bold border transition-colors cursor-pointer',
                                ws.is_active
                                  ? 'bg-amber-50 hover:bg-amber-100 text-amber-800 border-amber-200'
                                  : 'bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border-emerald-200'
                              )}
                            >
                              {ws.is_active ? 'Batasi Akses' : 'Buka Semua Role'}
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleSyncTemplates(ws.year)}
                              title="Salin program/COA/mapping baru dari 2026 tanpa menimpa RKAT/saldo yang sudah ada"
                              className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 transition-colors cursor-pointer"
                            >
                              <RefreshCw className={cn('size-3.5', isBusy && 'animate-spin')} />
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleCarryForward(ws.year)}
                              title={`Salin saldo akhir bank ${ws.year - 1} ke ${ws.year}`}
                              className="px-2.5 py-1.5 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 text-[11px] font-bold inline-flex items-center gap-1 transition-colors cursor-pointer"
                            >
                              <ArrowRightLeft className="size-3" />
                              Saldo {ws.year - 1}
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
