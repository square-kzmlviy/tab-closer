const NEW_TAB_URLS = ["chrome://newtab/", "chrome://new-tab-page/", "edge://newtab/"];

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

async function loadSettings() {
  return chrome.storage.sync.get(DEFAULT_SETTINGS);
}

function matchesAny(url, patterns) {
  return patterns.some((p) => url.includes(p));
}

function isNewTab(url) {
  return !url || NEW_TAB_URLS.some((u) => url.startsWith(u));
}

chrome.action.onClicked.addListener(async () => {
  const settings = await loadSettings();
  const allTabs = await chrome.tabs.query({});
  const tabsToCloseIds = new Set();

  // 1. 強制削除（パターン部分一致 + 空の新しいタブ）
  for (const tab of allTabs) {
    if (tab.id === undefined) continue;
    const url = tab.url || "";
    if (matchesAny(url, settings.forceClose) || isNewTab(url)) {
      tabsToCloseIds.add(tab.id);
    }
  }

  // 2. 重複URLのタブを閉じる（1つだけ残して他は全部消す）
  const keeperIds = new Set();
  const { duplicateIds, keepers } = getDuplicateTabIds(allTabs, tabsToCloseIds);
  for (const tabId of duplicateIds) {
    tabsToCloseIds.add(tabId);
  }
  for (const tabId of keepers) {
    keeperIds.add(tabId);
  }

  // 3. 保護タブ数 + keepCount を残すまで古い順に閉じる
  const survivingTabs = allTabs.filter((tab) => !tabsToCloseIds.has(tab.id));
  const protectedTabCount = survivingTabs.filter(
    (tab) => tab.pinned || tab.active || keeperIds.has(tab.id) || matchesAny(tab.url || "", settings.protect)
  ).length;

  const deletableTabs = survivingTabs.filter(
    (tab) =>
      !tab.pinned &&
      !tab.active &&
      !keeperIds.has(tab.id) &&
      !matchesAny(tab.url || "", settings.protect)
  );
  const excessCount = deletableTabs.length - settings.keepCount;

  if (excessCount > 0) {
    deletableTabs.sort((a, b) => (a.lastAccessed || 0) - (b.lastAccessed || 0));

    for (const tab of deletableTabs.slice(0, excessCount)) {
      if (tab.id !== undefined) {
        tabsToCloseIds.add(tab.id);
      }
    }
  }

  // 4. 削除実行
  const tabIds = [...tabsToCloseIds];
  if (tabIds.length > 0) {
    await chrome.tabs.remove(tabIds);
    showBadge(`-${tabIds.length}`, "#FF4D4D");
  } else {
    showBadge("0", "#808080");
  }

  // 5. なかったら開くタブ
  const remainingTabs = await chrome.tabs.query({});
  for (const rule of settings.autoOpen) {
    const exists = remainingTabs.some((tab) => (tab.url || "").includes(rule.pattern));
    if (exists) continue;

    // 1件目が不正URLで失敗しても後続のルールを止めない
    try {
      await chrome.tabs.create({ url: rule.url, active: false });
    } catch (error) {
      console.error("[tab-closer] タブを開けませんでした:", rule.url, error);
    }
  }
});

function pickKeeperTab(tabs) {
  return tabs.reduce((best, tab) => {
    if (!best) return tab;
    if (tab.active !== best.active) return tab.active ? tab : best;
    if (tab.pinned !== best.pinned) return tab.pinned ? tab : best;
    return (tab.lastAccessed || 0) >= (best.lastAccessed || 0) ? tab : best;
  });
}

function getDuplicateTabIds(allTabs, alreadyClosing) {
  const byUrl = new Map();

  for (const tab of allTabs) {
    if (!tab.url || alreadyClosing.has(tab.id)) continue;
    if (!byUrl.has(tab.url)) byUrl.set(tab.url, []);
    byUrl.get(tab.url).push(tab);
  }

  const duplicateIds = [];
  const keepers = [];
  for (const tabs of byUrl.values()) {
    if (tabs.length <= 1) continue;

    const keeper = pickKeeperTab(tabs);
    keepers.push(keeper.id);
    for (const tab of tabs) {
      if (tab.id === keeper.id || tab.pinned || tab.active) continue;
      if (tab.id !== undefined) duplicateIds.push(tab.id);
    }
  }
  return { duplicateIds, keepers };
}

async function updateTabCount() {
  const tabs = await chrome.tabs.query({});
  chrome.action.setBadgeText({ text: String(tabs.length) });
  chrome.action.setBadgeBackgroundColor({ color: "#4A90D9" });
}

chrome.tabs.onCreated.addListener(updateTabCount);
chrome.tabs.onRemoved.addListener(updateTabCount);
chrome.runtime.onStartup.addListener(updateTabCount);
chrome.runtime.onInstalled.addListener(updateTabCount);

function showBadge(text, color) {
  chrome.action.setBadgeText({ text: text });
  chrome.action.setBadgeBackgroundColor({ color: color });

  setTimeout(() => {
    updateTabCount();
  }, 3000);
}
