/**
 * AboutPanel — 应用说明、协议与浏览器要求。
 */

import { useI18n } from "../i18n/useI18n.tsx";
import type { EKeysDevice } from "../hooks/useEKeysDevice";
import { PanelHead } from "../components/settings/controls";

export function AboutPanel({ device }: { device: EKeysDevice }) {
  const { t } = useI18n();

  return (
    <section className="settings-panel">
      <PanelHead
        eyebrow={t("about.eyebrow")}
        title={t("about.title")}
        lede={t("about.lede")}
      />

      <div className="about-banner">
        <p className="eyebrow">{t("app.subtitle")}</p>
        <h2 className="mono">EKEYS / CONSOLE</h2>
        <p>{t("about.app.desc")}</p>
        <span className="about-card__badge about-card__badge--ok mono">
          {t("about.version")}
        </span>
      </div>

      <div className="about-grid">
        <div className="card about-card">
          <h2 className="settings-card__title">{t("about.protocol.title")}</h2>
          <p className="settings-card__hint">{t("about.protocol.desc")}</p>
          <dl className="about-card__list">
            <div>
              <dt>JSON</dt>
              <dd className="mono">{"{ cmd, seq, data }"}</dd>
            </div>
            <div>
              <dt>RESPONSE</dt>
              <dd className="mono">cmd | 0x80</dd>
            </div>
            <div>
              <dt>LINE</dt>
              <dd className="mono">≤ 6144 B</dd>
            </div>
          </dl>
        </div>

        <div className="card about-card">
          <h2 className="settings-card__title">{t("about.browser.title")}</h2>
          <p className="settings-card__hint">{t("about.browser.desc")}</p>
          <p className="about-card__badge about-card__badge--warn mono">
            USB VID 0x303A · 115200
          </p>
        </div>

        <div className="card about-card">
          <h2 className="settings-card__title">{t("about.features.title")}</h2>
          <ul className="about-card__list">
            <li>{t("about.features.1")}</li>
            <li>{t("about.features.2")}</li>
            <li>{t("about.features.3")}</li>
            <li>{t("about.features.4")}</li>
            <li>{t("about.features.5")}</li>
            <li>{t("about.features.6")}</li>
          </ul>
        </div>

        <div className="card about-card">
          <h2 className="settings-card__title">{t("about.links.title")}</h2>
          <ul className="about-card__list">
            <li>
              <a
                href="https://github.com/endthemexai/EKeys"
                target="_blank"
                rel="noreferrer"
              >
                {t("about.link.repo")} ↗
              </a>
            </li>
            <li>
              <a
                href="https://github.com/endthemexai/EKeys/blob/main/Firmware/desktop-app-protocol.md"
                target="_blank"
                rel="noreferrer"
              >
                {t("about.link.protocol")} ↗
              </a>
            </li>
          </ul>
          <p className="settings-card__hint">{t("app.footer")}</p>
        </div>
      </div>
    </section>
  );
}
