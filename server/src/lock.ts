const queues = new Map<string, Promise<void>>();

/**
 * Runs a task once every earlier task with the same key has finished, so
 * tasks that read and then rewrite the same record can't overwrite each
 * other. This only works within one server process, which is how the app
 * is deployed.
 * @param key - What the task updates, such as `chat:${chatId}`
 * @param task - The work to do
 * @returns whatever the task returns
 */
export async function withLock<T>(key: string, task: () => Promise<T>): Promise<T> {
  const previous = queues.get(key) ?? Promise.resolve();
  const result = previous.then(task);
  // The next task waits for this one, whether it succeeds or fails
  const done = result.then(
    () => undefined,
    () => undefined,
  );
  queues.set(key, done);
  try {
    return await result;
  } finally {
    if (queues.get(key) === done) queues.delete(key);
  }
}
