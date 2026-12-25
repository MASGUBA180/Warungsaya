import {
  ArrowDown,
  ArrowUp,
  Camera,
  Check,
  CreditCard,
  ExternalLink,
  Image as ImageIcon,
  LayoutTemplate,
  ListChecks,
  Lock,
  MapPin,
  Navigation,
  Plus,
  RotateCcw,
  Save,
  Sparkles,
  Store,
  Tag,
  Trash2,
} from 'lucide-react';
import {useEffect, useState, type ChangeEvent, type FormEvent} from 'react';
import {apiFetch} from '../../lib/apiClient';
import {compressImageFileToDataUrl} from '../../lib/imageHelpers';
import {
  DEFAULT_ORDER_STEPS_LIST,
  DEFAULT_STORE_GALLERY,
  DEFAULT_STORE_HERO_IMAGE,
  DEFAULT_STORE_HIGHLIGHTS_LIST,
  DEFAULT_STORE_SETTINGS,
  DEFAULT_STORE_TESTIMONIALS,
  DEFAULT_STOREFRONT_CONTENT,
  resolveStorefrontContent,
  STORE_CATEGORIES,
} from '../../lib/storeData';
import type {
  DivisionRole,
  GeoPoint,
  ProductCategory,
  StorefrontContentConfig,
  StoreGalleryItem,
  StoreHighlightItem,
  StoreOrderStepItem,
  StoreSettings,
} from '../../types/store';
import {DeliveryMap} from '../DeliveryMap';
import {ResilientImage} from '../ResilientImage';

type EditorSubTab =
  | 'identitas'
  | 'beranda'
  | 'foto'
  | 'keunggulan'
  | 'promo'
  | 'pembayaran_testimoni';

interface StorefrontEditorPanelProps {
  settings: StoreSettings;
  currentUserRole?: DivisionRole;
  authToken: string;
  onRefresh: () => Promise<void>;
  onOpenWarehouseTab: () => void;
}

const SUB_TABS: {id: EditorSubTab; label: string; icon: typeof Store}[] = [
  {id: 'identitas', label: 'Identitas & Logo', icon: Store},
  {id: 'beranda', label: 'Tulisan Beranda & Katalog', icon: LayoutTemplate},
  {id: 'foto', label: 'Foto Sampul & Galeri', icon: ImageIcon},
  {id: 'keunggulan', label: 'Keunggulan, Cara Pesan & Footer', icon: ListChecks},
  {id: 'promo', label: 'Promo, Ongkir & Peta GPS', icon: Tag},
  {id: 'pembayaran_testimoni', label: 'Rekening, Retur & Testimoni', icon: CreditCard},
];

export function StorefrontEditorPanel({
  settings,
  currentUserRole,
  authToken,
  onRefresh,
  onOpenWarehouseTab,
}: StorefrontEditorPanelProps) {
  const isOwner = currentUserRole === 'PEMILIK';
  const [activeSubTab, setActiveSubTab] = useState<EditorSubTab>('identitas');

  // Identity & Contact
  const [name, setName] = useState(settings.name);
  const [tagline, setTagline] = useState(settings.tagline);
  const [logoImage, setLogoImage] = useState(settings.logoImage || '');
  const [whatsappNumber, setWhatsappNumber] = useState(settings.whatsappNumber || '6285769535733');
  const [email, setEmail] = useState(settings.email || 'kontak@tokodimasjaya.id');
  const [storeUrl, setStoreUrl] = useState(settings.storeUrl || '');
  const [isPkp, setIsPkp] = useState(Boolean(settings.isPkp));
  const [npwp, setNpwp] = useState(settings.npwp || '');

  // Address, Hours, Delivery & Map
  const [streetAddress, setStreetAddress] = useState(settings.streetAddress);
  const [district, setDistrict] = useState(settings.district);
  const [province, setProvince] = useState(settings.province);
  const [fullAddress, setFullAddress] = useState(settings.fullAddress);
  const [mapsUrl, setMapsUrl] = useState(settings.mapsUrl);
  const [hours, setHours] = useState(settings.hours);
  const [daysOpen, setDaysOpen] = useState(settings.daysOpen);
  const [deliveryArea, setDeliveryArea] = useState(settings.deliveryArea);
  const [deliveryFee, setDeliveryFee] = useState(String(settings.deliveryFee));
  const [freeDeliveryMin, setFreeDeliveryMin] = useState(String(settings.freeDeliveryMin));
  const [outsideDeliveryFee, setOutsideDeliveryFee] = useState(
    String(settings.outsideDeliveryFee ?? 10000)
  );
  const [outsideFreeDeliveryMin, setOutsideFreeDeliveryMin] = useState(
    String(settings.outsideFreeDeliveryMin ?? 150000)
  );
  const [localDeliveryRadiusKm, setLocalDeliveryRadiusKm] = useState(
    String(settings.localDeliveryRadiusKm ?? 1.5)
  );
  const [maxDeliveryRadiusKm, setMaxDeliveryRadiusKm] = useState(
    String(settings.maxDeliveryRadiusKm ?? 7)
  );
  const [storeCoords, setStoreCoords] = useState<GeoPoint | null>(settings.storeCoords ?? null);
  const [storeGpsNotice, setStoreGpsNotice] = useState('');
  const [transferBankInfo, setTransferBankInfo] = useState(
    settings.transferBankInfo || DEFAULT_STORE_SETTINGS.transferBankInfo || ''
  );
  const [ewalletInfo, setEwalletInfo] = useState(
    settings.ewalletInfo || DEFAULT_STORE_SETTINGS.ewalletInfo || ''
  );
  const [outsideHoursPolicy, setOutsideHoursPolicy] = useState<'ALLOW_PREORDER' | 'BLOCK'>(
    settings.outsideHoursPolicy === 'BLOCK' ? 'BLOCK' : 'ALLOW_PREORDER'
  );
  const [maskCustomerPhoneForStaff, setMaskCustomerPhoneForStaff] = useState(
    Boolean(settings.maskCustomerPhoneForStaff)
  );
  const [defaultKasbonLimit, setDefaultKasbonLimit] = useState(
    String(settings.defaultKasbonLimit ?? 200000)
  );
  const [kasbonDueDays, setKasbonDueDays] = useState(String(settings.kasbonDueDays ?? 14));
  const [requireApprovalForOverdueKasbon, setRequireApprovalForOverdueKasbon] = useState(
    settings.requireApprovalForOverdueKasbon !== false
  );
  const [reportAnyCashDiscrepancy, setReportAnyCashDiscrepancy] = useState(
    settings.reportAnyCashDiscrepancy !== false
  );
  const [backupOwnerName, setBackupOwnerName] = useState(settings.backupOwnerName || '');
  const [backupOwnerPhone, setBackupOwnerPhone] = useState(settings.backupOwnerPhone || '');

  // Promo Banner
  const defaultPromo = settings.promoBanner ?? DEFAULT_STORE_SETTINGS.promoBanner!;
  const [promoEnabled, setPromoEnabled] = useState(defaultPromo.enabled);
  const [promoBadge, setPromoBadge] = useState(defaultPromo.badge);
  const [promoTitle, setPromoTitle] = useState(defaultPromo.title);
  const [promoDescription, setPromoDescription] = useState(defaultPromo.description);
  const [promoCtaLabel, setPromoCtaLabel] = useState(defaultPromo.ctaLabel);
  const [promoTargetCategory, setPromoTargetCategory] = useState<ProductCategory>(
    defaultPromo.targetCategory || 'Sembako'
  );

  // Hero & Gallery Photos
  const [heroImage, setHeroImage] = useState(settings.heroImage || DEFAULT_STORE_HERO_IMAGE);
  const [galleryImages, setGalleryImages] = useState<StoreGalleryItem[]>(
    settings.galleryImages && settings.galleryImages.length > 0
      ? settings.galleryImages
      : DEFAULT_STORE_GALLERY
  );

  // Storefront Text, Lists & Toggles
  const [content, setContent] = useState<StorefrontContentConfig>(() =>
    resolveStorefrontContent(settings.storefrontContent)
  );

  // Save/Upload states
  const [photoError, setPhotoError] = useState('');
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    setName(settings.name);
    setTagline(settings.tagline);
    setLogoImage(settings.logoImage || '');
    setWhatsappNumber(settings.whatsappNumber || '6285769535733');
    setEmail(settings.email || 'kontak@tokodimasjaya.id');
    setStoreUrl(settings.storeUrl || '');
    setIsPkp(Boolean(settings.isPkp));
    setNpwp(settings.npwp || '');
    setStreetAddress(settings.streetAddress);
    setDistrict(settings.district);
    setProvince(settings.province);
    setFullAddress(settings.fullAddress);
    setMapsUrl(settings.mapsUrl);
    setHours(settings.hours);
    setDaysOpen(settings.daysOpen);
    setDeliveryArea(settings.deliveryArea);
    setDeliveryFee(String(settings.deliveryFee));
    setFreeDeliveryMin(String(settings.freeDeliveryMin));
    setOutsideDeliveryFee(String(settings.outsideDeliveryFee ?? 10000));
    setOutsideFreeDeliveryMin(String(settings.outsideFreeDeliveryMin ?? 150000));
    setLocalDeliveryRadiusKm(String(settings.localDeliveryRadiusKm ?? 1.5));
    setMaxDeliveryRadiusKm(String(settings.maxDeliveryRadiusKm ?? 7));
    setStoreCoords(settings.storeCoords ?? null);
    setTransferBankInfo(settings.transferBankInfo || DEFAULT_STORE_SETTINGS.transferBankInfo || '');
    setEwalletInfo(settings.ewalletInfo || DEFAULT_STORE_SETTINGS.ewalletInfo || '');
    setOutsideHoursPolicy(settings.outsideHoursPolicy === 'BLOCK' ? 'BLOCK' : 'ALLOW_PREORDER');
    setMaskCustomerPhoneForStaff(Boolean(settings.maskCustomerPhoneForStaff));
    setDefaultKasbonLimit(String(settings.defaultKasbonLimit ?? 200000));
    setKasbonDueDays(String(settings.kasbonDueDays ?? 14));
    setRequireApprovalForOverdueKasbon(settings.requireApprovalForOverdueKasbon !== false);
    setReportAnyCashDiscrepancy(settings.reportAnyCashDiscrepancy !== false);
    setBackupOwnerName(settings.backupOwnerName || '');
    setBackupOwnerPhone(settings.backupOwnerPhone || '');

    const syncedPromo = settings.promoBanner ?? DEFAULT_STORE_SETTINGS.promoBanner!;
    setPromoEnabled(syncedPromo.enabled);
    setPromoBadge(syncedPromo.badge);
    setPromoTitle(syncedPromo.title);
    setPromoDescription(syncedPromo.description);
    setPromoCtaLabel(syncedPromo.ctaLabel);
    setPromoTargetCategory(syncedPromo.targetCategory || 'Sembako');

    setHeroImage(settings.heroImage || DEFAULT_STORE_HERO_IMAGE);
    setGalleryImages(
      settings.galleryImages && settings.galleryImages.length > 0
        ? settings.galleryImages
        : DEFAULT_STORE_GALLERY
    );
    setContent(resolveStorefrontContent(settings.storefrontContent));
  }, [settings]);

  const updateContent = <K extends keyof StorefrontContentConfig>(
    key: K,
    val: StorefrontContentConfig[K]
  ) => {
    setContent((prev) => ({...prev, [key]: val}));
    setSavedMsg('');
  };

  const handleLogoUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setPhotoError('');
    try {
      const dataUrl = await compressImageFileToDataUrl(file, 320, 0.85, 180_000);
      setLogoImage(dataUrl);
      setSavedMsg('');
    } catch (err) {
      setPhotoError(err instanceof Error ? err.message : 'Gagal memproses logo warung.');
    }
  };

  const handleHeroImageUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setPhotoError('');
    try {
      const dataUrl = await compressImageFileToDataUrl(file, 1080, 0.78, 220_000);
      setHeroImage(dataUrl);
      setSavedMsg('');
    } catch (err) {
      setPhotoError(err instanceof Error ? err.message : 'Gagal memproses foto sampul.');
    }
  };

  const handleGalleryImageUpload = async (itemId: string, e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setPhotoError('');
    try {
      const dataUrl = await compressImageFileToDataUrl(file, 840, 0.76, 220_000);
      setGalleryImages((prev) =>
        prev.map((item) => (item.id === itemId ? {...item, image: dataUrl} : item))
      );
      setSavedMsg('');
    } catch (err) {
      setPhotoError(err instanceof Error ? err.message : 'Gagal memproses foto galeri.');
    }
  };

  const handleAddGalleryItem = () => {
    if (galleryImages.length >= 12) {
      setPhotoError('Maksimal 12 foto kelengkapan toko di galeri etalase.');
      return;
    }
    setPhotoError('');
    const nextIdx = galleryImages.length + 1;
    setGalleryImages((prev) => [
      ...prev,
      {
        id: `gal-${Date.now()}-${nextIdx}`,
        title: `Rak & Area Warung #${nextIdx}`,
        caption: 'Stok barang harian tertata rapi siap dipilih.',
        image: DEFAULT_STORE_GALLERY[nextIdx % DEFAULT_STORE_GALLERY.length].image,
      },
    ]);
    setSavedMsg('');
  };

  const moveGalleryItem = (index: number, direction: -1 | 1) => {
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= galleryImages.length) return;
    setGalleryImages((prev) => {
      const copy = [...prev];
      const [moved] = copy.splice(index, 1);
      copy.splice(targetIndex, 0, moved);
      return copy;
    });
    setSavedMsg('');
  };

  // Highlights list helpers
  const handleAddHighlight = () => {
    if (content.highlights.length >= 8) return;
    const nextIdx = content.highlights.length + 1;
    const nextItem: StoreHighlightItem = {
      id: `hl-${Date.now()}-${nextIdx}`,
      title: `Keunggulan Warung #${nextIdx}`,
      detail: 'Tulis alasan warga senang berbelanja di warung Anda.',
    };
    updateContent('highlights', [...content.highlights, nextItem]);
  };

  const moveHighlight = (index: number, direction: -1 | 1) => {
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= content.highlights.length) return;
    const copy = [...content.highlights];
    const [moved] = copy.splice(index, 1);
    copy.splice(targetIndex, 0, moved);
    updateContent('highlights', copy);
  };

  // Order steps list helpers
  const handleAddOrderStep = () => {
    if (content.orderGuideSteps.length >= 8) return;
    const nextIdx = content.orderGuideSteps.length + 1;
    const nextItem: StoreOrderStepItem = {
      id: `step-${Date.now()}-${nextIdx}`,
      title: `Langkah Pesan #${nextIdx}`,
      text: 'Jelaskan langkah praktis bagi pembeli di sini.',
    };
    updateContent('orderGuideSteps', [...content.orderGuideSteps, nextItem]);
  };

  const moveOrderStep = (index: number, direction: -1 | 1) => {
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= content.orderGuideSteps.length) return;
    const copy = [...content.orderGuideSteps];
    const [moved] = copy.splice(index, 1);
    copy.splice(targetIndex, 0, moved);
    updateContent('orderGuideSteps', copy);
  };

  const handleCaptureStoreGps = () => {
    if (!navigator.geolocation) {
      setStoreGpsNotice('Browser tidak mendukung GPS. Klik langsung lokasi toko di peta.');
      return;
    }
    setStoreGpsNotice('Mengambil koordinat GPS toko...');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const pt: GeoPoint = {
          lat: Number(pos.coords.latitude.toFixed(6)),
          lng: Number(pos.coords.longitude.toFixed(6)),
        };
        setStoreCoords(pt);
        setStoreGpsNotice(
          `Pin toko diperbarui (${pt.lat.toFixed(4)}, ${pt.lng.toFixed(4)}). Klik Simpan Perubahan Etalase.`
        );
      },
      () => {
        setStoreGpsNotice('Izin GPS belum aktif. Anda tetap bisa klik langsung titik toko di peta.');
      },
      {enableHighAccuracy: true, timeout: 8000}
    );
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSavedMsg('');
    setErrorMsg('');
    try {
      const cleanedGallery = galleryImages
        .map((item, idx) => ({
          id: item.id || `gal-${idx + 1}`,
          title: item.title.trim() || `Kelengkapan Toko #${idx + 1}`,
          caption: (item.caption || '').trim(),
          image: item.image,
        }))
        .filter((item) => Boolean(item.image));

      const res = await apiFetch<{error?: string; warning?: string}>('/api/ops/settings', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          name: name.trim(),
          tagline: tagline.trim(),
          logoImage,
          streetAddress: streetAddress.trim(),
          district: district.trim(),
          province: province.trim(),
          fullAddress: fullAddress.trim(),
          mapsUrl: mapsUrl.trim(),
          storeUrl: storeUrl.trim(),
          hours: hours.trim(),
          daysOpen: daysOpen.trim(),
          deliveryArea: deliveryArea.trim(),
          deliveryFee: Number(deliveryFee),
          freeDeliveryMin: Number(freeDeliveryMin),
          outsideDeliveryFee: Number(outsideDeliveryFee),
          outsideFreeDeliveryMin: Number(outsideFreeDeliveryMin),
          localDeliveryRadiusKm: Number(localDeliveryRadiusKm),
          maxDeliveryRadiusKm: Number(maxDeliveryRadiusKm),
          whatsappNumber: whatsappNumber.trim(),
          email: email.trim(),
          outsideHoursPolicy,
          ...(isOwner
            ? {
                transferBankInfo: transferBankInfo.trim(),
                ewalletInfo: ewalletInfo.trim(),
                isPkp,
                npwp: npwp.trim(),
                maskCustomerPhoneForStaff,
                defaultKasbonLimit: Math.max(0, Math.round(Number(defaultKasbonLimit) || 0)),
                kasbonDueDays: Math.max(1, Math.min(365, Math.round(Number(kasbonDueDays) || 14))),
                requireApprovalForOverdueKasbon,
                reportAnyCashDiscrepancy,
                backupOwnerName: backupOwnerName.trim(),
                backupOwnerPhone: backupOwnerPhone.trim(),
              }
            : {}),
          heroImage,
          galleryImages: cleanedGallery,
          promoBanner: {
            enabled: promoEnabled,
            badge: promoBadge.trim() || 'Promo Hari Ini',
            title: promoTitle.trim(),
            description: promoDescription.trim(),
            ctaLabel: promoCtaLabel.trim() || 'Lihat Promo',
            targetCategory: promoTargetCategory,
          },
          storefrontContent: content,
          storeCoords,
        }),
      });

      if (res.ok) {
        setSavedMsg(
          res.data.warning
            ? `Pengaturan toko tersimpan. Catatan: ${res.data.warning}`
            : 'Semua perubahan tulisan, foto, logo & pengaturan warung berhasil disimpan ke etalase.'
        );
        await onRefresh();
      } else {
        setErrorMsg(res.data.error || 'Gagal menyimpan perubahan etalase.');
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error && err.message
          ? err.message
          : 'Gagal menyimpan perubahan etalase.'
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSave} className="space-y-6">
      {/* Header & Quick Link to Product Photos/Prices */}
      <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h3 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
            Sesuaikan Etalase, Tulisan &amp; Foto Warung Asli
          </h3>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
            Atur nama warung, logo, semua teks halaman depan, keunggulan, cara pesan, foto suasana, promo, hingga peta GPS.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onOpenWarehouseTab}
            className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[38px] rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs font-semibold text-[#14532D] dark:text-emerald-400 hover:bg-zinc-50 dark:hover:bg-zinc-800 cursor-pointer whitespace-nowrap shrink-0"
          >
            <span>Edit Foto &amp; Harga Barang →</span>
          </button>
        </div>
      </div>

      {/* Sub-navigation Segmented Tabs */}
      <div
        role="tablist"
        aria-label="Bagian kustomisasi etalase warung"
        className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0 sm:flex-wrap"
      >
        {SUB_TABS.map((tab) => {
          const active = activeSubTab === tab.id;
          const Icon = tab.icon;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setActiveSubTab(tab.id)}
              className={`inline-flex items-center gap-2 px-3.5 py-2 min-h-[40px] rounded-lg border text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                active
                  ? 'bg-[#14532D] dark:bg-emerald-700 text-white border-[#14532D] dark:border-emerald-700'
                  : 'bg-white dark:bg-zinc-900 border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-800'
              }`}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {photoError && (
        <p className="text-xs text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-900 rounded-lg p-3">
          {photoError}
        </p>
      )}

      {/* TAB 1: IDENTITAS & LOGO */}
      {activeSubTab === 'identitas' && (
        <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-6 space-y-6">
          {/* Logo upload */}
          <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-950/40 p-4 flex flex-col sm:flex-row sm:items-center gap-4">
            <div className="w-16 h-16 rounded-xl overflow-hidden border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 flex items-center justify-center shrink-0">
              {logoImage ? (
                <img
                  src={logoImage}
                  alt={`Logo ${name}`}
                  className="w-full h-full object-cover"
                />
              ) : (
                <Store className="w-7 h-7 text-[#14532D] dark:text-emerald-400" aria-hidden="true" />
              )}
            </div>
            <div className="flex-1 min-w-0 space-y-2">
              <div>
                <p className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                  Logo / Foto Profil Warung
                </p>
                <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                  Tampil di menu atas, footer bawah, dan portal operasional menggantikan ikon standar.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <label className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[34px] rounded-lg bg-[#14532D] dark:bg-emerald-700 text-white text-xs font-semibold hover:bg-[#166534] dark:hover:bg-emerald-600 cursor-pointer whitespace-nowrap shrink-0">
                  <Camera className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{logoImage ? 'Ganti Logo' : 'Unggah Logo'}</span>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleLogoUpload}
                    className="sr-only"
                  />
                </label>
                {logoImage && (
                  <button
                    type="button"
                    onClick={() => {
                      setLogoImage('');
                      setSavedMsg('');
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[34px] rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Pakai Ikon Bawaan</span>
                  </button>
                )}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label htmlFor="cms-name" className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                Nama Warung / Toko
              </label>
              <input
                id="cms-name"
                type="text"
                required
                minLength={2}
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full px-3 py-2 min-h-[40px] text-sm bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
              />
            </div>

            <div>
              <label htmlFor="cms-tagline" className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                Tagline Singkat (Muncul di Judul Tab Browser)
              </label>
              <input
                id="cms-tagline"
                type="text"
                value={tagline}
                onChange={(e) => setTagline(e.target.value)}
                className="w-full px-3 py-2 min-h-[40px] text-sm bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
              />
            </div>

            <div>
              <label htmlFor="cms-wa" className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                Nomor Telepon / WhatsApp Resmi (Format 628...)
              </label>
              <input
                id="cms-wa"
                type="text"
                value={whatsappNumber}
                onChange={(e) => setWhatsappNumber(e.target.value)}
                placeholder="6285769535733"
                className="w-full px-3 py-2 min-h-[40px] text-sm font-mono bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
              />
            </div>

            <div>
              <label htmlFor="cms-email" className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                Email / Gmail Toko
              </label>
              <input
                id="cms-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="kontak@tokodimasjaya.id"
                className="w-full px-3 py-2 min-h-[40px] text-sm bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
              />
            </div>
          </div>

          <div className="pt-4 border-t border-zinc-100 dark:border-zinc-800 space-y-4">
            <p className="text-xs font-semibold text-zinc-800 dark:text-zinc-200 flex items-center gap-1.5">
              <MapPin className="w-3.5 h-3.5 text-[#14532D] dark:text-emerald-400" aria-hidden="true" />
              <span>Alamat Fisik Warung</span>
            </p>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label htmlFor="cms-street" className="block text-xs text-zinc-600 dark:text-zinc-400 mb-1">
                  Jalan / Gang / Dusun
                </label>
                <input
                  id="cms-street"
                  type="text"
                  value={streetAddress}
                  onChange={(e) => setStreetAddress(e.target.value)}
                  className="w-full px-3 py-2 min-h-[40px] text-sm bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
                />
              </div>
              <div>
                <label htmlFor="cms-district" className="block text-xs text-zinc-600 dark:text-zinc-400 mb-1">
                  Kampung / Kecamatan / Kab.
                </label>
                <input
                  id="cms-district"
                  type="text"
                  value={district}
                  onChange={(e) => setDistrict(e.target.value)}
                  className="w-full px-3 py-2 min-h-[40px] text-sm bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
                />
              </div>
              <div>
                <label htmlFor="cms-province" className="block text-xs text-zinc-600 dark:text-zinc-400 mb-1">
                  Provinsi &amp; Kode Pos
                </label>
                <input
                  id="cms-province"
                  type="text"
                  value={province}
                  onChange={(e) => setProvince(e.target.value)}
                  className="w-full px-3 py-2 min-h-[40px] text-sm bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label htmlFor="cms-fulladdr" className="block text-xs text-zinc-600 dark:text-zinc-400 mb-1">
                  Alamat Lengkap (Untuk Footer &amp; Lokasi)
                </label>
                <input
                  id="cms-fulladdr"
                  type="text"
                  value={fullAddress}
                  onChange={(e) => setFullAddress(e.target.value)}
                  className="w-full px-3 py-2 min-h-[40px] text-sm bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
                />
              </div>
              <div>
                <label htmlFor="cms-addr-placeholder" className="block text-xs text-zinc-600 dark:text-zinc-400 mb-1">
                  Contoh Isian Alamat Saat Pembeli Checkout
                </label>
                <input
                  id="cms-addr-placeholder"
                  type="text"
                  value={content.addressPlaceholder}
                  onChange={(e) => updateContent('addressPlaceholder', e.target.value)}
                  placeholder="Contoh: Jl. Melati RT 03, dekat masjid..."
                  className="w-full px-3 py-2 min-h-[40px] text-sm bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
                />
              </div>
            </div>

            <div>
              <label htmlFor="cms-storeurl" className="block text-xs text-zinc-600 dark:text-zinc-400 mb-1">
                Link Web Toko untuk Notifikasi WhatsApp (opsional)
              </label>
              <input
                id="cms-storeurl"
                type="url"
                value={storeUrl}
                onChange={(e) => setStoreUrl(e.target.value)}
                placeholder={typeof window !== 'undefined' ? window.location.origin : 'https://...'}
                className="w-full px-3 py-2 min-h-[40px] text-sm font-mono bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
              />
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: TULISAN BERANDA & KATALOG */}
      {activeSubTab === 'beranda' && (
        <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-6 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h4 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                Bagian Utama Halaman Beranda (Hero)
              </h4>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Sesuaikan kalimat sambutan agar cocok dengan lokasi dan dagangan warung asli Anda.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setContent((prev) => ({
                  ...prev,
                  heroKicker: DEFAULT_STOREFRONT_CONTENT.heroKicker,
                  heroTitle: DEFAULT_STOREFRONT_CONTENT.heroTitle,
                  heroDescription: DEFAULT_STOREFRONT_CONTENT.heroDescription,
                  heroSearchPlaceholder: DEFAULT_STOREFRONT_CONTENT.heroSearchPlaceholder,
                  heroPrimaryCta: DEFAULT_STOREFRONT_CONTENT.heroPrimaryCta,
                  heroSecondaryCta: DEFAULT_STOREFRONT_CONTENT.heroSecondaryCta,
                  heroPhotoLabel: '',
                }));
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs font-medium text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-800 cursor-pointer whitespace-nowrap shrink-0"
            >
              <RotateCcw className="w-3 h-3" aria-hidden="true" />
              <span>Reset Teks Beranda</span>
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="md:col-span-2">
              <label htmlFor="cms-hero-kicker" className="block text-xs text-zinc-600 dark:text-zinc-400 mb-1">
                Baris Lokasi Kecil Di Atas Judul
              </label>
              <input
                id="cms-hero-kicker"
                type="text"
                maxLength={140}
                value={content.heroKicker}
                onChange={(e) => updateContent('heroKicker', e.target.value)}
                className="w-full px-3 py-2 min-h-[40px] text-sm bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
              />
            </div>

            <div className="md:col-span-2">
              <label htmlFor="cms-hero-title" className="block text-xs text-zinc-600 dark:text-zinc-400 mb-1">
                Judul Utama Beranda (Besar)
              </label>
              <input
                id="cms-hero-title"
                type="text"
                maxLength={140}
                value={content.heroTitle}
                onChange={(e) => updateContent('heroTitle', e.target.value)}
                className="w-full px-3 py-2 min-h-[40px] text-sm font-semibold bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
              />
            </div>

            <div className="md:col-span-2">
              <label htmlFor="cms-hero-desc" className="block text-xs text-zinc-600 dark:text-zinc-400 mb-1">
                Paragraf Deskripsi Warung
              </label>
              <textarea
                id="cms-hero-desc"
                rows={3}
                maxLength={420}
                value={content.heroDescription}
                onChange={(e) => updateContent('heroDescription', e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
              />
            </div>

            <div>
              <label htmlFor="cms-hero-search" className="block text-xs text-zinc-600 dark:text-zinc-400 mb-1">
                Teks Kolom Pencarian Beranda
              </label>
              <input
                id="cms-hero-search"
                type="text"
                maxLength={100}
                value={content.heroSearchPlaceholder}
                onChange={(e) => updateContent('heroSearchPlaceholder', e.target.value)}
                className="w-full px-3 py-2 min-h-[40px] text-sm bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
              />
            </div>

            <div>
              <label htmlFor="cms-hero-photolabel" className="block text-xs text-zinc-600 dark:text-zinc-400 mb-1">
                Teks Overlay Di Atas Foto Sampul (Kosongkan = Hari &amp; Jam Buka)
              </label>
              <input
                id="cms-hero-photolabel"
                type="text"
                maxLength={140}
                value={content.heroPhotoLabel || ''}
                onChange={(e) => updateContent('heroPhotoLabel', e.target.value)}
                placeholder={`${daysOpen} · ${hours}`}
                className="w-full px-3 py-2 min-h-[40px] text-sm bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
              />
            </div>

            <div>
              <label htmlFor="cms-cta-1" className="block text-xs text-zinc-600 dark:text-zinc-400 mb-1">
                Teks Tombol Hijau (Katalog)
              </label>
              <input
                id="cms-cta-1"
                type="text"
                maxLength={50}
                value={content.heroPrimaryCta}
                onChange={(e) => updateContent('heroPrimaryCta', e.target.value)}
                className="w-full px-3 py-2 min-h-[40px] text-sm bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
              />
            </div>

            <div>
              <label htmlFor="cms-cta-2" className="block text-xs text-zinc-600 dark:text-zinc-400 mb-1">
                Teks Tombol Kedua (Lokasi)
              </label>
              <input
                id="cms-cta-2"
                type="text"
                maxLength={50}
                value={content.heroSecondaryCta}
                onChange={(e) => updateContent('heroSecondaryCta', e.target.value)}
                className="w-full px-3 py-2 min-h-[40px] text-sm bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
              />
            </div>
          </div>

          {/* Quick categories & Catalog headings */}
          <div className="pt-5 border-t border-zinc-100 dark:border-zinc-800 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h4 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                  Pintasan Kategori &amp; Judul Halaman Katalog
                </h4>
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  Atur judul seksi kategori cepat dan judul besar di tab Katalog Produk.
                </p>
              </div>
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-zinc-800 dark:text-zinc-200 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={content.showQuickCategories}
                  onChange={(e) => updateContent('showQuickCategories', e.target.checked)}
                  className="w-4 h-4 accent-[#14532D] dark:accent-emerald-500 rounded cursor-pointer"
                />
                <span>Tampilkan Pintasan Kategori di Beranda</span>
              </label>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label htmlFor="cms-qc-title" className="block text-xs text-zinc-600 dark:text-zinc-400 mb-1">
                  Judul Pintasan Kategori
                </label>
                <input
                  id="cms-qc-title"
                  type="text"
                  maxLength={80}
                  value={content.quickCategoriesTitle}
                  onChange={(e) => updateContent('quickCategoriesTitle', e.target.value)}
                  className="w-full px-3 py-2 min-h-[40px] text-sm bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
                />
              </div>

              <div>
                <label htmlFor="cms-qc-sub" className="block text-xs text-zinc-600 dark:text-zinc-400 mb-1">
                  Keterangan Pintasan Kategori
                </label>
                <input
                  id="cms-qc-sub"
                  type="text"
                  maxLength={180}
                  value={content.quickCategoriesSubtitle}
                  onChange={(e) => updateContent('quickCategoriesSubtitle', e.target.value)}
                  className="w-full px-3 py-2 min-h-[40px] text-sm bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
                />
              </div>

              <div>
                <label htmlFor="cms-cat-badge" className="block text-xs text-zinc-600 dark:text-zinc-400 mb-1">
                  Label Kecil Katalog Produk
                </label>
                <input
                  id="cms-cat-badge"
                  type="text"
                  maxLength={100}
                  value={content.catalogBadge}
                  onChange={(e) => updateContent('catalogBadge', e.target.value)}
                  className="w-full px-3 py-2 min-h-[40px] text-sm bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
                />
              </div>

              <div>
                <label htmlFor="cms-cat-search" className="block text-xs text-zinc-600 dark:text-zinc-400 mb-1">
                  Teks Placeholder Pencarian Katalog
                </label>
                <input
                  id="cms-cat-search"
                  type="text"
                  maxLength={100}
                  value={content.catalogSearchPlaceholder}
                  onChange={(e) => updateContent('catalogSearchPlaceholder', e.target.value)}
                  className="w-full px-3 py-2 min-h-[40px] text-sm bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
                />
              </div>

              <div className="md:col-span-2">
                <label htmlFor="cms-cat-title" className="block text-xs text-zinc-600 dark:text-zinc-400 mb-1">
                  Judul Utama Halaman Katalog
                </label>
                <input
                  id="cms-cat-title"
                  type="text"
                  maxLength={140}
                  value={content.catalogTitle}
                  onChange={(e) => updateContent('catalogTitle', e.target.value)}
                  className="w-full px-3 py-2 min-h-[40px] text-sm font-semibold bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
                />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: FOTO SAMPUL & GALERI */}
      {activeSubTab === 'foto' && (
        <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-6 space-y-6">
          {/* Hero Store Photo */}
          <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-950/40 p-4 flex flex-col sm:flex-row sm:items-center gap-4">
            <div className="w-full sm:w-52 h-32 rounded-lg overflow-hidden border border-zinc-200 dark:border-zinc-700 bg-zinc-100 dark:bg-zinc-900 shrink-0">
              <ResilientImage
                src={heroImage}
                alt={`Foto sampul ${name}`}
                className="w-full h-full object-cover"
                fallbackLabel={name}
              />
            </div>
            <div className="flex-1 min-w-0 space-y-2.5">
              <div>
                <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                  Foto Utama Beranda Warung (Sampul Etalase)
                </p>
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  Unggah foto bagian depan warung atau rak dagangan asli Anda (format JPG/PNG/WebP).
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <label className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[36px] rounded-lg bg-[#14532D] dark:bg-emerald-700 text-white text-xs font-semibold hover:bg-[#166534] dark:hover:bg-emerald-600 cursor-pointer whitespace-nowrap shrink-0">
                  <Camera className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Ganti Foto Sampul</span>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleHeroImageUpload}
                    className="sr-only"
                  />
                </label>
                <button
                  type="button"
                  onClick={() => {
                    setHeroImage(DEFAULT_STORE_HERO_IMAGE);
                    setPhotoError('');
                    setSavedMsg('');
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[36px] rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800 cursor-pointer whitespace-nowrap shrink-0"
                >
                  <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Pakai Foto Default</span>
                </button>
              </div>
            </div>
          </div>

          {/* Gallery section heading & toggle */}
          <div className="pt-4 border-t border-zinc-100 dark:border-zinc-800 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h4 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                  Galeri Foto Suasana &amp; Kelengkapan Rak ({galleryImages.length}/12)
                </h4>
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  Tampil di halaman Lokasi &amp; Panduan agar pembeli melihat kondisi asli warung Anda.
                </p>
              </div>
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-zinc-800 dark:text-zinc-200 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={content.showGallery}
                  onChange={(e) => updateContent('showGallery', e.target.checked)}
                  className="w-4 h-4 accent-[#14532D] dark:accent-emerald-500 rounded cursor-pointer"
                />
                <span>Tampilkan Galeri Foto</span>
              </label>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label htmlFor="cms-gal-badge" className="block text-xs text-zinc-600 dark:text-zinc-400 mb-1">
                  Label Kecil Galeri
                </label>
                <input
                  id="cms-gal-badge"
                  type="text"
                  maxLength={100}
                  value={content.galleryBadge}
                  onChange={(e) => updateContent('galleryBadge', e.target.value)}
                  className="w-full px-3 py-2 min-h-[38px] text-sm bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
                />
              </div>
              <div>
                <label htmlFor="cms-gal-title" className="block text-xs text-zinc-600 dark:text-zinc-400 mb-1">
                  Judul Galeri Foto Warung
                </label>
                <input
                  id="cms-gal-title"
                  type="text"
                  maxLength={140}
                  value={content.galleryTitle}
                  onChange={(e) => updateContent('galleryTitle', e.target.value)}
                  className="w-full px-3 py-2 min-h-[38px] text-sm bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setGalleryImages(DEFAULT_STORE_GALLERY);
                  setPhotoError('');
                  setSavedMsg('');
                }}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs font-medium text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-800 cursor-pointer whitespace-nowrap shrink-0"
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Reset Galeri</span>
              </button>
              <button
                type="button"
                onClick={handleAddGalleryItem}
                disabled={galleryImages.length >= 12}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/60 text-xs font-semibold text-[#14532D] dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-950 disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Tambah Slot Foto</span>
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {galleryImages.map((item, idx) => (
                <div
                  key={item.id}
                  className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/50 dark:bg-zinc-950/50 p-3.5 space-y-3"
                >
                  <div className="flex items-start gap-3">
                    <div className="w-24 h-20 rounded-lg overflow-hidden border border-zinc-200 dark:border-zinc-700 bg-zinc-100 dark:bg-zinc-900 shrink-0">
                      <ResilientImage
                        src={item.image}
                        alt={item.title || `Foto kelengkapan ${idx + 1}`}
                        className="w-full h-full object-cover"
                        fallbackLabel={`Rak ${idx + 1}`}
                      />
                    </div>
                    <div className="flex-1 min-w-0 space-y-2">
                      <input
                        type="text"
                        value={item.title}
                        maxLength={80}
                        onChange={(e) => {
                          setGalleryImages((prev) =>
                            prev.map((g) => (g.id === item.id ? {...g, title: e.target.value} : g))
                          );
                          setSavedMsg('');
                        }}
                        aria-label={`Judul foto galeri ${idx + 1}`}
                        placeholder="Judul rak atau area warung..."
                        className="w-full px-2.5 py-1.5 text-xs font-semibold bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
                      />
                      <input
                        type="text"
                        value={item.caption || ''}
                        maxLength={180}
                        onChange={(e) => {
                          setGalleryImages((prev) =>
                            prev.map((g) => (g.id === item.id ? {...g, caption: e.target.value} : g))
                          );
                          setSavedMsg('');
                        }}
                        aria-label={`Keterangan foto galeri ${idx + 1}`}
                        placeholder="Keterangan singkat kelengkapan barang..."
                        className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-zinc-900 text-zinc-700 dark:text-zinc-300 border border-zinc-300 dark:border-zinc-700 rounded-lg"
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-zinc-200/70 dark:border-zinc-800">
                    <div className="flex items-center gap-1.5">
                      <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-[11px] font-semibold text-zinc-800 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800 cursor-pointer whitespace-nowrap shrink-0">
                        <Camera className="w-3 h-3 text-[#14532D] dark:text-emerald-400" aria-hidden="true" />
                        <span>Unggah Foto</span>
                        <input
                          type="file"
                          accept="image/*"
                          onChange={(e) => handleGalleryImageUpload(item.id, e)}
                          className="sr-only"
                        />
                      </label>
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => moveGalleryItem(idx, -1)}
                        aria-label="Geser foto ke atas"
                        className="p-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-800 disabled:opacity-35 cursor-pointer"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === galleryImages.length - 1}
                        onClick={() => moveGalleryItem(idx, 1)}
                        aria-label="Geser foto ke bawah"
                        className="p-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-800 disabled:opacity-35 cursor-pointer"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    {galleryImages.length > 1 && (
                      <button
                        type="button"
                        onClick={() =>
                          setGalleryImages((prev) => prev.filter((g) => g.id !== item.id))
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-medium text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/50 cursor-pointer whitespace-nowrap shrink-0"
                      >
                        <Trash2 className="w-3 h-3" aria-hidden="true" />
                        <span>Hapus</span>
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: KEUNGGULAN, CARA PESAN & FOOTER */}
      {activeSubTab === 'keunggulan' && (
        <div className="space-y-6">
          {/* Store Highlights Editor */}
          <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h4 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 flex items-center gap-1.5">
                  <Sparkles className="w-4 h-4 text-[#14532D] dark:text-emerald-400" aria-hidden="true" />
                  <span>Poin Keunggulan Warung ({content.highlights.length}/8)</span>
                </h4>
                <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                  Ditampilkan berjejer di bagian bawah halaman Beranda.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <label className="inline-flex items-center gap-2 text-xs font-semibold text-zinc-800 dark:text-zinc-200 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={content.showHighlights}
                    onChange={(e) => updateContent('showHighlights', e.target.checked)}
                    className="w-4 h-4 accent-[#14532D] dark:accent-emerald-500 rounded cursor-pointer"
                  />
                  <span>Tampilkan</span>
                </label>
                <button
                  type="button"
                  onClick={() =>
                    updateContent(
                      'highlights',
                      DEFAULT_STORE_HIGHLIGHTS_LIST.map((h) => ({...h}))
                    )
                  }
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs font-medium text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-800 cursor-pointer whitespace-nowrap"
                >
                  <RotateCcw className="w-3 h-3" aria-hidden="true" />
                  <span>Reset</span>
                </button>
                <button
                  type="button"
                  onClick={handleAddHighlight}
                  disabled={content.highlights.length >= 8}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/60 text-xs font-semibold text-[#14532D] dark:text-emerald-300 hover:bg-emerald-100 disabled:opacity-50 cursor-pointer whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Tambah Poin</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {content.highlights.map((item, idx) => (
                <div
                  key={item.id}
                  className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/60 dark:bg-zinc-950/50 p-3.5 space-y-2.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-mono font-bold text-[#14532D] dark:text-emerald-400">
                      #{String(idx + 1).padStart(2, '0')}
                    </span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => moveHighlight(idx, -1)}
                        aria-label="Geser keunggulan ke atas"
                        className="p-1 rounded border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-600 dark:text-zinc-300 disabled:opacity-35 cursor-pointer"
                      >
                        <ArrowUp className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === content.highlights.length - 1}
                        onClick={() => moveHighlight(idx, 1)}
                        aria-label="Geser keunggulan ke bawah"
                        className="p-1 rounded border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-600 dark:text-zinc-300 disabled:opacity-35 cursor-pointer"
                      >
                        <ArrowDown className="w-3 h-3" />
                      </button>
                      {content.highlights.length > 1 && (
                        <button
                          type="button"
                          onClick={() =>
                            updateContent(
                              'highlights',
                              content.highlights.filter((h) => h.id !== item.id)
                            )
                          }
                          aria-label="Hapus keunggulan"
                          className="p-1 rounded text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/50 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                  <input
                    type="text"
                    maxLength={80}
                    value={item.title}
                    onChange={(e) =>
                      updateContent(
                        'highlights',
                        content.highlights.map((h) =>
                          h.id === item.id ? {...h, title: e.target.value} : h
                        )
                      )
                    }
                    placeholder="Judul keunggulan..."
                    className="w-full px-2.5 py-1.5 text-xs font-semibold bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
                  />
                  <textarea
                    rows={2}
                    maxLength={220}
                    value={item.detail}
                    onChange={(e) =>
                      updateContent(
                        'highlights',
                        content.highlights.map((h) =>
                          h.id === item.id ? {...h, detail: e.target.value} : h
                        )
                      )
                    }
                    placeholder="Keterangan singkat keunggulan warung..."
                    className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-zinc-900 text-zinc-700 dark:text-zinc-300 border border-zinc-300 dark:border-zinc-700 rounded-lg"
                  />
                </div>
              ))}
            </div>
          </div>

          {/* Order Steps Editor */}
          <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h4 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                  Panduan Cara Pesan ({content.orderGuideSteps.length}/8 Langkah)
                </h4>
                <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                  Tampil di sebelah peta lokasi untuk memandu pembeli baru.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <label className="inline-flex items-center gap-2 text-xs font-semibold text-zinc-800 dark:text-zinc-200 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={content.showOrderGuide}
                    onChange={(e) => updateContent('showOrderGuide', e.target.checked)}
                    className="w-4 h-4 accent-[#14532D] dark:accent-emerald-500 rounded cursor-pointer"
                  />
                  <span>Tampilkan</span>
                </label>
                <button
                  type="button"
                  onClick={() =>
                    updateContent(
                      'orderGuideSteps',
                      DEFAULT_ORDER_STEPS_LIST.map((s) => ({...s}))
                    )
                  }
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs font-medium text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-800 cursor-pointer whitespace-nowrap"
                >
                  <RotateCcw className="w-3 h-3" aria-hidden="true" />
                  <span>Reset</span>
                </button>
                <button
                  type="button"
                  onClick={handleAddOrderStep}
                  disabled={content.orderGuideSteps.length >= 8}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/60 text-xs font-semibold text-[#14532D] dark:text-emerald-300 hover:bg-emerald-100 disabled:opacity-50 cursor-pointer whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Tambah Langkah</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label htmlFor="cms-og-badge" className="block text-xs text-zinc-600 dark:text-zinc-400 mb-1">
                  Label Kecil Cara Pesan
                </label>
                <input
                  id="cms-og-badge"
                  type="text"
                  maxLength={100}
                  value={content.orderGuideBadge}
                  onChange={(e) => updateContent('orderGuideBadge', e.target.value)}
                  className="w-full px-3 py-2 min-h-[38px] text-sm bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
                />
              </div>
              <div>
                <label htmlFor="cms-og-title" className="block text-xs text-zinc-600 dark:text-zinc-400 mb-1">
                  Judul Seksi Cara Pesan
                </label>
                <input
                  id="cms-og-title"
                  type="text"
                  maxLength={120}
                  value={content.orderGuideTitle}
                  onChange={(e) => updateContent('orderGuideTitle', e.target.value)}
                  className="w-full px-3 py-2 min-h-[38px] text-sm bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
                />
              </div>
            </div>

            <div className="space-y-3">
              {content.orderGuideSteps.map((step, idx) => (
                <div
                  key={step.id}
                  className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/60 dark:bg-zinc-950/50 p-3.5 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-mono font-bold text-[#14532D] dark:text-emerald-400">
                      Langkah {String(idx + 1).padStart(2, '0')}
                    </span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => moveOrderStep(idx, -1)}
                        aria-label="Geser langkah ke atas"
                        className="p-1 rounded border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-600 dark:text-zinc-300 disabled:opacity-35 cursor-pointer"
                      >
                        <ArrowUp className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === content.orderGuideSteps.length - 1}
                        onClick={() => moveOrderStep(idx, 1)}
                        aria-label="Geser langkah ke bawah"
                        className="p-1 rounded border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-600 dark:text-zinc-300 disabled:opacity-35 cursor-pointer"
                      >
                        <ArrowDown className="w-3 h-3" />
                      </button>
                      {content.orderGuideSteps.length > 1 && (
                        <button
                          type="button"
                          onClick={() =>
                            updateContent(
                              'orderGuideSteps',
                              content.orderGuideSteps.filter((s) => s.id !== step.id)
                            )
                          }
                          aria-label="Hapus langkah"
                          className="p-1 rounded text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/50 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                  <input
                    type="text"
                    maxLength={80}
                    value={step.title}
                    onChange={(e) =>
                      updateContent(
                        'orderGuideSteps',
                        content.orderGuideSteps.map((s) =>
                          s.id === step.id ? {...s, title: e.target.value} : s
                        )
                      )
                    }
                    placeholder="Judul langkah..."
                    className="w-full px-2.5 py-1.5 text-xs font-semibold bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
                  />
                  <input
                    type="text"
                    maxLength={240}
                    value={step.text}
                    onChange={(e) =>
                      updateContent(
                        'orderGuideSteps',
                        content.orderGuideSteps.map((s) =>
                          s.id === step.id ? {...s, text: e.target.value} : s
                        )
                      )
                    }
                    placeholder="Penjelasan singkat langkah pesan..."
                    className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-zinc-900 text-zinc-700 dark:text-zinc-300 border border-zinc-300 dark:border-zinc-700 rounded-lg"
                  />
                </div>
              ))}
            </div>
          </div>

          {/* Location Header & Footer Notes */}
          <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-6 space-y-4">
            <h4 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
              Tulisan Judul Lokasi &amp; Keterangan Footer Bawah
            </h4>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label htmlFor="cms-loc-badge" className="block text-xs text-zinc-600 dark:text-zinc-400 mb-1">
                  Label Kecil Seksi Lokasi
                </label>
                <input
                  id="cms-loc-badge"
                  type="text"
                  maxLength={100}
                  value={content.locationBadge}
                  onChange={(e) => updateContent('locationBadge', e.target.value)}
                  className="w-full px-3 py-2 min-h-[38px] text-sm bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
                />
              </div>
              <div>
                <label htmlFor="cms-loc-title" className="block text-xs text-zinc-600 dark:text-zinc-400 mb-1">
                  Judul Seksi Lokasi (Kosongkan = &ldquo;Alamat {name}&rdquo;)
                </label>
                <input
                  id="cms-loc-title"
                  type="text"
                  maxLength={120}
                  value={content.locationTitle}
                  onChange={(e) => updateContent('locationTitle', e.target.value)}
                  placeholder={`Alamat ${name}`}
                  className="w-full px-3 py-2 min-h-[38px] text-sm bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
                />
              </div>
              <div>
                <label htmlFor="cms-footer-svc" className="block text-xs text-zinc-600 dark:text-zinc-400 mb-1">
                  Kalimat Area Layanan di Footer Bawah
                </label>
                <input
                  id="cms-footer-svc"
                  type="text"
                  maxLength={160}
                  value={content.footerServiceNote}
                  onChange={(e) => updateContent('footerServiceNote', e.target.value)}
                  className="w-full px-3 py-2 min-h-[38px] text-sm bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
                />
              </div>
              <div>
                <label htmlFor="cms-footer-pay" className="block text-xs text-zinc-600 dark:text-zinc-400 mb-1">
                  Keterangan Metode Pembayaran di Footer Bawah
                </label>
                <input
                  id="cms-footer-pay"
                  type="text"
                  maxLength={160}
                  value={content.footerPaymentNote}
                  onChange={(e) => updateContent('footerPaymentNote', e.target.value)}
                  className="w-full px-3 py-2 min-h-[38px] text-sm bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
                />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 5: PROMO, ONGKIR & PETA GPS */}
      {activeSubTab === 'promo' && (
        <div className="space-y-6">
          {/* Operational hours & shipping fee */}
          <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-6 space-y-4">
            <h4 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
              Jam Buka, Ongkos Kirim &amp; Area Layanan
            </h4>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
              <div>
                <label htmlFor="cms-days" className="block text-xs text-zinc-600 dark:text-zinc-400 mb-1">
                  Hari Buka
                </label>
                <input
                  id="cms-days"
                  type="text"
                  value={daysOpen}
                  onChange={(e) => setDaysOpen(e.target.value)}
                  className="w-full px-3 py-2 min-h-[40px] text-sm bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
                />
              </div>
              <div>
                <label htmlFor="cms-hours" className="block text-xs text-zinc-600 dark:text-zinc-400 mb-1">
                  Jam Operasional
                </label>
                <input
                  id="cms-hours"
                  type="text"
                  value={hours}
                  onChange={(e) => setHours(e.target.value)}
                  className="w-full px-3 py-2 min-h-[40px] text-sm bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
                />
              </div>
              <div>
                <label htmlFor="cms-fee" className="block text-xs text-zinc-600 dark:text-zinc-400 mb-1">
                  Ongkir Lokal (Rp)
                </label>
                <input
                  id="cms-fee"
                  type="number"
                  min={0}
                  value={deliveryFee}
                  onChange={(e) => setDeliveryFee(e.target.value)}
                  className="w-full px-3 py-2 min-h-[40px] text-sm tabular-price bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
                />
              </div>
              <div>
                <label htmlFor="cms-minfree" className="block text-xs text-zinc-600 dark:text-zinc-400 mb-1">
                  Min. Gratis Ongkir Lokal (Rp)
                </label>
                <input
                  id="cms-minfree"
                  type="number"
                  min={0}
                  value={freeDeliveryMin}
                  onChange={(e) => setFreeDeliveryMin(e.target.value)}
                  className="w-full px-3 py-2 min-h-[40px] text-sm tabular-price bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
                />
              </div>
              <div>
                <label htmlFor="cms-outside-fee" className="block text-xs text-zinc-600 dark:text-zinc-400 mb-1">
                  Ongkir Luar Gang Makam (Rp)
                </label>
                <input
                  id="cms-outside-fee"
                  type="number"
                  min={0}
                  value={outsideDeliveryFee}
                  onChange={(e) => setOutsideDeliveryFee(e.target.value)}
                  className="w-full px-3 py-2 min-h-[40px] text-sm tabular-price bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
                />
              </div>
              <div>
                <label htmlFor="cms-outside-minfree" className="block text-xs text-zinc-600 dark:text-zinc-400 mb-1">
                  Min. Gratis Ongkir Luar (Rp, 0 = berbayar)
                </label>
                <input
                  id="cms-outside-minfree"
                  type="number"
                  min={0}
                  value={outsideFreeDeliveryMin}
                  onChange={(e) => setOutsideFreeDeliveryMin(e.target.value)}
                  className="w-full px-3 py-2 min-h-[40px] text-sm tabular-price bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
                />
              </div>
              <div>
                <label htmlFor="cms-local-radius" className="block text-xs text-zinc-600 dark:text-zinc-400 mb-1">
                  Batas Radius Lokal (km)
                </label>
                <input
                  id="cms-local-radius"
                  type="number"
                  min={0.2}
                  step={0.1}
                  value={localDeliveryRadiusKm}
                  onChange={(e) => setLocalDeliveryRadiusKm(e.target.value)}
                  className="w-full px-3 py-2 min-h-[40px] text-sm tabular-price bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
                />
              </div>
              <div>
                <label htmlFor="cms-max-radius" className="block text-xs text-zinc-600 dark:text-zinc-400 mb-1">
                  Maks. Jarak Antar (km, 0 = bebas)
                </label>
                <input
                  id="cms-max-radius"
                  type="number"
                  min={0}
                  step={0.5}
                  value={maxDeliveryRadiusKm}
                  onChange={(e) => setMaxDeliveryRadiusKm(e.target.value)}
                  className="w-full px-3 py-2 min-h-[40px] text-sm tabular-price bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
                />
              </div>
            </div>
            <div>
              <label htmlFor="cms-area" className="block text-xs text-zinc-600 dark:text-zinc-400 mb-1">
                Keterangan Area Pengantaran
              </label>
              <input
                id="cms-area"
                type="text"
                value={deliveryArea}
                onChange={(e) => setDeliveryArea(e.target.value)}
                className="w-full px-3 py-2 min-h-[40px] text-sm bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
              />
            </div>
            <div>
              <label htmlFor="cms-outside-hours" className="block text-xs font-semibold text-zinc-800 dark:text-zinc-200 mb-1">
                Kebijakan Pesanan Online Saat Toko Tutup
              </label>
              <select
                id="cms-outside-hours"
                value={outsideHoursPolicy}
                onChange={(e) => {
                  setOutsideHoursPolicy(e.target.value === 'BLOCK' ? 'BLOCK' : 'ALLOW_PREORDER');
                  setSavedMsg('');
                }}
                className="w-full px-3 py-2 min-h-[40px] text-sm bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
              >
                <option value="ALLOW_PREORDER">Terima Pra-Pesanan (Diproses saat toko buka)</option>
                <option value="BLOCK">Blokir Pesanan Baru (Tutup tombol pesan di keranjang)</option>
              </select>
            </div>
          </div>

          {/* Promo banner */}
          <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h4 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 flex items-center gap-1.5">
                  <Tag className="w-4 h-4 text-[#14532D] dark:text-emerald-400" aria-hidden="true" />
                  <span>Banner Promo &amp; Diskon Halaman Utama</span>
                </h4>
                <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                  Tampilkan info diskon atau pengumuman penting di bagian atas Beranda.
                </p>
              </div>
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-zinc-800 dark:text-zinc-200 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={promoEnabled}
                  onChange={(e) => setPromoEnabled(e.target.checked)}
                  className="w-4 h-4 accent-[#14532D] dark:accent-emerald-500 rounded cursor-pointer"
                />
                <span>{promoEnabled ? 'Banner Aktif' : 'Disembunyikan'}</span>
              </label>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label htmlFor="cms-promo-badge" className="block text-xs text-zinc-600 dark:text-zinc-400 mb-1">
                  Label Promo
                </label>
                <input
                  id="cms-promo-badge"
                  type="text"
                  maxLength={40}
                  value={promoBadge}
                  onChange={(e) => setPromoBadge(e.target.value)}
                  className="w-full px-3 py-2 min-h-[40px] text-sm bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
                />
              </div>
              <div className="md:col-span-2">
                <label htmlFor="cms-promo-title" className="block text-xs text-zinc-600 dark:text-zinc-400 mb-1">
                  Judul Penawaran
                </label>
                <input
                  id="cms-promo-title"
                  type="text"
                  maxLength={140}
                  value={promoTitle}
                  onChange={(e) => setPromoTitle(e.target.value)}
                  className="w-full px-3 py-2 min-h-[40px] text-sm bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
                />
              </div>
            </div>

            <div>
              <label htmlFor="cms-promo-desc" className="block text-xs text-zinc-600 dark:text-zinc-400 mb-1">
                Keterangan Promo
              </label>
              <input
                id="cms-promo-desc"
                type="text"
                maxLength={260}
                value={promoDescription}
                onChange={(e) => setPromoDescription(e.target.value)}
                className="w-full px-3 py-2 min-h-[40px] text-sm bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label htmlFor="cms-promo-cta" className="block text-xs text-zinc-600 dark:text-zinc-400 mb-1">
                  Teks Tombol Promo
                </label>
                <input
                  id="cms-promo-cta"
                  type="text"
                  maxLength={40}
                  value={promoCtaLabel}
                  onChange={(e) => setPromoCtaLabel(e.target.value)}
                  className="w-full px-3 py-2 min-h-[40px] text-sm bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
                />
              </div>
              <div>
                <label htmlFor="cms-promo-cat" className="block text-xs text-zinc-600 dark:text-zinc-400 mb-1">
                  Arahkan ke Kategori
                </label>
                <select
                  id="cms-promo-cat"
                  value={promoTargetCategory}
                  onChange={(e) => setPromoTargetCategory(e.target.value as ProductCategory)}
                  className="w-full px-3 py-2 min-h-[40px] text-sm bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
                >
                  {STORE_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          {/* Store Maps & Pin */}
          <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h4 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                  Pin Lokasi Warung di Google Maps
                </h4>
                <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                  Klik titik pada peta atau ambil GPS saat berada di warung asli agar kurir &amp; pembeli akurat.
                </p>
              </div>
              <button
                type="button"
                onClick={handleCaptureStoreGps}
                className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[38px] rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs font-medium text-zinc-800 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800 cursor-pointer whitespace-nowrap"
              >
                <Navigation className="w-3.5 h-3.5 text-[#14532D] dark:text-emerald-400" aria-hidden="true" />
                <span>Ambil GPS Toko Sekarang</span>
              </button>
            </div>

            <div>
              <label htmlFor="cms-maps-url" className="block text-xs text-zinc-600 dark:text-zinc-400 mb-1">
                Tautan Google Maps Toko (https://...)
              </label>
              <div className="flex items-center gap-2">
                <input
                  id="cms-maps-url"
                  type="url"
                  value={mapsUrl}
                  onChange={(e) => setMapsUrl(e.target.value)}
                  className="flex-1 px-3 py-2 min-h-[40px] text-sm font-mono bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
                />
                {mapsUrl && (
                  <a
                    href={mapsUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 px-3 py-2 min-h-[40px] rounded-lg border border-zinc-300 dark:border-zinc-700 text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800 whitespace-nowrap"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>Cek</span>
                  </a>
                )}
              </div>
            </div>

            <DeliveryMap
              mapInstanceId="owner-cms-store-map"
              storeName={name}
              storeAddress={fullAddress}
              storeCoords={storeCoords}
              mapsUrl={mapsUrl}
              heightClass="h-60"
              interactivePickTarget="store"
              onPickCoords={(coords) => {
                setStoreCoords(coords);
                setStoreGpsNotice(
                  `Pin warung dipilih (${coords.lat.toFixed(4)}, ${coords.lng.toFixed(4)}). Klik Simpan Perubahan Etalase.`
                );
              }}
            />

            {storeGpsNotice && (
              <p className="text-xs text-[#14532D] dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-900 rounded-lg p-2.5">
                {storeGpsNotice}
              </p>
            )}
          </div>
        </div>
      )}

      {/* TAB 6: REKENING TRANSFER, E-WALLET, ATURAN RETUR & TESTIMONI */}
      {activeSubTab === 'pembayaran_testimoni' && (
        <div className="space-y-6">
          {/* Bank & E-Wallet Settings */}
          <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-6 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h4 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
                  <CreditCard className="w-4 h-4 text-[#14532D] dark:text-emerald-400" aria-hidden="true" />
                  <span>Info Rekening Bank &amp; Dompet Elektronik Toko</span>
                </h4>
                <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                  Ditampilkan ke pelanggan saat memilih metode bayar Transfer Bank atau E-Wallet di keranjang belanja. Setiap perubahan dicatat di log keamanan.
                </p>
              </div>
              {!isOwner && (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-900 text-[11px] font-semibold text-amber-800 dark:text-amber-300">
                  <Lock className="w-3 h-3" aria-hidden="true" />
                  <span>Khusus Pemilik</span>
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label htmlFor="cms-bank-info" className="block text-xs text-zinc-600 dark:text-zinc-400 mb-1">
                  Info Rekening Transfer Bank {!isOwner && '(Dikunci)'}
                </label>
                <textarea
                  id="cms-bank-info"
                  rows={2}
                  disabled={!isOwner}
                  maxLength={240}
                  value={transferBankInfo}
                  onChange={(e) => {
                    setTransferBankInfo(e.target.value);
                    setSavedMsg('');
                  }}
                  placeholder="Contoh: BCA 1234567890 / BRI 0987654321 a.n. Dimas Jaya"
                  className="w-full px-3 py-2 text-sm bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg disabled:bg-zinc-100 dark:disabled:bg-zinc-800 disabled:text-zinc-500 dark:disabled:text-zinc-400"
                />
              </div>
              <div>
                <label htmlFor="cms-ewallet-info" className="block text-xs text-zinc-600 dark:text-zinc-400 mb-1">
                  Nomor Dompet Elektronik (DANA / OVO / GoPay / ShopeePay) {!isOwner && '(Dikunci)'}
                </label>
                <textarea
                  id="cms-ewallet-info"
                  rows={2}
                  disabled={!isOwner}
                  maxLength={240}
                  value={ewalletInfo}
                  onChange={(e) => {
                    setEwalletInfo(e.target.value);
                    setSavedMsg('');
                  }}
                  placeholder="Contoh: DANA / GoPay / OVO 0857-6953-5733 a.n. Toko Dimas Jaya"
                  className="w-full px-3 py-2 text-sm bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg disabled:bg-zinc-100 dark:disabled:bg-zinc-800 disabled:text-zinc-500 dark:disabled:text-zinc-400"
                />
              </div>
            </div>

            <div className="pt-4 border-t border-zinc-200 dark:border-zinc-800 space-y-3">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="cms-is-pkp" className="block text-xs font-semibold text-zinc-800 dark:text-zinc-200 mb-1">
                    Status Pajak Toko di Struk Belanja {!isOwner && '(Khusus Pemilik)'}
                  </label>
                  <select
                    id="cms-is-pkp"
                    disabled={!isOwner}
                    value={isPkp ? 'PKP' : 'NON_PKP'}
                    onChange={(e) => {
                      setIsPkp(e.target.value === 'PKP');
                      setSavedMsg('');
                    }}
                    className="w-full px-3 py-2 min-h-[40px] text-sm bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg disabled:bg-zinc-100 dark:disabled:bg-zinc-800 disabled:text-zinc-500"
                  >
                    <option value="NON_PKP">Non-PKP · Tidak Memungut PPN (UMKM)</option>
                    <option value="PKP">PKP · Harga Termasuk PPN 11%</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="cms-npwp" className="block text-xs font-semibold text-zinc-800 dark:text-zinc-200 mb-1">
                    NPWP Toko di Header Struk (Opsional) {!isOwner && '(Khusus Pemilik)'}
                  </label>
                  <input
                    id="cms-npwp"
                    type="text"
                    disabled={!isOwner}
                    maxLength={32}
                    value={npwp}
                    onChange={(e) => {
                      setNpwp(e.target.value);
                      setSavedMsg('');
                    }}
                    placeholder="Contoh: 80.324.697.4-034.000"
                    className="w-full px-3 py-2 min-h-[40px] text-sm font-mono bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg disabled:bg-zinc-100 dark:disabled:bg-zinc-800 disabled:text-zinc-500"
                  />
                </div>
              </div>
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                Label status pajak, rincian DPP/PPN (bila PKP), dan NPWP dicetak otomatis di struk kasir thermal, struk belanja pelanggan, maupun pelacakan pesanan.
              </p>
            </div>

            <div className="pt-4 border-t border-zinc-200 dark:border-zinc-800 space-y-3">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-start">
                <div>
                  <label htmlFor="cms-default-kasbon-limit" className="block text-xs font-semibold text-zinc-800 dark:text-zinc-200 mb-1">
                    Batas Kredit Kasbon Default per Pelanggan (Rp) {!isOwner && '(Khusus Pemilik)'}
                  </label>
                  <input
                    id="cms-default-kasbon-limit"
                    type="number"
                    min={0}
                    step={25000}
                    disabled={!isOwner}
                    value={defaultKasbonLimit}
                    onChange={(e) => {
                      setDefaultKasbonLimit(e.target.value);
                      setSavedMsg('');
                    }}
                    placeholder="0 = tanpa batas bawaan"
                    className="w-full px-3 py-2 min-h-[40px] text-sm tabular-price bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg disabled:bg-zinc-100 dark:disabled:bg-zinc-800 disabled:text-zinc-500"
                  />
                  <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-1">
                    Usulan v1.2: Rp200.000. Isi 0 jika tidak membatasi secara bawaan.
                  </p>
                </div>
                <div>
                  <label htmlFor="cms-kasbon-due-days" className="block text-xs font-semibold text-zinc-800 dark:text-zinc-200 mb-1">
                    Jatuh Tempo Kasbon Default (Hari) {!isOwner && '(Khusus Pemilik)'}
                  </label>
                  <input
                    id="cms-kasbon-due-days"
                    type="number"
                    min={1}
                    max={365}
                    disabled={!isOwner}
                    value={kasbonDueDays}
                    onChange={(e) => {
                      setKasbonDueDays(e.target.value);
                      setSavedMsg('');
                    }}
                    className="w-full px-3 py-2 min-h-[40px] text-sm tabular-price bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg disabled:bg-zinc-100 dark:disabled:bg-zinc-800 disabled:text-zinc-500"
                  />
                  <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-1">
                    Usulan v1.2: 14 hari sejak transaksi kasbon.
                  </p>
                </div>
                <div>
                  <label htmlFor="cms-backup-owner-name" className="block text-xs font-semibold text-zinc-800 dark:text-zinc-200 mb-1">
                    Pengganti Pemilik — Nama {!isOwner && '(Khusus Pemilik)'}
                  </label>
                  <input
                    id="cms-backup-owner-name"
                    type="text"
                    maxLength={120}
                    disabled={!isOwner}
                    value={backupOwnerName}
                    onChange={(e) => {
                      setBackupOwnerName(e.target.value);
                      setSavedMsg('');
                    }}
                    placeholder="Satu orang yang diberi wewenang"
                    className="w-full px-3 py-2 min-h-[40px] text-sm bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg disabled:bg-zinc-100 dark:disabled:bg-zinc-800 disabled:text-zinc-500"
                  />
                </div>
                <div>
                  <label htmlFor="cms-backup-owner-phone" className="block text-xs font-semibold text-zinc-800 dark:text-zinc-200 mb-1">
                    Pengganti Pemilik — Nomor HP {!isOwner && '(Khusus Pemilik)'}
                  </label>
                  <input
                    id="cms-backup-owner-phone"
                    type="tel"
                    maxLength={32}
                    disabled={!isOwner}
                    value={backupOwnerPhone}
                    onChange={(e) => {
                      setBackupOwnerPhone(e.target.value);
                      setSavedMsg('');
                    }}
                    placeholder="08xx..."
                    className="w-full px-3 py-2 min-h-[40px] text-sm bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg disabled:bg-zinc-100 dark:disabled:bg-zinc-800 disabled:text-zinc-500"
                  />
                </div>
                <div className="md:col-span-2 flex flex-wrap gap-4 pt-1">
                  <label className="inline-flex items-center gap-2 text-xs text-zinc-800 dark:text-zinc-200 cursor-pointer">
                    <input
                      type="checkbox"
                      disabled={!isOwner}
                      checked={requireApprovalForOverdueKasbon}
                      onChange={(e) => {
                        setRequireApprovalForOverdueKasbon(e.target.checked);
                        setSavedMsg('');
                      }}
                      className="w-4 h-4 accent-[#14532D] rounded"
                    />
                    <span>Kasbon lewat batas / menunggak wajib persetujuan Pemilik</span>
                  </label>
                  <label className="inline-flex items-center gap-2 text-xs text-zinc-800 dark:text-zinc-200 cursor-pointer">
                    <input
                      type="checkbox"
                      disabled={!isOwner}
                      checked={reportAnyCashDiscrepancy}
                      onChange={(e) => {
                        setReportAnyCashDiscrepancy(e.target.checked);
                        setSavedMsg('');
                      }}
                      className="w-4 h-4 accent-[#14532D] rounded"
                    />
                    <span>Selisih kas berapa pun wajib dicatat &amp; dilaporkan hari itu</span>
                  </label>
                </div>
                <div className="pt-1 md:pt-5">
                  <label className="inline-flex items-start gap-2.5 text-xs text-zinc-800 dark:text-zinc-200 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      disabled={!isOwner}
                      checked={maskCustomerPhoneForStaff}
                      onChange={(e) => {
                        setMaskCustomerPhoneForStaff(e.target.checked);
                        setSavedMsg('');
                      }}
                      className="mt-0.5 w-4 h-4 accent-[#14532D] dark:accent-emerald-500 rounded cursor-pointer disabled:opacity-60"
                    />
                    <span>
                      <strong className="block font-semibold">
                        Samarkan Nomor HP Pelanggan untuk Kasir &amp; Kurir {!isOwner && '(Khusus Pemilik)'}
                      </strong>
                      <span className="text-[11px] text-zinc-500 dark:text-zinc-400">
                        Angka tengah nomor HP disamarkan (*), namun tombol WhatsApp resmi/serah-terima tetap bisa dipakai selama pesanan aktif.
                      </span>
                    </span>
                  </label>
                </div>
              </div>
            </div>
          </div>

          {/* Return & Refund Policy Text */}
          <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-6 space-y-3">
            <div>
              <h4 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                Aturan Retur &amp; Garansi Komplain Pelanggan
              </h4>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                Ditampilkan di bagian Panduan Belanja agar pelanggan mengetahui batas waktu dan syarat retur barang rusak/salah.
              </p>
            </div>
            <div>
              <label htmlFor="cms-return-policy" className="block text-xs text-zinc-600 dark:text-zinc-400 mb-1">
                Teks Kebijakan Retur Toko
              </label>
              <textarea
                id="cms-return-policy"
                rows={2}
                maxLength={320}
                value={content.returnPolicyNote}
                onChange={(e) => updateContent('returnPolicyNote', e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
              />
            </div>
          </div>

          {/* Testimonials Manager */}
          <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h4 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                  Testimoni Pelanggan Warung
                </h4>
                <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                  Tambah, edit, urutkan, atau sembunyikan ulasan warga sekitar yang tampil di beranda.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <label className="inline-flex items-center gap-2 text-xs font-medium text-zinc-700 dark:text-zinc-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={content.showTestimonials}
                    onChange={(e) => updateContent('showTestimonials', e.target.checked)}
                    className="rounded border-zinc-300 dark:border-zinc-700 text-[#14532D] focus:ring-[#14532D]"
                  />
                  <span>Tampilkan Testimoni</span>
                </label>
                <button
                  type="button"
                  onClick={() =>
                    updateContent(
                      'testimonials',
                      DEFAULT_STORE_TESTIMONIALS.map((t) => ({...t}))
                    )
                  }
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 text-xs font-medium text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-800 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Reset Default</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label htmlFor="cms-testi-badge" className="block text-xs text-zinc-600 dark:text-zinc-400 mb-1">
                  Label Kecil Testimoni
                </label>
                <input
                  id="cms-testi-badge"
                  type="text"
                  maxLength={60}
                  value={content.testimonialsBadge}
                  onChange={(e) => updateContent('testimonialsBadge', e.target.value)}
                  className="w-full px-3 py-2 min-h-[40px] text-sm bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
                />
              </div>
              <div>
                <label htmlFor="cms-testi-title" className="block text-xs text-zinc-600 dark:text-zinc-400 mb-1">
                  Judul Bagian Testimoni
                </label>
                <input
                  id="cms-testi-title"
                  type="text"
                  maxLength={100}
                  value={content.testimonialsTitle}
                  onChange={(e) => updateContent('testimonialsTitle', e.target.value)}
                  className="w-full px-3 py-2 min-h-[40px] text-sm bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
                />
              </div>
            </div>

            <div className="space-y-3">
              {content.testimonials.map((item, idx) => (
                <div
                  key={item.id || idx}
                  className="p-4 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 space-y-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                      Testimoni #{idx + 1}
                    </span>
                    <div className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => {
                          const next = [...content.testimonials];
                          [next[idx - 1], next[idx]] = [next[idx], next[idx - 1]];
                          updateContent('testimonials', next);
                        }}
                        aria-label="Naikkan urutan testimoni"
                        className="p-1.5 rounded border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-600 dark:text-zinc-300 disabled:opacity-40 cursor-pointer"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === content.testimonials.length - 1}
                        onClick={() => {
                          const next = [...content.testimonials];
                          [next[idx + 1], next[idx]] = [next[idx], next[idx + 1]];
                          updateContent('testimonials', next);
                        }}
                        aria-label="Turunkan urutan testimoni"
                        className="p-1.5 rounded border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-600 dark:text-zinc-300 disabled:opacity-40 cursor-pointer"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          updateContent(
                            'testimonials',
                            content.testimonials.filter((_, i) => i !== idx)
                          )
                        }
                        aria-label="Hapus testimoni"
                        className="p-1.5 rounded border border-red-200 dark:border-red-900 bg-white dark:bg-zinc-900 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] text-zinc-500 dark:text-zinc-400 mb-1">
                        Nama Pelanggan
                      </label>
                      <input
                        type="text"
                        maxLength={60}
                        value={item.customerName}
                        onChange={(e) => {
                          const next = [...content.testimonials];
                          next[idx] = {...item, customerName: e.target.value};
                          updateContent('testimonials', next);
                        }}
                        className="w-full px-3 py-2 text-sm bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-zinc-500 dark:text-zinc-400 mb-1">
                        Area / Keterangan (contoh: Warga Gang Makam)
                      </label>
                      <input
                        type="text"
                        maxLength={60}
                        value={item.areaOrNote}
                        onChange={(e) => {
                          const next = [...content.testimonials];
                          next[idx] = {...item, areaOrNote: e.target.value};
                          updateContent('testimonials', next);
                        }}
                        className="w-full px-3 py-2 text-sm bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-[11px] text-zinc-500 dark:text-zinc-400 mb-1">
                      Isi Testimoni Pelanggan
                    </label>
                    <textarea
                      rows={2}
                      maxLength={240}
                      value={item.quote}
                      onChange={(e) => {
                        const next = [...content.testimonials];
                        next[idx] = {...item, quote: e.target.value};
                        updateContent('testimonials', next);
                      }}
                      className="w-full px-3 py-2 text-sm bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
                    />
                  </div>
                </div>
              ))}
            </div>

            {content.testimonials.length < 10 && (
              <button
                type="button"
                onClick={() =>
                  updateContent('testimonials', [
                    ...content.testimonials,
                    {
                      id: `testi-${Date.now().toString(36)}`,
                      customerName: 'Pelanggan Baru',
                      areaOrNote: 'Warga Sekitar',
                      quote: 'Belanja sembako cepat sampai dan timbangannya pas.',
                    },
                  ])
                }
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-dashed border-zinc-400 dark:border-zinc-600 text-xs font-semibold text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-800 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Tambah Testimoni Pelanggan</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* Save Action Footer */}
      <div className="sticky bottom-3 z-20 bg-white/95 dark:bg-zinc-900/95 backdrop-blur-sm border border-zinc-200 dark:border-zinc-700 rounded-xl px-5 py-3.5 shadow-lg flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 flex-1">
          {savedMsg ? (
            <p className="text-xs font-semibold text-[#14532D] dark:text-emerald-400 flex items-center gap-1.5">
              <Check className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{savedMsg}</span>
            </p>
          ) : errorMsg ? (
            <p className="text-xs font-semibold text-red-700 dark:text-red-400">
              {errorMsg}
            </p>
          ) : (
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              Semua perubahan tulisan, foto, logo &amp; pengaturan langsung sinkron ke etalase pembeli setelah disimpan.
            </p>
          )}
        </div>

        <button
          type="submit"
          disabled={saving}
          className="inline-flex items-center gap-2 px-5 py-2.5 min-h-[42px] rounded-lg bg-[#14532D] dark:bg-emerald-700 text-white text-sm font-semibold hover:bg-[#166534] dark:hover:bg-emerald-600 disabled:opacity-60 transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          <Save className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{saving ? 'Menyimpan...' : 'Simpan Perubahan Etalase'}</span>
        </button>
      </div>
    </form>
  );
}
