// #### Explanation: mounts the app in a Shadow DOM so LuCI CSS cannot clash.
import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import { setRpc } from './api/ubus';
import cssText from './index.css?inline';

// Global function called by the LuCI view (dashboard.js)
window.mountWayneDashboard = function (hostElement, rpc) {
  // Only a real session replaces the current client; in dev the fixture stays.
  if (rpc) setRpc(rpc);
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

// #### Explanation: standalone dev only. `import.meta.env.DEV` is replaced by
// `false` in the production build, so the fixture import below is dropped from
// the shipped app.js and only real ubus replies can reach the render path.
const devRoot = document.getElementById('root');
if (devRoot) {
  if (import.meta.env.DEV) {
    import('./api/dev-fixtures.js').then(({ demoRpc }) => {
      setRpc(demoRpc, true);
      window.mountWayneDashboard(devRoot);
    });
  } else {
    window.mountWayneDashboard(devRoot);
  }
}
