const directoryName = 'wn-temporary-exports';
const lockName = name => `${directoryName}/${name}`;
const abandonedExportAge = 5 * 60_000;

function unavailable(error) {
  return ['NotSupportedError', 'SecurityError', 'NotAllowedError', 'InvalidStateError'].includes(error.name);
}

export async function openTemporaryExport() {
  const {storage, locks} = navigator;
  if (!storage?.getDirectory || !locks?.request || !globalThis.FileSystemFileHandle?.prototype.createWritable) return;

  let directory;
  try {
    const root = await storage.getDirectory();
    directory = await root.getDirectoryHandle(directoryName, {create:true});
    for await (const [name, handle] of directory.entries()) {
      if (handle.kind !== 'file' || !name.endsWith('.mp4')) continue;
      await locks.request(lockName(name), {ifAvailable:true}, async lock => {
        if (!lock) return;
        // Give a download handed off by a closed tab time to read its snapshot.
        const file = await handle.getFile();
        if (Date.now() - file.lastModified >= abandonedExportAge) await directory.removeEntry(name);
      }).catch(() => {});
    }
  } catch (error) {
    if (unavailable(error)) return;
    throw error;
  }

  const name = `${crypto.randomUUID()}.mp4`;
  const held = Promise.withResolvers();
  const release = Promise.withResolvers();
  const lock = locks.request(lockName(name), () => {
    held.resolve();
    return release.promise;
  });
  lock.catch(held.reject);
  const dispose = async () => {
    try {
      await directory.removeEntry(name);
    } catch {
      // A later export can reclaim the file if removal fails.
    } finally {
      release.resolve();
    }
  };
  try {
    await held.promise;
    const file = await directory.getFileHandle(name, {create:true});
    const writer = await file.createWritable();
    return {file, writer, dispose};
  } catch (error) {
    await dispose();
    if (unavailable(error)) return;
    throw error;
  }
}
