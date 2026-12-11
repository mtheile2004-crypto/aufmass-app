// Zugriff auf native Plugins. Im Browser (Entwicklung) gibt es Ersatzfunktionen.
const Cap = window.Capacitor;
export const isNative = !!(Cap && Cap.isNativePlatform && Cap.isNativePlatform());

function plugin(name) {
  if (isNative && Cap.registerPlugin) return Cap.registerPlugin(name);
  return null;
}

export const Geolocation = plugin('Geolocation');
export const Filesystem = plugin('Filesystem');
export const Share = plugin('Share');
export const App = plugin('App');
export const AppTools = plugin('AppTools');
