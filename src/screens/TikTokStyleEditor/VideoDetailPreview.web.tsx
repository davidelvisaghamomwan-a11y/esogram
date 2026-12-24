export function VideoSharpenFilter({ id, strength }: { id: string; strength: number }) {
  if (!strength || strength < 0) return null;
  return <svg aria-hidden="true" width="0" height="0" style={{ position: 'absolute' }}>
    <defs>
      <filter id={id} colorInterpolationFilters="sRGB">
        <feConvolveMatrix order={3} kernelMatrix={`0 ${-strength} 0 ${-strength} ${1 + 4 * strength} ${-strength} 0 ${-strength} 0`} edgeMode="duplicate" preserveAlpha />
      </filter>
    </defs>
  </svg>;
}

export function VideoVignette({ strength }: { strength: number }) {
  if (!strength) return null;
  const dark = strength > 0;
  const alpha = Math.min(0.85, Math.abs(strength));
  const channel = dark ? '0,0,0' : '255,255,255';
  return <div aria-hidden="true" style={{
    position: 'absolute', inset: 0, pointerEvents: 'none',
    backgroundImage: `radial-gradient(ellipse farthest-corner, rgba(${channel},0) 28%, rgba(${channel},${alpha * 0.45}) 46%, rgba(${channel},${alpha * 0.7}) 64%, rgba(${channel},${alpha * 0.9}) 82%, rgba(${channel},${alpha}) 100%)`,
  }} />;
}

export function VideoGrain({ amount }: { amount: number }) {
  if (amount <= 0.001) return null;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="120" height="120"><filter id="g"><feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="2" stitchTiles="stitch"/></filter><rect width="120" height="120" filter="url(%23g)" opacity="${Math.min(0.16, amount * 0.6)}"/></svg>`;
  return <div aria-hidden="true" style={{
    position: 'absolute', inset: 0, pointerEvents: 'none', mixBlendMode: 'overlay',
    backgroundImage: `url("data:image/svg+xml;utf8,${svg}")`, backgroundSize: '120px 120px',
  }} />;
}
