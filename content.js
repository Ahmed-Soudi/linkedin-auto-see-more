(() => {
  'use strict';

  const JOB_ABOUT_SELECTOR = '[id^="JobDetails_AboutTheJob_"]';
  const JOB_EXPAND_SELECTOR = 'button[data-testid="expandable-text-button"]';
  const CONTROL_SELECTOR = 'button, [role="button"]';
  const HEADING_SELECTOR = 'h1, h2, h3, h4, [role="heading"]';
  const EXCLUDED_AREAS = 'nav, [role="navigation"], [role="menu"], [role="menubar"], #global-nav';
  const POST_CONTAINER_SELECTOR = [
    '.feed-shared-update-v2', '.occludable-update',
    '[data-urn^="urn:li:activity:"]', '[data-urn^="urn:li:share:"]',
    '[data-id^="urn:li:activity:"]', '[data-id^="urn:li:share:"]',
    '[data-view-name="feed-full-update"]', '[data-testid="feed-update-card"]',
    '.update-components-text', '.feed-shared-inline-show-more-text',
    'article[data-urn]',
  ].join(', ');

  const TEXT_EXPAND_LABEL = /^(?:(?:\.{2,}|…|⋯)\s*)?(?:see|show|read)\s+more(?:\s+(?:text|description|content|post))?$|^(?:\.{2,}|…|⋯)\s*more$/i;
  const DESCRIPTION_LABEL = /^(?:click\s+to\s+)?(?:see|show|read)\s+more\s+(?:(?:of\s+)?(?:the\s+)?)?(?:description|post|text|content)$/i;
  const EXCLUDED_LABEL = /\b(?:comments?|replies|responses|jobs|results|people|profiles|posts|updates|notifications|messages|options|recommendations|matches|companies|opportunities|suggestions|connections|locations)\b/i;
  const DEBOUNCE_MS = 120;

  let enabled = false;
  let expandPosts = false;
  let scanTimer = null;
  const clicked = new WeakMap();
  const unclamped = new WeakSet();

  function clean(text) {
    return (text || '')
      .replace(/[\u200B-\u200D\uFEFF]/g, '')
      .replace(/\u00a0/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function labelledExpander(element) {
    return [element.innerText, element.textContent,
      element.getAttribute('aria-label'), element.getAttribute('title')]
      .some(value => {
        const label = clean(value);
        return label && !EXCLUDED_LABEL.test(label) &&
          (TEXT_EXPAND_LABEL.test(label) || DESCRIPTION_LABEL.test(label));
      });
  }

  function isVisible(element) {
    if (!element.isConnected || element.disabled || element.getAttribute('aria-disabled') === 'true') return false;
    if (element.closest(EXCLUDED_AREAS)) return false;
    if (element.getAttribute('aria-expanded') === 'true') return false;
    if (!element.getClientRects().length) return false;
    const style = getComputedStyle(element);
    return style.display !== 'none' && style.visibility !== 'hidden';
  }

  function inViewport(element) {
    const rect = element.getBoundingClientRect();
    return rect.bottom > 0 && rect.top < window.innerHeight &&
      rect.right > 0 && rect.left < window.innerWidth;
  }

  function isCompanyPage() {
    return /^\/company\/[^/]+(?:\/(?:home|about))?\/?$/i.test(location.pathname);
  }

  function isCompanyHome() {
    return /^\/company\/[^/]+(?:\/home)?\/?$/i.test(location.pathname);
  }

  function isPostPage() {
    const path = location.pathname;
    return /^\/(?:feed|posts)(?:\/|$)/.test(path) ||
      /^\/in\/[^/]+\/recent-activity(?:\/|$)/.test(path) ||
      /^\/company\/[^/]+\/(?:posts|updates)(?:\/|$)/.test(path);
  }

  function isProfilePage() {
    return /^\/in\/[^/]+\/?$/.test(location.pathname);
  }

  // A 'See more' link is not necessarily a text expander. Some LinkedIn
  // controls open a post or navigate to another tab. Never auto-click those.
  function isInlineButton(button, scope) {
    if (!button.matches('button') || button.closest('a[href], [role="link"]')) return false;
    if (button.hasAttribute('href') || button.hasAttribute('formaction')) return false;
    if (button.matches('[data-testid="expandable-text-button"]')) return true;
    const controls = button.getAttribute('aria-controls');
    if (controls) {
      const target = document.getElementById(controls);
      if (target && (!scope || scope.contains(target))) return true;
    }
    if (button.getAttribute('aria-expanded') === 'false') return true;
    // LinkedIn's inline feed text controls sometimes lack aria-expanded.
    return Boolean(button.closest('.feed-shared-inline-show-more-text, .update-components-text, .feed-shared-text'));
  }

  function hasOverviewHeading(section) {
    return [...section.querySelectorAll(HEADING_SELECTOR)]
      .some(h => clean(h.textContent).toLowerCase() === 'overview');
  }

  // Keep the section narrow. Never mistake 'Page posts' / recommendations
  // for the Overview card, even when they are on the same Home page.
  function overviewCard() {
    if (!isCompanyPage()) return null;
    for (const heading of document.querySelectorAll(HEADING_SELECTOR)) {
      if (clean(heading.textContent).toLowerCase() !== 'overview') continue;
      if (heading.closest(POST_CONTAINER_SELECTOR)) continue;
      let node = heading.parentElement;
      for (let depth = 0; node && depth < 6; depth++, node = node.parentElement) {
        const content = clean(node.textContent);
        if (content.length < 100) continue;
        if (!hasOverviewHeading(node)) continue;
        const headings = [...node.querySelectorAll(HEADING_SELECTOR)];
        if (headings.some(h => /^(?:page posts|people also follow|jobs|recent posts)$/i.test(clean(h.textContent)))) break;
        return node;
      }
    }
    return null;
  }

  // The company's Home > Overview card has its own "Show all" action.
  // Unlike post previews, this link may navigate to the company's About tab.
  // Only use the action inside the Overview card, never a sidebar or a post.
  function companyOverviewShowAll() {
    if (!isCompanyHome()) return null;

    for (const heading of document.querySelectorAll(HEADING_SELECTOR)) {
      if (clean(heading.textContent).toLowerCase() !== 'overview') continue;
      if (heading.closest(POST_CONTAINER_SELECTOR + ', aside, [role="complementary"]')) continue;

      let node = heading.parentElement;
      for (let depth = 0; node && depth < 8; depth++, node = node.parentElement) {
        if (node.matches('main, body, html') ||
            node.closest(POST_CONTAINER_SELECTOR + ', aside, [role="complementary"]')) break;

        // Stop before reaching a parent containing other cards, such as
        // "Page posts" or the sidebar's "People also follow" recommendations.
        const headings = [...node.querySelectorAll(HEADING_SELECTOR)];
        if (headings.some(h => h !== heading &&
            /^(?:page posts|people also follow|jobs|recent posts|people also viewed|suggested pages)$/i.test(clean(h.textContent)))) break;

        for (const control of node.querySelectorAll('button, a[href], [role="button"]')) {
          if (!isVisible(control) || control.closest(POST_CONTAINER_SELECTOR)) continue;
          const label = clean(control.innerText || control.textContent || control.getAttribute('aria-label'))
            .replace(/[\s→➔➜➝➡›»]+$/gu, '').trim().toLowerCase();
          if (label !== 'show all') continue;
          // Do not follow a "Show all" link that points to an unrelated page,
          // such as an activity/post feed. A real company About link is safe.
          const link = control.matches('a[href]') ? control : control.closest('a[href]');
          if (link) {
            const href = link.getAttribute('href') || '';
            const aboutPath = location.pathname.replace(/\/(?:home)\/?$/i, '').replace(/\/$/, '') + '/about';
            const target = new URL(href, location.href);
            if (target.origin !== location.origin || target.pathname.replace(/\/$/, '') !== aboutPath) continue;
          }
          return control;
        }
      }
    }
    return null;
  }

  function profileAboutCard() {
    if (!isProfilePage()) return null;
    for (const heading of document.querySelectorAll(HEADING_SELECTOR)) {
      if (clean(heading.textContent).toLowerCase() !== 'about') continue;
      let node = heading.parentElement;
      for (let depth = 0; node && depth < 5; depth++, node = node.parentElement) {
        if (clean(node.textContent).length > 100 && node.querySelector(CONTROL_SELECTOR)) return node;
      }
    }
    return null;
  }

  // Company Overview text is sometimes CSS line-clamped. Reveal text
  // inline when possible, in addition to the dedicated "Show all" action.
  function expandClampedOverview(card) {
    if (!card) return;
    for (const element of card.querySelectorAll('p, span, div')) {
      if (unclamped.has(element) || clean(element.textContent).length < 80) continue;
      if (element.closest(POST_CONTAINER_SELECTOR)) continue;
      const style = getComputedStyle(element);
      const lines = style.webkitLineClamp || style.getPropertyValue('-webkit-line-clamp');
      const isClamped = Boolean(lines && lines !== 'none' && lines !== 'unset' && lines !== '0');
      const isClipped = (style.overflowY === 'hidden' || style.overflow === 'hidden') &&
        element.scrollHeight > element.clientHeight + 3;
      if (!isClamped && !isClipped) continue;
      unclamped.add(element);
      element.style.setProperty('-webkit-line-clamp', 'unset', 'important');
      element.style.setProperty('max-height', 'none', 'important');
      element.style.setProperty('height', 'auto', 'important');
      element.style.setProperty('overflow', 'visible', 'important');
    }
  }

  function typeOfExpander(button, companyCard, profileCard) {
    if (!isVisible(button)) return null;
    if (button.matches(JOB_EXPAND_SELECTOR) && button.closest(JOB_ABOUT_SELECTOR) &&
        (labelledExpander(button) || button.getAttribute('aria-expanded') === 'false')) return 'job';

    // Do not click buttons on the generic page: v1.2 accidentally clicked
    // a company's first post while 'Expand posts' was OFF.
    if (!labelledExpander(button)) return null;
    if (companyCard?.contains(button) || profileCard?.contains(button)) {
      return isInlineButton(button, companyCard?.contains(button) ? companyCard : profileCard) ? 'about' : null;
    }
    if (button.closest(POST_CONTAINER_SELECTOR) || isPostPage()) {
      return expandPosts && isInlineButton(button) ? 'post' : null;
    }
    return null;
  }

  // Preserve the current document and nested panel positions while expanding
  // text. LinkedIn can scroll its right-hand Jobs details pane after a job
  // description expands, so job clicks need a longer restoration window.
  // User-initiated scrolling always cancels restoration immediately.
  function clickWithoutJump(button, isJob = false) {
    const positions = [];
    const root = document.scrollingElement || document.documentElement;
    positions.push({ element: root, top: root.scrollTop, left: root.scrollLeft, page: true });
    for (let parent = button.parentElement; parent && parent !== root; parent = parent.parentElement) {
      if (parent.scrollHeight <= parent.clientHeight && parent.scrollWidth <= parent.clientWidth) continue;
      const style = getComputedStyle(parent);
      if (!/(?:auto|scroll|overlay)/.test(`${style.overflowY} ${style.overflowX}`)) continue;
      positions.push({ element: parent, top: parent.scrollTop, left: parent.scrollLeft, page: false });
    }

    let active = true;
    const events = ['wheel', 'touchstart', 'keydown', 'pointerdown'];
    const cleanup = () => {
      if (!active) return;
      active = false;
      for (const type of events) window.removeEventListener(type, cleanup, true);
    };
    for (const type of events) window.addEventListener(type, cleanup, { capture: true, passive: true });

    const restore = () => {
      if (!active) return;
      for (const { element, top, left, page } of positions) {
        if (!element.isConnected || (element.scrollTop === top && element.scrollLeft === left)) continue;
        if (page) window.scrollTo({ top, left, behavior: 'instant' });
        else { element.scrollTop = top; element.scrollLeft = left; }
      }
    };

    // Two frames suffice for ordinary inline text. Jobs may rerender their
    // scrollable details pane across several frames and trigger a late scroll.
    // Restore through that short transition, never past real user input.
    const framesToRestore = isJob ? 18 : 2;
    const nextFrame = (remaining) => {
      if (!active) return;
      if (remaining === 0) { cleanup(); return; }
      requestAnimationFrame(() => {
        restore();
        nextFrame(remaining - 1);
      });
    };

    try { button.click(); } finally {
      restore();
      nextFrame(framesToRestore);
    }
  }

  function scan() {
    scanTimer = null;
    if (!enabled) return;

    const companyCard = overviewCard();
    const profileCard = profileAboutCard();
    expandClampedOverview(companyCard);

    // Clicking the *specific* Home Overview "Show all" is intentionally
    // allowed, even when LinkedIn uses it to open the full About tab.
    // It is independent of the optional "Expand posts" setting.
    const overviewShowAll = companyOverviewShowAll();
    if (overviewShowAll && !clicked.has(overviewShowAll)) {
      clicked.set(overviewShowAll, 'company-home-overview-show-all');
      overviewShowAll.click();
      // A click may navigate in LinkedIn's SPA; stop scanning the old DOM.
      return;
    }

    for (const button of document.querySelectorAll(CONTROL_SELECTOR)) {
      const type = typeOfExpander(button, companyCard, profileCard);
      if (!type || (type === 'post' && !inViewport(button))) continue;
      const key = type === 'job'
        ? `job:${button.closest(JOB_ABOUT_SELECTOR)?.id}:${clean(button.closest(JOB_ABOUT_SELECTOR)?.textContent).slice(0, 100)}`
        : `${type}:${clean(button.getAttribute('aria-label') || button.textContent)}`;
      if (clicked.get(button) === key) continue;
      clicked.set(button, key);
      // Never let auto-expanding 'About the job' move the page or job pane.
      clickWithoutJump(button, type === 'job');
    }
  }

  function scheduleScan() {
    if (!enabled || scanTimer !== null) return;
    scanTimer = setTimeout(scan, DEBOUNCE_MS);
  }

  const observer = new MutationObserver(scheduleScan);
  observer.observe(document.documentElement, {
    childList: true,
    subtree: true,
    characterData: true,
    attributes: true,
    attributeFilter: ['class', 'style', 'hidden', 'aria-label', 'aria-expanded', 'data-testid'],
  });

  window.addEventListener('pageshow', scheduleScan);
  window.addEventListener('scroll', scheduleScan, { passive: true, capture: true });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) scheduleScan(); });

  chrome.storage.local.get({ enabled: true, expandPosts: false }, settings => {
    enabled = settings.enabled !== false;
    expandPosts = settings.expandPosts === true;
    scheduleScan();
  });

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    if (changes.enabled) enabled = changes.enabled.newValue !== false;
    if (changes.expandPosts) expandPosts = changes.expandPosts.newValue === true;
    if (!enabled && scanTimer !== null) { clearTimeout(scanTimer); scanTimer = null; }
    if (enabled) scheduleScan();
  });
})();
