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
