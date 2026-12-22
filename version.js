// Wird beim Veröffentlichen über GitHub Actions automatisch ersetzt.
export const BUILD = "__BUILD__";
export const APP_VERSION = "2.1.0";
export const versionLabel = () => APP_VERSION + (BUILD.startsWith("__") ? " (lokal)" : " · " + BUILD);
