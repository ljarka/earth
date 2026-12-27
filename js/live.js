// Data from the internet. The Android app fetches it natively (and keeps a copy for offline use);
// a plain web page asks the services directly.

const APP = location.hostname === 'appassets.androidplatform.net';
const SOURCES = {
  iss: APP ? '/live/iss.json' : 'https://api.wheretheiss.at/v1/satellites/25544/tles',
  clouds: APP ? '/live/clouds.jpg' : 'https://clouds.matteason.co.uk/images/4096x2048/clouds.jpg',
};

export const OFFLINE = APP
  ? 'Sprawdź połączenie z internetem i spróbuj ponownie.'
  : 'Strona nie mogła pobrać danych z internetu. Ta funkcja działa w aplikacji na Androida.';

async function get(url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(30000) });
  if (!response.ok) throw new Error(`${response.status} ${url}`);
  return response;
}

export const issElements = async () => (await get(SOURCES.iss)).json();

export const cloudMap = async () => createImageBitmap(
  await (await get(SOURCES.clouds)).blob(), { colorSpaceConversion: 'none' });
