/*
 * Wayne Modem — consolidated LuCI page, now shipped inside the merged
 * luci-app-wayne-modemmanager package as the "Modem & bearer" tab.
 *
 * Moved here from packages/luci-app-wayne-modem/.../view/wayne-modem/modem.js
 * with only three path changes (stylesheet, illustration, radio tab links);
 * behaviour is unchanged. Parity is recorded in
 * docs/evidence/t_c18e9585-modem-radio-merge.md.
 *
 * ONE page replaces the previously split views:
 *   overview   — former wayne-modem/status.js  (dashboard, charts, quick actions)
 *   connection — former wayne-modem/connection.js (ModemManager bearer detail)
 *   cellrf     — the read-only half of wayne-modem/radio.js (serving/neighbour cells)
 *   services   — former wayne-modem/adguardhome.js (optional AdGuard launcher)
 *
 * Behaviour contracts kept from the original files:
 *  - telemetry poll every 10s; charts live only while the page is open, with the
 *    same sample window / series handling; motion respects prefers-reduced-motion
 *    and can be paused without stopping polling.
 *  - quick actions, charge-limit policy and APN save require the same explicit
 *    confirmations as before; nothing auto-applies.
 *  - a missing modem must degrade to a readable "modem not available" state, not
 *    a JS error. Every backend payload is reached through safe() so a single
 *    failing source can never blank the page.
 *  - this page never touches RF policy: band/mode/SIM writes stay in Wayne Radio.
 */
'use strict';
'require dom';
'require fs';
'require ui';
'require uci';
'require poll';
'require view';
'require rpc';

var getStatus = rpc.declare({ object: 'wayne.dashboard', method: 'status', expect: {} });
var getMetrics = rpc.declare({ object: 'wayne.dashboard', method: 'metrics', expect: {} });
var getCharge = rpc.declare({ object: 'wayne.charge', method: 'status', expect: {} });
var control = rpc.declare({ object: 'wayne.dashboard', method: 'control', params: ['action', 'enabled', 'confirmation'], expect: {} });
var setCharge = rpc.declare({ object: 'wayne.charge', method: 'control', params: ['enabled', 'limit', 'hysteresis', 'confirmation'], expect: {} });
var canWrite = rpc.declare({ object: 'session', method: 'access', params: ['scope', 'object', 'function'], expect: { access: false } });
var callServiceList = rpc.declare({ object: 'service', method: 'list', params: ['name'], expect: {} });
var STATUS = '/usr/lib/wayne/wayne-modem-status.sh', RADIO = '/usr/lib/wayne/wayne-radio-status';
var AGHOME = '/usr/lib/wayne/wayne-adguardhome';
var SECTIONS = ['overview', 'connection', 'cellrf', 'services'];
var POLL_SECONDS = 10;

function number(v) { return v != null && v !== '' && v !== '--' && isFinite(Number(v)) ? Number(v) : null; }
function shown(v, unit) { return v == null || v === '' || v === '--' ? _('Unavailable') : String(v) + (unit || ''); }
function bytes(v) {
	var n = number(v), labels = ['B', 'KiB', 'MiB', 'GiB', 'TiB'], i = 0;

	if (n == null) return _('Unavailable');
	while (n >= 1024 && i < labels.length - 1) { n /= 1024; i++; }
	return n.toFixed(i ? 1 : 0) + ' ' + labels[i];
}
function duration(v) { var s = number(v); return s == null ? _('Unavailable') : Math.floor(s / 86400) + 'd ' + Math.floor(s % 86400 / 3600) + 'h ' + Math.floor(s % 3600 / 60) + 'm'; }
function percent(used, total) { return number(used) == null || !number(total) ? null : Math.max(0, Math.min(100, 100 * used / total)); }
function rate(now, before, dt) { return number(now) == null || number(before) == null || now < before || dt <= 0 || dt > 30 ? null : (now - before) * 8 / dt / 1000000; }
function readFile(bin) { return fs.exec(bin, []).then(function(r) { if (r.code !== 0) throw new Error(r.stderr || _('Status helper failed')); return JSON.parse(r.stdout); }); }
function safe(p) { return p.catch(function(e) { return { ok: false, detail: String(e) }; }); }
function card(title, children) { return E('section', { 'class': 'ns-card', 'aria-label': title }, [E('h3', {}, title)].concat(children)); }
function svgNode(tag, attrs) {
	var n = document.createElementNS('http://www.w3.org/2000/svg', tag);

	Object.keys(attrs || {}).forEach(function(k) { n.setAttribute(k, attrs[k]); });
	return n;
}
function motionAllowed() { return !window.matchMedia || !window.matchMedia('(prefers-reduced-motion: reduce)').matches; }
function chart(label) {
	var svg = svgNode('svg', { viewBox: '0 0 300 100', preserveAspectRatio: 'none', role: 'img', 'aria-label': label });

	[20, 50, 80].forEach(function(y) { svg.appendChild(svgNode('line', { x1: 0, x2: 300, y1: y, y2: y, 'class': 'ns-gridline' })); });

	var lines = [0, 1].map(function(i) { var n = svgNode('path', { 'class': 'ns-line ns-series-' + i }); svg.appendChild(n); return n; });

	var empty = E('span', { 'class': 'ns-chart-empty' }, _('Collecting samples while this page is open…'));

	var tooltip = E('span', { 'class': 'ns-chart-tooltip', hidden: true });

	var c = { lines: lines, empty: empty, tooltip: tooltip, samples: [], selected: null };

	function inspect(index) {
		if (!c.samples.length) return;
		c.selected = Math.max(0, Math.min(c.samples.length - 1, index));
		var sample = c.samples[c.selected];

		tooltip.textContent = Math.round(c.samples[c.samples.length - 1].t - sample.t) + _('s ago · ') + sample.v.map(function(v) { return v == null ? _('Unavailable') : v.toFixed(2); }).join(' / ') + ' · ' + label;
		tooltip.hidden = false;
	}
	c.node = E('figure', { 'class': 'ns-chart', tabindex: 0, 'aria-label': label + _('; use left and right arrows to inspect samples'),
		pointermove: function(event) {
			var bounds = svg.getBoundingClientRect(), x = 300 * (event.clientX - bounds.left) / (bounds.width || 300);
			var target = (c.time || 0) - 300 + x, closest = 0;

			c.samples.forEach(function(s, i) { if (Math.abs(s.t - target) < Math.abs(c.samples[closest].t - target)) closest = i; });
			inspect(closest);
		}, pointerleave: function() { tooltip.hidden = true; }, blur: function() { tooltip.hidden = true; },
		keydown: function(event) {
			if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
			event.preventDefault();
			inspect((c.selected == null ? c.samples.length - 1 : c.selected) + (event.key === 'ArrowLeft' ? -1 : 1));
		}
	}, [E('div', { 'class': 'ns-plot' }, [svg, empty, tooltip]), E('figcaption', {}, label)]);
	return c;
}
function plot(c, time, values, fixed, animate) {
	var delta = c.time == null ? 0 : time - c.time;

	c.time = time; c.tooltip.hidden = true; c.selected = null;
	c.samples.push({ t: time, v: values }); c.samples = c.samples.filter(function(s) { return s.t >= time - 300; }).slice(-60);
	var valid = [];

	c.samples.forEach(function(s) { s.v.forEach(function(v) { if (v != null) valid.push(v); }); });
	var low = fixed ? fixed[0] : 0, high = fixed ? fixed[1] : Math.max(0.1, Math.max.apply(null, valid) * 1.1);

	c.lines.forEach(function(line, i) {
		var path = '', open = false, previous = null;

		c.samples.forEach(function(s) {
			var v = s.v[i];

			if (v == null || (previous != null && s.t - previous > 30)) open = false;
			previous = s.t;
			if (v == null) return;
			path += (open ? ' L' : ' M') + (300 - (time - s.t)).toFixed(1) + ',' + (96 - 92 * Math.max(0, Math.min(1, (v - low) / (high - low)))).toFixed(1);
			open = true;
		});
		line.setAttribute('d', path);
		if (line.motion) line.motion.cancel();
		// Move the real sample history into place, not a simulated/random series.
		if (animate && motionAllowed() && line.animate && delta > 0 && delta <= 30 && path) {
			line.motion = line.animate([{ transform: 'translateX(' + delta + 'px)', opacity: 0.65 }, { transform: 'translateX(0)', opacity: 1 }], { duration: 700, easing: 'ease-out' });
		}
	});
	c.empty.hidden = c.samples.filter(function(s) { return s.v.some(function(v) { return v != null; }); }).length >= 2;
}
/* Connection / RF tables: the same label/value table shape the old pages used. */
function row(label, value) { return E('tr', {}, [E('th', {}, label), E('td', {}, shown(value))]); }
function table(rows) { return E('table', { 'class': 'table' }, rows); }
function freshEnough(cache, limit) { return cache != null && cache.cache_stale !== true && number(cache.age_seconds) != null && cache.age_seconds >= 0 && cache.age_seconds < limit; }

return view.extend({
	load: function() {
		var self = this;

		return Promise.all([uci.load('wayne-modem'), safe(uci.load('adguardhome')), safe(canWrite('ubus', 'wayne.dashboard', 'control')), safe(canWrite('ubus', 'wayne.charge', 'control'))]).then(function(r) {
			self.allowed = r[2] === true;
			self.chargeAllowed = r[3] === true;
		});
	},
	fetchStatus: function() {
		return Promise.all([safe(getStatus()), safe(getMetrics()), safe(getCharge()), safe(readFile(STATUS)), safe(readFile(RADIO)), safe(callServiceList('adguardhome'))]).then(function(r) {
			return { status: r[0], metrics: r[1], charge: r[2], modem: r[3], radio: r[4], services: r[5] };
		});
	},
	field: function(name, label, large) {
		var v = E('strong', { 'class': large ? 'ns-value' : 'ns-reading' }, _('Reading…'));

		this.fields[name] = v;
		return E('div', { 'class': 'ns-field' }, [E('span', { 'class': 'ns-label' }, label), v]);
	},
	set: function(name, value) { this.fields[name].textContent = value; },
	toggleMotion: function() {
		this.motionPaused = !this.motionPaused;
		this.root.setAttribute('data-motion', this.motionPaused ? 'paused' : 'running');
		this.motionButton.setAttribute('aria-pressed', String(this.motionPaused));
		this.motionButton.textContent = this.motionPaused ? _('Resume motion') : _('Pause motion');
		[this.trafficChart, this.signalChart].forEach(function(c) { c.lines.forEach(function(line) { if (line.motion) line.motion.cancel(); }); });
	},
	showSection: function(name) {
		if (SECTIONS.indexOf(name) < 0) name = 'overview';
		this.section = name;
		this.root.setAttribute('data-section', name);
		SECTIONS.forEach(function(s) {
			var tab = this.sectionTabs[s], body = this.sectionBodies[s];

			if (tab) {
				tab.setAttribute('aria-selected', String(s === name));
				tab.classList[s === name ? 'add' : 'remove']('ns-selected');
			}
			if (body) {
				body.hidden = s !== name;
				body.setAttribute('aria-hidden', String(s !== name));
			}
		}, this);
		/* Keep the in-page URL honest so the landing page and reloads agree. */
		if (window.history && window.history.replaceState) {
			try { window.history.replaceState(null, '', '#' + name); } catch (e) { /* non-http document */ }
		}
	},
	button: function(action, label) {
		var self = this, b = E('button', { type: 'button', 'class': 'ns-action', 'data-action': action, disabled: true, click: function() { return self.request(action); } }, [E('strong', {}, label), E('span', {}, _('Reading…'))]);

		if (['restart', 'poweroff'].indexOf(action) < 0) b.setAttribute('aria-pressed', 'false');
		this.buttons[action] = b;
		return b;
	},
	updateButtons: function() {
		var d = this.data || {}, lte = d.lte || {}, wifi = d.wifi || {}, bt = d.bluetooth || {}, air = (d.airplane || {}).enabled;
		var states = { data: lte.data, wifi: wifi.enabled, bluetooth: bt.enabled, airplane: air, flashlight: (d.flashlight || {}).enabled, flashlight_front: (d.front_flashlight || {}).enabled };
		var caps = { data: lte.present && lte.enabled !== false && !air, wifi: wifi.available && !wifi.pending && !air, bluetooth: bt.supported && !bt.blocked && !air, airplane: air || (lte.present && wifi.available), flashlight: (d.flashlight || {}).supported, flashlight_front: (d.front_flashlight || {}).supported, restart: (d.power || {}).restart, poweroff: (d.power || {}).poweroff };
		var self = this, fresh = this.lastStatus && Date.now() - this.lastStatus < 30000;

		Object.keys(this.buttons).forEach(function(k) {
			var b = self.buttons[k];

			b.disabled = !!(!d.ok || !fresh || !self.allowed || !L.hasViewPermission() || self.busy || self.powerPending || !caps[k]);
			b.querySelector('span').textContent = !self.allowed ? _('Read-only') : !caps[k] ? _('Unavailable') : k === 'restart' ? _('Reboot device') : k === 'poweroff' ? _('Physical button to turn on') : states[k] ? _('On') : _('Off');
			if (b.hasAttribute('aria-pressed')) b.setAttribute('aria-pressed', states[k] === true ? 'true' : 'false');
		});
		var c = this.chargeData || {}, cf = this.lastCharge && Date.now() - this.lastCharge < 30000;

		this.chargeButton.disabled = this.chargeEnabled.disabled = this.chargeLimit.disabled = !!(this.chargeBusy || !this.chargeAllowed || !L.hasViewPermission() || !c.ok || !c.supported || !cf);
		this.apnButton.disabled = this.apnInput.disabled = !!(!this.allowed || !L.hasViewPermission() || this.apnBusy);
		this.agButton.disabled = !!(this.agBusy || !L.hasViewPermission());
	},
	request: function(action) {
		this.updateButtons();

		if (!this.buttons[action] || this.buttons[action].disabled) return Promise.resolve();
		var d = this.data, states = { data: d.lte.data, wifi: d.wifi.enabled, airplane: d.airplane.enabled, bluetooth: (d.bluetooth || {}).enabled, flashlight: (d.flashlight || {}).enabled, flashlight_front: (d.front_flashlight || {}).enabled };
		var prompts = {
			data: _('Change mobile data? Disconnecting removes internet access for tethered clients.'),
			wifi: _('Change Wi-Fi power? Turning it off disconnects wireless clients. Use USB management to restore it.'),
			airplane: _('Change airplane mode? Cellular, Wi-Fi and Bluetooth will change state; USB management stays available.'),
			bluetooth: _('Change Bluetooth radio power? This does not configure pairing.'),
			flashlight: _('Change the rear flashlight? Leaving it on drains the battery.'),
			flashlight_front: _('Change the front flashlight? Leaving it on drains the battery.'),
			restart: _('Restart the device? All connections will drop until it boots again.'),
			poweroff: _('Power off the device? All connections will drop. Its physical power button is required to turn it on.')
		};

		if (!window.confirm(prompts[action])) return Promise.resolve();
		var self = this;

		this.busy = true; this.updateButtons(); this.notice.textContent = _('Sending request…');
		return control(action, !states[action], 'confirm-dashboard-action').then(function(r) {
			if (!r.ok) throw new Error(r.detail || _('Action failed'));
			self.notice.textContent = r.detail || _('Request accepted; checking live state.');
			if (action === 'restart' || action === 'poweroff') { self.powerPending = true; if (action === 'restart') ui.awaitReconnect(); }
			return self.refresh();
		}).catch(function(e) { self.notice.textContent = String(e) + ' ' + _('State may have changed. Read the live tiles before retrying.'); }).then(function() { self.busy = false; self.updateButtons(); });
	},
	applyCharge: function() {
		this.updateButtons();

		if (this.chargeButton.disabled) return Promise.resolve();
		var limit = Number(this.chargeLimit.value), self = this;

		if (!Number.isInteger(limit) || limit < 50 || limit > 100) { this.chargeNotice.textContent = _('Enter a whole-number limit from 50 to 100%.'); return Promise.resolve(); }
		if (!window.confirm(_('Apply charge-current inhibition? This is not battery bypass. Charging resumes five percentage points below the limit.'))) return Promise.resolve();
		this.chargeBusy = true; this.updateButtons();
		return setCharge(this.chargeEnabled.checked, limit, 5, 'confirm-charge-limit').then(function(r) {
			if (!r.ok) throw new Error(r.detail || _('Charge policy failed'));
			self.chargeDirty = false; self.chargeNotice.textContent = _('Policy saved; reading controller state.');
			return self.refresh();
		}).catch(function(e) { self.chargeNotice.textContent = String(e) + ' ' + _('Read controller state before retrying.'); }).then(function() { self.chargeBusy = false; self.updateButtons(); });
	},
	saveApn: function() {
		this.updateButtons();

		if (this.apnButton.disabled) return Promise.resolve();
		var value = this.apnInput.value.trim(), self = this;

		if (!value || value.length > 100 || !/^[A-Za-z0-9._-]+$/.test(value)) { this.apnNotice.textContent = _('Use 1–100 APN letters, digits, dots, hyphens or underscores.'); return Promise.resolve(); }
		if (!window.confirm(_('Save this APN for the next mobile data connection?'))) return Promise.resolve();
		this.apnBusy = true; this.updateButtons();
		uci.set('wayne-modem', 'main', 'apn', value);
		return uci.save().then(function() { return uci.apply(); }).then(function() { self.apnNotice.textContent = _('APN saved. Reconnect mobile data to use it.'); }).catch(function(e) { self.apnNotice.textContent = _('APN save failed: ') + String(e); }).then(function() { self.apnBusy = false; self.updateButtons(); });
	},
	startAdGuard: function() {
		this.updateButtons();

		if (this.agButton.disabled) return Promise.resolve();
		var self = this;

		if (!window.confirm(_('Enable and start AdGuard Home? It listens on port 3000 and does not change DNS by itself.'))) return Promise.resolve();
		this.agBusy = true; this.updateButtons();
		return fs.exec(AGHOME, ['start']).then(function(result) {
			if (result.code !== 0) throw new Error(result.stderr || _('Start failed'));
			window.location.reload();
		}).catch(function(error) { self.agNotice.textContent = _('AdGuard Home start failed: ') + error.message; }).then(function() { self.agBusy = false; self.updateButtons(); });
	},
	updateMetrics: function(m, d) {
		if (!m.ok) { this.root.setAttribute('data-flow', 'false'); this.metricNotice.textContent = _('Resource telemetry failed; readings below are stale. ') + (m.detail || ''); return; }
		this.metricNotice.textContent = '';
		var previous = this.previousMetrics;

		if (!previous || previous.boot_id !== m.boot_id || m.uptime < previous.uptime) { previous = null; this.trafficChart.samples = []; this.signalChart.samples = []; }
		if (previous && m.uptime <= previous.uptime) return;
		var cpu = m.cpu || {}, old = previous && previous.cpu, used = null;

		if (cpu.ticks && old && old.ticks && cpu.ticks.total > old.ticks.total && cpu.ticks.idle >= old.ticks.idle) used = Math.max(0, Math.min(100, 100 * (1 - (cpu.ticks.idle - old.ticks.idle) / (cpu.ticks.total - old.ticks.total))));
		this.identity.textContent = shown((m.identity || {}).model) + ' · ' + shown((m.identity || {}).soc);
		this.set('uptime', duration(m.uptime)); this.set('cpu', used == null ? _('Measuring…') : used.toFixed(1) + '%'); this.set('temperature', shown(number(cpu.temperature_c), ' °C')); this.set('cores', shown(cpu.online) + ' / ' + shown(cpu.count));
		var mem = m.memory || {}, disk = m.storage || {}, ram = percent(mem.used_bytes, mem.total_bytes), storage = percent(disk.used_bytes, disk.total_bytes);

		this.set('memory', bytes(mem.used_bytes) + ' / ' + bytes(mem.total_bytes)); this.set('storage', bytes(disk.used_bytes) + ' / ' + bytes(disk.total_bytes));
		this.memoryMeter.hidden = ram == null; this.memoryMeter.value = ram || 0; this.storageMeter.hidden = storage == null; this.storageMeter.value = storage || 0;
		var interfaces = (m.interfaces || []).filter(function(i) { return i.kind === 'network'; }), rx = 0, tx = 0, complete = !!(previous && interfaces.length), dt = previous ? m.uptime - previous.uptime : 0;

		interfaces.forEach(function(i) {
			var oldInterface = previous && (previous.interfaces || []).filter(function(x) { return x.name === i.name; })[0];
			var r = oldInterface ? rate(i.rx_bytes, oldInterface.rx_bytes, dt) : null, t = oldInterface ? rate(i.tx_bytes, oldInterface.tx_bytes, dt) : null;

			if (r == null || t == null) complete = false; else { rx += r; tx += t; }
		});
		this.set('rx', complete ? rx.toFixed(2) + ' Mbps' : _('Collecting…')); this.set('tx', complete ? tx.toFixed(2) + ' Mbps' : _('Collecting…'));
		this.root.setAttribute('data-flow', String(!!(complete && d.ok && (d.lte || {}).data && rx + tx > 0)));
		plot(this.trafficChart, m.uptime, [complete ? rx : null, complete ? tx : null], null, !this.motionPaused);
		plot(this.signalChart, m.uptime, [d.ok ? number((d.lte || {}).signal && d.lte.signal.rsrp) : null], [-140, -40], !this.motionPaused);
		this.previousMetrics = m;
	},
	update: function(s) {
		var d = s.status || {}, c = s.charge || {}, r = s.radio || {}, modem = s.modem || {};

		this.data = d; this.chargeData = c;
		if (d.ok) this.lastStatus = Date.now();
		if (c.ok) this.lastCharge = Date.now();
		this.root.toggleAttribute('data-stale', !d.ok);
		this.freshness.textContent = d.ok ? _('Updated ') + new Date().toLocaleTimeString() + ' · ' + _(POLL_SECONDS + '-second refresh') : _('Live telemetry failed; displayed values may be stale. ') + (d.detail || '');
		this.updateMetrics(s.metrics || {}, d);

		/* ---- absent-modem banner: one readable state, never a blank page ---- */
		var absent = !modem.present || !((d.lte || {}).present);

		this.root.setAttribute('data-modem', absent ? 'absent' : 'present');
		this.absentNotice.hidden = !absent;
		if (absent) {
			this.absentNotice.textContent = _('Modem not available') + ': ' + (modem.error || modem.detail || (d.lte || {}).error || _('ModemManager does not expose this modem. Check ModemManager and the modem boot log; readings below stay available.'));
		}

		if (d.ok) {
			var b = d.battery || {}, l = d.lte || {}, signal = l.signal || {}, wifi = d.wifi || {};

			this.connection.textContent = shown(l.state); this.connection.setAttribute('data-connected', l.data === true ? 'true' : 'false');
			this.set('operator', shown(l.operator)); this.set('battery', shown(number(b.percent), '%')); this.set('batteryTemp', shown(number(b.temperature_c), ' °C'));
			this.batteryState.textContent = b.present ? shown(b.status) + (b.plugged ? ' · USB' : '') : _('Battery sysfs unavailable'); this.batteryMeter.hidden = number(b.percent) == null; this.batteryMeter.value = number(b.percent) || 0;
			['rsrp', 'rsrq', 'rssi', 'snr'].forEach(L.bind(function(k) { this.set(k, shown(number(signal[k]), k === 'rsrp' || k === 'rssi' ? ' dBm' : ' dB')); }, this));
			this.set('band', shown(l.band ? l.band.replace('eutran-', 'B') : null)); this.set('sim', shown(l.sim_slot));
			this.source.textContent = shown(l.source) + ' · ' + (l.cache_stale ? _('Serving-cell cache stale') : _('Cell-cache age: ') + shown(l.cache_age_seconds, 's'));
			var aps = (wifi.aps || []).map(function(ap) { return E('div', { 'class': 'ns-ap' }, [E('strong', {}, shown(ap.ssid)), E('p', {}, (ap.up ? _('On') : _('Off')) + ' · ' + _('Channel ') + shown(ap.channel) + ' · ' + _('Clients ') + shown(ap.clients))]); });

			dom.content(this.wifiBody, E('div', {}, aps.length ? aps : [_('No access point configured. Use Network → Wireless.')]));
			this.linkState.textContent = l.present ? (l.data ? _('Mobile data connected') : _('Mobile data disconnected')) : _('Modem not detected. Check ModemManager and modem boot logs.');
		}

		/* ---- radio read-out (read-only half of the old Wayne Radio page) ---- */
		var fresh = freshEnough(r, 180), cell = fresh ? r.serving || {} : {}, generic = modem.modem ? (modem.modem.generic || {}) : {}, reg = modem.modem ? (modem.modem['3gpp'] || {}) : {};
		// The overview's LTE radio-conditions card keeps showing these three; they
		// come from the same cached serving cell the Cell & RF table renders.
		this.set('pci', shown(cell.pci)); this.set('earfcn', shown(cell.earfcn)); this.set('cell', shown(cell.cell_id));
		var lte = (r.signal || {}).lte || {}, sq = r.signal_quality || {}, sim = r.sim || {}, slots = sim.slots || [];
		var rows = [
			row(_('State / operator'), shown(r.state || generic.state) + ' / ' + shown(r.operator || reg['operator-name']) + ' (' + shown(r.operator_code || reg['operator-code']) + ')'),
			row(_('Current access technology'), (r.access || []).join(', ') || shown(reg['access-tech'] && reg['access-tech'].length ? reg['access-tech'].join(', ') : null)),
			row(_('Network-mode policy (read-only)'), shown(r.current_modes)),
			row(_('Measured active RF band / channel'), shown((r.rf || {}).band) + ' / ' + shown((r.rf || {}).channel)),
			row(_('Serving Global Cell ID (decimal / hex)'), shown(cell.cell_id) + ' / ' + (cell.cell_id_hex ? '0x' + cell.cell_id_hex : '--')),
			row(_('Physical Cell ID / TAC / EARFCN'), shown(cell.pci) + ' / ' + shown(cell.tac) + ' / ' + shown(cell.earfcn)),
			row(_('Signal quality (MM cached)'), (number(sq.value) == null ? '--' : sq.value + '%') + (sq.recent === 'yes' ? ' (recent)' : ' (stale)')),
			row(_('LTE RSRP / RSRQ'), (number(lte.rsrp) == null ? '--' : lte.rsrp + ' dBm') + ' / ' + (number(lte.rsrq) == null ? '--' : lte.rsrq + ' dB')),
			row(_('Data SIM provisioning slot'), shown(sim.primary_gw_slot)),
			row(_('Carrier aggregation (read-only)'), E('pre', { style: 'white-space:pre-wrap;overflow-wrap:anywhere' }, (r.ca || {}).detail || _('CA status unavailable')))
		];

		for (var i = 0; i < slots.length; i++) {
			var sl = slots[i];

			rows.push(row(_('SIM slot') + ' ' + sl.slot, shown(sl.card_state) + ': ' + (sl.applications || []).map(function(app) {
				return shown(app.type) + ' ' + shown(app.state);
			}).join(', ')));
		}
		this.ca.textContent = fresh ? shown((r.ca || {}).detail) : _('Radio cache unavailable or stale; refresh is read-only. Band, mode and SIM writes stay in Wayne Radio.');
		dom.content(this.cellBody, table(rows));
		this.cellNotice.textContent = fresh ? _('Cell queries are passive and cached by ModemManager; neighbour PCI is not a global Cell ID.') : _('Cached data is stale or the radio service is not running.');

		/* ---- bearer / session detail (former connection.js) ---- */
		var bearer = modem.present ? modem.bearer || {} : {}, stats = bearer.stats || {}, ip = bearer['ipv4-config'] || {}, ip6 = bearer['ipv6-config'] || {};
		var generic2 = modem.modem ? modem.modem.generic || {} : {}, reg2 = modem.modem ? modem.modem['3gpp'] || {} : {};

		this.set('interface', shown((bearer.status || {}).interface)); this.set('apn', shown((bearer.properties || {}).apn)); this.set('ipv4', shown(ip.address)); this.set('ipv6', shown(ip6.address)); this.set('dns', (ip.dns || []).join(', ') || _('Unavailable'));
		this.set('received', bytes(stats['bytes-rx'])); this.set('sent', bytes(stats['bytes-tx'])); this.set('session', duration(stats.duration)); this.set('iptype', shown(modem.iptype));
		this.bearerNotice.textContent = modem.present ? _('Data bearer counters, not a monthly quota.') : _('ModemManager bearer unavailable. ') + (modem.detail || modem.error || '');
		dom.content(this.identityBody, table([
			row(_('ModemManager state'), shown(generic2.state)),
			row(_('Registration'), shown(reg2['registration-state'])),
			row(_('Operator'), shown(reg2['operator-name'])),
			row(_('Firmware'), shown(generic2.revision)),
			row(_('IMEI'), shown(reg2.imei || generic2['equipment-identifier'])),
			row(_('Data interface'), shown((bearer.status || {}).interface)),
			row(_('Active APN'), shown((bearer.properties || {}).apn)),
			row(_('IPv4 address'), shown(ip.address)),
			row(_('IPv4 gateway'), shown(ip.gateway)),
			row(_('IPv6 address'), shown(ip6.address)),
			row(_('DNS'), (ip.dns || []).join(', ') || shown(null)),
			row(_('Mobile IP type'), shown(modem.iptype))
		]));

		/* ---- charge policy ---- */
		this.chargeState.textContent = !c.ok ? _('Charge controller unavailable: ') + (c.detail || '') : !c.supported ? _('Audited charge-control nodes unavailable; writes disabled.') : (c.enabled ? _('Limit ') + c.limit + '% · ' + _('resume at ') + (c.limit - c.hysteresis) + '%' : _('Charge limit disabled')) + ' · ' + (c.inhibited ? _('Charge current inhibited') : _('No owned inhibition active'));
		if (!this.chargeDirty && c.ok) { this.chargeEnabled.checked = c.enabled === true; this.chargeLimit.value = c.limit == null ? '' : c.limit; }

		/* ---- services ---- */
		var svc = s.services || {}, ag = (svc.adguardhome || {}).instances || {}, agRunning = Object.keys(ag).some(function(k) { return ag[k].running; });

		this.agNotice.textContent = svc.ok === false ? _('Service manager unavailable; AdGuard Home cannot be started from here.') : agRunning ? _('Service running.') : uci.get('adguardhome', 'config', 'enabled') === '1' ? _('Service enabled but not running. Check System Log for startup errors.') : _('Service disabled. Start it below to open the setup wizard.');
		this.agButton.disabled = !!(this.agBusy || agRunning || !L.hasViewPermission());
		this.agBody.hidden = svc.ok === false;
		this.updateButtons();
	},
	refresh: function() {
		if (this.reading) return this.reading;
		var self = this;

		this.reading = this.fetchStatus().then(function(s) { self.update(s); return s; }).catch(function(e) {
			self.root.setAttribute('data-modem', 'absent');
			self.root.setAttribute('data-stale', ''); self.root.setAttribute('data-flow', 'false');
			self.data = { ok: false }; self.chargeData = { ok: false };
			self.freshness.textContent = _('Live telemetry failed: ') + String(e);
			self.absentNotice.hidden = false; self.absentNotice.textContent = _('Live telemetry failed; the page stays usable and retries every ') + POLL_SECONDS + _(' seconds.');
			self.updateButtons();
		}).then(function(r) { self.reading = null; return r; });
		return this.reading;
	},
	render: function() {
		var self = this;

		this.fields = {}; this.buttons = {};
		this.identity = E('p', { 'class': 'ns-subtitle' }, _('Reading hardware identity…')); this.connection = E('span', { 'class': 'ns-status' }, _('Reading…'));
		this.motionButton = E('button', { type: 'button', 'class': 'ns-button', 'aria-pressed': 'false', click: function() { self.toggleMotion(); } }, _('Pause motion'));
		this.freshness = E('p', { 'class': 'ns-freshness', role: 'status' }, _('Loading phone telemetry…')); this.notice = E('p', { 'class': 'ns-notice', role: 'status', 'aria-live': 'polite' }); this.metricNotice = E('p', { 'class': 'ns-notice', role: 'status' });
		this.batteryState = E('p', { 'class': 'ns-muted' }); this.batteryMeter = E('progress', { max: 100, hidden: true, 'aria-label': _('Battery charge') }); this.memoryMeter = E('progress', { max: 100, hidden: true, 'aria-label': _('Memory used') }); this.storageMeter = E('progress', { max: 100, hidden: true, 'aria-label': _('Storage used') });
		this.wifiBody = E('div', {}, _('Reading access points…')); this.source = E('p', { 'class': 'ns-muted' }); this.ca = E('p', { 'class': 'ns-ca' }); this.linkState = E('p', { 'class': 'ns-link-state' }, _('Reading mobile connection…')); this.bearerNotice = E('p', { 'class': 'ns-muted', role: 'status' });
		this.absentNotice = E('p', { 'class': 'ns-absent', role: 'status', 'aria-live': 'polite', hidden: true });
		this.trafficChart = chart(_('Last 5 min · RX coral solid / TX mint dashed · Mbps')); this.signalChart = chart(_('Last 5 min · RSRP · −140 to −40 dBm'));
		this.chargeEnabled = E('input', { type: 'checkbox', id: 'ns-charge-enabled', change: function() { self.chargeDirty = true; } }); this.chargeLimit = E('input', { type: 'number', id: 'ns-charge-limit', min: 50, max: 100, step: 1, input: function() { self.chargeDirty = true; } });
		this.chargeButton = E('button', { type: 'button', 'class': 'ns-button ns-primary', disabled: true, click: function() { return self.applyCharge(); } }, _('Apply charge limit')); this.chargeState = E('p', { 'class': 'ns-muted', role: 'status' }, _('Reading charge controller…')); this.chargeNotice = E('p', { 'class': 'ns-notice', role: 'status', 'aria-live': 'polite' });
		this.apnInput = E('input', { type: 'text', id: 'ns-apn', maxlength: 100, value: uci.get('wayne-modem', 'main', 'apn') || '' }); this.apnButton = E('button', { type: 'button', 'class': 'ns-button', click: function() { return self.saveApn(); } }, _('Save APN')); this.apnNotice = E('p', { 'class': 'ns-notice', role: 'status', 'aria-live': 'polite' });
		this.cellBody = E('div', {}, _('Reading radio cache…')); this.cellNotice = E('p', { 'class': 'ns-muted' });
		this.identityBody = E('div', {}, _('Reading modem identity…'));
		this.agNotice = E('p', { 'class': 'ns-muted', role: 'status' }, _('Reading services…')); this.agButton = E('button', { type: 'button', 'class': 'ns-button', disabled: true, click: function() { return self.startAdGuard(); } }, _('Enable and start setup')); this.agBody = E('div', {});
		var agSetup = new URL(window.location.href);

		agSetup.port = '3000'; agSetup.protocol = 'http:'; agSetup.pathname = '/'; agSetup.search = ''; agSetup.hash = '';

		/* Tab strip: the four former pages are now one app. */
		this.sectionTabs = {}; this.sectionBodies = {};
		var nav = E('nav', { 'class': 'ns-section-nav', 'aria-label': _('Modem sections') }, SECTIONS.map(function(name) {
			var tab = E('button', { type: 'button', 'class': 'ns-section-tab', 'data-section': name, 'aria-selected': 'false', click: function() { self.showSection(name); } }, {
				overview: _('Overview'), connection: _('Modem & bearer'), cellrf: _('Cell & RF'), services: _('Services')
			}[name]);

			self.sectionTabs[name] = tab;
			return tab;
		}, this));
		var outerNav = E('nav', { 'class': 'ns-nav', 'aria-label': _('Modem navigation') }, [
			E('a', { href: L.url('admin', 'modem', 'wayne', 'radio') }, _('Wayne Radio')),
			E('a', { href: L.url('admin', 'modem', 'luci-app-sms-manager') }, _('SMS Manager')),
			E('a', { href: L.url('admin', 'network', 'wireless') }, _('Wi-Fi'))
		]);

		/* sectionBodies is rebuilt here; sectionTabs was filled while nav was created. */
		this.sectionBodies.overview = E('div', { 'class': 'ns-section', 'data-section': 'overview' }, [
			E('div', { 'class': 'ns-stage' }, [
				E('div', { 'class': 'ns-left' }, [
					E('div', { 'class': 'ns-heading' }, [E('h2', {}, _('Pocket Modem & Home Gateway')), this.identity, this.connection, this.absentNotice]),
					card(_('Live telemetry'), [E('div', { 'class': 'ns-live-label' }, _('Live · 10s samples')), E('div', { 'class': 'ns-live-grid' }, [this.field('rx', _('RX down'), true), this.field('tx', _('TX up'), true)])]),
					card(_('Pocket modem'), [E('div', { 'class': 'ns-hardware' }, [this.field('battery', _('Battery charge'), true), this.field('batteryTemp', _('Battery temperature'))]), this.batteryState, this.batteryMeter, E('div', { 'class': 'ns-hardware' }, [this.field('cpu', _('CPU usage')), this.field('temperature', _('CPU temperature'))]), this.field('uptime', _('Device uptime'))]),
					card(_('Wi-Fi · ImmortalWrt'), [this.wifiBody, E('a', { 'class': 'ns-text-link', href: L.url('admin', 'network', 'wireless') }, _('Manage wireless networks'))])
				]),
				E('figure', { 'class': 'ns-diorama' }, [E('div', { 'class': 'ns-scene-label' }, _('Pocket gateway · cellular to Wi-Fi')), E('div', { 'class': 'ns-scene', pointermove: function(event) {
					if (self.motionPaused || !motionAllowed() || event.pointerType === 'touch') return;
					var bounds = this.getBoundingClientRect();

					this.style.transform = 'perspective(800px) rotateX(' + (3 - 6 * (event.clientY - bounds.top) / (bounds.height || 1)) + 'deg) rotateY(' + (6 * (event.clientX - bounds.left) / (bounds.width || 1) - 3) + 'deg)';
				}, pointerleave: function() { this.style.transform = ''; } }, [E('img', { src: L.resource('view/wayne/modem-house.svg'), width: 560, height: 500, fetchpriority: 'high', alt: _('Isometric home gateway illustration; not measured network topology') }), E('span', { 'class': 'ns-rf-flow', 'aria-hidden': 'true' }), E('span', { 'class': 'ns-rf-ripple', 'aria-hidden': 'true' })]), this.linkState, E('figcaption', {}, _('Illustrative gateway · live readings in surrounding cards'))]),
				E('div', { 'class': 'ns-right' }, [
					card(_('LTE radio conditions'), [this.field('operator', _('Network operator'), true), this.field('rsrp', _('RSRP'), true), E('div', { 'class': 'ns-radio-grid' }, [this.field('snr', _('SNR')), this.field('rsrq', _('RSRQ')), this.field('rssi', _('RSSI')), this.field('band', _('Serving band')), this.field('pci', _('PCI')), this.field('earfcn', _('EARFCN')), this.field('cell', _('Global cell ID')), this.field('sim', _('Data SIM'))]), this.source, this.ca]),
					card(_('Quick actions'), [E('div', { 'class': 'ns-actions' }, [this.button('data', _('Mobile data')), this.button('wifi', _('Wi-Fi')), this.button('airplane', _('Airplane mode')), this.button('bluetooth', _('Bluetooth')), this.button('flashlight', _('Back flashlight')), this.button('flashlight_front', _('Front flashlight'))]), this.notice])
				])
			]),
			E('div', { 'class': 'ns-bottom' }, [card(_('Mobile data throughput'), [this.trafficChart.node, E('p', { 'class': 'ns-muted' }, _('Interface-counter deltas, not a speed test. History exists only while this page is open.'))]), card(_('LTE signal history'), [this.signalChart.node, E('p', { 'class': 'ns-muted' }, _('Missing readings and sampling gaps are not interpolated.'))])]),
			E('div', { 'class': 'ns-bottom' }, [
				card(_('Battery charge policy'), [this.chargeState,
					E('div', { 'class': 'ns-form-row' }, [E('label', { 'class': 'ns-checkbox', for: 'ns-charge-enabled' }, [this.chargeEnabled, _('Enable charge limit')]), E('label', { for: 'ns-charge-limit' }, _('Stop at (%)')), this.chargeLimit, this.chargeButton]),
					E('p', { 'class': 'ns-muted' }, _('Charge-current inhibition only, not battery bypass. The battery remains connected and can supplement USB under load.')), this.chargeNotice]),
				card(_('System resources'), [this.field('cores', _('Online cores')), this.field('memory', _('Memory used')), this.memoryMeter, this.field('storage', _('Storage used')), this.storageMeter,
					E('div', { 'class': 'ns-power-actions' }, [this.button('restart', _('Restart')), this.button('poweroff', _('Power off'))])])
			])
		]);
		this.sectionBodies.connection = E('div', { 'class': 'ns-section', 'data-section': 'connection' }, [
			E('div', { 'class': 'ns-stage' }, [
				card(_('ModemManager identity'), [this.identityBody, this.ca]),
				card(_('Data connection'), [E('div', { 'class': 'ns-details' }, [this.field('apn', _('Active APN')), this.field('interface', _('Interface')), this.field('iptype', _('Mobile IP type')), this.field('ipv4', _('IPv4 address')), this.field('ipv6', _('IPv6 address')), this.field('dns', _('DNS'))]), E('div', { 'class': 'ns-form-row' }, [E('label', { for: 'ns-apn' }, _('Next connection APN')), this.apnInput, this.apnButton]), this.apnNotice]),
				card(_('Session data balance'), [E('div', { 'class': 'ns-session' }, [this.field('received', _('Received'), true), this.field('sent', _('Sent'), true)]), this.field('session', _('Session duration')), this.bearerNotice])
			])
		]);
		this.sectionBodies.cellrf = E('div', { 'class': 'ns-section', 'data-section': 'cellrf' }, [card(_('Cell and RF status'), [this.cellBody, this.cellNotice, E('p', { 'class': 'ns-rf-note' }, _('Band, mode and SIM writes belong to Wayne Radio and require its armed gate; they cannot be applied from this page.'))])]);
		this.sectionBodies.services = E('div', { 'class': 'ns-section', 'data-section': 'services' }, [
			card(_('AdGuard Home'), [this.agBody, E('p', { 'class': 'ns-muted' }, _('AdGuard Home has its own web interface. It is optional and does not replace dnsmasq automatically.')), this.agNotice, E('div', { 'class': 'ns-form-row' }, [this.agButton, E('a', { 'class': 'ns-button', href: agSetup.href, target: '_blank', rel: 'noopener noreferrer' }, _('Open AdGuard Home (port 3000)'))])])
		]);

		this.root = E('div', { 'class': 'modem-dashboard', id: 'wayne-modem-page', 'data-motion': 'running' }, [
			E('link', { rel: 'stylesheet', href: L.resource('view/wayne/modem.css') }),
			E('header', { 'class': 'ns-header' }, [E('div', { 'class': 'ns-brand' }, [E('span', { 'class': 'ns-brand-mark', 'aria-hidden': 'true' }, '∿'), E('strong', {}, 'Modem'), E('span', { 'class': 'ns-brand-tag' }, 'wayne')]), outerNav, this.motionButton, E('button', { type: 'button', 'class': 'ns-button', click: function() { return self.refresh(); } }, _('Refresh'))]),
			nav,
			this.sectionBodies.overview,
			this.sectionBodies.connection,
			this.sectionBodies.cellrf,
			this.sectionBodies.services,
			E('aside', { 'class': 'ns-rf-boundary' }, [E('strong', {}, _('RF policy is separate')), E('p', {}, _('Band, mode and SIM writes belong to Wayne Radio and require its armed gate. Refresh and mobile data actions here do not change RF policy.')), E('a', { 'class': 'ns-button', href: L.url('admin', 'modem', 'wayne', 'radio') }, _('Open Wayne Radio'))]), this.metricNotice,
			E('footer', { 'class': 'ns-footer' }, [E('span', {}, _('Modem × ImmortalWrt · Wayne Modem')), this.freshness])
		]);
		this.updateButtons();
		this.showSection((window.location.hash || '').replace('#', ''));
		this.updateButtons();
		this.refresh();
		poll.add(this.refresh.bind(this), POLL_SECONDS);
		return this.root;
	},
	handleSaveApply: null,
	handleSave: null,
	handleReset: null
});