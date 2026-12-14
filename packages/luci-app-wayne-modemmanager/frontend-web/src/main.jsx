// #### Explanation: mounts the app in a Shadow DOM so LuCI CSS cannot clash.
import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import { setRpc } from './api/ubus';
import cssText from './index.css?inline';

// Global function called by the LuCI view (dashboard.js)
window.mountWayneDashboard = function (hostElement, rpc) {
  setRpc(rpc);
  // Tailwind v4 @property rules are ignored inside Shadow DOM, so register them on the page.
  const props = document.createElement('style');
  props.textContent = (cssText.match(/@property[^{]+\{[^}]*\}/g) || []).join('');
  document.head.appendChild(props);
  const shadow = hostElement.shadowRoot || hostElement.attachShadow({ mode: 'open' });

  // Inject Tailwind CSS into the Shadow DOM so it is isolated from the LuCI theme
  const styleEl = document.createElement('style');
  styleEl.textContent = cssText;
  shadow.appendChild(styleEl);

  const appContainer = document.createElement('div');
  shadow.appendChild(appContainer);

  const root = createRoot(appContainer);
  root.render(<App />);
};

// Auto-mount when running in standalone dev mode
const devRoot = document.getElementById('root');
if (devRoot) {
  window.mountWayneDashboard(devRoot);
}
