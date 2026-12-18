import { appDialog, type AppDialogOptions } from './appDialog';
const options = JSON.parse(new URLSearchParams(location.search).get('options')!) as AppDialogOptions;
async function showPrompt(): Promise<void> {
  if (new URLSearchParams(location.search).has('preview')) {
    const image = new Image();
    image.className = 'screen-confirmation';
    image.src = await new Promise<string>(resolve => {
      window.pet.onPromptImage(value => resolve(`data:${value.mimeType};base64,${value.data}`));
    });
    await image.decode();
    options.preview = image;
  }
  window.pet.respondToPrompt(await appDialog(options));
}
void showPrompt().catch(() => window.pet.respondToPrompt(options.cancelId));
