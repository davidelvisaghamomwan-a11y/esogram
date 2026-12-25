import { useState } from 'react';
import { resolveMediaUrl } from '../lib/api';

type AvatarProps = {
  src?: string | null;
  username: string;
  size?: number;
  ring?: boolean;
  className?: string;
};

export function Avatar({ src, username, size = 40, ring = false, className = '' }: AvatarProps) {
  const [failed, setFailed] = useState(false);
  const resolved = resolveMediaUrl(src);
  const initials = (username || '?').slice(0, 2).toUpperCase();

  const innerSize = ring ? Math.max(size - 6, 20) : size;
  const img =
    resolved && !failed ? (
      <img
        src={resolved}
        alt={username}
        width={innerSize}
        height={innerSize}
        loading="lazy"
        onError={() => setFailed(true)}
        className="rounded-full object-cover block"
        style={{ width: innerSize, height: innerSize }}
      />
    ) : (
      <div
        className="rounded-full flex items-center justify-center font-semibold select-none text-white"
        style={{
          width: innerSize,
          height: innerSize,
          fontSize: Math.max(10, Math.round(innerSize * 0.34)),
          background: 'linear-gradient(135deg, #833AB4 0%, #E1306C 60%, #F77737 100%)',
        }}
      >
        {initials}
      </div>
    );

  if (!ring) {
    return (
      <div
        className={`rounded-full shrink-0 overflow-hidden bg-[var(--skeleton)] ${className}`}
        style={{ width: size, height: size }}
      >
        {img}
      </div>
    );
  }

  return (
    <div
      className={`rounded-full shrink-0 flex items-center justify-center esogram-gradient-ring p-[2px] ${className}`}
      style={{ width: size, height: size }}
    >
      <div className="rounded-full p-[2px] bg-[var(--bg)] flex items-center justify-center">
        {img}
      </div>
    </div>
  );
}
