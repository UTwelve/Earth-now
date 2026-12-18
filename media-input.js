/* Wallpaper Engine system FFT and media metadata; no browser audio capture. */
(function (root) {
  'use strict';
  if (root.EarthMedia) return;

  const CHANNEL_BINS = 64;
  const BASS_BINS = 8;
  const NOISE_FLOOR = 0.0015;
  const MIN_PEAK = 0.025;
  const PEAK_RELEASE_MS = 2500;
  const SIGNAL_HOLD_MS = 320;
  const ATTACK_MS = 45;
  const RELEASE_MS = 220;
  const audioHook = 'wallpaperRegisterAudioListener';
  const registered = new Set();
  const clock = () => root.performance.now();
  let audioSamples = 0;
  let lastFrameAt = -Infinity;
  let lastSignalAt = -Infinity;
  let peak = MIN_PEAK;
  let target = 0;
  let envelope = 0;
  let envelopeAt;
  let title = '', artist = '', album = '';
  let playing = false;
  let mediaEnabled = null;
  let visible = false;
  let shownSignal = false;
  // v0.2.1：灵敏度、频谱快照与包络历史（供「信号捕获」折线），以及封面/时间轴。
  let sensitivity = 1;
  const spectrum = new Float32Array(CHANNEL_BINS), raw = new Float32Array(CHANNEL_BINS);
  const SPECTRUM_PEAK = 1.5; let spectrumPeak = 0.05, lastTrack = '';
  const history = new Float32Array(120);
  let historyAt = 0;
  let thumbnail = '', primaryColor = '', position = 0, duration = 0, timelineAt = 0;

  const binLevel = value => Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0;
  const hasSignal = now => now - lastSignalAt < SIGNAL_HOLD_MS;

  function smooth(wanted, elapsed) {
    if (elapsed <= 0) return;
    const timeConstant = wanted > envelope ? ATTACK_MS : RELEASE_MS;
    envelope += (wanted - envelope) * -Math.expm1(-elapsed / timeConstant);
    if (wanted === 0 && envelope < 0.0005) envelope = 0;
  }

  function advance(now) {
    if (envelopeAt === undefined) envelopeAt = now;
    now = Math.max(envelopeAt, now);
    const activeUntil = Math.max(envelopeAt, Math.min(now, lastFrameAt + SIGNAL_HOLD_MS));
    // Split at the stale-frame deadline, so a slow renderer doesn't prolong old FFT input.
    smooth(target, activeUntil - envelopeAt);
    smooth(0, now - activeUntil);
    envelopeAt = now;
    return now;
  }

  function receiveSpectrum(bins) {
    if ((!Array.isArray(bins) && !ArrayBuffer.isView(bins)) || bins.length !== CHANNEL_BINS * 2) return;
    let bassPower = 0, totalPower = 0, strongest = 0, usable = false;
    for (let i = 0; i < bins.length; i++) {
      const value = bins[i];
      if (Number.isFinite(value)) usable = true;
      const level = binLevel(value);
      totalPower += level * level;
      if (i % CHANNEL_BINS < BASS_BINS) bassPower += level * level;
      strongest = Math.max(strongest, level);
    }
    if (!usable) return;

    const now = advance(clock());
    const bass = Math.sqrt(bassPower / (BASS_BINS * 2));
    const wide = Math.sqrt(totalPower / (CHANNEL_BINS * 2));
    const level = 0.65 * bass + 0.25 * wide + 0.10 * strongest;
    // Follow louder input immediately, then recover gradually for quieter passages.
    peak = Math.max(MIN_PEAK, level, peak * Math.exp(-(now - lastFrameAt) / PEAK_RELEASE_MS));
    // v0.2.1：灵敏度倍数作用在归一化之后，上限 2，避免被自适应增益抵消。
    target = level > NOISE_FLOOR ? Math.min(2, sensitivity * (level / peak) ** 0.75) : 0;
    // v0.2.3：参照 Workshop 1278092907 的处理链
    let maxBin = 0;
    for (let i = 0; i < CHANNEL_BINS; i++) { raw[i] = (0.5 * (binLevel(bins[i]) + binLevel(bins[i + CHANNEL_BINS]))) ** SPECTRUM_PEAK; if (raw[i] > maxBin) maxBin = raw[i]; }
    spectrumPeak = Math.max(1e-4, spectrumPeak * 0.94 + maxBin * 0.06);
    for (let i = 0; i < CHANNEL_BINS; i++) raw[i] = Math.min(1.2, sensitivity * raw[i] / spectrumPeak);
    for (let i = 0; i < CHANNEL_BINS; i++) spectrum[i] = (i === 0 || i === CHANNEL_BINS - 1) ? raw[i] : (raw[i - 1] * 2 + raw[i] * 3 + raw[i + 1] * 2) / 7;
    history[historyAt] = target; historyAt = (historyAt + 1) % history.length;
    if (target > 0) lastSignalAt = now;
    lastFrameAt = now;
    audioSamples++;
    if (visible && hasSignal(now) !== shownSignal) renderStatus(now);
  }

  function renderStatus(now) {
    shownSignal = hasSignal(now);
    const doc = root.document;
    const node = doc?.getElementById('mediaStatus');
    if (!node) return;
    node.hidden = true; return; // v0.2.3：状态文字已由信号面板取代
    const english = /^en(?:-|$)/i.test(doc.documentElement?.lang || '');
    const status = shownSignal
      ? (english ? 'System audio: signal detected' : '系统音频：有信号')
      : (english ? 'System audio: waiting for signal' : '系统音频：等待信号');
    const track = [title, artist].filter(Boolean).join(' — ');
    const text = track ? `${status} · ${track}` : status;
    if (node.textContent !== text) node.textContent = text;
  }

  const mediaText = value => typeof value === 'string' ? value.trim().slice(0, 256) : '';
  const listeners = [
    [audioHook, receiveSpectrum],
    ['wallpaperRegisterMediaPropertiesListener', event => {
      if (!event || mediaEnabled === false) return;
      title = mediaText(event.title);
      artist = mediaText(event.artist);
      album = mediaText(event.albumTitle);
      { const track = [title, artist].filter(Boolean).join(' — '); if (track && track !== lastTrack) { lastTrack = track; root.EarthEventFeed?.push?.('捕获新信号 · ' + track, 'New signal · ' + track); } }
      if (visible) renderStatus(clock());
    }],
    ['wallpaperRegisterMediaPlaybackListener', event => {
      if (!event || mediaEnabled === false) return;
      const playingState = root.wallpaperMediaIntegration?.PLAYBACK_PLAYING ?? 1;
      playing = event.state === playingState;
    }],
    ['wallpaperRegisterMediaThumbnailListener', event => {
      if (!event || mediaEnabled === false) return;
      thumbnail = typeof event.thumbnail === 'string' ? event.thumbnail : '';
      primaryColor = typeof event.primaryColor === 'string' ? event.primaryColor : '';
    }],
    ['wallpaperRegisterMediaTimelineListener', event => {
      if (!event) return;
      position = Number.isFinite(event.position) ? event.position : 0;
      duration = Number.isFinite(event.duration) ? event.duration : 0;
      timelineAt = clock();
    }],
    ['wallpaperRegisterMediaStatusListener', event => {
      if (typeof event?.enabled !== 'boolean') return;
      mediaEnabled = event.enabled;
      if (!mediaEnabled) {
        title = artist = album = '';
        playing = false;
      }
      if (visible) renderStatus(clock());
    }]
  ];

  function registerHosts() {
    for (const [key, listener] of listeners) {
      if (registered.has(key) || typeof root[key] !== 'function') continue;
      registered.add(key);
      try {
        root[key](listener);
      } catch {
        // A failing hook must not block the others; retry it on the next poll.
        registered.delete(key);
      }
    }
  }

  // `now` uses the performance.now() time origin, as do the FFT callbacks.
  function read(now = clock()) {
    now = advance(Number.isFinite(now) ? now : clock());
    const signal = hasSignal(now);
    if (visible && signal !== shownSignal) renderStatus(now);
    return { audio: envelope, audioRegistered: registered.has(audioHook), audioSamples, audioAgeMs: Number.isFinite(lastFrameAt) ? now - lastFrameAt : Infinity,
      signal, title, artist, album, playing, mediaEnabled, sensitivity, thumbnail, primaryColor,
      position: duration ? Math.min(duration, position + (playing ? (now - timelineAt) / 1000 : 0)) : 0, duration,
      spectrum, history, historyAt };
  }

  function setSensitivity(value) {
    const v = Number(value);
    if (Number.isFinite(v)) sensitivity = Math.min(5, Math.max(0, v));
  }

  function setVisible(value) {
    visible = Boolean(value);
    renderStatus(clock());
  }

  root.EarthMedia = Object.freeze({ read, setVisible, setSensitivity });
  const refreshStatus = () => renderStatus(clock());
  root.addEventListener?.('earth-language-change', refreshStatus);
  if (root.document?.readyState === 'loading') {
    root.document.addEventListener('DOMContentLoaded', refreshStatus, { once: true });
  }
  registerHosts();
  refreshStatus();
  root.setInterval(() => {
    registerHosts();
    if (visible) refreshStatus();
  }, 500);
})(window);
