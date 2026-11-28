(() => {
  'use strict';

  // The right-hand job description is the primary, previously working use case.
  const JOB_ABOUT_SELECTOR = '[id^="JobDetails_AboutTheJob_"]';
  const JOB_EXPAND_SELECTOR = 'button[data-testid="expandable-text-button"]';
  const CONTROL_SELECTOR = 'button, [role="button"]';
  const EXCLUDED_AREAS = 'nav, [role="navigation"], [role="menu"], [role="menubar"], #global-nav';
  const POST_CONTAINER_SELECTOR = [
    '.feed-shared-update-v2',
    '.occludable-update',
    '[data-urn^="urn:li:activity:"]',
    '[data-urn^="urn:li:share:"]',
    '[data-id^="urn:li:activity:"]',
    '[data-view-name="feed-full-update"]',
    '[data-testid="feed-update-card"]',
    '.update-components-text',
    '.feed-shared-inline-show-more-text',
  ].join(', ');

  const TEXT_EXPAND_LABEL = /^(?:(?:\.{2,}|…|⋯)\s*)?(?:see|show|read)\s+more(?:\s+(?:text|description|content|post))?$|^(?:\.{2,}|…|⋯)\s*more$/i;
  const DESCRIPTION_LABEL = /^(?:click\s+to\s+)?(?:see|show|read)\s+more\s+(?:(?:of\s+)?(?:the\s+)?)?(?:description|post|text|content)$/i;
  const EXCLUDED_LABEL = /\b(?:comments?|replies|responses|jobs|results|people|profiles|posts|updates|notifications|messages|options|recommendations|matches|companies|opportunities|suggestions|connections|locations)\b/i;
  const DEBOUNCE_MS = 120;

  let enabled = false;
  let expandPosts = false;
  let scanTimer = null;
  // Do not re-click the same expander on every mutation or scroll event.
  const clickedSignatures = new WeakMap();

  function clean(value) {
    return (value || '')
      .replace(/[\u200B-\u200D\uFEFF]/g, '')
      .replace(/\u00a0/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function hasExpandLabel(button) {
    const labels = [
      button.innerText,
      button.textContent,
      button.getAttribute('aria-label'),
      button.getAttribute('title'),
    ];
    return labels.some(value => {
      const label = clean(value);
      return label && !EXCLUDED_LABEL.test(label) &&
        (TEXT_EXPAND_LABEL.test(label) || DESCRIPTION_LABEL.test(label));
    });
  }

  function isVisible(button) {
    if (!button.isConnected || button.disabled || button.getAttribute('aria-disabled') === 'true') return false;
    if (button.closest(EXCLUDED_AREAS)) return false;
    if (button.getAttribute('aria-expanded') === 'true') return false;
    if (button.getClientRects().length === 0) return false;
    const style = getComputedStyle(button);
    return style.display !== 'none' && style.visibility !== 'hidden';
  }

  function inViewport(button) {
    const rect = button.getBoundingClientRect();
    return rect.bottom > 0 && rect.top < window.innerHeight &&
      rect.right > 0 && rect.left < window.innerWidth;
  }

  function isPostPage() {
    const path = location.pathname;
    return /^\/(?:feed|posts)(?:\/|$)/.test(path) ||
      /^\/in\/[^/]+\/recent-activity(?:\/|$)/.test(path) ||
      /^\/company\/[^/]+\/(?:posts|updates)(?:\/|$)/.test(path);
  }

  function expanderType(button) {
    if (!isVisible(button)) return null;

    const jobAbout = button.closest(JOB_ABOUT_SELECTOR);
    const isJobDescription = jobAbout && button.matches(JOB_EXPAND_SELECTOR);
    if (isJobDescription && (hasExpandLabel(button) || button.getAttribute('aria-expanded') === 'false')) {
      return 'job';
    }

    if (!hasExpandLabel(button)) return null;

    if (button.closest(POST_CONTAINER_SELECTOR) || isPostPage()) {
      return 'post';
    }
    return 'other'; // E.g. a profile's About text.
  }

  function signature(button, type) {
    if (type === 'job') {
      const about = button.closest(JOB_ABOUT_SELECTOR);
      // The excerpt distinguishes jobs even if LinkedIn reuses the same button.
      // Its first characters remain stable when the description expands.
      return `job:${about?.id}:${clean(about?.textContent).slice(0, 100)}`;
    }
    if (type === 'post') {
      const post = button.closest(POST_CONTAINER_SELECTOR);
      const postId = post?.getAttribute('data-urn') || post?.getAttribute('data-id') || '';
      return `post:${postId}:${clean(post?.textContent || button.parentElement?.textContent).slice(0, 100)}`;
    }
    return `other:${clean(button.textContent)}`;
  }

  // Record both the page scroll and any scrollable parent (e.g. embedded feeds).
  function captureScroll(button) {
    const positions = [];
    const root = document.scrollingElement || document.documentElement;
    positions.push({ element: root, top: root.scrollTop, left: root.scrollLeft, page: true });
    for (let parent = button.parentElement; parent && parent !== root; parent = parent.parentElement) {
      if (parent.scrollHeight <= parent.clientHeight && parent.scrollWidth <= parent.clientWidth) continue;
      const style = getComputedStyle(parent);
      if (!/(?:auto|scroll|overlay)/.test(`${style.overflowY} ${style.overflowX}`)) continue;
      positions.push({ element: parent, top: parent.scrollTop, left: parent.scrollLeft, page: false });
    }
    return positions;
  }

  function restoreScroll(positions) {
    for (const { element, top, left, page } of positions) {
      if (!element.isConnected) continue;
      if (element.scrollTop === top && element.scrollLeft === left) continue;
      if (page) {
        window.scrollTo({ top, left, behavior: 'instant' });
      } else {
        element.scrollTop = top;
        element.scrollLeft = left;
      }
    }
  }

  function clickWithoutJump(button) {
    const positions = captureScroll(button);
    let userIntervened = false;
    const cancel = () => { userIntervened = true; };
    const events = ['wheel', 'touchstart', 'keydown', 'pointerdown'];
    for (const event of events) window.addEventListener(event, cancel, { capture: true, passive: true });
    const cleanup = () => {
      for (const event of events) window.removeEventListener(event, cancel, true);
    };

    try {
      button.click();
    } finally {
      if (!userIntervened) restoreScroll(positions);
      // LinkedIn sometimes adjusts scroll after its click handler, during layout.
      // Restore for two frames only, unless the user starts scrolling themselves.
      requestAnimationFrame(() => {
        if (!userIntervened) restoreScroll(positions);
        requestAnimationFrame(() => {
          if (!userIntervened) restoreScroll(positions);
          cleanup();
        });
      });
    }
  }

  function scan() {
    scanTimer = null;
    if (!enabled) return;

    for (const button of document.querySelectorAll(CONTROL_SELECTOR)) {
      const type = expanderType(button);
      if (!type || (type === 'post' && !expandPosts)) continue;

      // Expand posts (and other non-job content) only when the "more" link is
      // on-screen. Expanding off-screen posts is what moved the feed unexpectedly.
      if (type !== 'job' && !inViewport(button)) continue;

      const key = signature(button, type);
      if (clickedSignatures.get(button) === key) continue;
      clickedSignatures.set(button, key);
      if (type === 'post') clickWithoutJump(button);
      else button.click();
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

  // LinkedIn changes jobs and posts without a full page navigation.
  window.addEventListener('pageshow', scheduleScan);
  window.addEventListener('scroll', scheduleScan, { passive: true, capture: true });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) scheduleScan();
  });

  chrome.storage.local.get({ enabled: true, expandPosts: false }, settings => {
    enabled = settings.enabled !== false;
    expandPosts = settings.expandPosts === true;
    scheduleScan();
  });

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    if (changes.enabled) enabled = changes.enabled.newValue !== false;
    if (changes.expandPosts) expandPosts = changes.expandPosts.newValue === true;
    if (!enabled && scanTimer !== null) {
      clearTimeout(scanTimer);
      scanTimer = null;
    }
    if (enabled) scheduleScan();
  });
})();
