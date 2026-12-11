import { App, isNative } from './native.js';
import { closeTopModal } from './ui.js';
import { showHome } from './screens/home.js';
import { showProject } from './screens/project.js';
import { showInfo } from './screens/info.js';
import { showManual } from './screens/manual.js';
import { showReceiver } from './screens/receiver.js';
import { autoConnect } from './receiver.js';

// Sehr einfacher Navigationsstapel: jeder Eintrag ist {screen, args}
const stack = [];
let cleanup = null;

const screens = { home: showHome, project: showProject, info: showInfo, manual: showManual, receiver: showReceiver };

function render() {
  const top = stack[stack.length - 1];
  if (cleanup) { try { cleanup(); } catch (e) { console.error(e); } cleanup = null; }
  const app = document.getElementById('app');
  app.innerHTML = '';
  cleanup = screens[top.screen](app, top.args || {}, nav) || null;
}

export const nav = {
  go(screen, args) { stack.push({ screen, args }); render(); },
  back() {
    if (stack.length > 1) { stack.pop(); render(); return true; }
    return false;
  },
  replace(screen, args) { stack[stack.length - 1] = { screen, args }; render(); },
};

if (isNative) {
  App.addListener('backButton', () => {
    if (closeTopModal()) return;
    if (!nav.back()) App.exitApp();
  });
}

nav.go('home');
autoConnect();
