/* Bind static labels before deferred scripts render application state. */
(() => {
  'use strict';
  let language = 'zh';
  const staticBindings = [];
  const isZh = () => language === 'zh';
  const locale = () => isZh() ? 'zh-CN' : 'en';
  const t = (zh, en) => isZh() ? zh : en;
  const version = 'v1.17.0';
  const brand = () => t('地球遥测', 'Earth Now');
  const author = () => t('海葵十二 UTwelve', 'UTwelve');
  const localError = (Type, zh, en) => Object.assign(new Type(t(zh, en)), { localizedMessage: () => t(zh, en) });
  const errorText = (error, fallback) => error?.localizedMessage?.() || fallback || String(error?.message || error);
  function renderStatic() {
    document.documentElement.lang = locale();
    document.title = `${brand()} · ${version}`;
    for (const binding of staticBindings) binding();
  }
  function set(value) {
    const next = value === 'en' ? 'en' : 'zh';
    if (language === next) return;
    language = next;
    renderStatic();
    window.dispatchEvent(new Event('earth-language-change'));
  }
  function bindStatic() {
    const add = (read, write, en) => {
      const zh = read();
      let last = zh;
      staticBindings.push(() => {
        if (read() !== last) return;
        last = t(zh, en);
        write(last);
      });
    };
    for (const element of document.querySelectorAll('[data-en], [data-en-title], [data-en-aria-label]')) {
      if (element.hasAttribute('data-en')) {
        const node = [...element.childNodes].find(child => child.nodeType === Node.TEXT_NODE && child.textContent.trim());
        if (node) add(() => node.data, value => { node.data = value; }, element.getAttribute('data-en'));
      }
      for (const name of ['aria-label', 'title']) {
        if (element.hasAttribute(`data-en-${name}`)) add(() => element.getAttribute(name), value => element.setAttribute(name, value), element.getAttribute(`data-en-${name}`));
      }
    }
    renderStatic();
  }
  window.earthI18n = { t, isZh, locale, set, bindStatic, localError, errorText, version,
    get brand() { return brand(); },
    get author() { return author(); }
  };
})();
