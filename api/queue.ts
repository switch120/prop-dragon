const activeForMs = 16_000;
const maxConcurrent = 2;

/** A project gets one position across all requests, including startup scans. */
export class ProjectQueue {
  private readonly lastSeen = new Map<string, number>();
  private readonly foreground = new Set<string>();
  private readonly background = new Set<string>();
  private readonly running = new Map<string, Promise<void>>();
  private readonly changedDuringScan = new Set<string>();
  private stopped = false;

  constructor(
    private readonly refresh: (id: string) => Promise<void>,
    private readonly pins: ReadonlySet<string>,
    private readonly now = Date.now,
  ) {}

  touch(id: string) {
    const now = this.now();
    const previous = this.lastSeen.get(id);
    this.lastSeen.set(id, now);
    if (previous === undefined || now - previous >= activeForMs) this.enqueue(id, true);
  }

  poll() {
    const now = this.now();
    for (const [id, seen] of this.lastSeen) {
      if (now - seen < activeForMs) this.enqueue(id);
      else this.lastSeen.delete(id);
    }
    for (const id of this.pins) this.enqueue(id);
  }

  // A disk event can arrive after the scanner has already visited that file.
  // Preserve a single follow-up at the back of the queue. Timer polls alone
  // must never keep a slow project perpetually queued.
  changed(id: string) {
    if (this.stopped) return;
    if (this.running.has(id)) this.changedDuringScan.add(id);
    else this.enqueue(id);
  }

  enqueue(id: string, opened = false) {
    if (this.stopped || this.running.has(id) || this.foreground.has(id)) return;
    // Promote newly opened projects over the initial backlog. Subsequent
    // polling stays FIFO so pinned and unopened projects also get a turn.
    if (opened) {
      this.background.delete(id);
      this.foreground.add(id);
    } else this.background.add(id);
    this.pump();
  }

  private pump() {
    while (!this.stopped && this.running.size < maxConcurrent) {
      const queue = this.foreground.size ? this.foreground : this.background;
      const id = queue.values().next().value;
      if (id === undefined) return;
      queue.delete(id);
      const task = Promise.resolve().then(() => this.refresh(id)).finally(() => {
        this.running.delete(id);
        if (this.changedDuringScan.delete(id)) this.background.add(id);
        this.pump();
      });
      this.running.set(id, task);
    }
  }

  async idle() {
    while (this.running.size) await Promise.allSettled(this.running.values());
  }

  async stop() {
    this.stopped = true;
    this.foreground.clear();
    this.background.clear();
    this.changedDuringScan.clear();
    await this.idle();
  }
}
