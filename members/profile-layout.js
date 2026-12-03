(() => {
  const controls = ['volume', 'invite', 'sections'];
  const defaults = { volume: { x: 0, y: 0 }, invite: { x: 100, y: 0 }, sections: { x: 50, y: 35 } };
  const defaultNavigationColor = '#120d1c';
  const clamp = (value, min, max) => Math.max(min, Math.min(value, max));

  function navigationColor(value) {
    return typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value) ? value.toLowerCase() : defaultNavigationColor;
  }

  function paintNavigation(element, value) {
    const color = navigationColor(value);
    if (color === defaultNavigationColor) {
      for (const key of ['background', 'ink', 'shade']) element.style.removeProperty('--member-nav-' + key);
      return;
    }
    const [red, green, blue] = [1, 3, 5].map(index => {
      const channel = parseInt(color.slice(index, index + 2), 16) / 255;
      return channel <= .04045 ? channel / 12.92 : ((channel + .055) / 1.055) ** 2.4;
    });
    const light = red * .2126 + green * .7152 + blue * .0722 >= .179;
    element.style.setProperty('--member-nav-background', color);
    element.style.setProperty('--member-nav-ink', light ? '#000' : '#fff');
    element.style.setProperty('--member-nav-shade', light ? '#fff' : '#000');
  }

  function position(value) {
    if (!Number.isInteger(value?.x) || !Number.isInteger(value?.y)) return null;
    return { x: clamp(value.x, 0, 100), y: clamp(value.y, 0, 100) };
  }

  function settings(value) {
    return {
      badges: value?.badges === 'above' ? 'above' : 'below',
      showInvite: value?.showInvite !== false,
      showSections: value?.showSections !== false,
      volume: position(value?.volume),
      invite: position(value?.invite),
      sections: position(value?.sections)
    };
  }

  function place(element, point, bounds, obstacles) {
    const width = element.offsetWidth;
    const height = element.offsetHeight;
    const right = Math.max(bounds.left, bounds.right - width);
    const bottom = Math.max(bounds.top, bounds.bottom - height);
    const wantedX = bounds.left + (right - bounds.left) * point.x / 100;
    const wantedY = bounds.top + (bottom - bounds.top) * point.y / 100;
    const xs = [wantedX];
    const ys = [wantedY];
    for (const area of obstacles) {
      xs.push(clamp(area.left - width - 8, bounds.left, right), clamp(area.right + 8, bounds.left, right));
      ys.push(clamp(area.top - height - 8, bounds.top, bottom), clamp(area.bottom + 8, bounds.top, bottom));
    }
    let x = wantedX;
    let y = wantedY;
    let best = Infinity;
    for (const left of xs) {
      for (const top of ys) {
        if (obstacles.some(area => left < area.right + 8 && left + width > area.left - 8
          && top < area.bottom + 8 && top + height > area.top - 8)) continue;
        const distance = (left - wantedX) ** 2 + (top - wantedY) ** 2;
        if (distance < best) {
          best = distance;
          x = left;
          y = top;
        }
      }
    }
    element.style.left = x + 'px';
    element.style.top = y + 'px';
    obstacles.push({ left: x, top: y, right: x + width, bottom: y + height });
    return x;
  }

  function applyPublic(nav, value, color) {
    const config = settings(value);
    const items = {
      invite: nav.querySelector('.member-profile-invite'),
      volume: nav.querySelector('.member-music'),
      sections: nav.querySelector('.member-section-nav')
    };
    items.invite.hidden = !config.showInvite;
    paintNavigation(items.sections, color);
    const moved = controls.filter(key => config[key] && items[key] && (key !== 'invite' || config.showInvite) && (key !== 'sections' || config.showSections));
    if (!moved.length) return;
    for (const key of moved) items[key].classList.add('member-positioned-control');

    function update() {
      const width = document.documentElement.clientWidth;
      const obstacles = controls.filter(key => !moved.includes(key)).map(key => items[key])
        .filter(element => element && !element.hidden)
        .map(element => element.getBoundingClientRect());
      for (const key of moved) {
        const element = items[key];
        if (element.hidden) continue;
        const x = place(element, config[key], { left: 12, top: 12, right: width - 12, bottom: innerHeight - 12 }, obstacles);
        if (key === 'volume') element.dataset.sliderSide = x + element.offsetWidth / 2 > width / 2 ? 'left' : 'right';
      }
    }

    const observer = new ResizeObserver(update);
    for (const element of [nav, ...Object.values(items)]) if (element) observer.observe(element);
    window.addEventListener('resize', update);
    update();
  }

  function editor(panel) {
    const map = panel.querySelector('.editor-button-map');
    const invite = panel.querySelector('#show-profile-invite');
    const sections = panel.querySelector('#show-profile-sections');
    const color = panel.querySelector('#navigation-color');
    const resetColor = panel.querySelector('#reset-navigation-color');
    const badges = panel.querySelector('#badge-position');
    const items = Object.fromEntries(controls.map(key => [key, map.querySelector('[data-position="' + key + '"]')]));
    let positions = settings();
    let selected = 'volume';
    let drag;

    function updateColor() {
      paintNavigation(items.sections, color.value);
      color.disabled = !sections.checked;
      resetColor.disabled = color.disabled || color.value === defaultNavigationColor;
    }

    function paint() {
      items.invite.hidden = !invite.checked;
      items.sections.hidden = !sections.checked;
      if (items[selected].hidden) selected = 'volume';
      const obstacles = [];
      const bounds = { left: 8, top: 8, right: map.clientWidth - 8, bottom: map.clientHeight - 8 };
      for (const key of [selected, ...controls.filter(key => key !== selected)]) {
        const item = items[key];
        item.setAttribute('aria-pressed', String(selected === key));
        if (!item.hidden) place(item, positions[key] || defaults[key], bounds, obstacles);
      }
    }

    function select(key) {
      if (items[key].hidden) return;
      selected = key;
      paint();
    }

    function move(key, x, y) {
      positions[key] = position({ x: Math.round(x), y: Math.round(y) });
      // Place the active button first so it follows the pointer if the buttons meet.
      paint();
    }

    function moveAt(key, event, offsetX, offsetY) {
      const box = map.getBoundingClientRect();
      const item = items[key];
      const width = Math.max(1, map.clientWidth - 16 - item.offsetWidth);
      const height = Math.max(1, map.clientHeight - 16 - item.offsetHeight);
      move(key, (event.clientX - box.left - 8 - offsetX) / width * 100, (event.clientY - box.top - 8 - offsetY) / height * 100);
    }

    for (const key of controls) {
      const item = items[key];
      item.addEventListener('click', () => select(key));
      item.addEventListener('pointerdown', event => {
        if (!event.isPrimary || event.button !== 0) return;
        const box = item.getBoundingClientRect();
        select(key);
        drag = { key, id: event.pointerId, x: event.clientX - box.left, y: event.clientY - box.top };
        item.setPointerCapture(event.pointerId);
      });
      item.addEventListener('pointermove', event => {
        if (drag?.id === event.pointerId) moveAt(drag.key, event, drag.x, drag.y);
      });
      item.addEventListener('lostpointercapture', () => { drag = null; });
      item.addEventListener('keydown', event => {
        const delta = { ArrowLeft: [-5, 0], ArrowRight: [5, 0], ArrowUp: [0, -5], ArrowDown: [0, 5] }[event.key];
        if (!delta) return;
        event.preventDefault();
        select(key);
        const { x, y } = positions[key] || defaults[key];
        move(key, x + delta[0], y + delta[1]);
      });
    }

    map.addEventListener('click', event => {
      if (event.target !== map) return;
      const item = items[selected];
      moveAt(selected, event, item.offsetWidth / 2, item.offsetHeight / 2);
    });
    panel.querySelector('#reset-profile-buttons').addEventListener('click', () => {
      for (const key of controls) positions[key] = null;
      paint();
    });
    invite.addEventListener('input', paint);
    sections.addEventListener('input', paint);
    sections.addEventListener('input', updateColor);
    color.addEventListener('input', updateColor);
    resetColor.addEventListener('click', () => {
      color.value = defaultNavigationColor;
      color.dispatchEvent(new Event('input', { bubbles: true }));
      color.focus();
    });
    new ResizeObserver(paint).observe(map);

    return {
      load(value, savedColor) {
        positions = settings(value);
        invite.checked = positions.showInvite;
        sections.checked = positions.showSections;
        badges.value = positions.badges;
        color.value = navigationColor(savedColor);
        selected = 'volume';
        drag = null;
        paint();
        updateColor();
      },
      readNavigationColor: () => color.value,
      read() {
        return { ...positions, badges: badges.value, showInvite: invite.checked, showSections: sections.checked };
      }
    };
  }

  window.dimensionProfileLayout = { applyPublic, editor };
})();
