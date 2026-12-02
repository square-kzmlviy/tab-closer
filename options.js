const DEFAULT_SETTINGS = {
  forceClose: ["slack.com"],
  protect: ["localhost:"],
  autoOpen: [
    {
      pattern: "atlassian.net/jira/",
      url: "https://example.atlassian.net/jira/your-work",
    },
  ],
  keepCount: 12,
};

function createAutoOpenRow(pattern = "", url = "") {
  const row = document.createElement("div");
  row.className = "auto-open-item";

  const patternInput = document.createElement("input");
  patternInput.type = "text";
  patternInput.placeholder = "例: atlassian.net/jira/";
  patternInput.value = pattern;
  patternInput.dataset.field = "pattern";

  const urlInput = document.createElement("input");
  urlInput.type = "text";
  urlInput.placeholder = "例: https://...";
  urlInput.value = url;
  urlInput.dataset.field = "url";

  const deleteBtn = document.createElement("button");
  deleteBtn.className = "btn-icon delete";
  deleteBtn.textContent = "×";
  deleteBtn.addEventListener("click", () => row.remove());

  row.appendChild(patternInput);
  row.appendChild(urlInput);
  row.appendChild(deleteBtn);

  document.getElementById("autoOpenList").appendChild(row);
}

function loadSettings() {
  chrome.storage.sync.get(DEFAULT_SETTINGS, (settings) => {
    document.getElementById("forceClose").value = settings.forceClose.join("\n");
    document.getElementById("protect").value = settings.protect.join("\n");
    document.getElementById("keepCount").value = settings.keepCount;

    const list = document.getElementById("autoOpenList");
    list.innerHTML = "";
    for (const item of settings.autoOpen) {
      createAutoOpenRow(item.pattern, item.url);
    }
  });
}

function parseLines(text) {
  return text
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
}

// スキームのないURLは chrome.tabs.create が拒否するため補う
function normalizeUrl(url) {
  if (!url || /^[a-z][a-z0-9+.-]*:/i.test(url)) return url;
  return `https://${url}`;
}

function saveSettings() {
  const rows = document.querySelectorAll("#autoOpenList .auto-open-item");
  const autoOpen = [];
  for (const row of rows) {
    const pattern = row.querySelector('[data-field="pattern"]').value.trim();
    const url = normalizeUrl(row.querySelector('[data-field="url"]').value.trim());
    if (pattern && url) {
      autoOpen.push({ pattern, url });
    }
  }

  const settings = {
    forceClose: parseLines(document.getElementById("forceClose").value),
    protect: parseLines(document.getElementById("protect").value),
    autoOpen,
    keepCount: parseInt(document.getElementById("keepCount").value, 10) || 12,
  };

  chrome.storage.sync.set(settings, () => {
    loadSettings();
    const status = document.getElementById("saveStatus");
    status.classList.add("show");
    setTimeout(() => status.classList.remove("show"), 2000);
  });
}

document.getElementById("save").addEventListener("click", saveSettings);
document.getElementById("addAutoOpen").addEventListener("click", () => createAutoOpenRow());
document.addEventListener("DOMContentLoaded", loadSettings);
