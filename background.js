// iPhone 15 Pro (iOS 17) の User-Agent
const IPHONE_UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1";

chrome.action.onClicked.addListener(async (tab) => {
  if (!tab.id) return;

  const ruleId = tab.id; // タブIDをルールIDとして使用

  // 既に適用済みかチェック
  const existingRules = await chrome.declarativeNetRequest.getSessionRules();
  const isApplied = existingRules.some(rule => rule.id === ruleId);

  if (!isApplied) {
    // 【ON】このタブからの通信だけ User-Agent を iPhone に書き換える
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
          tabIds: [tab.id] // ★ここがポイント：このタブID限定
        }
      }]
    });

    // 画面サイズ・タッチ操作等もモバイル風に偽装
    await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: () => {
        Object.defineProperty(navigator, 'userAgent', { get: () => "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1", configurable: true });
        Object.defineProperty(navigator, 'maxTouchPoints', { get: () => 5, configurable: true });
      }
    });

    // ページをリロードして反映
    chrome.tabs.reload(tab.id);
    chrome.action.setBadgeText({ tabId: tab.id, text: "ON" });
    chrome.action.setBadgeBackgroundColor({ tabId: tab.id, color: "#007AFF" });

  } else {
    // 【OFF】解除して元のPC表示に戻す
    await chrome.declarativeNetRequest.updateSessionRules({
      removeRuleIds: [ruleId]
    });

    chrome.tabs.reload(tab.id);
    chrome.action.setBadgeText({ tabId: tab.id, text: "" });
  }
});
