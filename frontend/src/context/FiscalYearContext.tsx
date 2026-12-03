import { createContext, useContext, useState, useEffect, useCallback, ReactNode } from 'react';
import axios from 'axios';
import { useAuth } from './AuthContext';

export interface FiscalWorkspace {
  year: number;
  label: string;
  is_active: boolean;
  is_locked: boolean;
}

interface FiscalYearContextType {
  fiscalYear: number;
  workspaces: FiscalWorkspace[];
  loadingWorkspaces: boolean;
  canManageWorkspaces: boolean;
  setFiscalYear: (year: number) => void;
  refreshWorkspaces: () => Promise<void>;
  createWorkspace: (year: number, label?: string, isActive?: boolean) => Promise<FiscalWorkspace>;
  toggleWorkspaceActive: (year: number, isActive: boolean) => Promise<void>;
  syncWorkspaceTemplates: (year: number, sourceYear?: number) => Promise<string>;
  carryForwardBalances: (targetYear: number, sourceYear?: number) => Promise<string>;
}

const DEFAULT_YEAR = 2026;
const STORAGE_KEY = 'baznas_fiscal_year';
const MANAGER_ROLES = new Set(['Super_Admin', 'Kabag_Pelaporan', 'Staf_Pelaporan']);

const FiscalYearContext = createContext<FiscalYearContextType | undefined>(undefined);

function getSavedYear(): number {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    const parsed = saved ? parseInt(saved, 10) : DEFAULT_YEAR;
    if (!isNaN(parsed) && parsed >= 2020 && parsed <= 2100) {
      return parsed;
    }
  } catch {
    // ignore storage errors
  }
  return DEFAULT_YEAR;
}

// Ensure axios always has an initial X-Fiscal-Year header synchronously before child effects run
axios.defaults.headers.common['X-Fiscal-Year'] = String(getSavedYear());

export const FiscalYearProvider = ({ children }: { children: ReactNode }) => {
  const { user, token, isAuthenticated } = useAuth();
  const [fiscalYear, setFiscalYearState] = useState<number>(getSavedYear);
  const [workspaces, setWorkspaces] = useState<FiscalWorkspace[]>([
    { year: DEFAULT_YEAR, label: `Tahun Anggaran ${DEFAULT_YEAR}`, is_active: true, is_locked: false },
  ]);
  const [loadingWorkspaces, setLoadingWorkspaces] = useState<boolean>(false);

  const canManageWorkspaces = Boolean(user?.role && MANAGER_ROLES.has(user.role));

  // Keep axios default headers & interceptor always synced with current fiscalYear + auth info
  useEffect(() => {
    axios.defaults.headers.common['X-Fiscal-Year'] = String(fiscalYear);
    if (token) {
      axios.defaults.headers.common['Authorization'] = `Bearer ${token}`;
    } else {
      delete axios.defaults.headers.common['Authorization'];
    }
    if (user?.role) {
      axios.defaults.headers.common['X-User-Role'] = user.role;
    } else {
      delete axios.defaults.headers.common['X-User-Role'];
    }
  }, [fiscalYear, token, user?.role]);

  const setFiscalYear = useCallback((year: number) => {
    axios.defaults.headers.common['X-Fiscal-Year'] = String(year);
    try {
      localStorage.setItem(STORAGE_KEY, String(year));
    } catch {
      // ignore
    }
    setFiscalYearState(year);
  }, []);

  const refreshWorkspaces = useCallback(async () => {
    if (!isAuthenticated) return;
    setLoadingWorkspaces(true);
    try {
      const res = await axios.get('/api/workspaces', {
        params: user?.role ? { role: user.role } : undefined,
      });
      const rawList = res.data?.data;
      const list: FiscalWorkspace[] = Array.isArray(rawList)
        ? rawList.filter((w): w is FiscalWorkspace => Boolean(w && typeof w.year === 'number'))
        : [];
      if (list.length > 0) {
        setWorkspaces(list);
        // If user's active fiscalYear isn't visible/allowed anymore, fallback to first visible workspace
        setFiscalYearState((prev) => {
          const exists = list.some((w) => w.year === prev);
          if (!exists) {
            const fallback = list.find((w) => w.year === DEFAULT_YEAR)?.year || list[0].year;
            axios.defaults.headers.common['X-Fiscal-Year'] = String(fallback);
            try {
              localStorage.setItem(STORAGE_KEY, String(fallback));
            } catch {
              // ignore
            }
            return fallback;
          }
          return prev;
        });
      }
    } catch (err) {
      console.error('Failed to fetch fiscal workspaces:', err);
    } finally {
      setLoadingWorkspaces(false);
    }
  }, [isAuthenticated, user?.role]);

  useEffect(() => {
    refreshWorkspaces();
  }, [refreshWorkspaces]);

  const createWorkspace = useCallback(
    async (year: number, label?: string, isActive: boolean = false): Promise<FiscalWorkspace> => {
      const res = await axios.post('/api/workspaces', {
        year,
        label: label || `Tahun Anggaran ${year}`,
        is_active: isActive,
        sourceYear: DEFAULT_YEAR,
      });
      await refreshWorkspaces();
      return res.data.data;
    },
    [refreshWorkspaces]
  );

  const toggleWorkspaceActive = useCallback(
    async (year: number, isActive: boolean): Promise<void> => {
      await axios.patch(`/api/workspaces/${year}`, { is_active: isActive });
      await refreshWorkspaces();
    },
    [refreshWorkspaces]
  );

  const syncWorkspaceTemplates = useCallback(
    async (year: number, sourceYear: number = DEFAULT_YEAR): Promise<string> => {
      const res = await axios.post(`/api/workspaces/${year}/sync-templates`, { sourceYear });
      return res.data?.message || 'Template berhasil disinkronkan.';
    },
    []
  );

  const carryForwardBalances = useCallback(
    async (targetYear: number, sourceYear: number = targetYear - 1): Promise<string> => {
      const res = await axios.post(`/api/workspaces/${targetYear}/carry-forward-balances`, { sourceYear });
      return res.data?.message || 'Saldo bank berhasil disalin.';
    },
    []
  );

  return (
    <FiscalYearContext.Provider
      value={{
        fiscalYear,
        workspaces,
        loadingWorkspaces,
        canManageWorkspaces,
        setFiscalYear,
        refreshWorkspaces,
        createWorkspace,
        toggleWorkspaceActive,
        syncWorkspaceTemplates,
        carryForwardBalances,
      }}
    >
      {children}
    </FiscalYearContext.Provider>
  );
};

// eslint-disable-next-line react-refresh/only-export-components
export const useFiscalYear = () => {
  const ctx = useContext(FiscalYearContext);
  if (!ctx) {
    throw new Error('useFiscalYear must be used within a FiscalYearProvider');
  }
  return ctx;
};
