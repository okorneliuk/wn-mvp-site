export function bindAppUpdate({available, notice, prepare, reload}) {
  const workers = navigator.serviceWorker;
  if (!workers) return;

  let registration, checking, applying = false, shown = false;
  const refresh = () => {
    const ready = !!(workers.controller && registration?.waiting) && !applying;
    if (ready !== shown) available(shown = ready);
  };
  const check = async () => {
    if (!registration || checking || !navigator.onLine) return;
    checking = true;
    try {
      await registration.update();
    } catch {
      // The cached editor can stay open while the network is unavailable.
    } finally {
      checking = false;
      refresh();
    }
  };

  workers.register('./sw.js', {updateViaCache: 'none'})
    .catch(() => workers.getRegistration())
    .then(result => {
      if (!result) throw Error('No service worker registration');
      registration = result;
      const watchInstall = () => {
        registration.installing?.addEventListener('statechange', refresh);
        refresh();
      };
      registration.addEventListener('updatefound', watchInstall);
      workers.addEventListener('controllerchange', refresh);
      window.addEventListener('online', check);
      window.addEventListener('focus', check);
      document.addEventListener('visibilitychange', () => { if (!document.hidden) check(); });
      window.setInterval(() => { if (!document.hidden) check(); }, 15 * 60 * 1000);
      watchInstall();
      check();
    })
    .catch(() => notice('Offline cache unavailable.'));

  return async function applyUpdate() {
    const pending = registration?.waiting;
    if (applying || !pending || !prepare()) return;

    applying = true;
    refresh();
    const editor = document.querySelector('main');
    editor.inert = true;
    const channel = new MessageChannel();
    let timer, onControllerChange;
    try {
      await new Promise((resolve, reject) => {
        onControllerChange = () => { if (workers.controller === pending) resolve(); };
        workers.addEventListener('controllerchange', onControllerChange);
        channel.port1.onmessage = event => reject(Error(event.data));
        timer = window.setTimeout(() => reject(Error('Update did not start. Try again.')), 15000);
        pending.postMessage('apply-update', [channel.port2]);
      });
      reload();
    } catch (error) {
      editor.inert = false;
      applying = false;
      refresh();
      notice(error.message);
    } finally {
      window.clearTimeout(timer);
      workers.removeEventListener('controllerchange', onControllerChange);
      channel.port1.close();
    }
  };
}
