// Google Analytics for the website, only after the visitor agrees.
// Nothing is requested from Google and no cookie is set before "Allow".
// Do not load this file on the app privacy policies.
(() => {
  const ID = 'G-0MYYZ4RH3E';
  const KEY = 'whytoday-analytics-choice';
  const live = /(^|\.)whytoday\.ca$/.test(location.hostname);
  let memory = null;
  let started = false;
  let opener = null;

  const read = () => { try { return localStorage.getItem(KEY); } catch { return memory; } };
  const save = value => { memory = value; try { localStorage.setItem(KEY, value); } catch { /* kept for this page only */ } };

  function start() {
    window['ga-disable-' + ID] = false;
    if (started || !live) return;
    started = true;
    window.dataLayer = window.dataLayer || [];
    window.gtag = function () { window.dataLayer.push(arguments); };
    window.gtag('consent', 'default', { ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied', analytics_storage: 'granted' });
    window.gtag('js', new Date());
    window.gtag('config', ID, { allow_google_signals: false, allow_ad_personalization_signals: false, cookie_expires: 34128000 });
    const script = document.createElement('script');
    script.async = true;
    script.src = 'https://www.googletagmanager.com/gtag/js?id=' + ID;
    document.head.append(script);
  }

  function stop() {
    window['ga-disable-' + ID] = true;
    const domains = ['', '; domain=' + location.hostname, '; domain=.' + location.hostname.split('.').slice(-2).join('.')];
    document.cookie.split(';').map(part => part.split('=')[0].trim()).filter(name => /^_ga(_|$)/.test(name))
      .forEach(name => domains.forEach(domain => { document.cookie = name + '=; path=/; max-age=0' + domain; }));
  }

  const banner = document.createElement('section');
  banner.className = 'consent';
  banner.hidden = true;
  banner.tabIndex = -1;
  banner.setAttribute('aria-label', 'Cookie choices');
  banner.innerHTML = '<div class="consent-text"><p><strong>May we count your visit?</strong></p><p>With your permission, Google Analytics uses cookies to show us which pages people read. No ads. <a href="/privacy/">Website privacy</a></p></div><div class="consent-actions"><button type="button" data-choice="no">No thanks</button><button type="button" data-choice="yes">Allow</button></div>';

  function showStatus() {
    const status = document.querySelector('[data-cookie-status]');
    if (!status) return;
    const choice = read();
    status.textContent = choice === 'yes' ? 'Right now: you allow Analytics cookies in this browser.'
      : choice === 'no' ? 'Right now: Analytics is off in this browser.'
      : 'Right now: you have not chosen, so Analytics is off.';
  }

  banner.addEventListener('click', event => {
    const button = event.target.closest('[data-choice]');
    if (!button) return;
    save(button.dataset.choice);
    if (button.dataset.choice === 'yes') start(); else stop();
    banner.hidden = true;
    showStatus();
    if (opener) opener.focus();
    opener = null;
  });

  document.addEventListener('click', event => {
    const link = event.target.closest('[data-cookie-choices]');
    if (!link) return;
    event.preventDefault();
    opener = link;
    banner.hidden = false;
    banner.focus();
  });

  document.body.append(banner);
  if (read() === 'yes') start();
  else if (read() !== 'no') banner.hidden = false;
  showStatus();
})();
