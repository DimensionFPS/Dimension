(() => {
  const form = document.querySelector('form');
  const params = new URLSearchParams(location.search);

  function finishConnection() {
    for (const name of ['state', 'code', 'error']) {
      if (!params.has(name)) continue;
      const input = document.createElement('input');
      input.type = 'hidden';
      input.name = name;
      input.value = params.get(name);
      form.append(input);
    }
    history.replaceState(null, '', location.pathname);
    form.submit();
  }

  if (document.prerendering) {
    document.addEventListener('prerenderingchange', finishConnection, { once: true });
  } else {
    finishConnection();
  }
})();
