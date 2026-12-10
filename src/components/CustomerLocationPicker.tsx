import {ExternalLink, MapPin, Navigation} from 'lucide-react';
import {useState} from 'react';
import type {GeoPoint} from '../types/store';
import {DeliveryMap} from './DeliveryMap';

export function parseGoogleMapsCoordsInput(rawInput: string): GeoPoint | null {
  const input = rawInput.trim();
  if (!input) return null;

  const patterns: RegExp[] = [
    /@(-?\d{1,2}\.\d+),\s*(-?\d{1,3}\.\d+)/,
    /[?&](?:q|query|ll|center|destination|sll)=(-?\d{1,2}\.\d+),\s*(-?\d{1,3}\.\d+)/i,
    /!3d(-?\d{1,2}\.\d+)!4d(-?\d{1,3}\.\d+)/,
    /(-?\d{1,2}\.\d{3,}),\s*(-?\d{1,3}\.\d{3,})/,
  ];

  for (const regex of patterns) {
    const match = input.match(regex);
    if (!match) continue;
    const lat = Number(match[1]);
    const lng = Number(match[2]);
    if (
      Number.isFinite(lat) &&
      Number.isFinite(lng) &&
      lat >= -90 &&
      lat <= 90 &&
      lng >= -180 &&
      lng <= 180
    ) {
      return {
        lat: Number(lat.toFixed(6)),
        lng: Number(lng.toFixed(6)),
      };
    }
  }
  return null;
}

interface CustomerLocationPickerProps {
  mapInstanceId: string;
  coords: GeoPoint | null;
  onChangeCoords: (coords: GeoPoint | null) => void;
  addressText?: string;
  customerLabel?: string;
  storeName?: string;
  storeAddress?: string;
  storeCoords?: GeoPoint | null;
  defaultExpanded?: boolean;
}

export function CustomerLocationPicker({
  mapInstanceId,
  coords,
  onChangeCoords,
  addressText,
  customerLabel = 'Titik Rumah Anda',
  storeName = 'Toko Dimas Jaya',
  storeAddress = 'Gang Makam, Gunung Batin Udik, Kec. Terusan Nunyai, Lampung Tengah',
  storeCoords,
  defaultExpanded = false,
}: CustomerLocationPickerProps) {
  const [isMapOpen, setIsMapOpen] = useState(defaultExpanded);
  const [statusMessage, setStatusMessage] = useState('');
  const [pasteValue, setPasteValue] = useState('');
  const [pasteError, setPasteError] = useState('');

  const externalGoogleMapsHref = coords
    ? `https://www.google.com/maps/search/?api=1&query=${coords.lat},${coords.lng}`
    : storeCoords
      ? `https://www.google.com/maps/search/?api=1&query=${storeCoords.lat},${storeCoords.lng}`
      : 'https://www.google.com/maps/search/?api=1&query=Gunung+Batin+Udik+Terusan+Nunyai+Lampung+Tengah';

  const handleCaptureGps = () => {
    if (!navigator.geolocation) {
      setStatusMessage(
        'Browser tidak mendukung GPS. Buka peta di bawah lalu klik langsung posisi rumah Anda.'
      );
      setIsMapOpen(true);
      return;
    }
    setStatusMessage('Mengambil koordinat GPS Anda...');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const pt: GeoPoint = {
          lat: Number(pos.coords.latitude.toFixed(6)),
          lng: Number(pos.coords.longitude.toFixed(6)),
        };
        onChangeCoords(pt);
        setIsMapOpen(true);
        setStatusMessage(
          `Titik GPS siap (${pt.lat.toFixed(5)}, ${pt.lng.toFixed(5)}). Geser pin biru di peta jika perlu lebih presisi.`
        );
      },
      () => {
        setIsMapOpen(true);
        setStatusMessage(
          'Izin GPS belum aktif. Anda tetap bisa klik/geser pin langsung di Google Maps di bawah.'
        );
      },
      {enableHighAccuracy: true, timeout: 8000}
    );
  };

  const handleApplyPastedLocation = () => {
    setPasteError('');
    const trimmed = pasteValue.trim();
    if (!trimmed) {
      setPasteError('Tempel koordinat atau link Google Maps yang berisi titik lokasi.');
      return;
    }
    const parsed = parseGoogleMapsCoordsInput(trimmed);
    if (!parsed) {
      setPasteError(
        'Koordinat belum terbaca. Jika memakai link pendek maps.app.goo.gl, buka linknya lalu salin angka koordinat (contoh: -4.83123, 105.23456) atau klik langsung di peta.'
      );
      return;
    }
    onChangeCoords(parsed);
    setIsMapOpen(true);
    setPasteValue('');
    setStatusMessage(
      `Titik dari Google Maps diterapkan (${parsed.lat.toFixed(5)}, ${parsed.lng.toFixed(5)}).`
    );
  };

  return (
    <div className="space-y-2.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/70 p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs font-semibold text-zinc-800 dark:text-zinc-200">
          Titik Lokasi Presisi (Google Maps)
        </p>
        {coords && (
          <span className="text-[11px] font-mono text-[#14532D] dark:text-emerald-400 tabular-price">
            {coords.lat.toFixed(5)}, {coords.lng.toFixed(5)}
          </span>
        )}
      </div>

      <p className="text-[11px] text-zinc-500 dark:text-zinc-400 leading-relaxed">
        Buka Google Maps interaktif untuk menggeser pin tepat ke rumah Anda, ambil GPS, atau tempel koordinat Google Maps agar kurir akurat.
      </p>

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setIsMapOpen((prev) => !prev)}
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[34px] rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
            isMapOpen
              ? 'bg-[#14532D] dark:bg-emerald-700 text-white border-[#14532D] dark:border-emerald-600'
              : 'bg-white dark:bg-zinc-800 text-zinc-800 dark:text-zinc-100 border-zinc-300 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-700'
          }`}
        >
          <MapPin className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>{isMapOpen ? 'Sembunyikan Peta' : 'Buka Peta & Sesuaikan Pin'}</span>
        </button>

        <button
          type="button"
          onClick={handleCaptureGps}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[34px] rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-xs font-medium text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-700 cursor-pointer"
        >
          <Navigation className="w-3.5 h-3.5 text-[#14532D] dark:text-emerald-400 shrink-0" aria-hidden="true" />
          <span>Ambil GPS Saya</span>
        </button>

        <a
          href={externalGoogleMapsHref}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 px-2.5 py-1.5 min-h-[34px] rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-xs font-medium text-[#14532D] dark:text-emerald-400 hover:bg-zinc-100 dark:hover:bg-zinc-700 transition-colors"
        >
          <span>Buka Google Maps</span>
          <ExternalLink className="w-3 h-3 shrink-0" aria-hidden="true" />
        </a>

        {coords && (
          <button
            type="button"
            onClick={() => {
              onChangeCoords(null);
              setStatusMessage('Pin lokasi dihapus.');
            }}
            className="text-[11px] text-zinc-500 dark:text-zinc-400 hover:text-red-700 dark:hover:text-red-400 cursor-pointer ml-auto"
          >
            Hapus Pin
          </button>
        )}
      </div>

      {statusMessage && (
        <p className="text-[11px] text-[#14532D] dark:text-emerald-300">{statusMessage}</p>
      )}

      {isMapOpen && (
        <div className="space-y-2.5 pt-1">
          <DeliveryMap
            mapInstanceId={mapInstanceId}
            storeName={storeName}
            storeAddress={storeAddress}
            storeCoords={storeCoords}
            customerLabel={customerLabel}
            customerAddress={addressText || 'Klik peta atau geser pin biru ke rumah Anda'}
            customerCoords={coords}
            heightClass="h-64"
            interactivePickTarget="customer"
            enablePlaceSearch
            onPickCoords={(pt) => {
              onChangeCoords(pt);
              setPasteError('');
              setStatusMessage(
                `Pin disesuaikan pada peta (${pt.lat.toFixed(5)}, ${pt.lng.toFixed(5)}).`
              );
            }}
          />

          <div className="space-y-1.5">
            <label
              htmlFor={`${mapInstanceId}-paste`}
              className="block text-[11px] font-medium text-zinc-600 dark:text-zinc-400"
            >
              Atau tempel link / koordinat dari Google Maps:
            </label>
            <div className="flex items-center gap-2">
              <input
                id={`${mapInstanceId}-paste`}
                type="text"
                value={pasteValue}
                onChange={(e) => {
                  const next = e.target.value;
                  setPasteValue(next);
                  setPasteError('');
                  const autoParsed = parseGoogleMapsCoordsInput(next);
                  if (autoParsed) {
                    onChangeCoords(autoParsed);
                    setPasteValue('');
                    setStatusMessage(
                      `Titik Google Maps diterapkan (${autoParsed.lat.toFixed(5)}, ${autoParsed.lng.toFixed(5)}).`
                    );
                  }
                }}
                placeholder="Contoh: -4.83123, 105.23456 atau URL Google Maps"
                className="flex-1 min-w-0 px-2.5 py-1.5 min-h-[34px] text-xs bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 border border-zinc-300 dark:border-zinc-700 rounded-lg focus:outline-none focus:border-[#14532D] dark:focus:border-emerald-500"
              />
              <button
                type="button"
                onClick={handleApplyPastedLocation}
                className="px-3 py-1.5 min-h-[34px] rounded-lg bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 text-xs font-semibold hover:bg-zinc-800 dark:hover:bg-zinc-200 cursor-pointer whitespace-nowrap"
              >
                Terapkan
              </button>
            </div>
            {pasteError && (
              <p className="text-[11px] text-red-700 dark:text-red-400">{pasteError}</p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
