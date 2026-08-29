/**
 * Türkiye'nin gerçek kara sınırı — dünya/kıta ölçekli haritalarda "Türkiye
 * ilk bakışta seçilebilmeli" gereksinimini karşılamak için doldurulmuş
 * (fill) bir ülke silüeti çizmeye yarar. Elle çizilmedi, AI ile üretilmedi —
 * gerçek kamu malı sınır verisinden (thematicmapping.org World Borders
 * Dataset, world.geo.json projesi aracılığıyla, MIT/kamu malı) alındı ve
 * sadeleştirilmiş haliyle buraya kopyalandı.
 *
 * Kaynak: https://github.com/johan/world.geo.json (countries/TUR.geo.json)
 * İki halka (multi-polygon) içerir: ana kara kütlesi + Marmara/Trakya
 * çevresindeki ayrık ikinci parça (kaynak veri setinin kendi sadeleştirme
 * artefaktı). `GeoRegionHighlight` ile her iki halka da doldurulmalı.
 */
export const TURKEY_BORDER_MAIN: ReadonlyArray<{ lat: number; lon: number }> = [
  { lon: 36.913127, lat: 41.335358 },
  { lon: 38.347665, lat: 40.948586 },
  { lon: 39.512607, lat: 41.102763 },
  { lon: 40.373433, lat: 41.013673 },
  { lon: 41.554084, lat: 41.535656 },
  { lon: 42.619549, lat: 41.583173 },
  { lon: 43.582746, lat: 41.092143 },
  { lon: 43.752658, lat: 40.740201 },
  { lon: 43.656436, lat: 40.253564 },
  { lon: 44.400009, lat: 40.005 },
  { lon: 44.79399, lat: 39.713003 },
  { lon: 44.109225, lat: 39.428136 },
  { lon: 44.421403, lat: 38.281281 },
  { lon: 44.225756, lat: 37.971584 },
  { lon: 44.772699, lat: 37.170445 },
  { lon: 44.293452, lat: 37.001514 },
  { lon: 43.942259, lat: 37.256228 },
  { lon: 42.779126, lat: 37.385264 },
  { lon: 42.349591, lat: 37.229873 },
  { lon: 41.212089, lat: 37.074352 },
  { lon: 40.673259, lat: 37.091276 },
  { lon: 39.52258, lat: 36.716054 },
  { lon: 38.699891, lat: 36.712927 },
  { lon: 38.167727, lat: 36.90121 },
  { lon: 37.066761, lat: 36.623036 },
  { lon: 36.739494, lat: 36.81752 },
  { lon: 36.685389, lat: 36.259699 },
  { lon: 36.41755, lat: 36.040617 },
  { lon: 36.149763, lat: 35.821535 },
  { lon: 35.782085, lat: 36.274995 },
  { lon: 36.160822, lat: 36.650606 },
  { lon: 35.550936, lat: 36.565443 },
  { lon: 34.714553, lat: 36.795532 },
  { lon: 34.026895, lat: 36.21996 },
  { lon: 32.509158, lat: 36.107564 },
  { lon: 31.699595, lat: 36.644275 },
  { lon: 30.621625, lat: 36.677865 },
  { lon: 30.391096, lat: 36.262981 },
  { lon: 29.699976, lat: 36.144357 },
  { lon: 28.732903, lat: 36.676831 },
  { lon: 27.641187, lat: 36.658822 },
  { lon: 27.048768, lat: 37.653361 },
  { lon: 26.318218, lat: 38.208133 },
  { lon: 26.8047, lat: 38.98576 },
  { lon: 26.170785, lat: 39.463612 },
  { lon: 27.28002, lat: 40.420014 },
  { lon: 28.819978, lat: 40.460011 },
  { lon: 29.240004, lat: 41.219991 },
  { lon: 31.145934, lat: 41.087622 },
  { lon: 32.347979, lat: 41.736264 },
  { lon: 33.513283, lat: 42.01896 },
  { lon: 35.167704, lat: 42.040225 },
  { lon: 36.913127, lat: 41.335358 },
];

export const TURKEY_BORDER_THRACE: ReadonlyArray<{ lat: number; lon: number }> = [
  { lon: 27.192377, lat: 40.690566 },
  { lon: 26.358009, lat: 40.151994 },
  { lon: 26.043351, lat: 40.617754 },
  { lon: 26.056942, lat: 40.824123 },
  { lon: 26.294602, lat: 40.936261 },
  { lon: 26.604196, lat: 41.562115 },
  { lon: 26.117042, lat: 41.826905 },
  { lon: 27.135739, lat: 42.141485 },
  { lon: 27.99672, lat: 42.007359 },
  { lon: 28.115525, lat: 41.622886 },
  { lon: 28.988443, lat: 41.299934 },
  { lon: 28.806438, lat: 41.054962 },
  { lon: 27.619017, lat: 40.999823 },
  { lon: 27.192377, lat: 40.690566 },
];
