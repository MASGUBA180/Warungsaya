import QRCode from 'qrcode';

export * from './qrisHelpers';

export async function renderQrDataUrl(payload: string): Promise<string> {
  return QRCode.toDataURL(payload, {
    margin: 1,
    width: 240,
    color: {
      dark: '#18181b',
      light: '#ffffff',
    },
  });
}
