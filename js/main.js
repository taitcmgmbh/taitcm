(function () {
  "use strict";

  function isEnglishPage() {
    return document.documentElement.lang.split("-")[0] === "en";
  }

  function initHeaderMenu() {
    const header = document.querySelector(".site-header");
    if (!header) return;
    const nav = header.querySelector("#navMenu");
    const toggleBtn = header.querySelector(".menu-toggle");
    if (!nav || !toggleBtn) return;
    if (toggleBtn.dataset.bound === "1") return;
    toggleBtn.dataset.bound = "1";

    const openLabel = toggleBtn.getAttribute("aria-label");
    header.classList.add("interactive");
    header.addEventListener("keydown", event => {
      if (event.key === "Escape" && nav.classList.contains("show-menu")) {
        closeMenu();
        toggleBtn.focus();
      }
    });
    header.addEventListener("focusout", event => {
      if (!header.contains(event.relatedTarget)) closeMenu();
    });

    function openMenu() {
      nav.classList.add("show-menu");
      toggleBtn.setAttribute("aria-label", isEnglishPage() ? "Close menu" : "Menü schliessen");
      toggleBtn.setAttribute("aria-expanded", "true");
    }
    function closeMenu() {
      nav.classList.remove("show-menu");
      toggleBtn.setAttribute("aria-label", openLabel);
      toggleBtn.setAttribute("aria-expanded", "false");
    }
    function toggleMenu(e) {
      e.stopPropagation();
      nav.classList.contains("show-menu") ? closeMenu() : openMenu();
    }

    toggleBtn.addEventListener("click", toggleMenu);
    nav.addEventListener("click", e => e.stopPropagation());
    document.addEventListener("click", closeMenu);
    nav.querySelectorAll("a").forEach(a => a.addEventListener("click", closeMenu));
  }

  const measurementId = "G-Q7RWQDS859";
  const consentKey = "taitcm-analytics-consent-v1";
  const analyticsDisabled = "ga-disable-" + measurementId;
  const deniedConsent = {
    analytics_storage: "denied",
    ad_storage: "denied",
    ad_user_data: "denied",
    ad_personalization: "denied"
  };
  const interactionEvents = new Set(["booking_click", "contact_form_success", "phone_click", "email_click"]);
  const lastLinkClick = new WeakMap();
  let consentChoice;
  let tagStarted = false;
  let bookingTracked = false;

  function readConsentChoice() {
    try {
      const value = localStorage.getItem(consentKey);
      if (value === "granted" || value === "denied") return value;
    } catch {
      // If preferences cannot be stored, consent applies only to this page.
    }
  }

  function startAnalytics() {
    if (tagStarted || consentChoice !== "granted") return;
    tagStarted = true;
    window[analyticsDisabled] = false;
    window.dataLayer = window.dataLayer || [];
    window.gtag = window.gtag || function () { window.dataLayer.push(arguments); };

    // The canonical excludes query parameters and fragments supplied by visitors.
    const pageLocation = document.querySelector('link[rel="canonical"]').href;
    window.gtag("consent", "default", deniedConsent);
    window.gtag("consent", "update", { ...deniedConsent, analytics_storage: "granted" });
    window.gtag("set", {
      ads_data_redaction: true,
      allow_google_signals: false,
      allow_ad_personalization_signals: false,
      page_location: pageLocation,
      page_referrer: ""
    });
    window.gtag("js", new Date());
    window.gtag("config", measurementId, { send_page_view: false });
    window.gtag("event", "page_view", { send_to: measurementId });

    const script = document.createElement("script");
    script.async = true;
    script.referrerPolicy = "no-referrer";
    script.src = "https://www.googletagmanager.com/gtag/js?id=" + measurementId;
    document.head.appendChild(script);
  }

  function trackInteraction(name, entryPoint) {
    if (!tagStarted || consentChoice !== "granted" || !interactionEvents.has(name)) return;
    const details = { send_to: measurementId, site_language: isEnglishPage() ? "en" : "de" };
    if (entryPoint) details.booking_entry = entryPoint;
    window.gtag("event", name, details);
  }

  function initInteractionTracking() {
    document.addEventListener("click", event => {
      if (!tagStarted || consentChoice !== "granted" || !(event.target instanceof Element)) return;
      const booking = event.target.closest('a[href="#termin"], #terminBtn button');
      if (booking) {
        // The hero CTA and the calendar button are two steps of the same intent.
        if (!bookingTracked) {
          bookingTracked = true;
          trackInteraction("booking_click", booking.matches("a") ? "hero" : "calendar");
        }
        return;
      }

      const link = event.target.closest('a[href^="tel:"], a[href^="mailto:"]');
      if (!link) return;
      const now = performance.now();
      if (now - (lastLinkClick.get(link) ?? -Infinity) < 1000) return;
      lastLinkClick.set(link, now);
      trackInteraction(link.getAttribute("href").startsWith("tel:") ? "phone_click" : "email_click");
    }, true);

    document.addEventListener("contact-form-success", event => {
      if (event.target === document.getElementById("kontaktForm")) {
        trackInteraction("contact_form_success");
      }
    });
  }

  function clearAnalyticsCookies() {
    const names = document.cookie.split(";").map(cookie => cookie.split("=")[0].trim());
    for (const name of names) {
      if (name !== "_ga" && name !== "_ga_Q7RWQDS859" && !/^_gcl_(?:au|aw|dc|gb|gs)$/.test(name)) continue;
      document.cookie = name + "=; Max-Age=0; Path=/";
      if (window.location.hostname === "taitcm.ch") {
        document.cookie = name + "=; Max-Age=0; Path=/; Domain=taitcm.ch";
      }
    }
  }

  function withdrawAnalytics() {
    window[analyticsDisabled] = true;
    clearAnalyticsCookies();
    // Discard the loaded Google script, including any destinations associated with it.
    window.location.reload();
  }

  function initConsent() {
    consentChoice = readConsentChoice();
    window[analyticsDisabled] = consentChoice !== "granted";
    if (consentChoice === "granted") startAnalytics();

    const en = isEnglishPage();
    const language = en ? {
      title: "Analytics settings",
      message: "With your permission, we use Google Analytics to measure visits and interactions. Booking and contact work without analytics.",
      privacy: "Privacy policy",
      deny: "Decline analytics",
      allow: "Allow analytics"
    } : {
      title: "Analyse-Einstellungen",
      message: "Mit Ihrer Zustimmung verwenden wir Google Analytics, um Seitenbesuche und Interaktionen zu messen. Terminbuchung und Kontakt funktionieren auch ohne Analyse.",
      privacy: "Datenschutzerklärung",
      deny: "Analyse ablehnen",
      allow: "Analyse erlauben"
    };
    const panel = document.createElement("section");
    panel.id = "analytics-settings";
    panel.className = "analytics-settings";
    panel.setAttribute("aria-label", language.title);
    panel.hidden = Boolean(consentChoice);
    panel.innerHTML = `
      <strong>${language.title}</strong>
      <p>${language.message} <a href="${en ? "./privacy.html" : "./datenschutz.html"}">${language.privacy}</a></p>
      <div>
        <button type="button" data-analytics-choice="denied">${language.deny}</button>
        <button type="button" data-analytics-choice="granted">${language.allow}</button>
      </div>`;
    document.body.appendChild(panel);
    let settingsTrigger;

    function applyChoice(choice) {
      consentChoice = choice;
      panel.hidden = true;
      if (choice === "granted") startAnalytics();
      else if (tagStarted) withdrawAnalytics();
      else clearAnalyticsCookies();
      settingsTrigger?.focus();
    }

    document.addEventListener("click", event => {
      if (!(event.target instanceof Element)) return;
      const opener = event.target.closest("[data-analytics-settings]");
      if (opener) {
        settingsTrigger = opener;
        panel.hidden = false;
        panel.querySelector("button").focus();
        return;
      }
      const button = event.target.closest("#analytics-settings [data-analytics-choice]");
      if (!button) return;
      const choice = button.dataset.analyticsChoice;
      try {
        localStorage.setItem(consentKey, choice);
      } catch {
        // Respect the choice even if the browser blocks local storage.
      }
      applyChoice(choice);
    });

    function syncConsent() {
      const choice = readConsentChoice();
      if (choice) applyChoice(choice);
      else if (tagStarted) {
        consentChoice = undefined;
        withdrawAnalytics();
      } else {
        consentChoice = undefined;
        panel.hidden = false;
      }
    }

    window.addEventListener("storage", event => {
      if (event.key === consentKey || event.key === null) syncConsent();
    });
    window.addEventListener("pageshow", event => {
      if (event.persisted) syncConsent();
    });
  }

  function initContactForm() {
    const form = document.getElementById("kontaktForm");
    if (!form) return;
    const submit = form.querySelector('button[type="submit"]');
    const status = form.querySelector(".form-status");
    const messages = isEnglishPage() ? {
      sent: "Your message has been sent successfully.",
      links: "Please remove links from your message.",
      captcha: "Please complete the security check. If unavailable, please call us.",
      failed: "Sending failed. Please try again or contact us by phone.",
      unknown: "Delivery could not be confirmed. Please call us before sending again."
    } : {
      sent: "Ihre Nachricht wurde erfolgreich gesendet.",
      links: "Bitte entfernen Sie Links aus Ihrer Nachricht.",
      captcha: "Bitte lösen Sie die Sicherheitsprüfung. Falls sie nicht verfügbar ist, rufen Sie uns bitte an.",
      failed: "Senden fehlgeschlagen. Bitte erneut versuchen oder uns anrufen.",
      unknown: "Der Versand konnte nicht bestätigt werden. Bitte rufen Sie uns vor einem erneuten Versand an."
    };

    function report(key) {
      status.classList.toggle("error", key !== "sent");
      status.textContent = messages[key];
      status.focus();
    }

    let pending = false;
    form.addEventListener("submit", async event => {
      event.preventDefault();
      if (pending) return;
      const data = new FormData(form);
      if (data.get("company")) return report("failed");
      if (/https?:\/\/|www\./i.test(data.get("message") || "")) return report("links");

      // Client feedback only. The form provider must verify this token server-side.
      if (form.querySelector(".h-captcha") && !data.get("h-captcha-response")) {
        return report("captcha");
      }

      pending = true;
      submit.disabled = true;
      status.textContent = "";
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 20000);
      let outcome = "unknown";
      try {
        const response = await fetch(form.action, {
          method: "POST", headers: { Accept: "application/json" }, body: data,
          signal: controller.signal
        });
        const result = await response.json();
        if (response.ok && result?.success === true) outcome = "sent";
        else if (result?.success === false) outcome = "failed";
      } catch {
        // An interrupted response does not establish whether delivery succeeded.
      } finally {
        clearTimeout(timer);
        pending = false;
        submit.disabled = false;
      }
      if (outcome === "sent") {
        form.dispatchEvent(new Event("contact-form-success", { bubbles: true }));
        form.reset();
      }
      report(outcome);
      try {
        window.hcaptcha?.reset();
      } catch {
        // Widget cleanup must never change the delivery result.
      }
    });
  }

  function initGallery() {
    const links = document.querySelectorAll("a[data-img]");
    if (!links.length || !window.HTMLDialogElement) return;
    const dialog = document.createElement("dialog");
    dialog.className = "lightbox";
    const close = document.createElement("button");
    close.type = "button";
    close.textContent = "×";
    close.setAttribute("aria-label", isEnglishPage() ? "Close" : "Schliessen");
    const image = new Image();
    dialog.append(close, image);
    document.body.append(dialog);
    close.addEventListener("click", () => dialog.close());
    dialog.addEventListener("click", event => {
      if (event.target === dialog) dialog.close();
    });
    let opener;
    dialog.addEventListener("close", () => {
      image.removeAttribute("src");
      opener.focus({ preventScroll: true });
    });
    links.forEach(link => link.addEventListener("click", event => {
      if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      opener = link;
      image.src = link.href;
      image.alt = link.querySelector("img").alt;
      dialog.setAttribute("aria-label", image.alt);
      dialog.showModal();
    }));
  }

  function initCalendar() {
    const trigger = document.getElementById("terminBtn");
    if (!trigger) return;
    const frame = document.getElementById("calendarIframe");
    trigger.hidden = false;
    trigger.querySelector("button").addEventListener("click", () => {
      frame.src = document.querySelector(".calendar-link").href;
      trigger.hidden = true;
      document.getElementById("terminFrame").hidden = false;
      frame.focus({ preventScroll: true });
      document.getElementById("termin").scrollIntoView();
    });
  }

  document.addEventListener("DOMContentLoaded", function () {
    initHeaderMenu();
    initCalendar();
    initGallery();
    initContactForm();
    initInteractionTracking();
    initConsent();
  });

})();
