const IPHONE_UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1";

// バックグラウンドにこのタブがiOSモードか問い合わせる
chrome.runtime.sendMessage({ action: "checkIphoneMode" }, (response) => {
  if (response && response.isIphone) {
    applyIphoneScript();
  }
});

function applyIphoneScript() {
  const code = `
    (() => {
      const ua = "${IPHONE_UA}";
      const defineProp = (obj, prop, val) => {
        try {
          Object.defineProperty(obj, prop, { get: () => val, configurable: true });
        } catch (e) {}
      };
      defineProp(navigator, 'userAgent', ua);
      defineProp(navigator, 'appVersion', ua.replace('Mozilla/', ''));
      defineProp(navigator, 'platform', 'iPhone');
      defineProp(navigator, 'maxTouchPoints', 5);
      if (navigator.userAgentData) {
        defineProp(navigator, 'userAgentData', undefined);
      }
    })();
  `;

  const script = document.createElement('script');
  script.textContent = code;
  (document.head || document.documentElement).appendChild(script);
  script.remove();
}
