/**
 * App — 配置台外壳：品牌头部、状态、语言 / 主题切换与 7 个功能 Tab。
 * 不使用 react-router，Tab 状态与 location.hash 双向同步。
 */

import { useEffect, useState } from "react";
import { useI18n } from "./i18n/useI18n.tsx";
import { useEKeysDevice } from "./hooks/useEKeysDevice";
import { ConnectButton } from "./components/settings/controls";
import { SettingsPanel } from "./panels/SettingsPanel";
import { KeymapPanel } from "./panels/KeymapPanel";
import { LightingPanel } from "./panels/LightingPanel";
import { AudioPanel } from "./panels/AudioPanel";
import { FirmwarePanel } from "./panels/FirmwarePanel";
import { LogPanel } from "./panels/LogPanel";
import { AboutPanel } from "./panels/AboutPanel";

const TABS = [
  "settings",
  "keymap",
  "lighting",
  "audio",
  "firmware",
  "log",
  "about",
] as const;

type TabId = (typeof TABS)[number];

function readHash(): TabId {
  const raw =
    typeof window !== "undefined"
      ? window.location.hash.replace(/^#\/?/, "")
      : "";
  return (TABS as readonly string[]).includes(raw) ? (raw as TabId) : "settings";
}

export default function App({ onMounted }: { onMounted?: () => void }) {
  const { t, lang, theme, toggleLang, toggleTheme } = useI18n();
  const device = useEKeysDevice();
  const [tab, setTab] = useState<TabId>(readHash);

  useEffect(() => {
    onMounted?.();
  }, [onMounted]);

  useEffect(() => {
    const onHashChange = () => setTab(readHash());
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, []);

  const selectTab = (next: TabId) => {
    setTab(next);
    if (window.location.hash !== `#${next}`) {
      window.history.replaceState(null, "", `#${next}`);
    }
  };

  const { phase, connected, supported, error, snapshot } = device;

  const statusState =
    phase === "connected"
      ? "ok"
      : phase === "connecting" || phase === "disconnecting"
        ? "busy"
        : error
          ? "err"
          : "idle";

  const statusLabel =
    phase === "connected"
      ? snapshot.info?.device_name || t("status.connected")
      : phase === "connecting"
        ? t("status.connecting")
        : phase === "disconnecting"
          ? t("status.disconnecting")
          : error
            ? t(`config.error.${error.kind}`) === `config.error.${error.kind}`
              ? t("config.error.unknown")
              : t(`config.error.${error.kind}`)
            : t("status.idle");

  const panel =
    tab === "settings" ? (
      <SettingsPanel device={device} />
    ) : tab === "keymap" ? (
      <KeymapPanel device={device} />
    ) : tab === "lighting" ? (
      <LightingPanel device={device} />
    ) : tab === "audio" ? (
      <AudioPanel device={device} />
    ) : tab === "firmware" ? (
      <FirmwarePanel device={device} />
    ) : tab === "log" ? (
      <LogPanel device={device} />
    ) : (
      <AboutPanel device={device} />
    );

  return (
    <div className="app-shell">
      <header className="app-header">
        <div className="app-header__inner">
          <button
            type="button"
            className="app-brand"
            onClick={() => selectTab("settings")}
            style={{ background: "none", border: 0, padding: 0 }}
          >
            <span className="app-brand__mark">E</span>
            <span className="app-brand__text">
              <span className="app-brand__name">EKEYS</span>
              <span className="app-brand__sub">{t("app.subtitle")}</span>
            </span>
          </button>

          <div className={`app-status app-status--${statusState}`}>
            <span className="app-status__dot" aria-hidden="true" />
            <span>{statusLabel}</span>
          </div>

          <div className="app-header__actions">
            <button
              type="button"
              className="app-icon-btn"
              onClick={toggleLang}
              title={t("app.langToggle")}
              aria-label={t("app.langToggle")}
            >
              {lang === "zh" ? "EN" : "中"}
            </button>
            <button
              type="button"
              className="app-icon-btn"
              onClick={toggleTheme}
              title={t("app.themeToggle")}
              aria-label={t("app.themeToggle")}
            >
              {theme === "dark" ? "☀" : "☾"}
            </button>
            <a
              className="app-icon-btn"
              href="https://github.com/endthemexai/EKeys"
              target="_blank"
              rel="noreferrer"
              title={t("app.github")}
              aria-label={t("app.github")}
            >
              <svg
                width="16"
                height="16"
                viewBox="0 0 16 16"
                fill="currentColor"
                aria-hidden="true"
              >
                <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27s1.36.09 2 .27c1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8" />
              </svg>
            </a>
            <ConnectButton
              phase={phase}
              supported={supported}
              connected={connected}
              onConnect={() => void device.connect()}
              onDisconnect={() => void device.disconnect()}
            />
          </div>
        </div>
      </header>

      <nav className="app-tabs" aria-label={t("app.title")}>
        <div className="app-tabs__inner">
          <div className="config-tabs" style={{ marginBottom: 0 }}>
            {TABS.map((id) => (
              <button
                key={id}
                type="button"
                className={`config-tabs__item ${tab === id ? "is-active" : ""}`}
                onClick={() => selectTab(id)}
                aria-current={tab === id ? "page" : undefined}
              >
                {t(`app.tabs.${id}`)}
              </button>
            ))}
          </div>
        </div>
      </nav>

      <main className="app-main">
        <div className="page--config">{panel}</div>
      </main>

      <footer className="app-footer">
        <div className="app-footer__inner">
          <span>{t("app.footer")}</span>
          <span className="mono">{t("app.footerProtocol")}</span>
        </div>
      </footer>
    </div>
  );
}
