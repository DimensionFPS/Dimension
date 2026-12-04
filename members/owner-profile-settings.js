(() => {
  const profile = window.dimensionProfile;
  const cursor = window.dimensionCursor;
  const cursorFile = document.getElementById('owner-cursor-file');
  const cursorStatus = document.getElementById('owner-cursor-status');
  const removeCursor = document.getElementById('owner-remove-cursor');
  const layout = window.dimensionProfileLayout.editor(document.getElementById('profile-layout-settings'));
  const anilist = window.dimensionAniList.editor(document.getElementById('edit-profile'));
  const fields = [];
  let initial;
  let cursorImage;
  let cursorRequest = 0;
  let pendingCursor;

  function field(container, key, label, config) {
    const wrapper = document.createElement('label');
    const input = document.createElement(config.options ? 'select' : 'input');
    input.name = key.join('.');
    input.setAttribute('aria-label', label);
    if (config.options) {
      for (const [value, title] of config.options) input.add(new Option(title, value));
    } else {
      input.type = config.type;
      if (config.type === 'range') {
        input.min = config.min;
        input.max = config.max;
        const output = document.createElement('span');
        output.className = 'section-setting-value';
        wrapper.append(label, output, input);
        const update = () => {
          output.textContent = input.value + config.unit;
          input.setAttribute('aria-valuetext', output.textContent);
        };
        input.addEventListener('input', update);
        fields.push({ input, key, config, update });
        container.append(wrapper);
        return input;
      }
    }
    wrapper.append(label, input);
    container.append(wrapper);
    fields.push({ input, key, config });
    return input;
  }

  const select = (container, key, label, options, fallback = options[0][0]) =>
    field(container, key, label, { options, fallback });
  const color = (container, key, label, fallback) =>
    field(container, key, label, { type: 'color', fallback });
  const range = (container, key, label, min, max, fallback, unit) =>
    field(container, key, label, { type: 'range', min, max, fallback, unit });

  const entry = document.getElementById('owner-entry-settings');
  color(entry, ['entryBackground'], 'Entry screen color', '#100a1c');
  select(entry, ['openingAnimation'], 'Opening animation', [
    ['fade', 'Fade'], ['zoom', 'Zoom'], ['slide', 'Slide up'], ['slide-down', 'Slide down'], ['slide-left', 'Slide left'],
    ['curtain', 'Curtain'], ['iris', 'Iris'], ['kon', 'Kon - WIP'], ['none', 'No animation']
  ]);
  const visualizer = field(entry, ['audioVisualizer'], 'Audio visualizer', { type: 'checkbox', fallback: true });
  const visualControls = [
    select(entry, ['visualizerStyle'], 'Ring style', [['bars', 'Bars'], ['dots', 'Dots'], ['waveform', 'Waveform'], ['pulse', 'Pulse rings']]),
    select(entry, ['visualizerSensitivity'], 'Sensitivity', [['balanced', 'Balanced'], ['low', 'Low'], ['high', 'High']]),
    color(entry, ['visualizerColor'], 'Visualizer color', '#e5bcff')
  ];
  function updateVisualControls() {
    for (const input of visualControls) input.disabled = !visualizer.checked;
  }
  visualizer.addEventListener('input', updateVisualControls);

  const appearance = document.getElementById('owner-appearance-settings');
  const effect = select(appearance, ['nameEffect'], 'Display name effect', [['none', 'None'], ['rainbow', 'Rainbow'], ['typing', 'Typewriter']]);
  const nameParticles = select(appearance, ['nameParticles'], 'Name particles', [
    ['none', 'None'], ['sparkles', 'Sparkles'], ['embers', 'Embers'], ['dots', 'Dots'], ['hearts', 'Hearts']
  ]);
  const emberColor = color(appearance, ['emberColor'], 'Ember color', '#ff3d77');
  select(document.getElementById('owner-background-effects-settings'), ['backgroundEffect'],
    'Background effect', window.dimensionProfileEffects.options);
  const typing = range(appearance, ['typingSpeed'], 'Typing speed', 45, 180, 110, ' ms');
  const frame = select(appearance, ['profileBorder', 'style'], 'Picture frame style', [
    ['none', 'Default'], ['solid', 'Solid'], ['dashed', 'Dashed'], ['dotted', 'Dotted']
  ]);
  const frameColor = color(appearance, ['profileBorder', 'color'], 'Picture frame color', '#c6b5e6');
  const frameWidth = range(appearance, ['profileBorder', 'width'], 'Picture frame thickness', 1, 8, 2, ' px');
  color(appearance, ['sectionIconColor'], 'Icon background color', '#c6b5e6');

  function updateAppearance() {
    typing.parentElement.hidden = effect.value !== 'typing';
    emberColor.parentElement.hidden = nameParticles.value !== 'embers';
    frameColor.parentElement.hidden = frameWidth.parentElement.hidden = frame.value === 'none';
  }
  effect.addEventListener('input', updateAppearance);
  nameParticles.addEventListener('input', updateAppearance);
  frame.addEventListener('input', updateAppearance);

  const glows = document.getElementById('owner-glow-settings');
  for (const { key, label } of profile.glowParts) {
    const group = document.createElement('fieldset');
    const legend = document.createElement('legend');
    legend.textContent = label;
    group.append(legend);
    color(group, ['glows', key, 'color'], label + ' glow color', '#c6b5e6');
    range(group, ['glows', key, 'intensity'], label + ' glow intensity', 0, 100, 0, '%');
    glows.append(group);
  }

  const cursors = document.getElementById('owner-cursor-settings');
  select(cursors, ['cursorSettings', 'trail'], 'Trail style', [['none', 'None'], ['comet', 'Comet'], ['sparkles', 'Sparkles'], ['dots', 'Dots']]);
  color(cursors, ['cursorSettings', 'color'], 'Trail color', '#ffd18a');
  select(cursors, ['cursorSettings', 'hotspot'], 'Cursor click point', [['tip', 'Top left'], ['center', 'Center']]);

  function updateCursor() {
    cursorStatus.textContent = cursorImage ? 'Custom cursor set.' : 'Default cursor.';
    removeCursor.hidden = !cursorImage;
  }

  cursorFile.addEventListener('input', () => {
    const file = cursorFile.files[0];
    if (!file) return;
    const request = ++cursorRequest;
    updateCursor();
    pendingCursor = cursor.resizeImage(file).then(image => {
      if (request !== cursorRequest) return;
      cursorImage = image;
      updateCursor();
      cursorFile.dispatchEvent(new Event('input', { bubbles: true }));
    }).catch(error => {
      if (request === cursorRequest) cursorStatus.textContent = error.message;
    }).finally(() => {
      if (request === cursorRequest) pendingCursor = null;
    });
    cursorFile.value = '';
  });
  removeCursor.addEventListener('click', () => {
    ++cursorRequest;
    pendingCursor = null;
    cursorImage = null;
    updateCursor();
    removeCursor.dispatchEvent(new Event('input', { bubbles: true }));
  });

  function read() {
    const result = { profileLayout: layout.read(), anilist: anilist.read(), ...layout.readColors() };
    for (const { input, key } of fields) {
      let target = result;
      for (const part of key.slice(0, -1)) target = target[part] ||= {};
      target[key.at(-1)] = input.type === 'checkbox' ? input.checked
        : input.type === 'range' ? input.valueAsNumber : input.value;
    }
    result.cursorSettings.image = cursorImage;
    return result;
  }

  function load(data) {
    const source = {
      ...data,
      nameParticles: profile.nameParticleStyle(data),
      typingSpeed: profile.typingSpeed(data.typingSpeed),
      profileBorder: profile.photoFrameSettings(data.profileBorder),
      glows: profile.glowSettings(data),
      cursorSettings: cursor.settings(data.cursorSettings)
    };
    for (const { input, key, config, update } of fields) {
      const value = key.reduce((value, part) => value?.[part], source);
      if (input.type === 'checkbox') input.checked = value ?? config.fallback;
      else {
        input.value = value ?? config.fallback;
        if (!input.value) input.value = config.fallback;
      }
      update?.();
    }
    ++cursorRequest;
    pendingCursor = null;
    cursorImage = source.cursorSettings.image;
    cursorFile.value = '';
    updateCursor();
    updateVisualControls();
    updateAppearance();
    layout.load(data);
    anilist.load(data.anilist);
    markSaved();
  }

  function markSaved() {
    initial = read();
  }

  function changes() {
    return Object.fromEntries(Object.entries(read()).filter(([key, value]) =>
      JSON.stringify(value) !== JSON.stringify(initial?.[key])));
  }

  window.dimensionOwnerSettings = { load, read, changes, markSaved, ready: () => pendingCursor };
})();
