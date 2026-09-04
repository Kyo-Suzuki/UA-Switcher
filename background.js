const IPHONE_UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1";

const activeTabIds = new Set();
const tabToRuleIdMap = new Map();

function updateTabBadge(tabId) {
  if (!tabId) return;
  if (activeTabIds.has(tabId)) {
    chrome.action.setBadgeText({ tabId: tabId, text: "iOS" });
    chrome.action.setBadgeBackgroundColor({ tabId: tabId, color: "#FF3B30" });
  } else {
    chrome.action.setBadgeText({ tabId: tabId, text: "" });
  }
}

async function getUniqueRuleId() {
  const existingRules = await chrome.declarativeNetRequest.getSessionRules();
  const usedIds = new Set(existingRules.map(r => r.id));
  let id = 1;
  while (usedIds.has(id)) { id++; }
  return id;
}

async function enableIphoneMode(tabId) {
  activeTabIds.add(tabId);
  await disableIphoneMode(tabId);
  activeTabIds.add(tabId);

  const ruleId = await getUniqueRuleId();
  tabToRuleIdMap.set(tabId, ruleId);

  await chrome.declarativeNetRequest.updateSessionRules({
    addRules: [{
      id: ruleId,
      priority: 1,
      action: {
        type: "modifyHeaders",
        requestHeaders: [{
          header: "User-Agent",
          operation: "set",
          value: IPHONE_UA
        }]
      },
      condition: {
        tabIds: [tabId],
        resourceTypes: [
          "main_frame", "sub_frame", "stylesheet", "script", 
          "image", "font", "object", "xmlhttprequest", "ping", 
          "csp_report", "media", "websocket", "other"
        ]
      }
    }]
  });

  updateTabBadge(tabId);
}

async function disableIphoneMode(tabId) {
  activeTabIds.delete(tabId);
  const ruleId = tabToRuleIdMap.get(tabId);
  if (ruleId) {
    try {
      await chrome.declarativeNetRequest.updateSessionRules({
        removeRuleIds: [ruleId]
      });
    } catch (e) {}
    tabToRuleIdMap.delete(tabId);
  }
  updateTabBadge(tabId);
}

// アイコンクリック切り替え
chrome.action.onClicked.addListener(async (tab) => {
  if (!tab.id) return;
  if (activeTabIds.has(tab.id)) {
    await disableIphoneMode(tab.id);
  } else {
    await enableIphoneMode(tab.id);
  }
  chrome.tabs.reload(tab.id);
});

// content.js からの判定問い合わせに応答
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.action === "checkIphoneMode" && sender.tab) {
    sendResponse({ isIphone: activeTabIds.has(sender.tab.id) });
  }
  return true;
});

// イベント監視
chrome.tabs.onActivated.addListener((activeInfo) => {
  updateTabBadge(activeInfo.tabId);
});

chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  updateTabBadge(tabId);
});

chrome.tabs.onCreated.addListener(async (newTab) => {
  if (!newTab.openerTabId || newTab.pendingUrl === "chrome://newtab/" || newTab.url === "chrome://newtab/") {
    return;
  }
  if (activeTabIds.has(newTab.openerTabId)) {
    await enableIphoneMode(newTab.id);
  }
});

chrome.tabs.onRemoved.addListener((tabId) => {
  if (activeTabIds.has(tabId)) {
    disableIphoneMode(tabId);
  }
});
