'use strict';
'require view';
'require rpc';

var STYLE_ID = 'wayne-fullbleed-style';
var BODY_CLASS = 'wayne-fullbleed';

/* The app draws its own header, rail and status, so the theme's chrome on top of
 * it is dead weight: the view owns the whole viewport. Scoped to BODY_CLASS so
 * every other LuCI page keeps the normal header. The theme's nav toggle stays
 * clickable from our rail even while hidden — the rail calls .click() on it. */
var CSS = [
  'body.' + BODY_CLASS + ' header,body.' + BODY_CLASS + ' .card-header{display:none!important}',
  'body.' + BODY_CLASS + ' #maincontent{padding:0!important;margin:0!important;max-width:none!important;background:transparent!important}',
  'body.' + BODY_CLASS + ' #view{max-width:none!important;padding:0!important;margin:0!important}',
  // shadcn wraps #maincontent in .content-card inside #main-wrapper: drop the
  // card radius, shadow and inset padding so the app is edge to edge.
  'body.' + BODY_CLASS + ' #main-wrapper{padding:0!important}',
  'body.' + BODY_CLASS + ' .content-card{border:0!important;border-radius:0!important;box-shadow:none!important;background:transparent!important;padding:0!important;margin:0!important}'
].join('\n');

function installStyle() {
  if (document.getElementById(STYLE_ID)) return;
  var el = document.createElement('style');
  el.id = STYLE_ID;
  el.textContent = CSS;
  document.head.appendChild(el);
}

function watchUnmount(host) {
  if (typeof MutationObserver !== 'function') return;
  var obs = new MutationObserver(function () {
    if (!document.body.contains(host)) {
      document.body.classList.remove(BODY_CLASS);
      obs.disconnect();
    }
  });
  obs.observe(document.body, { childList: true, subtree: true });
}

return view.extend({
  load: function () {
    return new Promise(function (resolve, reject) {
      if (typeof window.mountWayneDashboard === 'function') return resolve();
      var s = document.createElement('script');
      s.type = 'module';
      s.src = L.resource('wayne-dash/app.js');
      s.onload = resolve;
      s.onerror = reject;
      document.head.appendChild(s);
    });
  },
  render: function () {
    installStyle();
    document.body.classList.add(BODY_CLASS);
    var host = E('div', { id: 'wayne-shadow-host', style: 'width:100%;min-height:100vh;' });
    window.mountWayneDashboard(host, rpc);
    watchUnmount(host);
    return host;
  },
  handleSaveApply: null,
  handleSave: null,
  handleReset: null
});