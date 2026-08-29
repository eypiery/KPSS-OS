const MAPTILER_KEY = process.env.NEXT_PUBLIC_MAPTILER_API_KEY ?? "";

/** MapTiler Cloud uzerinde COG-01 globe sahneleri icin hazirlanmis ozel stil. */
export const GLOBE_STYLE_URL = `https://api.maptiler.com/maps/019fc925-3a85-7f0f-9c83-548e30f9bc0a/style.json?key=${MAPTILER_KEY}`;

/** COG-01 duz/Turkiye odakli sahneleri icin uydu taban haritasi. */
export const FLAT_STYLE_URL = `https://api.maptiler.com/maps/satellite-v4/style.json?key=${MAPTILER_KEY}`;

export const TURKEY_CENTER: [number, number] = [35.15, 39];
