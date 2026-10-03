function copyWithSelection(text: string, container: HTMLElement): boolean {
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

/**
 * Copia texto para a área de transferência. A API assíncrona pode ficar pendente (pedido de
 * permissão, documento sem foco); após um tempo limite, usa execCommand('copy') como alternativa.
 */
export async function copyText(text: string, container: HTMLElement, timeoutMs = 1_500): Promise<boolean> {
  try {
    const result = await Promise.race([
      navigator.clipboard.writeText(text).then(() => true),
      new Promise<false>((resolve) => setTimeout(() => resolve(false), timeoutMs))
    ]);
    if (result) return true;
  } catch { /* cai na alternativa */ }
  return copyWithSelection(text, container);
}
