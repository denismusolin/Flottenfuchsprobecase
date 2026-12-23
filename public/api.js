// Verbindung zum Server. In der Browser-Demo ersetzt src/demo/api.ts diese Datei.
export const holeStand = async () => (await fetch('api/stand')).json();
export const fuehreAus = async (aktion, daten) =>
  (await fetch(`api/${aktion}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(daten) })).json();
