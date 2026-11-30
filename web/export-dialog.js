import {supportsNativeAac} from './aac.js';

// Call the native picker from form submission while the click still has user activation.
export function bindExportDialog(onConfirm, missingSources, relink) {
  const dialog = document.querySelector('#export-dialog');
  const form = dialog.querySelector('form');
  const fields = form.elements;
  const note = dialog.querySelector('[data-destination]');
  const audioNote = dialog.querySelector('[data-audio-note]');
  const error = dialog.querySelector('[role="alert"]');
  const missingNote = dialog.querySelector('[data-missing]');
  const relinkButton = dialog.querySelector('[data-relink]');
  let choosing = false;
  let checkingAudio = false;
  function refresh() {
    const missing = missingSources();
    missingNote.textContent = missing.length ? 'Select the original files to render this project: '+missing.join(', ') : '';
    relinkButton.hidden = !missing.length;
    fields.confirm.disabled = checkingAudio || choosing || !!missing.length;
  }
  relinkButton.onclick = relink;

  dialog.querySelector('[data-cancel]').onclick = () => dialog.close();
  dialog.addEventListener('cancel', event => {
    if (choosing) event.preventDefault();
  });
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (choosing || checkingAudio || missingSources().length) return;
    const stem = fields.filename.value.trim().replace(/\.mp4$/i, '');
    if (!stem || /[<>:"/\\|?*\x00-\x1f]/.test(stem)) {
      error.textContent = 'Enter a filename without path separators or reserved characters.';
      fields.filename.focus();
      return;
    }
    const filename = stem + '.mp4';
    choosing = true;
    refresh();
    error.textContent = '';
    try {
      const destination = typeof window.showSaveFilePicker === 'function'
        ? await window.showSaveFilePicker({
            id: 'wn-rendered-video', suggestedName: filename,
            types: [{description: 'MP4 video', accept: {'video/mp4': ['.mp4']}}],
            excludeAcceptAllOption: true
          })
        : null;
      const settings = {
        filename, destination, size: Number(fields.resolution.value),
        fps: Number(fields.fps.value), bitrate: Number(fields.bitrate.value),
        includeAudio: fields.audio.value === 'project'
      };
      dialog.close();
      await onConfirm(settings);
    } catch (e) {
      if (e.name !== 'AbortError') error.textContent = e.message || 'Could not choose a save location.';
    } finally {
      choosing = false;
      refresh();
    }
  });
  async function open(defaultName) {
    fields.filename.value = defaultName;
    const nativeSave = typeof window.showSaveFilePicker === 'function';
    note.textContent = nativeSave ? 'Choose a folder in the next step.' : 'Your browser’s download settings control the save location.';
    fields.confirm.textContent = nativeSave ? 'Choose location…' : 'Export to downloads';
    fields.audio.value = 'project';
    audioNote.textContent = '';
    error.textContent = '';
    dialog.showModal();
    checkingAudio = true;
    refresh();
    try {
      if (!await supportsNativeAac()) {
        audioNote.textContent = 'Project audio uses the built-in offline AAC encoder on this browser.';
      }
    } finally {
      checkingAudio = false;
      refresh();
    }
  }
  return {open, refresh};
}
