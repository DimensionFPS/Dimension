(() => {
  const list = document.getElementById('profile-sections');
  const add = document.getElementById('add-profile-section');
  const maxSections = 8;
  const maxLinks = 4;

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

  function appendSection(section) {
    const row = document.createElement('div');
    row.className = 'profile-section-editor';
    row.setAttribute('role', 'group');

    const titleField = field('Heading', 'section-title', section.title, 60);
    const bodyField = field('Text', 'section-body', section.body, 1200, 'textarea');
    const titleInput = titleField.querySelector('input');
    const heading = document.createElement('h3');
    const updateHeading = () => { heading.textContent = titleInput.value.trim() || 'New section'; };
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

    const links = document.createElement('div');
    links.className = 'profile-section-links';
    const linkList = document.createElement('div');
    linkList.className = 'profile-section-link-list';
    const addLink = button('Add link', () => {
      appendLink({}).querySelector('input').focus();
      notify();
    });

    function appendLink(link) {
      const item = document.createElement('div');
      item.className = 'profile-section-link-editor';
      const linkFields = document.createElement('div');
      linkFields.className = 'profile-section-link-fields';
      linkFields.append(
        field('Link label', 'section-link-label', link.label, 40),
        field('HTTPS URL', 'section-link-url', link.url, 350, 'url')
      );
      const removeLink = button('Remove link', () => {
        item.remove();
        addLink.disabled = false;
        addLink.focus();
        notify();
      });
      item.append(linkFields, removeLink);
      linkList.append(item);
      addLink.disabled = linkList.children.length >= maxLinks;
      return item;
    }

    if (Array.isArray(section.links)) {
      section.links.slice(0, maxLinks).forEach(appendLink);
    }
    links.append(linkList, addLink);
    row.append(header, fields, links);
    list.append(row);
    return titleInput;
  }

  function load(sections) {
    list.replaceChildren();
    if (Array.isArray(sections)) sections.slice(0, maxSections).forEach(appendSection);
    updateOrder();
  }

  function read() {
    return Array.from(list.children, row => ({
      title: row.querySelector('[name="section-title"]').value.trim(),
      body: row.querySelector('[name="section-body"]').value.trim(),
      links: Array.from(row.querySelectorAll('.profile-section-link-editor'), item => ({
        label: item.querySelector('[name="section-link-label"]').value.trim(),
        url: item.querySelector('[name="section-link-url"]').value.trim()
      }))
    }));
  }

  function readForSave() {
    const sections = read();
    for (const { title, body, links } of sections) {
      if (!title) throw new Error('Enter a heading for each profile section.');
      if (!body && !links.length) throw new Error('Add text or a link to “' + title + '”.');
      for (const link of links) {
        const url = window.dimensionProfile.sectionUrl(link.url);
        if (!link.label || !url) {
          throw new Error('Links in “' + title + '” need a label and a valid HTTPS URL.');
        }
        link.url = url;
      }
    }
    return sections;
  }

  add.addEventListener('click', () => {
    const heading = appendSection({});
    updateOrder();
    heading.focus();
    notify();
  });

  window.dimensionSectionsEditor = { load, read, readForSave };
})();
