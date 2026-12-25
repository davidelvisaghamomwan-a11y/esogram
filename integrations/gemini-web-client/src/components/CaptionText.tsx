type CaptionTextProps = {
  text?: string | null;
  onUserClick?: (username: string) => void;
  onHashtagClick?: (tag: string) => void;
  className?: string;
};

export function CaptionText({ text, onUserClick, onHashtagClick, className = '' }: CaptionTextProps) {
  if (!text) return null;
  const parts = text.split(/([@#][A-Za-z0-9._]+)/g);

  return (
    <span className={className}>
      {parts.map((part, idx) => {
        if (part.startsWith('@') && part.length > 1) {
          const username = part.slice(1).replace(/[.,!?]+$/, '');
          return (
            <button
              key={idx}
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onUserClick?.(username);
              }}
              className="text-[var(--accent)] hover:underline cursor-pointer font-medium"
            >
              {part}
            </button>
          );
        }
        if (part.startsWith('#') && part.length > 1) {
          const tag = part.slice(1).replace(/[.,!?]+$/, '');
          return (
            <button
              key={idx}
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onHashtagClick?.(tag);
              }}
              className="text-[var(--accent)] hover:underline cursor-pointer"
            >
              {part}
            </button>
          );
        }
        return <span key={idx}>{part}</span>;
      })}
    </span>
  );
}
