/** Pages one album at a time and ignores responses from an older request. */
export type GalleryPage<T> = {
  assets: T[];
  endCursor: string | null;
  hasNextPage: boolean;
  totalCount: number;
};

export type GalleryPageState<T> = {
  assets: T[];
  loading: boolean;
  loadingMore: boolean;
  error: boolean;
  moreError: boolean;
  hasMore: boolean;
  totalCount: number;
};

export function emptyGalleryPageState<T>(): GalleryPageState<T> {
  return { assets: [], loading: false, loadingMore: false, error: false, moreError: false, hasMore: false, totalCount: 0 };
}

export class GalleryPager<T extends { id: string }> {
  private state = emptyGalleryPageState<T>();
  private generation = 0;
  private album = 'recents';
  private cursor: string | null = null;
  private busy = false;

  constructor(
    private fetchPage: (album: string, cursor: string | null) => Promise<GalleryPage<T>>,
    private onChange: (state: GalleryPageState<T>) => void,
  ) {}

  private update(patch: Partial<GalleryPageState<T>>) {
    this.state = { ...this.state, ...patch };
    this.onChange(this.state);
  }

  updateAssets(update: (assets: T[]) => T[]) {
    this.update({ assets: update(this.state.assets) });
  }

  cancel() {
    this.generation += 1;
    this.busy = false;
  }

  async reset(album: string): Promise<GalleryPage<T> | null> {
    const generation = ++this.generation;
    this.album = album;
    this.cursor = null;
    this.busy = true;
    this.state = { ...emptyGalleryPageState<T>(), loading: true };
    this.onChange(this.state);
    try {
      const page = await this.fetchPage(album, null);
      if (generation !== this.generation) return null;
      this.cursor = page.endCursor;
      const invalidCursor = page.hasNextPage && !page.endCursor;
      this.busy = false;
      this.update({ assets: page.assets, totalCount: page.totalCount, loading: false, hasMore: page.hasNextPage, moreError: invalidCursor });
      return page;
    } catch {
      if (generation !== this.generation) return null;
      this.busy = false;
      this.update({ loading: false, error: true });
      return null;
    }
  }

  async next(retry = false): Promise<void> {
    if (this.busy || !this.state.hasMore || (this.state.moreError && !retry)) return;
    if (!this.cursor) {
      if (retry) await this.reset(this.album);
      return;
    }
    const generation = this.generation;
    const cursor = this.cursor;
    this.busy = true;
    this.update({ loadingMore: true, moreError: false });
    try {
      const page = await this.fetchPage(this.album, cursor);
      if (generation !== this.generation) return;
      const seen = new Set(this.state.assets.map((asset) => asset.id));
      const added = page.assets.filter((asset) => {
        if (seen.has(asset.id)) return false;
        seen.add(asset.id);
        return true;
      });
      const invalidCursor = page.hasNextPage && (!page.endCursor || page.endCursor === cursor);
      if (!invalidCursor) this.cursor = page.endCursor;
      this.busy = false;
      this.update({ assets: [...this.state.assets, ...added], totalCount: page.totalCount, loadingMore: false, hasMore: page.hasNextPage, moreError: invalidCursor });
    } catch {
      if (generation !== this.generation) return;
      this.busy = false;
      this.update({ loadingMore: false, moreError: true });
    }
  }
}
