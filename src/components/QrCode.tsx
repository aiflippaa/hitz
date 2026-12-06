import QRCode from 'qrcode';
import { useEffect, useState } from 'react';
import { cn } from '@/lib/utils';

// Real colour values are required inside the QR image itself; high contrast keeps it scannable on camera.
const QR_COLORS = { dark: '#0A0B0F', light: '#FFFFFF' };

/** Scannable QR on a white plate (the plate is the quiet zone cameras need). */
export default function QrCode({ value, size = 160, className }: { value: string; size?: number; className?: string }) {
  const [src, setSrc] = useState('');

  useEffect(() => {
    let live = true;
    QRCode.toDataURL(value, { margin: 1, width: size * 3, errorCorrectionLevel: 'M', color: QR_COLORS }).then(
      (url) => live && setSrc(url),
      () => live && setSrc(''),
    );
    return () => {
      live = false;
    };
  }, [value, size]);

  return (
    <div className={cn('rounded-2xl bg-white p-2.5', className)} style={{ width: size, height: size }}>
      {src && <img src={src} alt={`QR code for ${value}`} width={size} height={size} decoding="async" className="h-full w-full" style={{ imageRendering: 'pixelated' }} />}
    </div>
  );
}
