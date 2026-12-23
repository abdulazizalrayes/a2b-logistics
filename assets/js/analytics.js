(function () {
  var WHATSAPP_URL = 'https://wa.me/966553846446?text=' + encodeURIComponent(
    'Hello a2b Logistics, I am contacting you through the a2b website regarding a logistics requirement.'
  );

  window.dataLayer = window.dataLayer || [];
  window.gtag = window.gtag || function () {
    window.dataLayer.push(arguments);
  };
  window.gtag('js', new Date());
  window.gtag('config', 'G-909SV0D9FM');

  function sendEvent(name, params) {
    if (typeof window.gtag !== 'function') return;
    window.gtag('event', name, params || {});
  }

  function classifyContactLink(link) {
    var href = link.getAttribute('href');
    if (!href) return '';

    var url;
    try {
      url = new URL(href, window.location.origin);
    } catch (error) {
      return '';
    }

    if (url.protocol === 'mailto:') return 'email';
    if (url.protocol === 'tel:') return 'phone';
    if (url.protocol !== 'https:') return '';

    var hostname = url.hostname.toLowerCase();
    if (hostname === 'wa.me' || hostname === 'www.wa.me' || hostname === 'whatsapp.com' || hostname.endsWith('.whatsapp.com')) return 'whatsapp';
    if (hostname === 'linkedin.com' || hostname.endsWith('.linkedin.com')) return 'linkedin';
    if (hostname === 'instagram.com' || hostname.endsWith('.instagram.com')) return 'instagram';
    if (hostname === 'x.com' || hostname.endsWith('.x.com') || hostname === 'twitter.com' || hostname.endsWith('.twitter.com')) return 'x';
    return '';
  }

  // Count contact_click once per user action. The channel event and legacy
  // generate_lead import describe that same click and must never be summed.
  function pageContext() {
    var current = new URL(window.location.href);
    var parts = current.pathname.replace(/\/$/, '').replace(/\.html$/, '').split('/').slice(1);
    var lang = ['ar', 'zh-Hans', 'es', 'it', 'de', 'fr'].includes(parts[0]) ? parts.shift() : 'en';
    var service = parts[0] === 'services' && [
      'fleet-types', 'warehousing', 'supply-chain', 'trucking-road-freight', 'customs-clearance'
    ].includes(parts[1]) && parts.length === 2 ? parts[1] : '';
    var page = service ? 'service' : !parts.length ? 'home' :
      parts.length === 1 && ['careers', 'vendors', 'fleet', 'privacy-policy', 'terms-and-conditions', 'thankyou'].includes(parts[0]) ? parts[0] : 'other';
    return {
      page_location: current.origin + (page === 'other' ? '/' : current.pathname),
      page_type: page,
      page_language: lang,
      service: service || 'none',
      contact_context: page === 'vendors' || page === 'careers' ? page :
        ['home', 'service', 'fleet'].includes(page) ? 'commercial' : 'general'
    };
  }

  document.addEventListener('click', function (event) {
    var link = event.target && event.target.closest ? event.target.closest('a[href]') : null;
    if (!link) return;
    var contactType = classifyContactLink(link);
    if (!contactType) {
      var target;
      try { target = new URL(link.getAttribute('href'), window.location.href); } catch (_) { return; }
      if (target.origin === window.location.origin && target.hash === '#contact' &&
          /^\/(?:ar|de|it|es|fr|zh-Hans)?$/.test(target.pathname)) {
        sendEvent('cta_click', Object.assign(pageContext(), { event_category: 'engagement', event_label: 'contact_section' }));
      }
      return;
    }
    var context = pageContext();
    context.contact_placement = typeof link.closest !== 'function' ? 'other' :
      link.closest('.service-actions') ? 'service_top' : link.closest('.service-contact-links') ? 'service_bottom' :
      link.closest('.contact-card') ? 'contact_card' : link.closest('nav, .mobile-menu') ? 'navigation' : 'other';
    var direct = ['email', 'phone', 'whatsapp'].includes(contactType);
    if (direct) {
      sendEvent(contactType + '_click', Object.assign({}, context, { event_category: 'engagement' }));
    }
    sendEvent('contact_click', Object.assign({}, context, { contact_type: contactType }));
    if (direct) {
      sendEvent('generate_lead', Object.assign({}, context, {
        contact_method: contactType,
        lead_source: 'website_contact'
      }));
    }
  }, { passive: true });

  document.addEventListener('DOMContentLoaded', function () {
    var cards = document.querySelectorAll('.contact-grid .contact-card');

    Array.prototype.slice.call(cards, 0, 2).forEach(function (card) {
      if (card.querySelector('a[href*="wa.me/"]')) return;

      var phoneLink = card.querySelector('a[href="tel:+966553846446"]');
      if (!phoneLink) return;

      var whatsappLink = document.createElement('a');
      whatsappLink.href = WHATSAPP_URL;
      whatsappLink.target = '_blank';
      whatsappLink.rel = 'noopener';
      whatsappLink.className = 'whatsapp-link';
      whatsappLink.setAttribute('aria-label', 'Contact a2b Logistics on WhatsApp');
      whatsappLink.textContent = 'WhatsApp';
      phoneLink.insertAdjacentElement('afterend', whatsappLink);
    });
  });

  document.addEventListener('submit', function (event) {
    var form = event.target;
    if (!form || !form.id) return;

    sendEvent('form_submit_attempt', pageContext());
  }, true);
})();
