(() => {
  const list = document.getElementById('profile-sections');
  const add = document.getElementById('add-profile-section');
  const maxSections = 9;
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
    add.disabled = rows.length >= maxSections;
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
    const updateHeading = () => {
      heading.textContent = titleInput.value.trim() || 'New section';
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

    row.append(header, fields, appearanceFields(section.appearance));
    list.append(row);
    return titleInput;
  }

  function load(sections, links) {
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
      sections: Array.from(list.children, row => ({
        title: row.querySelector('[name="section-title"]').value.trim(),
        body: row.querySelector('[name="section-body"]').value.trim(),
        links: readLinks(sectionLinks.get(row)?.rows),
        appearance: readAppearance(row),
        ...(row.dataset.sectionKind && { kind: row.dataset.sectionKind })
      })),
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
    for (const { title, body, links } of profileLinks.sections) {
      if (!title) throw new Error('Enter a heading for each profile section.');
      if (!body && !links.length) throw new Error('Add text to “' + title + '” or remove that section.');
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

  window.dimensionSectionsEditor = { load, read, readForSave };
})();
