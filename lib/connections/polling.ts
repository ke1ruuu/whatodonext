/** Keep an in-flight status read alive when the next polling tick arrives. */
export function createConnectionPoller(load: (signal: AbortSignal) => Promise<void>) {
  let current: { controller: AbortController; promise: Promise<void> } | null = null;
  return {
    refresh(): Promise<void> {
      if (current) return current.promise;
      const controller = new AbortController();
      const promise = Promise.resolve().then(() => load(controller.signal)).finally(() => {
        if (current?.controller === controller) current = null;
      });
      current = { controller, promise };
      return promise;
    },
    cancel() { current?.controller.abort(); current = null; },
  };
}
