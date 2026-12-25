import {
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  Download,
  ExternalLink,
  FileText,
  Printer,
  RefreshCw,
  Save,
  ShieldCheck,
} from 'lucide-react';
import {useEffect, useMemo, useState} from 'react';
import {apiFetch} from '../../lib/apiClient';
import {formatRupiah, toSafeCsvCell} from '../../lib/storeData';
import type {
  CashierShift,
  DivisionRole,
  Order,
  OwnerApprovalRequest,
  StoreSettings,
  TrialRecord,
} from '../../types/store';

interface ExecutionV12PanelProps {
  role: DivisionRole;
  actorName: string;
  settings: StoreSettings | null;
  orders: Order[];
  shifts: CashierShift[];
  approvalRequests?: OwnerApprovalRequest[];
  trialRecords: TrialRecord[];
  authToken: string;
  onRefresh: () => Promise<void>;
  defaultExpanded?: boolean;
  initialSubTab?: 'plan' | 'closing' | 'log';
}

interface TrialDayDef {
  dateKey: string;
  label: string;
}

const TRIAL_DAYS: TrialDayDef[] = [
  {dateKey: '2026-12-26', label: '26/12'},
  {dateKey: '2026-12-27', label: '27/12'},
  {dateKey: '2026-12-28', label: '28/12'},
  {dateKey: '2026-12-29', label: '29/12'},
  {dateKey: '2026-12-30', label: '30/12'},
  {dateKey: '2026-12-31', label: '31/12'},
  {dateKey: '2027-01-01', label: '01/01'},
  {dateKey: '2027-01-02', label: '02/01'},
  {dateKey: '2027-01-03', label: '03/01'},
  {dateKey: '2027-01-04', label: '04/01'},
  {dateKey: '2027-01-05', label: '05/01'},
  {dateKey: '2027-01-06', label: '06/01'},
  {dateKey: '2027-01-07', label: '07/01'},
  {dateKey: '2027-01-08', label: '08/01'},
];

const PLAN_STEPS: {
  key: 'step1Done' | 'step2Done' | 'step3Done' | 'step4Done' | 'step5Done' | 'step6Done';
  order: number;
  when: string;
  action: string;
  owner: string;
}[] = [
  {
    key: 'step1Done',
    order: 1,
    when: '26/12',
    action: 'Tetapkan aturan kasbon dan kontak cadangan (tabel di bawah).',
    owner: 'Pemilik',
  },
  {
    key: 'step2Done',
    order: 2,
    when: '26/12',
    action:
      'Uji akun Kasir: tombol Terima Setoran COD dan antrean batal pesanan LUNAS (pakai data uji bila ada; jangan setujui pembatalan pesanan asli).',
    owner: 'Pemilik + Kasir',
  },
  {
    key: 'step3Done',
    order: 3,
    when: '26/12',
    action: 'Jelaskan alur ke tim, tempel diagram di meja kasir, siapkan amplop COD.',
    owner: 'Pemilik',
  },
  {
    key: 'step4Done',
    order: 4,
    when: '26/12 - 08/01',
    action: 'Uji coba: isi lembar tutup kas dan log setiap hari.',
    owner: 'Kasir + Keuangan',
  },
  {
    key: 'step5Done',
    order: 5,
    when: '01/01',
    action: 'Tinjau minggu pertama, perbaiki yang menghambat.',
    owner: 'Pemilik + tim',
  },
  {
    key: 'step6Done',
    order: 6,
    when: '09/01',
    action: 'Putuskan: sahkan v1.2, revisi, dan daftar fitur aplikasi yang perlu dibuat.',
    owner: 'Pemilik',
  },
];

interface ClosingDraft {
  posExpected: string;
  posActual: string;
  codExpected: string;
  codActual: string;
  paraf1: string;
  paraf2: string;
  note: string;
}

interface LogDraft {
  codLateNote: string;
  stockDiffNote: string;
  pendingApprovalNote: string;
  staffIssueNote: string;
}

function toLocalDateKey(iso?: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

function downloadCsv(filename: string, header: string[], rows: (string | number)[][]) {
  const csvContent = [
    header.map((c) => toSafeCsvCell(c)).join(','),
    ...rows.map((r) => r.map((c) => toSafeCsvCell(c)).join(',')),
  ].join('\n');
  const blob = new Blob([csvContent], {type: 'text/csv;charset=utf-8;'});
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

function parseOptionalNumber(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const num = Number(trimmed);
  if (!Number.isFinite(num) || num < 0) return null;
  return Math.round(num);
}

export function ExecutionV12Panel({
  role,
  actorName,
  settings,
  orders,
  shifts,
  approvalRequests = [],
  trialRecords,
  authToken,
  onRefresh,
  defaultExpanded = true,
  initialSubTab = 'plan',
}: ExecutionV12PanelProps) {
  const isManager = role === 'PEMILIK' || role === 'DIREKTUR';
  const [expanded, setExpanded] = useState(defaultExpanded);
  const [subTab, setSubTab] = useState<'plan' | 'closing' | 'log'>(initialSubTab);
  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  // Saved record maps
  const recordById = useMemo(() => {
    const map = new Map<string, TrialRecord>();
    for (const r of trialRecords) {
      map.set(r.id, r);
    }
    return map;
  }, [trialRecords]);

  // Step 1..6 plan state
  const planRecord = recordById.get('plan_v1_2');
  const [planSteps, setPlanSteps] = useState<Record<string, boolean>>({
    step1Done: Boolean(planRecord?.step1Done),
    step2Done: Boolean(planRecord?.step2Done),
    step3Done: Boolean(planRecord?.step3Done),
    step4Done: Boolean(planRecord?.step4Done),
    step5Done: Boolean(planRecord?.step5Done),
    step6Done: Boolean(planRecord?.step6Done),
  });
  const [decisionNote, setDecisionNote] = useState(planRecord?.decisionNote || '');
  const [savingPlan, setSavingPlan] = useState(false);

  // Policy rules state (Owner/Director updates store/private)
  const [policyLimit, setPolicyLimit] = useState(String(settings?.defaultKasbonLimit ?? 200000));
  const [policyDueDays, setPolicyDueDays] = useState(String(settings?.kasbonDueDays ?? 14));
  const [policyOverdueApproval, setPolicyOverdueApproval] = useState(
    settings?.requireApprovalForOverdueKasbon !== false
  );
  const [policyReportDiscrepancy, setPolicyReportDiscrepancy] = useState(
    settings?.reportAnyCashDiscrepancy !== false
  );
  const [backupOwnerName, setBackupOwnerName] = useState(settings?.backupOwnerName || '');
  const [backupOwnerPhone, setBackupOwnerPhone] = useState(settings?.backupOwnerPhone || '');
  const [savingPolicy, setSavingPolicy] = useState(false);

  // Daily closing drafts & saving state
  const [closingDrafts, setClosingDrafts] = useState<Record<string, ClosingDraft>>({});
  const [savingClosingKey, setSavingClosingKey] = useState<string | null>(null);

  // 14-day trial log drafts & saving state
  const [logDrafts, setLogDrafts] = useState<Record<string, LogDraft>>({});
  const [savingLogKey, setSavingLogKey] = useState<string | null>(null);

  useEffect(() => {
    const rec = recordById.get('plan_v1_2');
    setPlanSteps({
      step1Done: Boolean(rec?.step1Done),
      step2Done: Boolean(rec?.step2Done),
      step3Done: Boolean(rec?.step3Done),
      step4Done: Boolean(rec?.step4Done),
      step5Done: Boolean(rec?.step5Done),
      step6Done: Boolean(rec?.step6Done),
    });
    setDecisionNote(rec?.decisionNote || '');
  }, [recordById]);

  useEffect(() => {
    if (!settings) return;
    setPolicyLimit(String(settings.defaultKasbonLimit ?? 200000));
    setPolicyDueDays(String(settings.kasbonDueDays ?? 14));
    setPolicyOverdueApproval(settings.requireApprovalForOverdueKasbon !== false);
    setPolicyReportDiscrepancy(settings.reportAnyCashDiscrepancy !== false);
    setBackupOwnerName(settings.backupOwnerName || '');
    setBackupOwnerPhone(settings.backupOwnerPhone || '');
  }, [settings]);

  useEffect(() => {
    const nextClosing: Record<string, ClosingDraft> = {};
    const nextLogs: Record<string, LogDraft> = {};
    for (const day of TRIAL_DAYS) {
      const c = recordById.get(`close_${day.dateKey}`);
      nextClosing[day.dateKey] = {
        posExpected: c && typeof c.posExpected === 'number' ? String(c.posExpected) : '',
        posActual: c && typeof c.posActual === 'number' ? String(c.posActual) : '',
        codExpected: c && typeof c.codExpected === 'number' ? String(c.codExpected) : '',
        codActual: c && typeof c.codActual === 'number' ? String(c.codActual) : '',
        paraf1: c?.paraf1 || '',
        paraf2: c?.paraf2 || '',
        note: c?.note || '',
      };
      const l = recordById.get(`log_${day.dateKey}`);
      nextLogs[day.dateKey] = {
        codLateNote: l?.codLateNote || '',
        stockDiffNote: l?.stockDiffNote || '',
        pendingApprovalNote: l?.pendingApprovalNote || '',
        staffIssueNote: l?.staffIssueNote || '',
      };
    }
    setClosingDrafts(nextClosing);
    setLogDrafts(nextLogs);
  }, [recordById]);

  // Compute live POS & COD expected totals by date from orders & shifts
  const systemDailyTotals = useMemo(() => {
    const totals = new Map<string, {posExpected: number; codExpected: number}>();
    for (const sh of shifts) {
      const key = toLocalDateKey(sh.openedAt);
      if (!key) continue;
      const cur = totals.get(key) || {posExpected: 0, codExpected: 0};
      cur.posExpected += Math.max(0, Number(sh.expectedCash || sh.openingCash || 0));
      totals.set(key, cur);
    }
    for (const ord of orders) {
      if (ord.status === 'DIBATALKAN') continue;
      if (ord.source === 'POS' && ord.paymentMethod === 'TUNAI') {
        const key = toLocalDateKey(ord.createdAt);
        const hasShift = shifts.some((sh) => toLocalDateKey(sh.openedAt) === key);
        if (!hasShift) {
          const cur = totals.get(key) || {posExpected: 0, codExpected: 0};
          cur.posExpected += Math.max(0, Number(ord.total || 0));
          totals.set(key, cur);
        }
      }
      if (ord.deliveryMethod === 'cod' && ord.paymentMethod === 'COD' && ord.codSettledAt) {
        const key = toLocalDateKey(ord.codSettledAt);
        const cur = totals.get(key) || {posExpected: 0, codExpected: 0};
        cur.codExpected += Math.max(0, Number(ord.total || 0));
        totals.set(key, cur);
      }
    }
    return totals;
  }, [orders, shifts]);

  const liveUnsettledCodCount = useMemo(
    () =>
      orders.filter(
        (o) =>
          o.deliveryMethod === 'cod' &&
          o.paymentMethod === 'COD' &&
          o.status === 'SELESAI' &&
          !o.codSettledAt
      ).length,
    [orders]
  );

  const livePendingApprovalsCount = useMemo(
    () => approvalRequests.filter((a) => a.status === 'MENUNGGU').length,
    [approvalRequests]
  );

  const completedStepCount = PLAN_STEPS.filter((s) => Boolean(planSteps[s.key])).length;
  const filledClosingCount = TRIAL_DAYS.filter((d) => {
    const rec = recordById.get(`close_${d.dateKey}`);
    return Boolean(rec && (rec.posActual != null || rec.codActual != null || rec.paraf1 || rec.paraf2));
  }).length;
  const filledLogCount = TRIAL_DAYS.filter((d) => {
    const rec = recordById.get(`log_${d.dateKey}`);
    return Boolean(
      rec && (rec.codLateNote || rec.stockDiffNote || rec.pendingApprovalNote || rec.staffIssueNote)
    );
  }).length;

  const handleSavePlan = async () => {
    if (!isManager) return;
    setErrorMsg('');
    setStatusMsg('');
    setSavingPlan(true);
    try {
      const res = await apiFetch<{error?: string}>('/api/ops/trial/plan_v1_2', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          kind: 'PLAN',
          dateKey: 'plan_v1_2',
          step1Done: Boolean(planSteps.step1Done),
          step2Done: Boolean(planSteps.step2Done),
          step3Done: Boolean(planSteps.step3Done),
          step4Done: Boolean(planSteps.step4Done),
          step5Done: Boolean(planSteps.step5Done),
          step6Done: Boolean(planSteps.step6Done),
          decisionNote: decisionNote.trim(),
        }),
      });
      if (!res.ok) {
        setErrorMsg(res.data.error || 'Gagal menyimpan checklist rencana v1.2.');
        return;
      }
      setStatusMsg('Checklist rencana pelaksanaan v1.2 berhasil disimpan.');
      await onRefresh();
    } catch {
      setErrorMsg('Gagal menghubungi server saat menyimpan checklist v1.2.');
    } finally {
      setSavingPlan(false);
    }
  };

  const handleSavePolicy = async () => {
    if (!isManager) return;
    setErrorMsg('');
    setStatusMsg('');
    setSavingPolicy(true);
    try {
      const res = await apiFetch<{error?: string}>('/api/ops/settings', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          defaultKasbonLimit: Math.max(0, Math.round(Number(policyLimit) || 0)),
          kasbonDueDays: Math.max(1, Math.min(365, Math.round(Number(policyDueDays) || 14))),
          requireApprovalForOverdueKasbon: policyOverdueApproval,
          reportAnyCashDiscrepancy: policyReportDiscrepancy,
          backupOwnerName: backupOwnerName.trim(),
          backupOwnerPhone: backupOwnerPhone.trim(),
        }),
      });
      if (!res.ok) {
        setErrorMsg(res.data.error || 'Gagal menyimpan keputusan aturan kasbon & kontak cadangan.');
        return;
      }
      setStatusMsg('Keputusan aturan kasbon & kontak pengganti Pemilik berhasil disimpan.');
      await onRefresh();
    } catch {
      setErrorMsg('Gagal menghubungi server saat menyimpan aturan toko.');
    } finally {
      setSavingPolicy(false);
    }
  };

  const handleAutofillClosingRow = (dateKey: string) => {
    const sys = systemDailyTotals.get(dateKey) || {posExpected: 0, codExpected: 0};
    setClosingDrafts((prev) => {
      const cur = prev[dateKey] || {
        posExpected: '',
        posActual: '',
        codExpected: '',
        codActual: '',
        paraf1: '',
        paraf2: '',
        note: '',
      };
      return {
        ...prev,
        [dateKey]: {
          ...cur,
          posExpected: String(sys.posExpected),
          codExpected: String(sys.codExpected),
        },
      };
    });
    setStatusMsg(`Angka seharusnya ${dateKey} diisi otomatis dari data shift & setoran COD sistem.`);
  };

  const handleSaveClosingRow = async (dateKey: string, label: string) => {
    const d = closingDrafts[dateKey];
    if (!d) return;
    setErrorMsg('');
    setStatusMsg('');
    setSavingClosingKey(dateKey);
    try {
      const res = await apiFetch<{error?: string}>(`/api/ops/trial/close_${dateKey}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          kind: 'DAILY_CLOSING',
          dateKey,
          posExpected: Math.max(0, Math.round(Number(d.posExpected) || 0)),
          posActual: parseOptionalNumber(d.posActual),
          codExpected: Math.max(0, Math.round(Number(d.codExpected) || 0)),
          codActual: parseOptionalNumber(d.codActual),
          paraf1: d.paraf1.trim(),
          paraf2: d.paraf2.trim(),
          note: d.note.trim(),
        }),
      });
      if (!res.ok) {
        setErrorMsg(res.data.error || `Gagal menyimpan tutup kas tanggal ${label}.`);
        return;
      }
      setStatusMsg(`Lembar tutup kas tanggal ${label} tersimpan.`);
      await onRefresh();
    } catch {
      setErrorMsg('Gagal menghubungi server saat menyimpan tutup kas.');
    } finally {
      setSavingClosingKey(null);
    }
  };

  const handleSaveLogRow = async (dateKey: string, label: string) => {
    const d = logDrafts[dateKey];
    if (!d) return;
    setErrorMsg('');
    setStatusMsg('');
    setSavingLogKey(dateKey);
    try {
      const res = await apiFetch<{error?: string}>(`/api/ops/trial/log_${dateKey}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          kind: 'TRIAL_LOG',
          dateKey,
          codLateNote: d.codLateNote.trim(),
          stockDiffNote: d.stockDiffNote.trim(),
          pendingApprovalNote: d.pendingApprovalNote.trim(),
          staffIssueNote: d.staffIssueNote.trim(),
        }),
      });
      if (!res.ok) {
        setErrorMsg(res.data.error || `Gagal menyimpan log uji coba tanggal ${label}.`);
        return;
      }
      setStatusMsg(`Log uji coba tanggal ${label} tersimpan.`);
      await onRefresh();
    } catch {
      setErrorMsg('Gagal menghubungi server saat menyimpan log uji coba.');
    } finally {
      setSavingLogKey(null);
    }
  };

  const handleExportClosingCsv = () => {
    const header = [
      'Tanggal',
      'POS seharusnya',
      'POS fisik',
      'Selisih POS',
      'COD seharusnya',
      'COD fisik',
      'Selisih COD',
      'Paraf 1 (Kasir)',
      'Paraf 2 (Keuangan/Pemilik)',
      'Catatan',
    ];
    const rows = TRIAL_DAYS.map((day) => {
      const d = closingDrafts[day.dateKey];
      const posExp = Number(d?.posExpected) || 0;
      const posAct = parseOptionalNumber(d?.posActual || '');
      const codExp = Number(d?.codExpected) || 0;
      const codAct = parseOptionalNumber(d?.codActual || '');
      return [
        day.label,
        posExp,
        posAct ?? '',
        posAct === null ? '' : posAct - posExp,
        codExp,
        codAct ?? '',
        codAct === null ? '' : codAct - codExp,
        d?.paraf1 || '',
        d?.paraf2 || '',
        d?.note || '',
      ];
    });
    downloadCsv('lembar-tutup-kas-harian-v1.2.csv', header, rows);
  };

  const handleExportLogCsv = () => {
    const header = [
      'Tanggal',
      'COD terlambat disetor',
      'Selisih barang masuk',
      'Persetujuan tertunda',
      'Kendala / saran staf',
    ];
    const rows = TRIAL_DAYS.map((day) => {
      const d = logDrafts[day.dateKey];
      return [
        day.label,
        d?.codLateNote || '',
        d?.stockDiffNote || '',
        d?.pendingApprovalNote || '',
        d?.staffIssueNote || '',
      ];
    });
    downloadCsv('log-uji-coba-14-hari-v1.2.csv', header, rows);
  };

  return (
    <div className="bg-white dark:bg-zinc-900 border border-emerald-200 dark:border-emerald-900/70 rounded-xl overflow-hidden">
      <div className="px-5 py-4 bg-emerald-50/70 dark:bg-emerald-950/30 border-b border-emerald-200/80 dark:border-emerald-900/60 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <ClipboardCheck
            className="w-5 h-5 text-[#14532D] dark:text-emerald-400 shrink-0 mt-0.5"
            aria-hidden="true"
          />
          <div>
            <h3 className="text-sm sm:text-base font-bold text-zinc-900 dark:text-zinc-100">
              Paket Pelaksanaan v1.2 — Uji Coba 14 Hari (26/12 – 08/01)
            </h3>
            <p className="text-xs text-zinc-600 dark:text-zinc-400 mt-0.5 tabular-price">
              Checklist: {completedStepCount}/6 selesai · Tutup kas terisi: {filledClosingCount}/14
              hari · Log kendala terisi: {filledLogCount}/14 hari
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <a
            href="/flowchart-lintas-divisi-toko-dimas-jaya.pdf"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-emerald-300 dark:border-emerald-800 bg-white dark:bg-zinc-900 text-xs font-semibold text-[#14532D] dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950 whitespace-nowrap"
          >
            <FileText className="w-3.5 h-3.5" aria-hidden="true" />
            <span>PDF Flowchart</span>
            <ExternalLink className="w-3 h-3" aria-hidden="true" />
          </a>
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="px-3 py-1.5 rounded-lg bg-[#14532D] dark:bg-emerald-700 text-white text-xs font-semibold hover:bg-[#166534] dark:hover:bg-emerald-600 cursor-pointer whitespace-nowrap"
          >
            {expanded ? 'Tutup Panel' : 'Buka Panel v1.2'}
          </button>
        </div>
      </div>

      {expanded && (
        <div className="p-5 space-y-5">
          {/* Sub-navigation */}
          <div className="flex flex-wrap items-center gap-2 border-b border-zinc-200 dark:border-zinc-800 pb-3">
            {(
              [
                {id: 'plan', label: '1. Rencana & Aturan Kasbon'},
                {id: 'closing', label: '2. Lembar Tutup Kas Harian'},
                {id: 'log', label: '3. Log Uji Coba 14 Hari'},
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setSubTab(tab.id);
                  setStatusMsg('');
                  setErrorMsg('');
                }}
                className={`px-3.5 py-2 rounded-lg text-xs font-semibold cursor-pointer whitespace-nowrap transition-colors ${
                  subTab === tab.id
                    ? 'bg-[#14532D] dark:bg-emerald-700 text-white'
                    : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-200 dark:hover:bg-zinc-700'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {statusMsg && (
            <div className="flex items-center gap-2 text-xs text-emerald-800 dark:text-emerald-200 bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-900 rounded-lg px-3.5 py-2.5">
              <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{statusMsg}</span>
            </div>
          )}
          {errorMsg && (
            <div className="flex items-center gap-2 text-xs text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-900 rounded-lg px-3.5 py-2.5">
              <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* TAB 1: RENCANA & ATURAN */}
          {subTab === 'plan' && (
            <div className="space-y-6">
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                  <div>
                    <h4 className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
                      1. Rencana Pelaksanaan v1.2 — Toko Dimas Jaya
                    </h4>
                    <p className="text-xs text-zinc-500 dark:text-zinc-400">
                      Centang tiap langkah setelah dikerjakan. Hanya Pemilik/Direktur yang dapat
                      menyimpan perubahan checklist.
                    </p>
                  </div>
                  {isManager && (
                    <button
                      type="button"
                      onClick={handleSavePlan}
                      disabled={savingPlan}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#14532D] dark:bg-emerald-700 text-white text-xs font-semibold hover:bg-[#166534] dark:hover:bg-emerald-600 cursor-pointer disabled:opacity-60"
                    >
                      <Save className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{savingPlan ? 'Menyimpan...' : 'Simpan Checklist'}</span>
                    </button>
                  )}
                </div>

                <div className="overflow-x-auto border border-zinc-200 dark:border-zinc-800 rounded-lg">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-[#14532D] text-white">
                        <th className="py-2.5 px-3 font-semibold w-12">Urutan</th>
                        <th className="py-2.5 px-3 font-semibold w-28">Kapan</th>
                        <th className="py-2.5 px-3 font-semibold">Tindakan</th>
                        <th className="py-2.5 px-3 font-semibold w-36">Penanggung jawab</th>
                        <th className="py-2.5 px-3 font-semibold w-20 text-center">Selesai</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-200 dark:divide-zinc-800">
                      {PLAN_STEPS.map((s) => (
                        <tr
                          key={s.key}
                          className={
                            planSteps[s.key]
                              ? 'bg-emerald-50/50 dark:bg-emerald-950/20'
                              : 'bg-white dark:bg-zinc-900'
                          }
                        >
                          <td className="py-2.5 px-3 font-semibold text-zinc-700 dark:text-zinc-300">
                            {s.order}
                          </td>
                          <td className="py-2.5 px-3 font-medium text-zinc-700 dark:text-zinc-300 whitespace-nowrap">
                            {s.when}
                          </td>
                          <td className="py-2.5 px-3 text-zinc-800 dark:text-zinc-200">
                            {s.action}
                          </td>
                          <td className="py-2.5 px-3 text-zinc-600 dark:text-zinc-400">
                            {s.owner}
                          </td>
                          <td className="py-2.5 px-3 text-center">
                            <input
                              type="checkbox"
                              aria-label={`Langkah ${s.order} selesai`}
                              disabled={!isManager}
                              checked={Boolean(planSteps[s.key])}
                              onChange={(e) =>
                                setPlanSteps((prev) => ({...prev, [s.key]: e.target.checked}))
                              }
                              className="w-4 h-4 accent-[#14532D] rounded cursor-pointer disabled:opacity-60"
                            />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="mt-3">
                  <label
                    htmlFor="v12-decision-note"
                    className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1"
                  >
                    Catatan Tinjauan (01/01) / Keputusan Akhir (09/01)
                  </label>
                  <textarea
                    id="v12-decision-note"
                    rows={2}
                    maxLength={600}
                    disabled={!isManager}
                    value={decisionNote}
                    onChange={(e) => setDecisionNote(e.target.value)}
                    placeholder="Contoh: v1.2 disahkan, tambahan fitur pengingat tempo kasbon WA otomatis..."
                    className="w-full px-3 py-2 text-xs bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg disabled:bg-zinc-100 dark:disabled:bg-zinc-800"
                  />
                </div>
              </div>

              {/* Policy Table */}
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                  <div className="flex items-center gap-2">
                    <ShieldCheck
                      className="w-4 h-4 text-[#14532D] dark:text-emerald-400"
                      aria-hidden="true"
                    />
                    <h4 className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
                      Aturan Kasbon &amp; Kontak Cadangan Pemilik
                    </h4>
                  </div>
                  {isManager && (
                    <button
                      type="button"
                      onClick={handleSavePolicy}
                      disabled={savingPolicy}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#14532D] dark:bg-emerald-700 text-white text-xs font-semibold hover:bg-[#166534] dark:hover:bg-emerald-600 cursor-pointer disabled:opacity-60"
                    >
                      <Save className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{savingPolicy ? 'Menyimpan...' : 'Simpan Keputusan Aturan'}</span>
                    </button>
                  )}
                </div>

                <div className="overflow-x-auto border border-zinc-200 dark:border-zinc-800 rounded-lg">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-[#14532D] text-white">
                        <th className="py-2.5 px-3 font-semibold w-56">Aturan</th>
                        <th className="py-2.5 px-3 font-semibold w-64">Usulan awal (boleh diubah)</th>
                        <th className="py-2.5 px-3 font-semibold">Keputusan Pemilik</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-200 dark:divide-zinc-800 bg-white dark:bg-zinc-900">
                      <tr>
                        <td className="py-2.5 px-3 font-medium text-zinc-800 dark:text-zinc-200">
                          Batas kasbon per pelanggan
                        </td>
                        <td className="py-2.5 px-3 text-zinc-600 dark:text-zinc-400">Rp200.000</td>
                        <td className="py-2.5 px-3">
                          <input
                            type="number"
                            min={0}
                            step={25000}
                            disabled={!isManager}
                            aria-label="Batas kasbon per pelanggan"
                            value={policyLimit}
                            onChange={(e) => setPolicyLimit(e.target.value)}
                            className="w-44 px-2.5 py-1.5 text-xs tabular-price bg-white dark:bg-zinc-950 border border-zinc-300 dark:border-zinc-700 rounded-md disabled:bg-zinc-100 dark:disabled:bg-zinc-800"
                          />
                        </td>
                      </tr>
                      <tr>
                        <td className="py-2.5 px-3 font-medium text-zinc-800 dark:text-zinc-200">
                          Jatuh tempo kasbon
                        </td>
                        <td className="py-2.5 px-3 text-zinc-600 dark:text-zinc-400">14 hari</td>
                        <td className="py-2.5 px-3 flex items-center gap-2">
                          <input
                            type="number"
                            min={1}
                            max={365}
                            disabled={!isManager}
                            aria-label="Jatuh tempo kasbon dalam hari"
                            value={policyDueDays}
                            onChange={(e) => setPolicyDueDays(e.target.value)}
                            className="w-24 px-2.5 py-1.5 text-xs tabular-price bg-white dark:bg-zinc-950 border border-zinc-300 dark:border-zinc-700 rounded-md disabled:bg-zinc-100 dark:disabled:bg-zinc-800"
                          />
                          <span className="text-zinc-500">hari</span>
                        </td>
                      </tr>
                      <tr>
                        <td className="py-2.5 px-3 font-medium text-zinc-800 dark:text-zinc-200">
                          Lewat batas atau menunggak
                        </td>
                        <td className="py-2.5 px-3 text-zinc-600 dark:text-zinc-400">
                          Kasbon baru perlu persetujuan Pemilik
                        </td>
                        <td className="py-2.5 px-3">
                          <label className="inline-flex items-center gap-2 cursor-pointer">
                            <input
                              type="checkbox"
                              disabled={!isManager}
                              checked={policyOverdueApproval}
                              onChange={(e) => setPolicyOverdueApproval(e.target.checked)}
                              className="w-4 h-4 accent-[#14532D] rounded"
                            />
                            <span className="text-zinc-800 dark:text-zinc-200">
                              Wajib persetujuan Pemilik bila lewat batas / menunggak
                            </span>
                          </label>
                        </td>
                      </tr>
                      <tr>
                        <td className="py-2.5 px-3 font-medium text-zinc-800 dark:text-zinc-200">
                          Selisih kas
                        </td>
                        <td className="py-2.5 px-3 text-zinc-600 dark:text-zinc-400">
                          Selisih berapa pun dicatat dan dilaporkan hari itu
                        </td>
                        <td className="py-2.5 px-3">
                          <label className="inline-flex items-center gap-2 cursor-pointer">
                            <input
                              type="checkbox"
                              disabled={!isManager}
                              checked={policyReportDiscrepancy}
                              onChange={(e) => setPolicyReportDiscrepancy(e.target.checked)}
                              className="w-4 h-4 accent-[#14532D] rounded"
                            />
                            <span className="text-zinc-800 dark:text-zinc-200">
                              Tandai &amp; laporkan selisih berapa pun hari itu juga
                            </span>
                          </label>
                        </td>
                      </tr>
                      <tr>
                        <td className="py-2.5 px-3 font-medium text-zinc-800 dark:text-zinc-200">
                          Pengganti Pemilik (nama, nomor HP)
                        </td>
                        <td className="py-2.5 px-3 text-zinc-600 dark:text-zinc-400">
                          Satu orang yang diberi wewenang
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="flex flex-wrap gap-2">
                            <input
                              type="text"
                              disabled={!isManager}
                              maxLength={120}
                              placeholder="Nama pengganti Pemilik"
                              value={backupOwnerName}
                              onChange={(e) => setBackupOwnerName(e.target.value)}
                              className="w-48 px-2.5 py-1.5 text-xs bg-white dark:bg-zinc-950 border border-zinc-300 dark:border-zinc-700 rounded-md disabled:bg-zinc-100 dark:disabled:bg-zinc-800"
                            />
                            <input
                              type="tel"
                              disabled={!isManager}
                              maxLength={32}
                              placeholder="08xx..."
                              value={backupOwnerPhone}
                              onChange={(e) => setBackupOwnerPhone(e.target.value)}
                              className="w-36 px-2.5 py-1.5 text-xs bg-white dark:bg-zinc-950 border border-zinc-300 dark:border-zinc-700 rounded-md disabled:bg-zinc-100 dark:disabled:bg-zinc-800"
                            />
                          </div>
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: LEMBAR TUTUP KAS HARIAN */}
          {subTab === 'closing' && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h4 className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
                    2. Lembar Tutup Kas Harian (26/12 – 08/01)
                  </h4>
                  <p className="text-xs text-zinc-600 dark:text-zinc-400 mt-0.5">
                    Selisih = uang fisik dikurangi jumlah seharusnya. Uang POS seharusnya sudah
                    termasuk modal awal. Paraf 1: Kasir. Paraf 2: Keuangan atau Pemilik.
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={handleExportClosingCsv}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs font-semibold text-zinc-800 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5 text-[#14532D] dark:text-emerald-400" aria-hidden="true" />
                    <span>Unduh CSV</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs font-semibold text-zinc-800 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800 cursor-pointer"
                  >
                    <Printer className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Cetak</span>
                  </button>
                </div>
              </div>

              <div className="overflow-x-auto border border-zinc-200 dark:border-zinc-800 rounded-lg">
                <table className="w-full text-left border-collapse text-xs min-w-[980px]">
                  <thead>
                    <tr className="bg-[#14532D] text-white">
                      <th className="py-2.5 px-2.5 font-semibold w-16">Tanggal</th>
                      <th className="py-2.5 px-2 font-semibold">POS seharusnya</th>
                      <th className="py-2.5 px-2 font-semibold">POS fisik</th>
                      <th className="py-2.5 px-2 font-semibold">Selisih POS</th>
                      <th className="py-2.5 px-2 font-semibold">COD seharusnya</th>
                      <th className="py-2.5 px-2 font-semibold">COD fisik</th>
                      <th className="py-2.5 px-2 font-semibold">Selisih COD</th>
                      <th className="py-2.5 px-2 font-semibold w-28">Paraf 1</th>
                      <th className="py-2.5 px-2 font-semibold w-28">Paraf 2</th>
                      <th className="py-2.5 px-2 font-semibold w-36">Catatan</th>
                      <th className="py-2.5 px-2 font-semibold w-24 text-center">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-200 dark:divide-zinc-800 bg-white dark:bg-zinc-900">
                    {TRIAL_DAYS.map((day) => {
                      const d = closingDrafts[day.dateKey] || {
                        posExpected: '',
                        posActual: '',
                        codExpected: '',
                        codActual: '',
                        paraf1: '',
                        paraf2: '',
                        note: '',
                      };
                      const posExp = Number(d.posExpected) || 0;
                      const posAct = parseOptionalNumber(d.posActual);
                      const posDiff = posAct === null ? null : posAct - posExp;

                      const codExp = Number(d.codExpected) || 0;
                      const codAct = parseOptionalNumber(d.codActual);
                      const codDiff = codAct === null ? null : codAct - codExp;
                      const hasDiff = (posDiff !== null && posDiff !== 0) || (codDiff !== null && codDiff !== 0);

                      const update = (patch: Partial<ClosingDraft>) =>
                        setClosingDrafts((prev) => ({
                          ...prev,
                          [day.dateKey]: {...d, ...patch},
                        }));

                      return (
                        <tr
                          key={day.dateKey}
                          className={hasDiff ? 'bg-amber-50/70 dark:bg-amber-950/25' : ''}
                        >
                          <td className="py-2 px-2.5 font-semibold text-zinc-900 dark:text-zinc-100 whitespace-nowrap">
                            <div>{day.label}</div>
                            <button
                              type="button"
                              onClick={() => handleAutofillClosingRow(day.dateKey)}
                              title="Isi otomatis POS & COD seharusnya dari data sistem"
                              className="mt-0.5 inline-flex items-center gap-0.5 text-[10px] font-medium text-[#14532D] dark:text-emerald-400 hover:underline cursor-pointer"
                            >
                              <RefreshCw className="w-2.5 h-2.5" aria-hidden="true" />
                              <span>Auto</span>
                            </button>
                          </td>
                          <td className="py-2 px-2">
                            <input
                              type="number"
                              min={0}
                              aria-label={`POS seharusnya ${day.label}`}
                              value={d.posExpected}
                              onChange={(e) => update({posExpected: e.target.value})}
                              placeholder="0"
                              className="w-24 px-2 py-1 text-xs tabular-price bg-white dark:bg-zinc-950 border border-zinc-300 dark:border-zinc-700 rounded"
                            />
                          </td>
                          <td className="py-2 px-2">
                            <input
                              type="number"
                              min={0}
                              aria-label={`POS fisik ${day.label}`}
                              value={d.posActual}
                              onChange={(e) => update({posActual: e.target.value})}
                              placeholder="Isi"
                              className="w-24 px-2 py-1 text-xs tabular-price bg-white dark:bg-zinc-950 border border-zinc-300 dark:border-zinc-700 rounded"
                            />
                          </td>
                          <td
                            className={`py-2 px-2 font-semibold tabular-price whitespace-nowrap ${
                              posDiff === null
                                ? 'text-zinc-400'
                                : posDiff === 0
                                  ? 'text-[#14532D] dark:text-emerald-400'
                                  : 'text-red-700 dark:text-red-400'
                            }`}
                          >
                            {posDiff === null ? '—' : posDiff === 0 ? 'Rp 0' : formatRupiah(posDiff)}
                          </td>
                          <td className="py-2 px-2">
                            <input
                              type="number"
                              min={0}
                              aria-label={`COD seharusnya ${day.label}`}
                              value={d.codExpected}
                              onChange={(e) => update({codExpected: e.target.value})}
                              placeholder="0"
                              className="w-24 px-2 py-1 text-xs tabular-price bg-white dark:bg-zinc-950 border border-zinc-300 dark:border-zinc-700 rounded"
                            />
                          </td>
                          <td className="py-2 px-2">
                            <input
                              type="number"
                              min={0}
                              aria-label={`COD fisik ${day.label}`}
                              value={d.codActual}
                              onChange={(e) => update({codActual: e.target.value})}
                              placeholder="Isi"
                              className="w-24 px-2 py-1 text-xs tabular-price bg-white dark:bg-zinc-950 border border-zinc-300 dark:border-zinc-700 rounded"
                            />
                          </td>
                          <td
                            className={`py-2 px-2 font-semibold tabular-price whitespace-nowrap ${
                              codDiff === null
                                ? 'text-zinc-400'
                                : codDiff === 0
                                  ? 'text-[#14532D] dark:text-emerald-400'
                                  : 'text-red-700 dark:text-red-400'
                            }`}
                          >
                            {codDiff === null ? '—' : codDiff === 0 ? 'Rp 0' : formatRupiah(codDiff)}
                          </td>
                          <td className="py-2 px-2">
                            <input
                              type="text"
                              maxLength={80}
                              aria-label={`Paraf 1 Kasir ${day.label}`}
                              value={d.paraf1}
                              onChange={(e) => update({paraf1: e.target.value})}
                              placeholder={role === 'KASIR' ? actorName : 'Kasir'}
                              className="w-24 px-2 py-1 text-xs bg-white dark:bg-zinc-950 border border-zinc-300 dark:border-zinc-700 rounded"
                            />
                          </td>
                          <td className="py-2 px-2">
                            <input
                              type="text"
                              maxLength={80}
                              aria-label={`Paraf 2 Keuangan atau Pemilik ${day.label}`}
                              value={d.paraf2}
                              onChange={(e) => update({paraf2: e.target.value})}
                              placeholder={
                                role === 'KEUANGAN' || isManager ? actorName : 'Keu/Pemilik'
                              }
                              className="w-24 px-2 py-1 text-xs bg-white dark:bg-zinc-950 border border-zinc-300 dark:border-zinc-700 rounded"
                            />
                          </td>
                          <td className="py-2 px-2">
                            <input
                              type="text"
                              maxLength={400}
                              aria-label={`Catatan tutup kas ${day.label}`}
                              value={d.note}
                              onChange={(e) => update({note: e.target.value})}
                              placeholder="Alasan selisih"
                              className="w-32 px-2 py-1 text-xs bg-white dark:bg-zinc-950 border border-zinc-300 dark:border-zinc-700 rounded"
                            />
                          </td>
                          <td className="py-2 px-2 text-center">
                            <button
                              type="button"
                              disabled={savingClosingKey === day.dateKey}
                              onClick={() => handleSaveClosingRow(day.dateKey, day.label)}
                              className="px-2.5 py-1 rounded bg-[#14532D] dark:bg-emerald-700 text-white text-[11px] font-semibold hover:bg-[#166534] cursor-pointer disabled:opacity-60 whitespace-nowrap"
                            >
                              {savingClosingKey === day.dateKey ? '...' : 'Simpan'}
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <p className="text-[11px] text-amber-800 dark:text-amber-300">
                Pengingat v1.2: selisih kas berapa pun (kurang maupun lebih) wajib dicatat di kolom
                Catatan dan dilaporkan hari itu juga.
              </p>
            </div>
          )}

          {/* TAB 3: LOG UJI COBA 14 HARI */}
          {subTab === 'log' && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h4 className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
                    3. Log Uji Coba 14 Hari (26/12 – 08/01)
                  </h4>
                  <p className="text-xs text-zinc-600 dark:text-zinc-400 mt-0.5 tabular-price">
                    Pantauan sistem saat ini: <strong>{liveUnsettledCodCount}</strong> COD selesai
                    belum disetor · <strong>{livePendingApprovalsCount}</strong> persetujuan
                    menunggu Pemilik.
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={handleExportLogCsv}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs font-semibold text-zinc-800 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5 text-[#14532D] dark:text-emerald-400" aria-hidden="true" />
                    <span>Unduh CSV</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs font-semibold text-zinc-800 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800 cursor-pointer"
                  >
                    <Printer className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Cetak</span>
                  </button>
                </div>
              </div>

              <div className="overflow-x-auto border border-zinc-200 dark:border-zinc-800 rounded-lg">
                <table className="w-full text-left border-collapse text-xs min-w-[820px]">
                  <thead>
                    <tr className="bg-[#14532D] text-white">
                      <th className="py-2.5 px-2.5 font-semibold w-16">Tanggal</th>
                      <th className="py-2.5 px-2.5 font-semibold w-44">COD terlambat disetor</th>
                      <th className="py-2.5 px-2.5 font-semibold w-44">Selisih barang masuk</th>
                      <th className="py-2.5 px-2.5 font-semibold w-44">Persetujuan tertunda</th>
                      <th className="py-2.5 px-2.5 font-semibold">Kendala / saran staf</th>
                      <th className="py-2.5 px-2.5 font-semibold w-24 text-center">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-200 dark:divide-zinc-800 bg-white dark:bg-zinc-900">
                    {TRIAL_DAYS.map((day) => {
                      const d = logDrafts[day.dateKey] || {
                        codLateNote: '',
                        stockDiffNote: '',
                        pendingApprovalNote: '',
                        staffIssueNote: '',
                      };
                      const update = (patch: Partial<LogDraft>) =>
                        setLogDrafts((prev) => ({
                          ...prev,
                          [day.dateKey]: {...d, ...patch},
                        }));
                      return (
                        <tr key={day.dateKey}>
                          <td className="py-2 px-2.5 font-semibold text-zinc-900 dark:text-zinc-100 whitespace-nowrap">
                            {day.label}
                          </td>
                          <td className="py-2 px-2.5">
                            <input
                              type="text"
                              maxLength={300}
                              aria-label={`COD terlambat disetor ${day.label}`}
                              value={d.codLateNote}
                              onChange={(e) => update({codLateNote: e.target.value})}
                              placeholder="Nihil / rincian"
                              className="w-full px-2 py-1 text-xs bg-white dark:bg-zinc-950 border border-zinc-300 dark:border-zinc-700 rounded"
                            />
                          </td>
                          <td className="py-2 px-2.5">
                            <input
                              type="text"
                              maxLength={300}
                              aria-label={`Selisih barang masuk ${day.label}`}
                              value={d.stockDiffNote}
                              onChange={(e) => update({stockDiffNote: e.target.value})}
                              placeholder="Nihil / rincian"
                              className="w-full px-2 py-1 text-xs bg-white dark:bg-zinc-950 border border-zinc-300 dark:border-zinc-700 rounded"
                            />
                          </td>
                          <td className="py-2 px-2.5">
                            <input
                              type="text"
                              maxLength={300}
                              aria-label={`Persetujuan tertunda ${day.label}`}
                              value={d.pendingApprovalNote}
                              onChange={(e) => update({pendingApprovalNote: e.target.value})}
                              placeholder="Nihil / rincian"
                              className="w-full px-2 py-1 text-xs bg-white dark:bg-zinc-950 border border-zinc-300 dark:border-zinc-700 rounded"
                            />
                          </td>
                          <td className="py-2 px-2.5">
                            <input
                              type="text"
                              maxLength={600}
                              aria-label={`Kendala atau saran staf ${day.label}`}
                              value={d.staffIssueNote}
                              onChange={(e) => update({staffIssueNote: e.target.value})}
                              placeholder="Tulis kendala atau saran perbaikan"
                              className="w-full px-2 py-1 text-xs bg-white dark:bg-zinc-950 border border-zinc-300 dark:border-zinc-700 rounded"
                            />
                          </td>
                          <td className="py-2 px-2.5 text-center">
                            <button
                              type="button"
                              disabled={savingLogKey === day.dateKey}
                              onClick={() => handleSaveLogRow(day.dateKey, day.label)}
                              className="px-2.5 py-1 rounded bg-[#14532D] dark:bg-emerald-700 text-white text-[11px] font-semibold hover:bg-[#166534] cursor-pointer disabled:opacity-60 whitespace-nowrap"
                            >
                              {savingLogKey === day.dateKey ? '...' : 'Simpan'}
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
