import React, { useEffect, useState } from 'react';
import { BookOpen } from 'lucide-react';

interface MangaImageProps {
  src?: string;
  alt: string;
  className?: string;
  style?: React.CSSProperties;
  rotation?: 0 | 90 | 180 | 270;
  fallbackLabel?: string;
  loading?: 'eager' | 'lazy';
  draggable?: boolean;
}

export function MangaImage({
  src,
  alt,
  className = '',
  style,
  rotation = 0,
  fallbackLabel,
  loading = 'lazy',
  draggable = false,
}: MangaImageProps) {
  const [hasError, setHasError] = useState(false);

  useEffect(() => {
    setHasError(false);
  }, [src]);

  if (!src || hasError) {
    return (
      <div
        style={style}
        className={`flex flex-col items-center justify-center bg-gradient-to-br from-[#F5EAF0] via-[#FAF5F7] to-[#EFE2EA] dark:from-[#231B2B] dark:via-[#1B1522] dark:to-[#291E2D] text-[#7E6A75] dark:text-[#A998B3] p-4 text-center ${className}`}
      >
        <BookOpen className="w-7 h-7 opacity-60 mb-2" />
        <span className="text-xs font-medium line-clamp-2 max-w-[16ch]">
          {fallbackLabel || alt}
        </span>
      </div>
    );
  }

  const rotationClass =
    rotation === 90
      ? 'rotate-90'
      : rotation === 180
        ? 'rotate-180'
        : rotation === 270
          ? '-rotate-90'
          : '';

  return (
    <img
      src={src}
      alt={alt}
      style={style}
      loading={loading}
      draggable={draggable}
      referrerPolicy="no-referrer"
      onError={() => setHasError(true)}
      className={`${className} ${rotationClass} transition-transform duration-200`}
    />
  );
}
