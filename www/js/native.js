// Zugriff auf native Plugins. Im Browser (Entwicklung) gibt es Ersatzfunktionen.
const Cap = window.Capacitor;
export const isNative = !!(Cap && Cap.isNativePlatform && Cap.isNativePlatform());

// registerPlugin kommt aus lib/capacitor.js (window.capacitorExports)
const register = (window.capacitorExports && window.capacitorExports.registerPlugin) || (Cap && Cap.registerPlugin);

function plugin(name) {
  if (isNative && register) return register(name);
  return null;
}

export const Geolocation = plugin('Geolocation');
export const Filesystem = plugin('Filesystem');
export const Share = plugin('Share');
export const App = plugin('App');
export const AppTools = plugin('AppTools');
export const ExternalGnss = plugin('ExternalGnss');
export const PhoneGnss = plugin('PhoneGnss');
export const ArMeasure = plugin('ArMeasure');
