(function () {
  function byId(id) {
    return document.getElementById(id);
  }

  function setStepText(step, english) {
    if (!step) return;
    step.textContent = english;
  }

  function sendEvent(name, params) {
    if (typeof window.gtag === 'function') {
      window.gtag('event', name, params);
    }
  }

  function init() {
    var params = new URLSearchParams(window.location.search);
    var from = params.get('from') || '';
    var badge = byId('sourceBadge');
    var step3 = byId('step3text');

    if (from === 'vendors') {
      if (badge) {
        badge.textContent = 'Vendor Registration Received';
        badge.classList.add('type-badge-vendor');
      }
      setStepText(step3, 'Our partnerships team will reach out to discuss onboarding as an a2b approved vendor.');
    } else if (from === 'careers') {
      if (badge) {
        badge.textContent = 'Application Submitted';
        badge.classList.add('type-badge-careers');
      }
      setStepText(step3, 'Our HR team will review your application and reach out if your profile matches our current openings.');
    } else if (from === 'contact') {
      if (badge) badge.textContent = 'Message Received';
      setStepText(step3, 'A member of our team will contact you to discuss your logistics requirements.');
    }
    // A query parameter can identify a journey, never delivery or qualification.
    sendEvent('journey_return_view', {
      journey: ['vendors', 'careers', 'contact'].includes(from) ? from : 'unknown'
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
