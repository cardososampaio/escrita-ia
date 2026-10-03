/** Copia texto para a área de transferência; usa execCommand como alternativa quando a API assíncrona é recusada. */
export async function copyText(text: string, container: HTMLElement): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const doc = container.ownerDocument;
    const area = doc.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0;';
    container.append(area);
    area.select();
    let copied = false;
    try { copied = doc.execCommand('copy'); } catch { copied = false; }
    area.remove();
    return copied;
  }
}
