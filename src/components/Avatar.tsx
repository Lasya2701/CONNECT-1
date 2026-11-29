import React, { useState } from 'react';
import { Users } from 'lucide-react';

const PALETTE = [
  'bg-[#172A43] text-white',
  'bg-[#263F65] text-white',
  'bg-[#101D35] text-[#CFE5F7]',
  'bg-[#37866A] text-white',
  'bg-[#4A5D78] text-white',
  'bg-[#2B4B6F] text-[#EAF4FC]',
];

function colorForName(name: string): string {
  let hash = 0;
  for (let i = 0; i < name.length; i++) {
    hash = name.charCodeAt(i) + ((hash << 5) - hash);
  }
  return PALETTE[Math.abs(hash) % PALETTE.length];
}

export const Avatar: React.FC<{
  name: string;
  src?: string;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  isOnline?: boolean | null;
  isGroup?: boolean;
  className?: string;
}> = ({ name, src, size = 'md', isOnline, isGroup = false, className = '' }) => {
  const [imgFailed, setImgFailed] = useState(false);

  const dims =
    size === 'xs'
      ? 'w-7 h-7 text-[11px]'
      : size === 'sm'
      ? 'w-9 h-9 text-xs'
      : size === 'md'
      ? 'w-11 h-11 text-sm'
      : size === 'lg'
      ? 'w-14 h-14 text-base'
      : 'w-20 h-20 text-xl';

  const initials = (name || 'C')
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('');

  const dotSize = size === 'sm' || size === 'xs' ? 'w-2.5 h-2.5' : 'w-3 h-3';

  return (
    <div className={`relative inline-flex shrink-0 ${className}`}>
      {src && !imgFailed ? (
        <img
          src={src}
          alt={name}
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className={`${dims} rounded-full object-cover border border-[#E4E6EA] dark:border-[#263F65] bg-[#F5F8FB] dark:bg-[#172A43]`}
        />
      ) : (
        <div
          className={`${dims} rounded-full flex items-center justify-center font-display font-semibold tracking-tight ${
            isGroup ? 'bg-[#172A43] dark:bg-[#263F65] text-[#CFE5F7]' : colorForName(name || 'C')
          }`}
          aria-label={name}
        >
          {isGroup ? <Users className="w-1/2 h-1/2" /> : initials || 'C'}
        </div>
      )}
      {isOnline === true && (
        <span
          title="Online"
          className={`absolute bottom-0 right-0 ${dotSize} rounded-full bg-[#37866A] ring-2 ring-white dark:ring-[#101D35]`}
        />
      )}
    </div>
  );
};
