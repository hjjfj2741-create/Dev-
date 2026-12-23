import { useState } from 'react';
import { Users } from 'lucide-react';

const TONES = [
  'bg-[#E8F4F2] text-[#0A6158]',
  'bg-[#EBF0F6] text-[#28476D]',
  'bg-[#F4EEE8] text-[#6B4A2E]',
  'bg-[#EEF2EC] text-[#3B5939]',
  'bg-[#F2ECEF] text-[#663A50]',
];

function getToneIndex(seed: string): number {
  let sum = 0;
  for (let i = 0; i < seed.length; i++) {
    sum += seed.charCodeAt(i);
  }
  return sum % TONES.length;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 1).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

interface AvatarProps {
  name: string;
  src?: string;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  isGroup?: boolean;
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<AvatarProps['size']>, string> = {
  sm: 'h-8 w-8 text-xs',
  md: 'h-10 w-10 text-sm',
  lg: 'h-12 w-12 text-base',
  xl: 'h-20 w-20 text-2xl',
};

export function Avatar({
  name,
  src,
  size = 'md',
  isGroup = false,
  className = '',
}: AvatarProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const toneClass = TONES[getToneIndex(name || 'BaatCheet')];
  const sizeClass = SIZE_CLASSES[size];

  if (isGroup) {
    return (
      <div
        className={`flex shrink-0 items-center justify-center rounded-full bg-[#E8F4F2] text-[#0D7A6F] ${sizeClass} ${className}`}
        aria-label={name}
      >
        <Users className={size === 'sm' ? 'h-4 w-4' : size === 'xl' ? 'h-9 w-9' : 'h-5 w-5'} />
      </div>
    );
  }

  if (src && !imgFailed) {
    return (
      <img
        src={src}
        alt={name}
        referrerPolicy="no-referrer"
        onError={() => setImgFailed(true)}
        className={`shrink-0 rounded-full object-cover bg-[#F1F3F6] ${sizeClass} ${className}`}
      />
    );
  }

  return (
    <div
      className={`flex shrink-0 items-center justify-center rounded-full font-semibold ${toneClass} ${sizeClass} ${className}`}
      aria-label={name}
    >
      {getInitials(name)}
    </div>
  );
}
