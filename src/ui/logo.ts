/**
 * Logo "Pena e brilho" (design.md v2.0, out/2026). Geometria em grade 24×24; fonte única para os
 * ícones PNG (scripts/make-logo.mjs) e para o símbolo na interface.
 */
export type LogoVariant = 'full' | 'compact' | 'minimal';

export const LOGO_COLORS = { ink: '#2D4A7C', paper: '#F8F5EF' } as const;

interface Star { cx: number; cy: number; r: number; q: number }
interface VariantSpec { scale: number; offset: number; collar: boolean; hole: number; slit: number; stars: Star[] }

const SPECS: Record<LogoVariant, VariantSpec> = {
  full: { scale: 0.86, offset: 0.9, collar: true, hole: 1.7, slit: 1.05, stars: [{ cx: 6.3, cy: 6.6, r: 2.5, q: 0.38 }, { cx: 9.7, cy: 3.9, r: 1.1, q: 0.45 }] },
  compact: { scale: 0.86, offset: 0.9, collar: true, hole: 1.7, slit: 1.05, stars: [{ cx: 6.3, cy: 6.6, r: 2.7, q: 0.4 }] },
  minimal: { scale: 0.94, offset: 0.7, collar: false, hole: 2.0, slit: 1.3, stars: [{ cx: 5.9, cy: 6.2, r: 3.0, q: 0.42 }] }
};

const BODY = 'M12 22.6 C10.9 20.4 8.4 17.6 7.6 14.6 C7.0 12.4 7.6 9.6 8.6 7.4 L15.4 7.4 C16.4 9.6 17.0 12.4 16.4 14.6 C15.6 17.6 13.1 20.4 12 22.6 Z';

const n = (value: number): string => Number(value.toFixed(3)).toString();

export function starPath({ cx, cy, r, q }: Star): string {
  const rq = r * q;
  return [
    `M${n(cx)} ${n(cy - r)}`,
    `C${n(cx)} ${n(cy - rq)} ${n(cx + rq)} ${n(cy)} ${n(cx + r)} ${n(cy)}`,
    `C${n(cx + rq)} ${n(cy)} ${n(cx)} ${n(cy + rq)} ${n(cx)} ${n(cy + r)}`,
    `C${n(cx)} ${n(cy + rq)} ${n(cx - rq)} ${n(cy)} ${n(cx - r)} ${n(cy)}`,
    `C${n(cx - rq)} ${n(cy)} ${n(cx)} ${n(cy - rq)} ${n(cx)} ${n(cy - r)}Z`
  ].join(' ');
}

/** Variante recomendada para um tamanho em px (completo ≥ 48, compacto 24–47, mínimo ≤ 23). */
export function variantForSize(size: number): LogoVariant {
  if (size >= 48) return 'full';
  if (size >= 24) return 'compact';
  return 'minimal';
}

interface Shape { tag: 'rect' | 'path' | 'circle' | 'g'; attrs: Record<string, string>; children?: Shape[] }

export function logoShapes(variant: LogoVariant): Shape[] {
  const spec = SPECS[variant];
  const transform = `translate(${n(spec.offset)} ${n(spec.offset)}) scale(${n(spec.scale)}) rotate(38 12 12)`;
  const pen: Shape[] = [{ tag: 'path', attrs: { d: BODY, fill: LOGO_COLORS.paper } }];
  if (spec.collar) pen.push({ tag: 'rect', attrs: { x: '8.7', y: '3.2', width: '6.6', height: '3', rx: '1', fill: LOGO_COLORS.paper } });
  // Furo e fenda "recortados": pintados na cor do contêiner (a fenda segue além da ponta, sobre o azul).
  pen.push({ tag: 'rect', attrs: { x: n(12 - spec.slit / 2), y: '13.3', width: n(spec.slit), height: '11', fill: LOGO_COLORS.ink } });
  pen.push({ tag: 'circle', attrs: { cx: '12', cy: '13.3', r: n(spec.hole), fill: LOGO_COLORS.ink } });
  return [
    { tag: 'rect', attrs: { width: '24', height: '24', rx: '6.4', fill: LOGO_COLORS.ink } },
    { tag: 'g', attrs: { transform }, children: pen },
    ...spec.stars.map((star): Shape => ({ tag: 'path', attrs: { d: starPath(star), fill: LOGO_COLORS.paper } }))
  ];
}

function shapeMarkup(shape: Shape): string {
  const attrs = Object.entries(shape.attrs).map(([key, value]) => `${key}="${value}"`).join(' ');
  return shape.children ? `<${shape.tag} ${attrs}>${shape.children.map(shapeMarkup).join('')}</${shape.tag}>` : `<${shape.tag} ${attrs}/>`;
}

export function logoSvgMarkup(variant: LogoVariant, size = 24): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 24 24">${logoShapes(variant).map(shapeMarkup).join('')}</svg>`;
}

/** Símbolo como elemento DOM (sem innerHTML), para a interface. */
export function logoElement(doc: Document, size: number, variant: LogoVariant = variantForSize(size)): SVGSVGElement {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = doc.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  const build = (shape: Shape, parent: Element): void => {
    const node = doc.createElementNS(ns, shape.tag);
    for (const [key, value] of Object.entries(shape.attrs)) node.setAttribute(key, value);
    shape.children?.forEach((child) => build(child, node));
    parent.append(node);
  };
  logoShapes(variant).forEach((shape) => build(shape, svg));
  return svg;
}
