'use strict';
const toggle = document.getElementById('enabled');
const status = document.getElementById('status');
const postToggle = document.getElementById('expandPosts');
const postStatus = document.getElementById('post-status');

function displayEnabled(value) {
  toggle.checked = value;
  status.textContent = value ? 'Enabled' : 'Disabled';
}

function displayPosts(value) {
  postToggle.checked = value;
  postStatus.textContent = value ? 'Enabled, visible posts only' : 'Off by default to prevent feed jumps';
}

chrome.storage.local.get({ enabled: true, expandPosts: false }, settings => {
  displayEnabled(settings.enabled !== false);
  displayPosts(settings.expandPosts === true);
});

toggle.addEventListener('change', () => {
  const enabled = toggle.checked;
  displayEnabled(enabled);
  chrome.storage.local.set({ enabled });
});

postToggle.addEventListener('change', () => {
  const expandPosts = postToggle.checked;
  displayPosts(expandPosts);
  chrome.storage.local.set({ expandPosts });
});
