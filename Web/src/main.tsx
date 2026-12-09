import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import { I18nProvider } from "./i18n/useI18n.tsx";
// 注册 <esp-web-install-button> 自定义元素（烧录页一键烧录入口）。
import "esp-web-tools/dist/web/install-button";
import "./styles/index.css";

/** React 挂载后淡出启动骨架，避免首屏白闪。 */
function hideBootSplash() {
  const boot = document.getElementById("boot");
  if (!boot) return;
  boot.classList.add("is-hidden");
  window.setTimeout(() => boot.remove(), 350);
}

const rootEl = document.getElementById("root");
if (!rootEl) throw new Error("Missing #root element");

ReactDOM.createRoot(rootEl).render(
  <React.StrictMode>
    <I18nProvider>
      <App onMounted={hideBootSplash} />
    </I18nProvider>
  </React.StrictMode>,
);
