// Per-file async mutex lock to serialize read-modify-write operations on the same file.
const fileLocks = new Map<string, Promise<void>>();

export async function withFileLock<T>(
  filePath: string,
  fn: () => Promise<T>
): Promise<T> {
  const key = filePath.replace(/\\/g, "/");
  let release: () => void = () => {};
  const next = new Promise<void>((resolve) => {
    release = resolve;
  });

  const previous = fileLocks.get(key) ?? Promise.resolve();
  const tail = previous.then(() => next);
  fileLocks.set(key, tail);

  await previous;
  try {
    return await fn();
  } finally {
    if (fileLocks.get(key) === tail) {
      fileLocks.delete(key);
    }
    release();
  }
}
