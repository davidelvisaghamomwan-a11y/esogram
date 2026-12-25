import { Avatar } from './Avatar';
import type { StoryGroup } from '../lib/types';

type StoriesTrayProps = {
  groups: StoryGroup[];
  seenUserIds: Set<string>;
  onSelectGroup: (groupIndex: number) => void;
  loading?: boolean;
};

export function StoriesTray({ groups, seenUserIds, onSelectGroup, loading = false }: StoriesTrayProps) {
  if (loading && groups.length === 0) {
    return (
      <div className="flex gap-4 overflow-x-auto no-scrollbar py-3 px-4 border-b border-[var(--border)]">
        {Array.from({ length: 7 }).map((_, idx) => (
          <div key={idx} className="flex flex-col items-center gap-1.5 shrink-0">
            <div className="w-[66px] h-[66px] rounded-full skeleton-shimmer" />
            <div className="w-12 h-2.5 rounded skeleton-shimmer" />
          </div>
        ))}
      </div>
    );
  }

  if (groups.length === 0) return null;

  return (
    <section
      aria-label="Stories"
      className="flex gap-3.5 overflow-x-auto no-scrollbar py-3 px-3 sm:px-4 border-b border-[var(--border)]"
    >
      {groups.map((group, idx) => {
        const isSeen = seenUserIds.has(group.userId || group.username);
        return (
          <button
            key={group.userId || group.username}
            type="button"
            onClick={() => onSelectGroup(idx)}
            className="flex flex-col items-center gap-1.5 shrink-0 w-[72px] group cursor-pointer"
          >
            <div
              className={`transition-transform duration-150 group-hover:scale-105 ${
                isSeen ? 'p-[2px] rounded-full border border-[var(--border-strong)] opacity-75' : ''
              }`}
            >
              <Avatar
                src={group.avatarUrl}
                username={group.username}
                size={isSeen ? 62 : 66}
                ring={!isSeen}
              />
            </div>
            <span className="text-[11px] text-[var(--text)] truncate w-full text-center leading-tight">
              {group.username}
            </span>
          </button>
        );
      })}
    </section>
  );
}
