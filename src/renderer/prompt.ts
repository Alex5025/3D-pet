import { appDialog } from './appDialog';

window.pet.onPrompt(async (options, preview) => {
  try {
    let image: HTMLImageElement | undefined;
    if (preview) {
      image = new Image();
      image.className = 'screen-confirmation';
      image.src = `data:${preview.mimeType};base64,${preview.data}`;
      await image.decode();
    }
    window.pet.respondToPrompt(await appDialog({ ...options, preview: image }));
  } catch {
    window.pet.respondToPrompt(options.cancelId);
  }
});
