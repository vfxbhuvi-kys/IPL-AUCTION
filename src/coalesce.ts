/**
 * Runs one download at a time. Any number of calls made while it runs share a single follow-up,
 * so a burst of changes cannot pile requests up on the server.
 */
export function coalesce(run: () => Promise<void>) {
  let current: Promise<void> | null = null;
  let queued: Promise<void> | null = null;
  const call = (): Promise<void> => {
    if (queued) return queued;
    if (current) {
      queued = current.catch(() => {}).then(() => { queued = null; return call(); });
      return queued;
    }
    current = run().finally(() => { current = null; });
    return current;
  };
  return call;
}
