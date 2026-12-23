export function VideoSharpenFilter({ id, strength }: { id: string; strength: number }) {
  if (!strength) return null;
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
  return <div aria-hidden="true" style={{
    position: 'absolute', inset: 0, pointerEvents: 'none',
    backgroundImage: `radial-gradient(ellipse farthest-corner, transparent 28%, rgba(0,0,0,${strength * 0.15625}) 46%, rgba(0,0,0,${strength * 0.5}) 64%, rgba(0,0,0,${strength * 0.84375}) 82%, rgba(0,0,0,${strength}) 100%)`,
  }} />;
}
