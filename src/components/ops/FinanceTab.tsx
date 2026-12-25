import {Camera, CheckCircle2, Download, Eye, MessageCircle, Plus, Trash2, Truck, X} from 'lucide-react';
import {ChangeEvent, FormEvent, useState} from 'react';
import {apiFetch} from '../../lib/apiClient';
import {compressImageFileToDataUrl} from '../../lib/imageHelpers';
import {
  formatRupiah,
  formatShortDate,
  LEDGER_OPERATIONAL_CATEGORIES,
  toSafeCsvCell,
} from '../../lib/storeData';
import type {
  CashierShift,
  DivisionRole,
  KasbonRecord,
  LedgerEntry,
  Order,
  OwnerApprovalRequest,
  StoreSettings,
  SupplierDelivery,
  TrialRecord,
} from '../../types/store';
import {ExecutionV12Panel} from './ExecutionV12Panel';

interface FinanceTabProps {
  role: DivisionRole;
  actorName?: string;
  ledger: LedgerEntry[];
  kasbon: KasbonRecord[];
  orders?: Order[];
  shifts?: CashierShift[];
  approvalRequests?: OwnerApprovalRequest[];
  trialRecords?: TrialRecord[];
  settings?: StoreSettings | null;
  supplierDeliveries?: SupplierDelivery[];
  storeName?: string;
  authToken: string;
  onRefresh: () => Promise<void>;
}

function getDefaultDueDateIso(daysAhead: number): string {
  const safeDays = Math.max(1, Math.min(365, Math.round(daysAhead || 14)));
  const d = new Date(Date.now() + safeDays * 24 * 60 * 60 * 1000);
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

function getDueStatus(dueDate?: string): 'OVERDUE' | 'SOON' | 'OK' | null {
  if (!dueDate) return null;
  const dueTs = new Date(`${dueDate}T23:59:59`).getTime();
  if (!Number.isFinite(dueTs)) return null;
  const diffDays = (dueTs - Date.now()) / (1000 * 60 * 60 * 24);
  if (diffDays < 0) return 'OVERDUE';
  if (diffDays <= 3) return 'SOON';
  return 'OK';
}

function formatWaPhone(raw: string): string {
  const digits = raw.replace(/\D+/g, '');
  if (!digits) return '';
  if (digits.startsWith('0')) return `62${digits.slice(1)}`;
  if (digits.startsWith('62')) return digits;
  return `62${digits}`;
}

export function FinanceTab({
  role,
  actorName = 'Petugas',
  ledger,
  kasbon,
  orders = [],
  shifts = [],
  approvalRequests = [],
  trialRecords = [],
  settings = null,
  supplierDeliveries = [],
  storeName = 'Toko Dimas Jaya',
  authToken,
  onRefresh,
}: FinanceTabProps) {
  const [entryType, setEntryType] = useState<'MASUK' | 'KELUAR'>('KELUAR');
  const [category, setCategory] = useState('Kulakan Barang');
  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('TUNAI');
  const [ledgerReceiptPhoto, setLedgerReceiptPhoto] = useState('');
  const [uploadingLedgerPhoto, setUploadingLedgerPhoto] = useState(false);
  const [previewReceiptPhoto, setPreviewReceiptPhoto] = useState<{
    title: string;
    src: string;
  } | null>(null);
  const [ledgerError, setLedgerError] = useState('');
  const [ledgerSuccess, setLedgerSuccess] = useState('');
  const [savingLedger, setSavingLedger] = useState(false);
  const [payingKasbonId, setPayingKasbonId] = useState<string | null>(null);
  const [payingKasbonSavingId, setPayingKasbonSavingId] = useState<string | null>(null);
  const [payAmount, setPayAmount] = useState('');
  const [kasbonPayMethod, setKasbonPayMethod] = useState<'TUNAI' | 'QRIS' | 'TRANSFER' | 'EWALLET'>('TUNAI');
  const [payingSupplierId, setPayingSupplierId] = useState<string | null>(null);
  const [settlingCodId, setSettlingCodId] = useState<string | null>(null);
  const [settlingAllCod, setSettlingAllCod] = useState(false);
  const [codSettleMessage, setCodSettleMessage] = useState('');
  const [financeActionError, setFinanceActionError] = useState('');
  const [supplierPayMethods, setSupplierPayMethods] = useState<
    Record<string, 'TRANSFER' | 'TUNAI'>
  >({});

  // Ledger filtering & deletion
  const [filterType, setFilterType] = useState<'ALL' | 'MASUK' | 'KELUAR'>('ALL');
  const [filterMethod, setFilterMethod] = useState<string>('ALL');
  const [searchText, setSearchText] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [confirmDeleteLedgerId, setConfirmDeleteLedgerId] = useState<string | null>(null);
  const [deletingLedgerId, setDeletingLedgerId] = useState<string | null>(null);
  const [pendingDeleteApproval, setPendingDeleteApproval] = useState<{
    entry: LedgerEntry;
    reason: string;
    submitting: boolean;
  } | null>(null);

  // Kasbon filtering & export
  const [kasbonFilter, setKasbonFilter] = useState<'ALL' | 'UNPAID' | 'OVERDUE' | 'PAID'>('ALL');
  const [kasbonSearch, setKasbonSearch] = useState('');

  // Manual Kasbon entry & limit editor state
  const [showAddKasbon, setShowAddKasbon] = useState(false);
  const [kasbonName, setKasbonName] = useState('');
  const [kasbonPhone, setKasbonPhone] = useState('');
  const [kasbonAddress, setKasbonAddress] = useState('');
  const [kasbonAmount, setKasbonAmount] = useState('');
  const [kasbonDueDate, setKasbonDueDate] = useState('');
  const [kasbonNote, setKasbonNote] = useState('');
  const [kasbonCreditLimit, setKasbonCreditLimit] = useState('');
  const [kasbonOverrideLimit, setKasbonOverrideLimit] = useState(false);
  const [kasbonError, setKasbonError] = useState('');
  const [kasbonNeedsApproval, setKasbonNeedsApproval] = useState(false);
  const [kasbonApprovalMsg, setKasbonApprovalMsg] = useState('');
  const [submittingKasbonApproval, setSubmittingKasbonApproval] = useState(false);
  const [savingKasbon, setSavingKasbon] = useState(false);
  const [editingLimitKasbonId, setEditingLimitKasbonId] = useState<string | null>(null);
  const [kasbonLimitInput, setKasbonLimitInput] = useState('');
  const [savingKasbonLimit, setSavingKasbonLimit] = useState(false);

  const isLeader = role === 'PEMILIK' || role === 'DIREKTUR';
  const canWriteLedger = role === 'PEMILIK' || role === 'DIREKTUR' || role === 'KEUANGAN';
  const canSettleCod =
    role === 'PEMILIK' || role === 'DIREKTUR' || role === 'KEUANGAN' || role === 'KASIR';
  const isCashierKasbonMode = role === 'KASIR';

  const unsettledCodOrders = orders.filter(
    (o) =>
      o.deliveryMethod === 'cod' &&
      o.status === 'SELESAI' &&
      (o.paymentMethod === 'COD' || o.paymentMethod === 'TUNAI') &&
      !o.codSettledAt
  );
  const unsettledCodTotal = unsettledCodOrders.reduce((sum, o) => sum + o.total, 0);
  const recentlySettledCodOrders = orders
    .filter(
      (o) =>
        o.deliveryMethod === 'cod' &&
        o.status === 'SELESAI' &&
        (o.paymentMethod === 'COD' || o.paymentMethod === 'TUNAI') &&
        Boolean(o.codSettledAt)
    )
    .slice(0, 5);

  const dateFilteredLedger = ledger.filter((entry) => {
    const entryDate = entry.createdAt.slice(0, 10);
    if (dateFrom && entryDate < dateFrom) return false;
    if (dateTo && entryDate > dateTo) return false;
    return true;
  });

  const totalMasuk = dateFilteredLedger
    .filter((l) => l.type === 'MASUK')
    .reduce((sum, l) => sum + l.amount, 0);
  const totalKeluar = dateFilteredLedger
    .filter((l) => l.type === 'KELUAR')
    .reduce((sum, l) => sum + l.amount, 0);
  const masukTunai = dateFilteredLedger
    .filter(
      (l) =>
        l.type === 'MASUK' &&
        l.paymentMethod !== 'QRIS' &&
        l.paymentMethod !== 'TRANSFER' &&
        l.paymentMethod !== 'EWALLET'
    )
    .reduce((sum, l) => sum + l.amount, 0);
  const masukNonTunai = dateFilteredLedger
    .filter(
      (l) =>
        l.type === 'MASUK' &&
        (l.paymentMethod === 'QRIS' ||
          l.paymentMethod === 'TRANSFER' ||
          l.paymentMethod === 'EWALLET')
    )
    .reduce((sum, l) => sum + l.amount, 0);

  // Structured P&L Breakdown for the active period
  const penjualanSales = dateFilteredLedger
    .filter(
      (l) =>
        l.type === 'MASUK' &&
        (l.category.startsWith('Penjualan') || l.category === 'Setoran Tunai COD')
    )
    .reduce((sum, l) => sum + l.amount, 0);
  const pelunasanKasbon = dateFilteredLedger
    .filter((l) => l.type === 'MASUK' && l.category === 'Pelunasan Kasbon')
    .reduce((sum, l) => sum + l.amount, 0);
  const pemasukanLain = Math.max(0, totalMasuk - penjualanSales - pelunasanKasbon);

  const bebanKulakan = dateFilteredLedger
    .filter(
      (l) =>
        l.type === 'KELUAR' &&
        (l.category === 'Kulakan Barang' ||
          l.category === 'Kulakan Pemasok' ||
          l.category === 'Bayar Hutang Pemasok')
    )
    .reduce((sum, l) => sum + l.amount, 0);
  const bebanOperasionalRefund = Math.max(0, totalKeluar - bebanKulakan);

  const tempoPayables = supplierDeliveries.filter(
    (d) => d.paymentStatus === 'TEMPO' && d.unitCost > 0
  );
  const totalPiutangKasbon = kasbon.reduce(
    (sum, k) => sum + Math.max(0, k.amountDue - k.totalPaid),
    0
  );
  const totalHutangTempo = tempoPayables.reduce(
    (sum, d) => sum + d.unitCost * d.quantity,
    0
  );

  const filteredLedger = dateFilteredLedger.filter((entry) => {
    if (filterType !== 'ALL' && entry.type !== filterType) return false;
    if (filterMethod === 'TUNAI' && entry.paymentMethod !== 'TUNAI') return false;
    if (
      filterMethod === 'NON_TUNAI' &&
      entry.paymentMethod !== 'QRIS' &&
      entry.paymentMethod !== 'TRANSFER' &&
      entry.paymentMethod !== 'EWALLET'
    ) {
      return false;
    }
    const q = searchText.trim().toLowerCase();
    if (
      q &&
      !entry.category.toLowerCase().includes(q) &&
      !entry.description.toLowerCase().includes(q) &&
      !entry.actorName.toLowerCase().includes(q)
    ) {
      return false;
    }
    return true;
  });

  const kasbonSearchNorm = kasbonSearch.trim().toLowerCase();
  const filteredKasbon = kasbon.filter((k) => {
    const remaining = Math.max(0, k.amountDue - k.totalPaid);
    const dueState = remaining > 0 ? getDueStatus(k.dueDate) : null;
    if (kasbonFilter === 'UNPAID' && remaining <= 0) return false;
    if (kasbonFilter === 'OVERDUE' && !(remaining > 0 && dueState === 'OVERDUE')) return false;
    if (kasbonFilter === 'PAID' && remaining > 0) return false;
    if (
      kasbonSearchNorm &&
      !k.customerName.toLowerCase().includes(kasbonSearchNorm) &&
      !k.address.toLowerCase().includes(kasbonSearchNorm) &&
      !(k.phone || '').toLowerCase().includes(kasbonSearchNorm) &&
      !k.note.toLowerCase().includes(kasbonSearchNorm)
    ) {
      return false;
    }
    return true;
  });

  const handleExportKasbonCsv = () => {
    const header = ['Pelanggan', 'HP', 'Alamat', 'Total Bon', 'Terbayar', 'Sisa', 'Jatuh Tempo', 'Catatan'];
    const rows = filteredKasbon.map((k) => [
      k.customerName,
      k.phone || '',
      k.address,
      k.amountDue,
      k.totalPaid,
      Math.max(0, k.amountDue - k.totalPaid),
      k.dueDate || '',
      k.note,
    ]);
    const csvContent = [
      header.map((cell) => toSafeCsvCell(cell)).join(','),
      ...rows.map((r) => r.map((cell) => toSafeCsvCell(cell)).join(',')),
    ].join('\n');
    const blob = new Blob([csvContent], {type: 'text/csv;charset=utf-8;'});
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `daftar-kasbon-toko-dimas-jaya-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleExportCsv = () => {
    const header = ['Waktu', 'Jenis', 'Kategori', 'Keterangan', 'Metode', 'Nominal', 'Petugas'];
    const rows = filteredLedger.map((e) => [
      e.createdAt,
      e.type,
      e.category,
      e.description,
      e.paymentMethod,
      e.amount,
      e.actorName,
    ]);
    const csvContent = [
      header.map((cell) => toSafeCsvCell(cell)).join(','),
      ...rows.map((r) => r.map((cell) => toSafeCsvCell(cell)).join(',')),
    ].join('\n');
    const blob = new Blob([csvContent], {type: 'text/csv;charset=utf-8;'});
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `buku-kas-toko-dimas-jaya-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleLedgerPhotoUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setLedgerError('');
    setUploadingLedgerPhoto(true);
    try {
      const dataUrl = await compressImageFileToDataUrl(file, 960, 0.78);
      setLedgerReceiptPhoto(dataUrl);
    } catch (err) {
      setLedgerError(
        err instanceof Error ? err.message : 'Gagal membaca file foto bukti nota/kwitansi.'
      );
    } finally {
      setUploadingLedgerPhoto(false);
    }
  };

  const handleAddLedger = async (e: FormEvent) => {
    e.preventDefault();
    setLedgerError('');
    setLedgerSuccess('');
    setSavingLedger(true);
    try {
      const res = await apiFetch<{error?: string}>('/api/ops/ledger', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          type: entryType,
          category,
          description: description.trim(),
          amount: Number(amount),
          paymentMethod,
          receiptPhoto: ledgerReceiptPhoto || undefined,
        }),
      });
      if (!res.ok) {
        setLedgerError(res.data.error || 'Gagal mencatat buku kas.');
        return;
      }
      setDescription('');
      setAmount('');
      setLedgerReceiptPhoto('');
      await onRefresh();
    } catch {
      setLedgerError('Gagal menghubungi server.');
    } finally {
      setSavingLedger(false);
    }
  };

  const handleAddKasbon = async (e: FormEvent) => {
    e.preventDefault();
    setKasbonError('');
    setKasbonNeedsApproval(false);
    setKasbonApprovalMsg('');
    setSavingKasbon(true);
    try {
      const parsedLimit =
        kasbonCreditLimit !== ''
          ? Math.max(0, Math.round(Number(kasbonCreditLimit) || 0))
          : undefined;
      const res = await apiFetch<{error?: string; code?: string}>('/api/ops/kasbon', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          customerName: kasbonName.trim(),
          phone: kasbonPhone.trim(),
          address: kasbonAddress.trim(),
          amountDue: Number(kasbonAmount),
          dueDate: kasbonDueDate.trim() || undefined,
          note: kasbonNote.trim(),
          creditLimit: parsedLimit,
          overrideCreditLimit: isLeader && kasbonOverrideLimit ? true : undefined,
        }),
      });
      if (!res.ok) {
        setKasbonError(res.data.error || 'Gagal mencatat kasbon.');
        if (res.data.code === 'KASBON_APPROVAL_REQUIRED') {
          setKasbonNeedsApproval(true);
        }
        return;
      }
      setKasbonName('');
      setKasbonPhone('');
      setKasbonAddress('');
      setKasbonAmount('');
      setKasbonDueDate('');
      setKasbonNote('');
      setKasbonCreditLimit('');
      setKasbonOverrideLimit(false);
      setShowAddKasbon(false);
      await onRefresh();
    } catch {
      setKasbonError('Gagal menghubungi server.');
    } finally {
      setSavingKasbon(false);
    }
  };

  const handleRequestKasbonApproval = async () => {
    setKasbonApprovalMsg('');
    setSubmittingKasbonApproval(true);
    try {
      const res = await apiFetch<{error?: string}>('/api/ops/approvals', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          actionType: 'OVERRIDE_KASBON',
          targetId: kasbonName.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').slice(0, 80) || 'kasbon_baru',
          targetLabel: `${kasbonName.trim()} (${formatRupiah(Number(kasbonAmount) || 0)})`,
          reason: `Permintaan kasbon baru melebihi batas / menunggak: ${kasbonNote.trim() || kasbonError}`.slice(0, 480),
        }),
      });
      if (!res.ok) {
        setKasbonError(res.data.error || 'Gagal mengirim pengajuan persetujuan kasbon.');
        return;
      }
      setKasbonNeedsApproval(false);
      setKasbonError('');
      setKasbonApprovalMsg('Pengajuan izin kasbon berhasil dikirim ke Antrean Persetujuan Pemilik.');
      await onRefresh();
    } catch {
      setKasbonError('Gagal menghubungi server saat mengirim pengajuan kasbon.');
    } finally {
      setSubmittingKasbonApproval(false);
    }
  };

  const handleSaveKasbonLimit = async (record: KasbonRecord) => {
    setFinanceActionError('');
    setSavingKasbonLimit(true);
    try {
      const nextLimit = Math.max(0, Math.round(Number(kasbonLimitInput || 0)));
      const res = await apiFetch<{error?: string}>(`/api/ops/kasbon/${record.id}/limit`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({creditLimit: nextLimit}),
      });
      if (!res.ok) {
        setFinanceActionError(res.data.error || 'Gagal menyimpan batas kredit kasbon.');
        return;
      }
      setEditingLimitKasbonId(null);
      setKasbonLimitInput('');
      await onRefresh();
    } catch {
      setFinanceActionError('Gagal menghubungi server saat menyimpan batas kredit.');
    } finally {
      setSavingKasbonLimit(false);
    }
  };

  const handlePayKasbon = async (record: KasbonRecord) => {
    const remaining = Math.max(0, record.amountDue - record.totalPaid);
    const nominal = Number(payAmount || remaining);
    if (!Number.isFinite(nominal) || nominal <= 0) {
      setFinanceActionError('Nominal pembayaran kasbon tidak valid.');
      return;
    }

    setFinanceActionError('');
    setPayingKasbonSavingId(record.id);
    try {
      const res = await apiFetch<{error?: string}>(`/api/ops/kasbon/${record.id}/pay`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          amount: Math.min(nominal, remaining),
          paymentMethod: kasbonPayMethod,
        }),
      });
      if (!res.ok) {
        setFinanceActionError(res.data.error || 'Gagal mencatat pelunasan kasbon.');
        return;
      }
      setPayingKasbonId(null);
      setPayAmount('');
      setKasbonPayMethod('TUNAI');
      await onRefresh();
    } catch {
      setFinanceActionError('Gagal menghubungi server saat mencatat pembayaran kasbon.');
    } finally {
      setPayingKasbonSavingId(null);
    }
  };

  const handleSettleCod = async (orderIds?: string[]) => {
    const targetIds = orderIds ?? unsettledCodOrders.map((o) => o.id);
    if (targetIds.length === 0) return;
    setFinanceActionError('');
    setCodSettleMessage('');
    if (orderIds && orderIds.length === 1) {
      setSettlingCodId(orderIds[0]);
    } else {
      setSettlingAllCod(true);
    }
    try {
      const res = await apiFetch<{
        settledCount?: number;
        totalAmount?: number;
        error?: string;
      }>('/api/ops/courier/settle-cod', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({orderIds: targetIds}),
      });
      if (!res.ok) {
        setFinanceActionError(res.data.error || 'Gagal mencatat setoran tunai COD kurir.');
        return;
      }
      setCodSettleMessage(
        `${res.data.settledCount || targetIds.length} setoran COD (${formatRupiah(
          res.data.totalAmount || 0
        )}) masuk buku kas toko.`
      );
      await onRefresh();
    } catch {
      setFinanceActionError('Gagal menghubungi server saat menerima setoran COD.');
    } finally {
      setSettlingCodId(null);
      setSettlingAllCod(false);
    }
  };

  const handlePaySupplier = async (deliveryId: string) => {
    setFinanceActionError('');
    setPayingSupplierId(deliveryId);
    const chosenMethod = supplierPayMethods[deliveryId] || 'TRANSFER';
    try {
      const res = await apiFetch<{error?: string}>(
        `/api/ops/supplier/deliveries/${deliveryId}/pay`,
        {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${authToken}`,
          },
          body: JSON.stringify({paymentMethod: chosenMethod}),
        }
      );
      if (!res.ok) {
        setFinanceActionError(res.data.error || 'Gagal memproses pelunasan hutang pemasok.');
        return;
      }
      await onRefresh();
    } catch {
      setFinanceActionError('Gagal menghubungi server saat melunasi tagihan pemasok.');
    } finally {
      setPayingSupplierId(null);
    }
  };

  const handleDeleteLedger = async (entryId: string) => {
    setDeletingLedgerId(entryId);
    setLedgerError('');
    setLedgerSuccess('');
    try {
      const res = await apiFetch<{error?: string; requiresApproval?: boolean}>(
        `/api/ops/ledger/${entryId}`,
        {
          method: 'DELETE',
          headers: {Authorization: `Bearer ${authToken}`},
        }
      );
      if (!res.ok) {
        if (res.status === 403 && res.data.requiresApproval) {
          const targetEntry = ledger.find((l) => l.id === entryId);
          if (targetEntry) {
            setConfirmDeleteLedgerId(null);
            setPendingDeleteApproval({
              entry: targetEntry,
              reason: '',
              submitting: false,
            });
            return;
          }
        }
        setLedgerError(res.data.error || 'Gagal menghapus catatan kas.');
        return;
      }
      setConfirmDeleteLedgerId(null);
      await onRefresh();
    } catch {
      setLedgerError('Gagal menghubungi server saat menghapus catatan kas.');
    } finally {
      setDeletingLedgerId(null);
    }
  };

  const handleSubmitDeleteApproval = async (e: FormEvent) => {
    e.preventDefault();
    if (!pendingDeleteApproval) return;
    const {entry, reason} = pendingDeleteApproval;
    if (reason.trim().length < 4) {
      setLedgerError('Mohon isi alasan penghapusan kas minimal 4 karakter untuk ditinjau Pemilik.');
      return;
    }
    setLedgerError('');
    setPendingDeleteApproval({...pendingDeleteApproval, submitting: true});
    try {
      const res = await apiFetch<{error?: string}>('/api/ops/approvals', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          actionType: 'HAPUS_KAS',
          targetId: entry.id,
          targetLabel: `${entry.category} · ${entry.description} (${formatRupiah(entry.amount)})`,
          reason: reason.trim(),
        }),
      });
      if (!res.ok) {
        setLedgerError(res.data.error || 'Gagal mengirim permintaan persetujuan hapus kas.');
        setPendingDeleteApproval((prev) => (prev ? {...prev, submitting: false} : null));
        return;
      }
      setPendingDeleteApproval(null);
      setLedgerSuccess(
        'Pengajuan hapus catatan kas berhasil dikirim ke Antrean Persetujuan Pemilik.'
      );
      await onRefresh();
    } catch {
      setLedgerError('Gagal menghubungi server saat mengirim pengajuan persetujuan.');
      setPendingDeleteApproval((prev) => (prev ? {...prev, submitting: false} : null));
    }
  };

  return (
    <div className="space-y-8">
      {/* Lembar Tutup Kas Harian & Log Uji Coba v1.2 */}
      <ExecutionV12Panel
        role={role}
        actorName={actorName}
        settings={settings}
        orders={orders}
        shifts={shifts}
        approvalRequests={approvalRequests}
        trialRecords={trialRecords}
        authToken={authToken}
        onRefresh={onRefresh}
        defaultExpanded={false}
        initialSubTab="closing"
      />

      {isCashierKasbonMode ? (
        <div className="bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl px-5 py-3.5 text-xs text-zinc-700 dark:text-zinc-300">
          Mode Meja Kasir: khusus pengecekan, pencatatan, dan cicilan kasbon pelanggan. Buku kas
          harian dikelola Divisi Keuangan, Direktur &amp; Pemilik.
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-5">
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Pemasukan {dateFrom || dateTo ? '(Periode Terpilih)' : 'Tercatat'}
              </p>
              <p className="text-xl font-bold text-[#14532D] dark:text-emerald-400 tabular-price mt-1">
                {formatRupiah(totalMasuk)}
              </p>
            </div>
            <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-5">
              <p className="text-xs text-zinc-500 dark:text-zinc-400">Pemasukan Tunai vs QRIS/Transfer</p>
              <p className="text-sm font-bold text-zinc-900 dark:text-zinc-100 tabular-price mt-1.5">
                Tunai {formatRupiah(masukTunai)}
              </p>
              <p className="text-xs font-semibold text-[#14532D] dark:text-emerald-400 tabular-price">
                QRIS / Bank {formatRupiah(masukNonTunai)}
              </p>
            </div>
            <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-5">
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Pengeluaran {dateFrom || dateTo ? '(Periode Terpilih)' : 'Tercatat'}
              </p>
              <p className="text-xl font-bold text-zinc-900 dark:text-zinc-100 tabular-price mt-1">
                {formatRupiah(totalKeluar)}
              </p>
            </div>
            <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-5">
              <p className="text-xs text-zinc-500 dark:text-zinc-400">Selisih Arus Kas</p>
              <p className="text-xl font-bold text-zinc-900 dark:text-zinc-100 tabular-price mt-1">
                {formatRupiah(totalMasuk - totalKeluar)}
              </p>
            </div>
          </div>

          {/* Ringkasan Laba Rugi (P&L) */}
          <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-5">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-zinc-100 dark:border-zinc-800">
              <div>
                <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                  Ringkasan Laba Rugi &amp; Neraca Kas
                </h3>
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  {dateFrom || dateTo
                    ? `Periode: ${dateFrom || 'Awal'} s/d ${dateTo || 'Sekarang'}`
                    : 'Akumulasi seluruh buku kas tercatat'}
                </p>
              </div>
              <div className="flex items-center gap-4 text-xs">
                <span className="text-zinc-600 dark:text-zinc-400">
                  Piutang Kasbon:{' '}
                  <strong className="font-mono text-zinc-900 dark:text-zinc-100 tabular-price">
                    {formatRupiah(totalPiutangKasbon)}
                  </strong>
                </span>
                <span className="text-zinc-600 dark:text-zinc-400">
                  Hutang Tempo:{' '}
                  <strong className="font-mono text-amber-800 dark:text-amber-400 tabular-price">
                    {formatRupiah(totalHutangTempo)}
                  </strong>
                </span>
              </div>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-3 text-xs">
              <div className="space-y-2">
                <p className="font-semibold text-zinc-800 dark:text-zinc-200">Arus Kas Masuk</p>
                <div className="flex justify-between text-zinc-600 dark:text-zinc-400">
                  <span>Penjualan Toko, COD &amp; QRIS</span>
                  <span className="font-mono tabular-price text-zinc-900 dark:text-zinc-100">
                    {formatRupiah(penjualanSales)}
                  </span>
                </div>
                <div className="flex justify-between text-zinc-600 dark:text-zinc-400">
                  <span>Pelunasan Kasbon Warga</span>
                  <span className="font-mono tabular-price text-zinc-900 dark:text-zinc-100">
                    {formatRupiah(pelunasanKasbon)}
                  </span>
                </div>
                <div className="flex justify-between text-zinc-600 dark:text-zinc-400">
                  <span>Modal &amp; Pemasukan Lain</span>
                  <span className="font-mono tabular-price text-zinc-900 dark:text-zinc-100">
                    {formatRupiah(pemasukanLain)}
                  </span>
                </div>
                <div className="flex justify-between font-semibold text-[#14532D] dark:text-emerald-400 pt-1 border-t border-zinc-100 dark:border-zinc-800">
                  <span>Subtotal Pemasukan</span>
                  <span className="font-mono tabular-price">{formatRupiah(totalMasuk)}</span>
                </div>
              </div>

              <div className="space-y-2">
                <p className="font-semibold text-zinc-800 dark:text-zinc-200">Arus Kas Keluar &amp; Beban</p>
                <div className="flex justify-between text-zinc-600 dark:text-zinc-400">
                  <span>Kulakan Stok &amp; Bayar Pemasok</span>
                  <span className="font-mono tabular-price text-zinc-900 dark:text-zinc-100">
                    {formatRupiah(bebanKulakan)}
                  </span>
                </div>
                <div className="flex justify-between text-zinc-600 dark:text-zinc-400">
                  <span>Operasional Toko, Listrik, Bensin &amp; Refund</span>
                  <span className="font-mono tabular-price text-zinc-900 dark:text-zinc-100">
                    {formatRupiah(bebanOperasionalRefund)}
                  </span>
                </div>
                <div className="flex justify-between font-semibold text-zinc-900 dark:text-zinc-100 pt-1 border-t border-zinc-100 dark:border-zinc-800">
                  <span>Subtotal Pengeluaran</span>
                  <span className="font-mono tabular-price">{formatRupiah(totalKeluar)}</span>
                </div>
                <div className="flex justify-between font-bold text-zinc-900 dark:text-zinc-100 pt-1 border-t border-zinc-200 dark:border-zinc-700">
                  <span>Arus Kas Bersih Periode</span>
                  <span
                    className={`font-mono tabular-price ${
                      totalMasuk - totalKeluar >= 0 ? 'text-[#14532D] dark:text-emerald-400' : 'text-red-700 dark:text-red-400'
                    }`}
                  >
                    {formatRupiah(totalMasuk - totalKeluar)}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </>
      )}

      {canWriteLedger && (
        <form
          onSubmit={handleAddLedger}
          className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-6 space-y-4"
        >
          <h3 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
            Catat Pemasukan / Pengeluaran Kas
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            <div>
              <label htmlFor="ldg-type" className="block text-xs text-zinc-600 dark:text-zinc-400 mb-1">
                Jenis Kas
              </label>
              <select
                id="ldg-type"
                value={entryType}
                onChange={(e) => setEntryType(e.target.value as 'MASUK' | 'KELUAR')}
                className="w-full px-3 py-2 min-h-[40px] text-sm bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
              >
                <option value="KELUAR">Kas Keluar</option>
                <option value="MASUK">Kas Masuk</option>
              </select>
            </div>

            <div>
              <label htmlFor="ldg-cat" className="block text-xs text-zinc-600 dark:text-zinc-400 mb-1">
                Kategori
              </label>
              <select
                id="ldg-cat"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full px-3 py-2 min-h-[40px] text-sm bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
              >
                {LEDGER_OPERATIONAL_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            <div className="lg:col-span-2">
              <label htmlFor="ldg-desc" className="block text-xs text-zinc-600 dark:text-zinc-400 mb-1">
                Keterangan
              </label>
              <input
                id="ldg-desc"
                type="text"
                required
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Contoh: Beli stok minyak goreng 5 dus / Bayar tagihan listrik"
                className="w-full px-3 py-2 min-h-[40px] text-sm bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 border border-zinc-300 dark:border-zinc-700 rounded-lg"
              />
            </div>

            <div>
              <label htmlFor="ldg-amt" className="block text-xs text-zinc-600 dark:text-zinc-400 mb-1">
                Nominal (Rp)
              </label>
              <input
                id="ldg-amt"
                type="number"
                required
                min={500}
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="150000"
                className="w-full px-3 py-2 min-h-[40px] text-sm tabular-price bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 border border-zinc-300 dark:border-zinc-700 rounded-lg"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer">
              <Camera className="w-3.5 h-3.5 text-[#14532D] dark:text-emerald-400" aria-hidden="true" />
              <span>{uploadingLedgerPhoto ? 'Mengunggah...' : 'Unggah Foto Bukti Nota (Opsional)'}</span>
              <input
                type="file"
                accept="image/*"
                onChange={handleLedgerPhotoUpload}
                className="hidden"
              />
            </label>
            {ledgerReceiptPhoto && (
              <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-xs text-[#14532D] dark:text-emerald-300">
                <button
                  type="button"
                  onClick={() =>
                    setPreviewReceiptPhoto({
                      title: 'Pratinjau Bukti Nota Kas',
                      src: ledgerReceiptPhoto,
                    })
                  }
                  className="inline-flex items-center gap-1 font-medium hover:underline cursor-pointer"
                >
                  <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Lihat Foto Bukti</span>
                </button>
                <button
                  type="button"
                  onClick={() => setLedgerReceiptPhoto('')}
                  aria-label="Hapus foto bukti"
                  className="text-zinc-500 hover:text-red-600 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>
            )}
          </div>

          {ledgerError && (
            <p className="text-xs text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-900 rounded-lg p-2.5">
              {ledgerError}
            </p>
          )}
          {ledgerSuccess && (
            <p className="text-xs text-[#14532D] dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-900 rounded-lg p-2.5">
              {ledgerSuccess}
            </p>
          )}

          <div className="flex items-center justify-between gap-4">
            <select
              aria-label="Metode pembayaran kas"
              value={paymentMethod}
              onChange={(e) => setPaymentMethod(e.target.value)}
              className="px-3 py-2 min-h-[38px] text-xs bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
            >
              <option value="TUNAI">Kas Tunai Laci</option>
              <option value="TRANSFER">Transfer Bank</option>
              <option value="QRIS">QRIS (Simulasi Uji)</option>
              <option value="EWALLET">E-Wallet (DANA/OVO/GoPay)</option>
            </select>

            <button
              type="submit"
              disabled={savingLedger || uploadingLedgerPhoto}
              className="px-4 py-2 min-h-[40px] rounded-lg bg-[#14532D] dark:bg-emerald-700 text-white text-xs font-semibold hover:bg-[#166534] dark:hover:bg-emerald-600 disabled:opacity-60 cursor-pointer"
            >
              {savingLedger ? 'Menyimpan...' : 'Simpan Catatan Kas'}
            </button>
          </div>
        </form>
      )}

      {financeActionError && (
        <div
          role="alert"
          className="bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-900 rounded-xl px-4 py-3 flex items-center justify-between gap-3 text-xs text-red-700 dark:text-red-300"
        >
          <span>{financeActionError}</span>
          <button
            type="button"
            onClick={() => setFinanceActionError('')}
            className="font-semibold underline cursor-pointer shrink-0"
          >
            Tutup
          </button>
        </div>
      )}

      {codSettleMessage && (
        <div
          role="status"
          className="bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 rounded-xl px-4 py-3 flex items-center justify-between gap-3 text-xs text-[#14532D] dark:text-emerald-200"
        >
          <span>{codSettleMessage}</span>
          <button
            type="button"
            onClick={() => setCodSettleMessage('')}
            className="font-semibold underline cursor-pointer shrink-0"
          >
            Tutup
          </button>
        </div>
      )}

      {/* Antrean Setoran Tunai Kurir (COD) */}
      {canSettleCod && (unsettledCodOrders.length > 0 || recentlySettledCodOrders.length > 0) && (
        <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-zinc-200 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-semibold text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
                <Truck className="w-4 h-4 text-[#14532D] dark:text-emerald-400" aria-hidden="true" />
                <span>Antrean Setoran Tunai Kurir (COD)</span>
              </h3>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5 tabular-price">
                {unsettledCodOrders.length > 0
                  ? `${unsettledCodOrders.length} pengantaran selesai (${formatRupiah(
                      unsettledCodTotal
                    )}) menunggu setoran tunai kurir ke kasir/buku kas.`
                  : 'Semua uang tunai COD dari pengantaran selesai sudah disetor ke kas toko.'}
              </p>
            </div>
            {unsettledCodOrders.length > 1 && (
              <button
                type="button"
                disabled={settlingAllCod}
                onClick={() => handleSettleCod()}
                className="px-3.5 py-2 rounded-lg bg-[#14532D] dark:bg-emerald-700 text-white text-xs font-semibold hover:bg-[#166534] dark:hover:bg-emerald-600 disabled:opacity-60 cursor-pointer whitespace-nowrap"
              >
                {settlingAllCod
                  ? 'Memproses...'
                  : `Terima Semua Setoran (${formatRupiah(unsettledCodTotal)})`}
              </button>
            )}
          </div>

          {unsettledCodOrders.length > 0 && (
            <div className="px-6 py-2.5 bg-amber-50/80 dark:bg-amber-950/30 border-b border-amber-200/80 dark:border-amber-900/60 text-[11px] text-amber-900 dark:text-amber-200">
              Pisahkan fisik uang setoran COD dari uang laci belanja langsung (POS) dan langsung klik <strong>Terima Setoran COD</strong> saat uang diterima, agar hitungan tutup kasir harian tetap akurat (nama penerima tercatat otomatis).
            </div>
          )}

          {unsettledCodOrders.length > 0 && (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-800/60 text-zinc-500 dark:text-zinc-400">
                    <th className="py-3 px-4 font-medium">Pesanan</th>
                    <th className="py-3 px-4 font-medium">Pelanggan &amp; Kurir</th>
                    <th className="py-3 px-4 font-medium">Status Setoran</th>
                    <th className="py-3 px-4 font-medium text-right">Nominal Tunai</th>
                    <th className="py-3 px-4 font-medium text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                  {unsettledCodOrders.map((ord) => (
                    <tr key={ord.id} className="hover:bg-zinc-50 dark:hover:bg-zinc-800/40">
                      <td className="py-3 px-4 font-mono font-semibold text-zinc-800 dark:text-zinc-200 tabular-price">
                        {ord.orderNumber}
                        <div className="font-sans font-normal text-zinc-400 dark:text-zinc-500">
                          {formatShortDate(ord.codCollectedAt || ord.updatedAt)}
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <p className="font-semibold text-zinc-900 dark:text-zinc-100">
                          {ord.customerName}
                        </p>
                        <p className="text-zinc-500 dark:text-zinc-400">
                          Kurir: {ord.assignedCourierName || ord.courierName || 'Kurir Toko'}
                        </p>
                      </td>
                      <td className="py-3 px-4">
                        <span className="inline-block px-2 py-0.5 rounded bg-amber-50 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-800 text-[11px] font-semibold text-amber-800 dark:text-amber-300">
                          Belum Disetor
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-bold tabular-price text-zinc-900 dark:text-zinc-100">
                        {formatRupiah(ord.total)}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <button
                          type="button"
                          disabled={settlingCodId === ord.id || settlingAllCod}
                          onClick={() => handleSettleCod([ord.id])}
                          className="px-3 py-1.5 rounded-lg bg-[#14532D] dark:bg-emerald-700 text-white text-xs font-semibold hover:bg-[#166534] dark:hover:bg-emerald-600 disabled:opacity-60 cursor-pointer whitespace-nowrap"
                        >
                          {settlingCodId === ord.id ? 'Menyimpan...' : 'Terima Setoran COD'}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {recentlySettledCodOrders.length > 0 && (
            <div className="px-6 py-3 bg-zinc-50 dark:bg-zinc-950/50 border-t border-zinc-200 dark:border-zinc-800 flex flex-wrap items-center gap-3 text-[11px] text-zinc-600 dark:text-zinc-400">
              <span className="font-semibold text-zinc-700 dark:text-zinc-300 flex items-center gap-1">
                <CheckCircle2 className="w-3.5 h-3.5 text-[#14532D] dark:text-emerald-400" aria-hidden="true" />
                <span>Setoran Terbaru:</span>
              </span>
              {recentlySettledCodOrders.map((ord) => (
                <span
                  key={ord.id}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-[#14532D] dark:text-emerald-300 tabular-price"
                >
                  #{ord.orderNumber} · {formatRupiah(ord.total)} (Sudah Disetor)
                </span>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Supplier Payables (TEMPO) */}
      {!isCashierKasbonMode && tempoPayables.length > 0 && (
        <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-zinc-200 dark:border-zinc-800">
            <h3 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
              Tagihan Hutang Pemasok (Tempo)
            </h3>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
              Tagihan suplai dengan skema Tempo yang perlu dilunasi Divisi Keuangan / Pimpinan.
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-800/60 text-xs text-zinc-500 dark:text-zinc-400">
                  <th className="py-3 px-4 font-medium">Pemasok</th>
                  <th className="py-3 px-4 font-medium">Barang Suplai</th>
                  <th className="py-3 px-4 font-medium">Jatuh Tempo</th>
                  <th className="py-3 px-4 font-medium text-right">Total Tagihan</th>
                  {canWriteLedger && <th className="py-3 px-4 font-medium text-right">Aksi</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800 text-xs">
                {tempoPayables.map((d) => {
                  const dueState = getDueStatus(d.dueDate);
                  return (
                    <tr key={d.id} className="hover:bg-zinc-50 dark:hover:bg-zinc-800/40">
                      <td className="py-3 px-4 font-semibold text-zinc-900 dark:text-zinc-100">{d.supplierName}</td>
                      <td className="py-3 px-4 text-zinc-700 dark:text-zinc-300">
                        {d.productName} ({d.variantLabel}) x{d.quantity}
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={`font-medium ${
                            dueState === 'OVERDUE'
                              ? 'text-red-700 dark:text-red-400 font-semibold'
                              : dueState === 'SOON'
                                ? 'text-amber-700 dark:text-amber-400 font-semibold'
                                : 'text-zinc-700 dark:text-zinc-300'
                          }`}
                        >
                          {d.dueDate || 'Segera'}
                        </span>
                        {dueState === 'OVERDUE' && (
                          <span className="ml-2 inline-block px-1.5 py-0.5 rounded bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-900 text-red-700 dark:text-red-300 text-[10px] font-semibold">
                            Lewat Jatuh Tempo
                          </span>
                        )}
                        {dueState === 'SOON' && (
                          <span className="ml-2 inline-block px-1.5 py-0.5 rounded bg-amber-50 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-900 text-amber-800 dark:text-amber-300 text-[10px] font-semibold">
                            Jatuh Tempo ≤ 3 Hari
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-bold tabular-price text-zinc-900 dark:text-zinc-100">
                        {formatRupiah(d.unitCost * d.quantity)}
                      </td>
                      {canWriteLedger && (
                        <td className="py-3 px-4 text-right">
                          <div className="inline-flex items-center justify-end gap-1.5">
                            <select
                              aria-label={`Metode pelunasan ${d.supplierName}`}
                              value={supplierPayMethods[d.id] || 'TRANSFER'}
                              onChange={(e) =>
                                setSupplierPayMethods((prev) => ({
                                  ...prev,
                                  [d.id]: e.target.value as 'TRANSFER' | 'TUNAI',
                                }))
                              }
                              className="px-2 py-1.5 text-xs bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
                            >
                              <option value="TRANSFER">Transfer</option>
                              <option value="TUNAI">Tunai</option>
                            </select>
                            <button
                              type="button"
                              disabled={payingSupplierId === d.id}
                              onClick={() => handlePaySupplier(d.id)}
                              className="px-3 py-1.5 rounded-lg bg-[#14532D] dark:bg-emerald-700 text-white text-xs font-semibold hover:bg-[#166534] dark:hover:bg-emerald-600 disabled:opacity-60 cursor-pointer whitespace-nowrap"
                            >
                              {payingSupplierId === d.id ? 'Memproses...' : 'Bayar Lunas'}
                            </button>
                          </div>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Kasbon / Piutang Pelanggan */}
      <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-zinc-200 dark:border-zinc-800 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
                Catatan Bon / Kasbon Warga &amp; Warung
              </h3>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 tabular-price mt-0.5">
                Menampilkan {filteredKasbon.length} dari {kasbon.length} data kasbon
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleExportKasbonCsv}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs font-semibold text-zinc-800 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800 cursor-pointer whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5 text-[#14532D] dark:text-emerald-400" aria-hidden="true" />
                <span>Unduh CSV Kasbon</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowAddKasbon((v) => {
                    const next = !v;
                    if (next && !kasbonDueDate) {
                      setKasbonDueDate(getDefaultDueDateIso(settings?.kasbonDueDays ?? 14));
                    }
                    if (!next) {
                      setKasbonNeedsApproval(false);
                      setKasbonError('');
                    }
                    return next;
                  });
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#14532D] dark:bg-emerald-700 text-white text-xs font-semibold hover:bg-[#166534] dark:hover:bg-emerald-600 cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{showAddKasbon ? 'Tutup Form Kasbon' : 'Catat Kasbon Baru'}</span>
              </button>
            </div>
          </div>
          <p className="text-[11px] text-zinc-600 dark:text-zinc-400 bg-zinc-50 dark:bg-zinc-800/60 border border-zinc-200 dark:border-zinc-800 rounded-lg px-3 py-2">
            Aturan kasbon v1.2: batas bawaan{' '}
            <strong className="text-zinc-900 dark:text-zinc-100">
              {(settings?.defaultKasbonLimit ?? 200000) > 0
                ? formatRupiah(settings?.defaultKasbonLimit ?? 200000)
                : 'Tanpa batas'}
            </strong>{' '}
            · jatuh tempo bawaan{' '}
            <strong className="text-zinc-900 dark:text-zinc-100">
              {settings?.kasbonDueDays ?? 14} hari
            </strong>{' '}
            · lewat batas/menunggak:{' '}
            <strong className="text-zinc-900 dark:text-zinc-100">
              {settings?.requireApprovalForOverdueKasbon !== false
                ? 'perlu persetujuan Pemilik'
                : 'diizinkan langsung'}
            </strong>
            {settings?.backupOwnerName ? (
              <>
                {' '}
                · Pengganti Pemilik:{' '}
                <strong className="text-zinc-900 dark:text-zinc-100">
                  {settings.backupOwnerName}
                  {settings.backupOwnerPhone ? ` (${settings.backupOwnerPhone})` : ''}
                </strong>
              </>
            ) : null}
          </p>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  {id: 'ALL', label: `Semua (${kasbon.length})`},
                  {
                    id: 'UNPAID',
                    label: `Belum Lunas (${kasbon.filter((k) => k.amountDue - k.totalPaid > 0).length})`,
                  },
                  {
                    id: 'OVERDUE',
                    label: `Jatuh Tempo (${
                      kasbon.filter(
                        (k) =>
                          k.amountDue - k.totalPaid > 0 && getDueStatus(k.dueDate) === 'OVERDUE'
                      ).length
                    })`,
                  },
                  {
                    id: 'PAID',
                    label: `Lunas (${kasbon.filter((k) => k.amountDue - k.totalPaid <= 0).length})`,
                  },
                ] as {id: 'ALL' | 'UNPAID' | 'OVERDUE' | 'PAID'; label: string}[]
              ).map((chip) => (
                <button
                  key={chip.id}
                  type="button"
                  onClick={() => setKasbonFilter(chip.id)}
                  className={`px-2.5 py-1 rounded-md text-xs font-medium cursor-pointer whitespace-nowrap ${
                    kasbonFilter === chip.id
                      ? 'bg-[#14532D] dark:bg-emerald-700 text-white'
                      : 'border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-800'
                  }`}
                >
                  {chip.label}
                </button>
              ))}
            </div>
            <input
              type="search"
              value={kasbonSearch}
              onChange={(e) => setKasbonSearch(e.target.value)}
              placeholder="Cari nama warga, alamat, HP..."
              aria-label="Cari kasbon pelanggan"
              className="px-3 py-1.5 text-xs bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 border border-zinc-300 dark:border-zinc-700 rounded-lg w-full sm:w-56"
            />
          </div>
        </div>

        {showAddKasbon && (
          <form
            onSubmit={handleAddKasbon}
            className="p-5 bg-zinc-50 dark:bg-zinc-800/50 border-b border-zinc-200 dark:border-zinc-800 space-y-3"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              <div>
                <label htmlFor="ksb-name" className="block text-xs text-zinc-600 dark:text-zinc-400 mb-1">
                  Nama Warga / Warung
                </label>
                <input
                  id="ksb-name"
                  type="text"
                  required
                  value={kasbonName}
                  onChange={(e) => setKasbonName(e.target.value)}
                  placeholder="Contoh: Ibu Siti / Warung Pak Budi"
                  className="w-full px-3 py-2 min-h-[38px] text-sm bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 border border-zinc-300 dark:border-zinc-700 rounded-lg"
                />
              </div>
              <div>
                <label htmlFor="ksb-phone" className="block text-xs text-zinc-600 dark:text-zinc-400 mb-1">
                  Nomor WhatsApp (Opsional)
                </label>
                <input
                  id="ksb-phone"
                  type="tel"
                  value={kasbonPhone}
                  onChange={(e) => setKasbonPhone(e.target.value)}
                  placeholder="0812..."
                  className="w-full px-3 py-2 min-h-[38px] text-sm bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 border border-zinc-300 dark:border-zinc-700 rounded-lg"
                />
              </div>
              <div>
                <label htmlFor="ksb-addr" className="block text-xs text-zinc-600 dark:text-zinc-400 mb-1">
                  Alamat / Dusun (Opsional)
                </label>
                <input
                  id="ksb-addr"
                  type="text"
                  value={kasbonAddress}
                  onChange={(e) => setKasbonAddress(e.target.value)}
                  placeholder="Dusun II Gunung Batin Udik"
                  className="w-full px-3 py-2 min-h-[38px] text-sm bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 border border-zinc-300 dark:border-zinc-700 rounded-lg"
                />
              </div>
              <div>
                <label htmlFor="ksb-amt" className="block text-xs text-zinc-600 dark:text-zinc-400 mb-1">
                  Nominal Kasbon (Rp)
                </label>
                <input
                  id="ksb-amt"
                  type="number"
                  required
                  min={500}
                  value={kasbonAmount}
                  onChange={(e) => setKasbonAmount(e.target.value)}
                  placeholder="75000"
                  className="w-full px-3 py-2 min-h-[38px] text-sm tabular-price bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 border border-zinc-300 dark:border-zinc-700 rounded-lg"
                />
              </div>
              <div>
                <label htmlFor="ksb-due" className="block text-xs text-zinc-600 dark:text-zinc-400 mb-1">
                  Jatuh Tempo (Opsional)
                </label>
                <input
                  id="ksb-due"
                  type="date"
                  value={kasbonDueDate}
                  onChange={(e) => setKasbonDueDate(e.target.value)}
                  className="w-full px-3 py-2 min-h-[38px] text-sm bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
                />
              </div>
              <div>
                <label htmlFor="ksb-note" className="block text-xs text-zinc-600 dark:text-zinc-400 mb-1">
                  Catatan Barang
                </label>
                <input
                  id="ksb-note"
                  type="text"
                  value={kasbonNote}
                  onChange={(e) => setKasbonNote(e.target.value)}
                  placeholder="Beras 5 kg & minyak goreng"
                  className="w-full px-3 py-2 min-h-[38px] text-sm bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 border border-zinc-300 dark:border-zinc-700 rounded-lg"
                />
              </div>
              <div>
                <label htmlFor="ksb-limit" className="block text-xs text-zinc-600 dark:text-zinc-400 mb-1">
                  Batas Kredit Pelanggan (Rp, Opsional)
                </label>
                <input
                  id="ksb-limit"
                  type="number"
                  min={0}
                  step={25000}
                  value={kasbonCreditLimit}
                  onChange={(e) => setKasbonCreditLimit(e.target.value)}
                  placeholder="Kosongkan = ikut batas toko"
                  className="w-full px-3 py-2 min-h-[38px] text-sm tabular-price bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 border border-zinc-300 dark:border-zinc-700 rounded-lg"
                />
              </div>
            </div>
            {isLeader && (
              <label className="inline-flex items-center gap-2 text-xs text-zinc-700 dark:text-zinc-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={kasbonOverrideLimit}
                  onChange={(e) => setKasbonOverrideLimit(e.target.checked)}
                  className="w-4 h-4 accent-[#14532D] dark:accent-emerald-500 rounded"
                />
                <span>Izinkan melampaui batas kredit (Persetujuan Pemilik/Direktur)</span>
              </label>
            )}
            {kasbonApprovalMsg && (
              <p className="text-xs text-emerald-800 dark:text-emerald-200 bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-900 rounded-lg p-2.5">
                {kasbonApprovalMsg}
              </p>
            )}
            {kasbonError && (
              <div className="space-y-2 text-xs text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-900 rounded-lg p-2.5">
                <p>{kasbonError}</p>
                {kasbonNeedsApproval && !isLeader && (
                  <button
                    type="button"
                    disabled={submittingKasbonApproval}
                    onClick={handleRequestKasbonApproval}
                    className="px-3 py-1.5 rounded-md bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
                  >
                    {submittingKasbonApproval
                      ? 'Mengirim pengajuan...'
                      : 'Ajukan Persetujuan Pemilik'}
                  </button>
                )}
              </div>
            )}
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={savingKasbon}
                className="px-4 py-2 rounded-lg bg-[#14532D] dark:bg-emerald-700 text-white text-xs font-semibold hover:bg-[#166534] dark:hover:bg-emerald-600 cursor-pointer"
              >
                {savingKasbon ? 'Menyimpan...' : 'Simpan Catatan Kasbon'}
              </button>
            </div>
          </form>
        )}

        {filteredKasbon.length === 0 ? (
          <div className="p-6 text-center text-sm text-zinc-500 dark:text-zinc-400">
            {kasbon.length === 0
              ? 'Tidak ada catatan kasbon pelanggan.'
              : 'Tidak ada data kasbon pada filter ini.'}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-800/60 text-xs text-zinc-500 dark:text-zinc-400">
                  <th className="py-3 px-4 font-medium">Pelanggan</th>
                  <th className="py-3 px-4 font-medium">Catatan &amp; Tempo</th>
                  <th className="py-3 px-4 font-medium text-right">Total Bon</th>
                  <th className="py-3 px-4 font-medium text-right">Sisa Tagihan</th>
                  <th className="py-3 px-4 font-medium text-right">Pembayaran</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800 text-xs">
                {filteredKasbon.map((k) => {
                  const remaining = Math.max(0, k.amountDue - k.totalPaid);
                  const dueState = remaining > 0 ? getDueStatus(k.dueDate) : null;
                  const waDigits = formatWaPhone(k.phone || '');
                  const waMessage = encodeURIComponent(
                    `Halo ${k.customerName}, pengingat tagihan bon ${storeName} sebesar ${formatRupiah(remaining)}${
                      k.dueDate ? ` (jatuh tempo ${k.dueDate})` : ''
                    }. Terima kasih.`
                  );
                  return (
                    <tr key={k.id} className="hover:bg-zinc-50 dark:hover:bg-zinc-800/40">
                      <td className="py-3 px-4">
                        <p className="font-semibold text-zinc-900 dark:text-zinc-100">{k.customerName}</p>
                        <p className="text-zinc-500 dark:text-zinc-400">
                          {k.address}
                          {k.phone ? ` · ${k.phone}` : ''}
                        </p>
                        <div className="mt-1 flex flex-wrap items-center gap-1.5">
                          {k.creditLimit && k.creditLimit > 0 ? (
                            <span className="inline-block px-1.5 py-0.5 rounded bg-zinc-100 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-[10px] font-medium text-zinc-700 dark:text-zinc-300 tabular-price">
                              Limit: {formatRupiah(k.creditLimit)}
                            </span>
                          ) : (
                            <span className="text-[10px] text-zinc-400 dark:text-zinc-500">
                              Ikut batas toko
                            </span>
                          )}
                          {canWriteLedger && editingLimitKasbonId !== k.id && (
                            <button
                              type="button"
                              onClick={() => {
                                setEditingLimitKasbonId(k.id);
                                setKasbonLimitInput(String(k.creditLimit || ''));
                              }}
                              className="text-[10px] font-semibold text-[#14532D] dark:text-emerald-400 hover:underline cursor-pointer"
                            >
                              Atur Limit
                            </button>
                          )}
                        </div>
                        {canWriteLedger && editingLimitKasbonId === k.id && (
                          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                            <input
                              type="number"
                              min={0}
                              step={25000}
                              value={kasbonLimitInput}
                              onChange={(e) => setKasbonLimitInput(e.target.value)}
                              placeholder="0 = batas toko"
                              className="w-28 px-2 py-1 text-[11px] tabular-price bg-white dark:bg-zinc-950 border border-zinc-300 dark:border-zinc-700 rounded"
                            />
                            <button
                              type="button"
                              disabled={savingKasbonLimit}
                              onClick={() => handleSaveKasbonLimit(k)}
                              className="px-2 py-1 rounded bg-[#14532D] dark:bg-emerald-700 text-white text-[10px] font-semibold cursor-pointer"
                            >
                              {savingKasbonLimit ? '...' : 'Simpan'}
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingLimitKasbonId(null)}
                              className="text-[10px] text-zinc-500 cursor-pointer"
                            >
                              Batal
                            </button>
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 text-zinc-600 dark:text-zinc-400">
                        <p>{k.note}</p>
                        {k.dueDate && (
                          <p className="mt-0.5">
                            <span
                              className={
                                dueState === 'OVERDUE'
                                  ? 'text-red-700 dark:text-red-400 font-semibold'
                                  : dueState === 'SOON'
                                    ? 'text-amber-700 dark:text-amber-400 font-semibold'
                                    : 'text-zinc-500 dark:text-zinc-400'
                              }
                            >
                              Tempo: {k.dueDate}
                            </span>
                            {dueState === 'OVERDUE' && (
                              <span className="ml-1.5 inline-block px-1.5 py-0.5 rounded bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-900 text-red-700 dark:text-red-300 text-[10px] font-semibold">
                                Lewat Jatuh Tempo
                              </span>
                            )}
                            {dueState === 'SOON' && (
                              <span className="ml-1.5 inline-block px-1.5 py-0.5 rounded bg-amber-50 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-900 text-amber-800 dark:text-amber-300 text-[10px] font-semibold">
                                Jatuh Tempo ≤ 3 Hari
                              </span>
                            )}
                          </p>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-price text-zinc-700 dark:text-zinc-300">
                        {formatRupiah(k.amountDue)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-bold tabular-price text-zinc-900 dark:text-zinc-100">
                        {remaining === 0 ? (
                          <span className="text-[#14532D] dark:text-emerald-400">Lunas</span>
                        ) : (
                          formatRupiah(remaining)
                        )}
                      </td>
                      <td className="py-3 px-4 text-right">
                        {remaining > 0 && (
                          <div className="inline-flex flex-wrap justify-end items-center gap-1.5">
                            {waDigits && (
                              <a
                                href={`https://wa.me/${waDigits}?text=${waMessage}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/60 text-[#14532D] dark:text-emerald-300 font-medium hover:bg-emerald-100 dark:hover:bg-emerald-950 whitespace-nowrap"
                              >
                                <MessageCircle className="w-3 h-3" aria-hidden="true" />
                                <span>Ingatkan WA</span>
                              </a>
                            )}
                            {payingKasbonId === k.id ? (
                              <div className="inline-flex flex-wrap items-center gap-1.5">
                                <input
                                  type="number"
                                  min={1}
                                  max={remaining}
                                  value={payAmount}
                                  onChange={(e) => setPayAmount(e.target.value)}
                                  placeholder={String(remaining)}
                                  className="w-24 px-2 py-1 text-xs tabular-price bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded"
                                />
                                <select
                                  aria-label="Metode bayar kasbon"
                                  value={kasbonPayMethod}
                                  onChange={(e) =>
                                    setKasbonPayMethod(
                                      e.target.value as 'TUNAI' | 'QRIS' | 'TRANSFER' | 'EWALLET'
                                    )
                                  }
                                  className="px-2 py-1 text-xs bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded"
                                >
                                  <option value="TUNAI">Tunai</option>
                                  <option value="QRIS">QRIS</option>
                                  <option value="TRANSFER">Transfer</option>
                                  <option value="EWALLET">E-Wallet</option>
                                </select>
                                <button
                                  type="button"
                                  disabled={payingKasbonSavingId === k.id}
                                  onClick={() => handlePayKasbon(k)}
                                  className="px-2.5 py-1 rounded bg-[#14532D] dark:bg-emerald-700 text-white text-xs font-medium disabled:opacity-60 cursor-pointer whitespace-nowrap"
                                >
                                  {payingKasbonSavingId === k.id ? 'Menyimpan...' : 'Simpan'}
                                </button>
                                <button
                                  type="button"
                                  disabled={payingKasbonSavingId === k.id}
                                  onClick={() => setPayingKasbonId(null)}
                                  className="px-2 py-1 text-xs text-zinc-500 dark:text-zinc-400 cursor-pointer"
                                >
                                  Batal
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => {
                                  setPayingKasbonId(k.id);
                                  setPayAmount(String(remaining));
                                  setKasbonPayMethod('TUNAI');
                                }}
                                className="px-3 py-1.5 rounded border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-800 dark:text-zinc-200 font-medium hover:bg-zinc-50 dark:hover:bg-zinc-800 cursor-pointer whitespace-nowrap"
                              >
                                Catat Bayar
                              </button>
                            )}
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Ledger Table with Filters & CSV Export */}
      {!isCashierKasbonMode && (
        <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-zinc-200 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">Buku Kas Harian</h3>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 tabular-price mt-0.5">
                Menampilkan {filteredLedger.length} dari {ledger.length} transaksi kas
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <input
                type="date"
                aria-label="Dari tanggal"
                value={dateFrom}
                onChange={(e) => setDateFrom(e.target.value)}
                className="px-2.5 py-1.5 text-xs bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
              />
              <span className="text-xs text-zinc-400 dark:text-zinc-500">s/d</span>
              <input
                type="date"
                aria-label="Sampai tanggal"
                value={dateTo}
                onChange={(e) => setDateTo(e.target.value)}
                className="px-2.5 py-1.5 text-xs bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
              />
              {(dateFrom || dateTo) && (
                <button
                  type="button"
                  onClick={() => {
                    setDateFrom('');
                    setDateTo('');
                  }}
                  className="px-2 py-1.5 text-xs text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 cursor-pointer"
                >
                  Reset
                </button>
              )}
              <input
                type="search"
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
                placeholder="Cari kategori / keterangan..."
                className="px-3 py-1.5 text-xs bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 border border-zinc-300 dark:border-zinc-700 rounded-lg"
              />
              <select
                aria-label="Filter jenis kas"
                value={filterType}
                onChange={(e) => setFilterType(e.target.value as 'ALL' | 'MASUK' | 'KELUAR')}
                className="px-2.5 py-1.5 text-xs bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
              >
                <option value="ALL">Semua Jenis</option>
                <option value="MASUK">Kas Masuk</option>
                <option value="KELUAR">Kas Keluar</option>
              </select>
              <select
                aria-label="Filter metode bayar"
                value={filterMethod}
                onChange={(e) => setFilterMethod(e.target.value)}
                className="px-2.5 py-1.5 text-xs bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
              >
                <option value="ALL">Semua Metode</option>
                <option value="TUNAI">Tunai</option>
                <option value="NON_TUNAI">QRIS / Transfer / E-Wallet</option>
              </select>
              <button
                type="button"
                onClick={handleExportCsv}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs font-semibold text-zinc-800 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800 cursor-pointer whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5 text-[#14532D] dark:text-emerald-400" aria-hidden="true" />
                <span>Unduh CSV</span>
              </button>
            </div>
          </div>
          {pendingDeleteApproval && (
            <form
              onSubmit={handleSubmitDeleteApproval}
              className="px-6 py-4 bg-amber-50 dark:bg-amber-950/40 border-b border-amber-200 dark:border-amber-900 space-y-2.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-semibold text-amber-950 dark:text-amber-200">
                  Persetujuan Pemilik Diperlukan untuk Hapus Catatan Kas:{' '}
                  <span className="font-bold">
                    {pendingDeleteApproval.entry.category} · {formatRupiah(pendingDeleteApproval.entry.amount)}
                  </span>
                </p>
                <button
                  type="button"
                  onClick={() => setPendingDeleteApproval(null)}
                  className="text-xs text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 cursor-pointer"
                >
                  Batal
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  required
                  minLength={4}
                  value={pendingDeleteApproval.reason}
                  onChange={(e) =>
                    setPendingDeleteApproval((prev) =>
                      prev ? {...prev, reason: e.target.value} : null
                    )
                  }
                  placeholder="Alasan hapus (mis. salah input nominal dobel)..."
                  className="flex-1 min-w-[220px] px-3 py-1.5 text-xs bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-amber-300 dark:border-amber-800 rounded-lg"
                />
                <button
                  type="submit"
                  disabled={pendingDeleteApproval.submitting}
                  className="px-3.5 py-1.5 rounded-lg bg-[#14532D] dark:bg-emerald-700 text-white text-xs font-semibold hover:bg-[#166534] disabled:opacity-60 cursor-pointer whitespace-nowrap"
                >
                  {pendingDeleteApproval.submitting
                    ? 'Mengajukan...'
                    : 'Ajukan Hapus Kas ke Pemilik'}
                </button>
              </div>
            </form>
          )}

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-800/60 text-xs text-zinc-500 dark:text-zinc-400">
                  <th className="py-3 px-4 font-medium">Waktu</th>
                  <th className="py-3 px-4 font-medium">Kategori &amp; Keterangan</th>
                  <th className="py-3 px-4 font-medium">Metode</th>
                  <th className="py-3 px-4 font-medium">Petugas</th>
                  <th className="py-3 px-4 font-medium text-right">Nominal</th>
                  {canWriteLedger && <th className="py-3 px-4 font-medium text-right">Aksi</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800 text-xs">
                {filteredLedger.map((entry) => (
                  <tr key={entry.id} className="hover:bg-zinc-50 dark:hover:bg-zinc-800/40">
                    <td className="py-2.5 px-4 text-zinc-500 dark:text-zinc-400 whitespace-nowrap">
                      {formatShortDate(entry.createdAt)}
                    </td>
                    <td className="py-2.5 px-4">
                      <span className="font-semibold text-zinc-900 dark:text-zinc-100">{entry.category}</span>
                      <span className="text-zinc-400 dark:text-zinc-600 mx-1.5">·</span>
                      <span className="text-zinc-700 dark:text-zinc-300">{entry.description}</span>
                      {entry.receiptPhoto && (
                        <button
                          type="button"
                          onClick={() =>
                            setPreviewReceiptPhoto({
                              title: `Bukti Nota · ${entry.category} (${formatShortDate(entry.createdAt)})`,
                              src: entry.receiptPhoto!,
                            })
                          }
                          className="ml-2 inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-900 text-[#14532D] dark:text-emerald-300 text-[10px] font-semibold hover:underline cursor-pointer"
                        >
                          <Eye className="w-3 h-3" aria-hidden="true" />
                          <span>Lihat Bukti</span>
                        </button>
                      )}
                    </td>
                    <td className="py-2.5 px-4 text-zinc-600 dark:text-zinc-400">{entry.paymentMethod}</td>
                    <td className="py-2.5 px-4 text-zinc-600 dark:text-zinc-400">{entry.actorName}</td>
                    <td
                      className={`py-2.5 px-4 text-right font-mono font-semibold tabular-price ${
                        entry.type === 'MASUK' ? 'text-[#14532D] dark:text-emerald-400' : 'text-red-700 dark:text-red-400'
                      }`}
                    >
                      {entry.type === 'MASUK' ? '+' : '-'} {formatRupiah(entry.amount)}
                    </td>
                    {canWriteLedger && (
                      <td className="py-2.5 px-4 text-right">
                        {confirmDeleteLedgerId === entry.id ? (
                          <span className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={deletingLedgerId === entry.id}
                              onClick={() => handleDeleteLedger(entry.id)}
                              className="px-2 py-0.5 rounded bg-red-600 text-white text-[11px] font-semibold cursor-pointer whitespace-nowrap"
                            >
                              {deletingLedgerId === entry.id ? '...' : 'Yakin Hapus?'}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteLedgerId(null)}
                              className="text-[11px] text-zinc-500 dark:text-zinc-400 cursor-pointer"
                            >
                              Batal
                            </button>
                          </span>
                        ) : (
                          <button
                            type="button"
                            aria-label={`Hapus catatan kas ${entry.description}`}
                            onClick={() => setConfirmDeleteLedgerId(entry.id)}
                            className="p-1 text-zinc-400 dark:text-zinc-500 hover:text-red-600 dark:hover:text-red-400 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {previewReceiptPhoto && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4"
          onClick={() => setPreviewReceiptPhoto(null)}
        >
          <div
            className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-xl max-w-lg w-full overflow-hidden shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-2">
              <p className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                {previewReceiptPhoto.title}
              </p>
              <button
                type="button"
                onClick={() => setPreviewReceiptPhoto(null)}
                aria-label="Tutup foto bukti"
                className="p-1 text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 bg-zinc-50 dark:bg-zinc-950 flex justify-center">
              <img
                src={previewReceiptPhoto.src}
                alt={previewReceiptPhoto.title}
                className="max-h-[70vh] w-auto rounded-lg object-contain"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
