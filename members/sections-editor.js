(() => {
  const list = document.getElementById('profile-sections');
  const add = document.getElementById('add-profile-section');
  const maxSections = 9;
  const arrange = document.getElementById('arrange-profile-sections');
  const arrangeList = arrange.querySelector('.section-arrange-list');
  const arrangeStatus = arrange.querySelector('[role="status"]');
  const arrangeButtons = new Map();
  const photos = new Map();
  const photoBucket = 'dimension-section-photos';
  const photoFormats = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif' };
  let photoClient;
  let photoUrls = new Map();
  const customLinks = document.getElementById('custom-links');
  const linkGroups = document.getElementById('section-link-groups');
  const addLink = document.getElementById('add-custom-link');
  const sectionLinks = new Map();
  const maxCustomLinks = 8;
  let nextFontId = 0;

  function button(label, onClick) {
    const element = document.createElement('button');
    element.type = 'button';
    element.textContent = label;
    element.addEventListener('click', onClick);
    return element;
  }

  function field(label, name, value, maxLength, type = 'text') {
    const wrapper = document.createElement('label');
    const input = document.createElement(type === 'textarea' ? 'textarea' : 'input');
    if (type === 'textarea') input.rows = 3;
    else input.type = type;
    input.name = name;
    input.maxLength = maxLength;
    input.required = type !== 'textarea';
    input.value = typeof value === 'string' ? value : '';
    wrapper.append(label, input);
    return wrapper;
  }

  function notify() {
    list.dispatchEvent(new Event('input', { bubbles: true }));
  }

  function updateOrder() {
    const rows = Array.from(list.children);
    rows.forEach((row, index) => {
      row.setAttribute('aria-label', 'Profile section ' + (index + 1));
      row.querySelector('[data-move="up"]').disabled = index === 0;
      row.querySelector('[data-move="down"]').disabled = index === rows.length - 1;
    });
    const buttons = rows.map(row => arrangeButtons.get(row));
    buttons.forEach((control, index) => {
      if (arrangeList.children[index] !== control) arrangeList.insertBefore(control, arrangeList.children[index] || null);
    });
    for (const control of Array.from(arrangeList.children)) {
      if (!buttons.includes(control)) control.remove();
    }
    arrange.hidden = rows.length < 2;
    add.disabled = rows.length >= maxSections;
  }

  function arrangeButton(row) {
    const control = document.createElement('button');
    control.type = 'button';
    let destination;
    let drag;

    function move(before, after) {
      if (before) before.before(row);
      else if (after) after.after(row);
      else return;
      updateOrder();
      control.focus();
      arrangeStatus.textContent = control.textContent + ' moved to position ' + (Array.from(list.children).indexOf(row) + 1) + '.';
      notify();
    }

    control.addEventListener('keydown', event => {
      if (!['ArrowUp', 'ArrowDown'].includes(event.key)) return;
      event.preventDefault();
      if (event.key === 'ArrowUp') move(row.previousElementSibling);
      else move(null, row.nextElementSibling);
    });
    control.addEventListener('pointerdown', event => {
      if (event.button !== 0 || !event.isPrimary) return;
      drag = event.pointerId;
      control.setPointerCapture(drag);
    });
    control.addEventListener('pointermove', event => {
      if (drag !== event.pointerId) return;
      const hit = document.elementFromPoint(event.clientX, event.clientY)?.closest('button');
      if (destination) delete destination.dataset.dragging;
      destination = hit !== control && hit?.parentElement === arrangeList ? hit : null;
      if (destination) destination.dataset.dragging = '';
    });
    control.addEventListener('pointerup', event => {
      if (drag !== event.pointerId || !destination) return;
      const target = Array.from(list.children).find(item => arrangeButtons.get(item) === destination);
      const box = destination.getBoundingClientRect();
      if (event.clientY < box.top + box.height / 2) move(target);
      else move(null, target);
    });
    control.addEventListener('lostpointercapture', () => {
      drag = null;
      if (destination) delete destination.dataset.dragging;
      destination = null;
    });
    arrangeButtons.set(row, control);
    return control;
  }

  function loadPhoto(path) {
    if (path.startsWith('blob:')) return Promise.resolve(path);
    if (!photoClient) return Promise.resolve(null);
    if (!photoUrls.has(path)) {
      const cache = photoUrls;
      cache.set(path, photoClient.storage.from(photoBucket).download(path).then(({ data, error }) => (
        data && !error && cache === photoUrls ? URL.createObjectURL(data) : null
      )).catch(() => null));
    }
    return photoUrls.get(path);
  }

  function photoFields(row, saved) {
    const settings = document.createElement('details');
    settings.className = 'profile-section-appearance';
    const summary = document.createElement('summary');
    summary.textContent = 'Photo and placement';
    const fields = document.createElement('div');
    fields.className = 'profile-section-photo-fields';
    const view = window.dimensionProfile;
    const photo = {
      path: saved?.path || '', x: saved?.x ?? 50, y: saved?.y ?? 50, ...view.sectionPhotoLayout(saved)
    };
    photos.set(row, photo);
    const fileField = document.createElement('label');
    const file = document.createElement('input');
    file.type = 'file';
    file.accept = Object.keys(photoFormats).join(',');
    fileField.append('Upload section photo', file);
    const feedback = document.createElement('p');
    feedback.setAttribute('role', 'status');
    feedback.textContent = 'JPG, PNG, WebP, or GIF, up to 5 MB.';

    const positioning = document.createElement('div');
    positioning.className = 'profile-section-photo-fields';
    const altField = field('Image description (optional)', 'section-photo-alt', saved?.alt, 160);
    const alt = altField.querySelector('input');
    alt.required = false;
    photo.alt = alt;
    const placementField = document.createElement('label');
    const placement = document.createElement('select');
    for (const [value, label] of view.sectionPhotoPlacements) placement.add(new Option(label, value));
    placement.value = photo.placement;
    placementField.append('Placement', placement);

    const sizeField = document.createElement('label');
    const sizeReadout = document.createElement('span');
    sizeReadout.className = 'section-setting-value';
    sizeReadout.setAttribute('aria-hidden', 'true');
    const size = document.createElement('input');
    size.type = 'range';
    size.min = view.sectionPhotoSizes.min;
    size.max = view.sectionPhotoSizes.max;
    size.value = photo.size;
    sizeField.append('Photo size ', sizeReadout, size);
    const instructions = document.createElement('p');
    const map = document.createElement('div');
    map.className = 'member-section-photo-stage section-photo-map';
    const tile = document.createElement('button');
    tile.type = 'button';
    tile.className = 'member-section-photo-placement';
    tile.setAttribute('aria-label', 'Place section photo');
    const image = new Image();
    image.alt = '';
    image.draggable = false;
    tile.append(image);
    map.append(tile);

    function paint() {
      view.sectionPhotoPosition(tile, photo);
      sizeReadout.textContent = photo.size + '%';
      size.setAttribute('aria-valuetext', sizeReadout.textContent);
      tile.setAttribute('aria-label', 'Place section photo, horizontal ' + photo.x + '%, vertical ' + photo.y + '%');
    }

    function updatePlacement() {
      const area = photo.placement === 'inside' ? 'inside the panel' : placement.selectedOptions[0].textContent.toLowerCase();
      instructions.textContent = 'Drag the photo ' + area + ', tap a position, or use the arrow keys.';
    }

    placement.addEventListener('input', () => {
      photo.placement = placement.value;
      updatePlacement();
    });
    size.addEventListener('input', () => {
      photo.size = size.valueAsNumber;
      paint();
    });
    updatePlacement();

    function updateImage() {
      const path = photo.url || photo.path;
      positioning.hidden = !path;
      image.removeAttribute('src');
      if (path) void loadPhoto(path).then(url => {
        if (url && path === (photo.url || photo.path)) image.src = url;
      });
      paint();
    }

    const clamp = n => Math.max(0, Math.min(100, Math.round(n)));
    function move(x, y) {
      photo.x = clamp(x);
      photo.y = clamp(y);
      paint();
    }

    function moveAt(event, offsetX, offsetY) {
      const bounds = map.getBoundingClientRect();
      const availableX = Math.max(1, map.clientWidth - tile.offsetWidth);
      const availableY = Math.max(1, map.clientHeight - tile.offsetHeight);
      move((event.clientX - bounds.left - map.clientLeft - offsetX) / availableX * 100,
        (event.clientY - bounds.top - map.clientTop - offsetY) / availableY * 100);
    }

    let drag;
    tile.addEventListener('pointerdown', event => {
      if (event.button !== 0 || !event.isPrimary) return;
      const box = tile.getBoundingClientRect();
      drag = { id: event.pointerId, x: event.clientX - box.left, y: event.clientY - box.top };
      tile.setPointerCapture(drag.id);
    });
    tile.addEventListener('pointermove', event => {
      if (drag?.id === event.pointerId) moveAt(event, drag.x, drag.y);
    });
    tile.addEventListener('lostpointercapture', () => {
      if (!drag) return;
      drag = null;
      notify();
    });
    tile.addEventListener('keydown', event => {
      const delta = { ArrowLeft: [-5, 0], ArrowRight: [5, 0], ArrowUp: [0, -5], ArrowDown: [0, 5] }[event.key];
      if (!delta) return;
      event.preventDefault();
      move(photo.x + delta[0], photo.y + delta[1]);
      notify();
    });
    map.addEventListener('click', event => {
      if (event.target !== map) return;
      moveAt(event, tile.offsetWidth / 2, tile.offsetHeight / 2);
      notify();
    });
    file.addEventListener('change', () => {
      const selected = file.files[0];
      file.value = '';
      if (!selected) return;
      if (!Object.hasOwn(photoFormats, selected.type) || !selected.size || selected.size > 5000000) {
        feedback.textContent = 'Choose a JPG, PNG, WebP, or GIF up to 5 MB.';
        return;
      }
      if (photo.url) URL.revokeObjectURL(photo.url);
      photo.file = selected;
      photo.url = URL.createObjectURL(selected);
      feedback.textContent = selected.name + ' is ready to save.';
      updateImage();
      notify();
    });
    const remove = button('Remove photo', () => {
      if (photo.url) URL.revokeObjectURL(photo.url);
      Object.assign(photo, { url: null, file: null, path: '', x: 50, y: 50 }, view.sectionPhotoLayout());
      placement.value = photo.placement;
      size.value = photo.size;
      updatePlacement();
      alt.value = '';
      file.focus();
      feedback.textContent = 'Photo removed.';
      updateImage();
      notify();
    });
    positioning.append(altField, placementField, sizeField, instructions, map, remove);
    fields.append(fileField, feedback, positioning);
    settings.append(summary, fields);
    updateImage();
    return settings;
  }

  function appendLink(container, link, afterRemove) {
    const item = document.createElement('div');
    item.className = 'profile-section-link-editor';
    const linkField = field('HTTPS URL', 'section-link-url', link.url, 350, 'url');
    const removeLink = button('Remove link', () => {
      const neighbor = item.nextElementSibling || item.previousElementSibling;
      item.remove();
      afterRemove();
      (neighbor?.querySelector('input') || addLink).focus();
      notify();
    });
    item.append(linkField, removeLink);
    container.append(item);
    return linkField.querySelector('input');
  }

  function updateAddLink() {
    addLink.disabled = customLinks.childElementCount >= maxCustomLinks;
  }

  function appearanceFields(value) {
    const settings = document.createElement('details');
    settings.className = 'profile-section-appearance';
    const summary = document.createElement('summary');
    summary.textContent = 'Appearance';
    const fields = document.createElement('div');
    fields.className = 'profile-section-appearance-fields';
    const profile = window.dimensionProfile;
    const appearance = profile.sectionAppearance(value);

    for (const { name, label, min, max, unit } of profile.sectionRanges) {
      const wrapper = document.createElement('label');
      const caption = document.createElement('span');
      caption.textContent = label;
      const readout = document.createElement('span');
      readout.className = 'section-setting-value';
      readout.setAttribute('aria-hidden', 'true');
      const input = document.createElement('input');
      input.type = 'range';
      input.name = 'section-' + name;
      input.min = min;
      input.max = max;
      input.value = appearance[name];
      const update = () => {
        readout.textContent = input.value + unit;
        input.setAttribute('aria-valuetext', readout.textContent);
      };
      update();
      input.addEventListener('input', update);
      wrapper.append(caption, readout, input);
      fields.append(wrapper);
    }

    const font = document.createElement('div');
    const label = document.createElement('label');
    const select = document.createElement('select');
    select.name = 'section-font';
    select.id = 'section-font-' + (++nextFontId);
    label.htmlFor = select.id;
    label.textContent = 'Font';
    for (const [id, label] of profile.sectionFonts) select.add(new Option(label, id));
    select.value = appearance.font;
    font.append(label, select);
    function colorField(label, name, value) {
      const wrapper = document.createElement('label');
      const picker = document.createElement('input');
      picker.type = 'color';
      picker.name = name;
      picker.value = value || '#d4c7e6';
      if (value) picker.dataset.selected = '';
      picker.addEventListener('input', () => { picker.dataset.selected = ''; });
      wrapper.append(label, picker);
      return wrapper;
    }

    fields.append(font, colorField('Panel color', 'section-color', appearance.color),
      colorField('Text color', 'section-text-color', appearance.textColor));
    settings.append(summary, fields);
    return settings;
  }

  function readAppearance(row) {
    const appearance = {};
    for (const { name } of window.dimensionProfile.sectionRanges) {
      appearance[name] = row.querySelector('[name="section-' + name + '"]').valueAsNumber;
    }
    appearance.font = row.querySelector('[name="section-font"]').value;
    appearance.color = row.querySelector('[name="section-color"]').value;
    const textColor = row.querySelector('[name="section-text-color"][data-selected]');
    if (textColor) appearance.textColor = textColor.value;
    return appearance;
  }

  function appendSection(section) {
    const row = document.createElement('div');
    row.className = 'profile-section-editor';
    row.setAttribute('role', 'group');
    if (section.kind === 'about') row.dataset.sectionKind = 'about';

    const titleField = field('Heading', 'section-title', section.title, 60);
    const bodyField = field('Text', 'section-body', section.body, 1200, 'textarea');
    const titleInput = titleField.querySelector('input');
    const heading = document.createElement('h3');
    const arrangeControl = arrangeButton(row);
    const updateHeading = () => {
      heading.textContent = titleInput.value.trim() || 'New section';
      arrangeControl.textContent = '↕  ' + heading.textContent;
      const group = sectionLinks.get(row);
      if (group) group.heading.textContent = 'Links in ' + heading.textContent;
    };
    updateHeading();
    titleInput.addEventListener('input', updateHeading);

    const up = button('Up', () => {
      row.previousElementSibling?.before(row);
      updateOrder();
      (up.disabled ? down : up).focus();
      notify();
    });
    up.dataset.move = 'up';
    up.setAttribute('aria-label', 'Move section up');
    const down = button('Down', () => {
      row.nextElementSibling?.after(row);
      updateOrder();
      (down.disabled ? up : down).focus();
      notify();
    });
    down.dataset.move = 'down';
    down.setAttribute('aria-label', 'Move section down');
    const remove = button('Remove', () => {
      const neighbor = row.nextElementSibling || row.previousElementSibling;
      row.remove();
      if (photos.get(row)?.url) URL.revokeObjectURL(photos.get(row).url);
      photos.delete(row);
      arrangeButtons.delete(row);
      sectionLinks.get(row)?.element.remove();
      sectionLinks.delete(row);
      updateOrder();
      (neighbor?.querySelector('[name="section-title"]') || add).focus();
      notify();
    });
    remove.setAttribute('aria-label', 'Remove section');

    const actions = document.createElement('div');
    actions.className = 'profile-section-editor-actions';
    actions.append(up, down, remove);
    const header = document.createElement('div');
    header.className = 'profile-section-editor-header';
    header.append(heading, actions);
    const fields = document.createElement('div');
    fields.className = 'profile-section-editor-fields';
    fields.append(titleField, bodyField);

    if (Array.isArray(section.links) && section.links.length) {
      const element = document.createElement('div');
      element.className = 'editor-section-link-group';
      const linkHeading = document.createElement('h4');
      const rows = document.createElement('div');
      rows.className = 'profile-section-link-list';
      element.append(linkHeading, rows);
      linkGroups.append(element);
      sectionLinks.set(row, { element, heading: linkHeading, rows });
      updateHeading();

      for (const link of section.links) {
        appendLink(rows, link, () => {
          if (rows.childElementCount) return;
          element.remove();
          sectionLinks.delete(row);
        });
      }
    }

    row.append(header, fields, appearanceFields(section.appearance), photoFields(row, section.photo));
    list.append(row);
    return titleInput;
  }

  function load(sections, links, client) {
    photoClient = client;
    for (const photo of photos.values()) if (photo.url) URL.revokeObjectURL(photo.url);
    for (const value of photoUrls.values()) void value.then(url => { if (url) URL.revokeObjectURL(url); });
    photoUrls = new Map();
    photos.clear();
    arrangeButtons.clear();
    list.replaceChildren();
    customLinks.replaceChildren();
    linkGroups.replaceChildren();
    sectionLinks.clear();
    if (Array.isArray(sections)) sections.slice(0, maxSections).forEach(appendSection);
    if (Array.isArray(links)) {
      for (const link of links.slice(0, maxCustomLinks)) appendLink(customLinks, link, updateAddLink);
    }
    updateOrder();
    updateAddLink();
  }

  function readLinks(container) {
    return container ? Array.from(container.children, item => ({
      url: item.querySelector('input').value.trim()
    })) : [];
  }

  function read() {
    return {
      sections: Array.from(list.children, row => {
        const { file, url, path, x, y, alt, size, placement } = photos.get(row);
        const source = file ? url : path;
        return {
          title: row.querySelector('[name="section-title"]').value.trim(),
          body: row.querySelector('[name="section-body"]').value.trim(),
          links: readLinks(sectionLinks.get(row)?.rows),
          appearance: readAppearance(row),
          ...(source && { photo: { path: source, x, y, alt: alt.value.trim(), size, placement } }),
          ...(row.dataset.sectionKind && { kind: row.dataset.sectionKind })
        };
      }),
      customLinks: readLinks(customLinks)
    };
  }

  function normalizeLinks(links, errorMessage) {
    for (const link of links) {
      const url = window.dimensionProfile.sectionUrl(link.url);
      if (!url) throw new Error(errorMessage);
      link.url = url;
      link.label = new URL(url).hostname.slice(0, 40);
    }
  }

  function readForSave() {
    const profileLinks = read();
    for (const { title, body, links, photo } of profileLinks.sections) {
      if (!title) throw new Error('Enter a heading for each profile section.');
      if (!body && !links.length && !photo) throw new Error('Add text or a photo to “' + title + '” or remove that section.');
      normalizeLinks(links, 'Links in “' + title + '” need a valid HTTPS URL.');
    }
    normalizeLinks(profileLinks.customLinks, 'Enter a valid HTTPS URL for each custom link.');
    return profileLinks;
  }

  addLink.addEventListener('click', () => {
    appendLink(customLinks, {}, updateAddLink).focus();
    updateAddLink();
    notify();
  });

  add.addEventListener('click', () => {
    const heading = appendSection({});
    updateOrder();
    heading.focus();
    notify();
  });

  async function uploadPhotos(client, profileId, sections, uploaded) {
    const rows = Array.from(list.children);
    const staged = rows.map(row => photos.get(row).file);
    if (!staged.some(Boolean)) return;
    if (!profileId) profileId = (await client.auth.getSession()).data?.session?.user?.id;
    if (!profileId) throw new Error('Sign in again to upload section photos.');
    const bucket = client.storage.from(photoBucket);
    for (const [index, file] of staged.entries()) {
      if (!file) continue;
      const path = profileId + '/' + crypto.randomUUID() + '.' + photoFormats[file.type];
      const { error } = await bucket.upload(path, file, { cacheControl: '60', contentType: file.type });
      if (error) throw new Error('Could not upload a section photo. Try again.');
      uploaded.push(path);
      sections[index].photo.path = path;
    }
  }

  function commitPhotos(sections) {
    for (const [index, row] of Array.from(list.children).entries()) {
      const photo = photos.get(row);
      if (!photo.file) continue;
      photo.path = sections[index].photo.path;
      photo.file = null;
    }
  }

  function photoPaths(sections) {
    return (sections || []).map(section => section?.photo?.path).filter(Boolean);
  }

  function discardPhotos(client, paths) {
    if (paths.length) void client.storage.from(photoBucket).remove([...new Set(paths)]).catch(() => {});
  }

  window.dimensionSectionsEditor = { load, read, readForSave, loadPhoto, uploadPhotos, commitPhotos, photoPaths, discardPhotos };
})();
