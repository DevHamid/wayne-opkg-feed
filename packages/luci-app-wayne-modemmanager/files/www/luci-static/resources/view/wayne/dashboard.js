'use strict';
'require view';
'require rpc';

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
    var host = E('div', { id: 'wayne-shadow-host', style: 'width:100%;min-height:85vh;' });
    window.mountWayneDashboard(host, rpc);
    return host;
  },
  handleSaveApply: null,
  handleSave: null,
  handleReset: null
});