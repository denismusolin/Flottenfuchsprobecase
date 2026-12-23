// Ersatz für node:fs im Browser: Die Quelldateien werden beim Bauen eingebettet.
declare const __DATEIEN__: Record<string, string>;
const treffer = (url: URL) => Object.keys(__DATEIEN__).find(p => decodeURIComponent(url.pathname).endsWith(`/${p}`));

export function readFileSync(url: URL): string {
  const p = treffer(url);
  if (!p) throw new Error(`Datei fehlt in der Demo: ${url.pathname}`);
  return __DATEIEN__[p]!;
}
export const readdirSync = (url: URL) => {
  const ordner = url.pathname.split('/').filter(Boolean).slice(-2).join('/') + '/';
  return Object.keys(__DATEIEN__).filter(p => p.startsWith(ordner)).map(p => p.slice(ordner.length));
};
