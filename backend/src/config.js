function readNumber(name, fallback) {
  const value = Number(process.env[name]);
  return Number.isFinite(value) ? value : fallback;
}

module.exports = {
  port: readNumber("PORT", 3100),
  appBaseUrl: process.env.APP_BASE_URL || "http://localhost:3100",
  storageBaseUrl: process.env.OBJECT_STORAGE_PUBLIC_BASE_URL || "https://storage.example.com",
  storageBucket: process.env.OBJECT_STORAGE_BUCKET || "park-report-assets",
  uploadUrlTtlSeconds: readNumber("UPLOAD_URL_TTL_SECONDS", 900),
  assetUrlTtlSeconds: readNumber("ASSET_URL_TTL_SECONDS", 300)
};
