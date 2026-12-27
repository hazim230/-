import React from 'react';
import { AlertTriangle, CheckCircle2, PackageX } from 'lucide-react';
import { formatNumber } from '../shared/treeUtils.ts';

export const StockStatusText: React.FC<{
  quantity: number;
  threshold: number;
  showQuantity?: boolean;
  size?: 'sm' | 'md' | 'lg';
}> = ({ quantity, threshold, showQuantity = true, size = 'sm' }) => {
  const isOut = quantity <= 0;
  const isLow = !isOut && quantity <= threshold;

  const colorClass = isOut
    ? 'text-[#B91C1C]'
    : isLow
      ? 'text-[#B45309]'
      : 'text-[#15803D]';

  const label = isOut ? 'نفد' : isLow ? 'منخفض' : 'متوفر';
  const Icon = isOut ? PackageX : isLow ? AlertTriangle : CheckCircle2;

  const textSize = size === 'lg' ? 'text-base font-bold' : size === 'md' ? 'text-sm font-semibold' : 'text-xs font-semibold';
  const iconSize = size === 'lg' ? 'h-5 w-5' : size === 'md' ? 'h-4 w-4' : 'h-3.5 w-3.5';

  return (
    <span className={`inline-flex items-center gap-1.5 ${colorClass} ${textSize} whitespace-nowrap`}>
      <Icon className={`${iconSize} shrink-0`} />
      <span>{label}</span>
      {showQuantity && (
        <span className="font-mono tabular-nums opacity-90">({formatNumber(quantity)})</span>
      )}
    </span>
  );
};

export const ProductThumbnail: React.FC<{
  src: string | null;
  alt: string;
  className?: string;
  iconClassName?: string;
}> = ({ src, alt, className = 'h-14 w-14 rounded-xl', iconClassName = 'h-6 w-6' }) => {
  const [failed, setFailed] = React.useState(false);

  React.useEffect(() => {
    setFailed(false);
  }, [src]);

  if (!src || failed) {
    return (
      <div
        className={`flex items-center justify-center bg-[#EFEAE2] text-[#14213D]/35 shrink-0 ${className}`}
        aria-label={alt}
      >
        <svg
          className={iconClassName}
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z" />
          <path d="m3.3 7 8.7 5 8.7-5" />
          <path d="M12 22V12" />
        </svg>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`object-cover bg-[#EFEAE2] shrink-0 ${className}`}
    />
  );
};
