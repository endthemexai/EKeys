/**
 * FlashPanel — 固件信息、ESP Web Tools 一键烧录与 USB 下载模式。
 *
 * 面向全新空板的首次烧录：通过 <esp-web-install-button>（esptool-js）
 * 在浏览器里写入 bootloader / 分区表 / otadata / 固件 / SPIFFS 全部镜像。
 * 已有固件的日常升级走 OTA（协议 0x0B 能力保留，UI 暂不开放）。
 *
 * 镜像文件由 `npm run sync:firmware` 从 Firmware/.pio 构建产物同步到
 * public/firmware/，与 manifest.json 一同随站点发布。
 */

import { useEffect, useState } from "react";
import { useI18n } from "../i18n/useI18n.tsx";
import type { EKeysDevice } from "../hooks/useEKeysDevice";
import { PanelHead, SwitchRow, ErrorBanner } from "../components/settings/controls";
import { ConfirmDialog } from "../components/ConfirmDialog";

// 解析为绝对地址：既是 fetch 目标，也用于解析 manifest 里的相对镜像路径。
const MANIFEST_URL = new URL(
  `${import.meta.env.BASE_URL}firmware/manifest.json`,
  window.location.href,
).toString();

// 与 manifest.json / partitions-16MB.csv 保持一致的写入镜像清单
const FLASH_PARTS: { name: string; detail: string }[] = [
  { name: "BOOTLOADER", detail: "0x00000" },
  { name: "PARTITIONS", detail: "0x08000" },
  { name: "OTADATA", detail: "0x0E000" },
  { name: "APP", detail: "0x20000 · 3 MB" },
  { name: "SPIFFS", detail: "0x620000 · 3.875 MB" },
];

type Readiness = "checking" | "ready" | "missing" | "unsupported";

async function checkReadiness(): Promise<Readiness> {
  if (typeof navigator === "undefined" || !("serial" in navigator)) {
    return "unsupported";
  }
  try {
    const res = await fetch(MANIFEST_URL);
    if (!res.ok) return "missing";
    const manifest = (await res.json()) as {
      builds?: { parts?: { path: string }[] }[];
    };
    const paths =
      manifest.builds?.[0]?.parts?.map((p) => new URL(p.path, MANIFEST_URL)) ??
      [];
    if (paths.length === 0) return "missing";
    for (const url of paths) {
      const head = await fetch(url, { method: "HEAD" });
      if (!head.ok) return "missing";
    }
    return "ready";
  } catch {
    return "missing";
  }
}

export function FlashPanel({ device }: { device: EKeysDevice }) {
  const { t } = useI18n();
  const { connected, error, snapshot } = device;
  const firmware = snapshot.firmware;
  const info = snapshot.info;

  const [readiness, setReadiness] = useState<Readiness>("checking");
  const [erase, setErase] = useState(false);
  const [downloadConfirm, setDownloadConfirm] = useState(false);
  const [downloadBusy, setDownloadBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [warn, setWarn] = useState(false);

  useEffect(() => {
    let alive = true;
    void checkReadiness().then((r) => {
      if (alive) setReadiness(r);
    });
    return () => {
      alive = false;
    };
  }, []);

  const startDownloadMode = async () => {
    setDownloadConfirm(false);
    setDownloadBusy(true);
    setMessage("");
    setWarn(false);
    try {
      await device.enterDownloadMode();
      setMessage(t("firmware.download.done"));
    } catch (e) {
      setWarn(true);
      setMessage(e instanceof Error ? e.message : String(e));
    } finally {
      setDownloadBusy(false);
    }
  };

  // 烧录工具需要独占串口，与配置台的 Web Serial 连接互斥。
  const statusTone =
    readiness === "ready" && !connected
      ? "flash-status--ok"
      : readiness === "checking"
        ? "flash-status--busy"
        : "flash-status--warn";

  return (
    <section className="settings-panel">
      <PanelHead
        eyebrow={t("flash.eyebrow")}
        title={t("flash.title")}
        lede={t("flash.lede")}
        right={
          <div className="firmware-actions">
            <span className={`flash-status ${statusTone}`}>
              {t(`flash.status.${readiness}`)}
            </span>
            <button
              type="button"
              className="btn btn--ghost"
              disabled={!connected}
              onClick={() => void device.refreshFirmware()}
            >
              {t("common.refresh")}
            </button>
          </div>
        }
      />

      {error && <ErrorBanner error={error} />}
      {message && (
        <p className={`app-note ${warn ? "app-note--warn" : ""}`}>{message}</p>
      )}

      <div className="card settings-card">
        <h2 className="settings-card__title">{t("firmware.info.title")}</h2>
        <dl className="app-kv">
          <div>
            <dt>{t("firmware.version")}</dt>
            <dd className="mono">
              {firmware?.version || info?.firmware_version || "—"}
            </dd>
          </div>
          <div>
            <dt>{t("firmware.device")}</dt>
            <dd className="mono">{firmware?.device || info?.device_name || "—"}</dd>
          </div>
          <div>
            <dt>{t("firmware.build")}</dt>
            <dd className="mono">
              {firmware?.build_date
                ? `${firmware.build_date} ${firmware.build_time}`
                : "—"}
            </dd>
          </div>
          <div>
            <dt>{t("firmware.protocol")}</dt>
            <dd className="mono">
              {firmware
                ? `${firmware.protocol_version}.${firmware.protocol_minor}`
                : info
                  ? `${info.protocol_version}.${info.protocol_minor}`
                  : "—"}
            </dd>
          </div>
        </dl>
      </div>

      <div className="settings-panel__grid">
        <div className="card settings-card">
          <h2 className="settings-card__title">{t("flash.start.title")}</h2>
          <p className="settings-card__hint">{t("flash.start.hint")}</p>

          {readiness === "missing" && (
            <p className="app-note app-note--warn">{t("flash.missing")}</p>
          )}
          {readiness === "unsupported" && (
            <p className="app-note app-note--warn">{t("flash.unsupported")}</p>
          )}
          {connected && (
            <p className="app-note app-note--warn">{t("flash.disconnectHint")}</p>
          )}

          {readiness !== "unsupported" && readiness !== "missing" && (
            <SwitchRow
              label={t("flash.erase")}
              hint={t("flash.erase.hint")}
              checked={erase}
              disabled={connected}
              onChange={setErase}
            />
          )}

          <div className="firmware-actions">
            {readiness === "ready" &&
              (connected ? (
                <button type="button" className="btn btn--primary" disabled>
                  {t("flash.start")}
                </button>
              ) : (
                <esp-web-install-button
                  manifest={MANIFEST_URL}
                  erase-device={erase ? "" : undefined}
                >
                  {/* slot="activate"：接管 esp-web-tools 内置的 Connect 按钮 */}
                  <button
                    type="button"
                    slot="activate"
                    className="btn btn--primary"
                  >
                    {t("flash.start")}
                  </button>
                </esp-web-install-button>
              ))}
          </div>
        </div>

        <div className="card settings-card">
          <h2 className="settings-card__title">{t("flash.steps.title")}</h2>
          <ol className="flash-steps">
            <li>{t("flash.steps.1")}</li>
            <li>{t("flash.steps.2")}</li>
            <li>{t("flash.steps.3")}</li>
            <li>{t("flash.steps.4")}</li>
            <li>{t("flash.steps.5")}</li>
          </ol>
        </div>

        <div className="card settings-card">
          <h2 className="settings-card__title">
            {t("firmware.download.title")}
          </h2>
          <p className="settings-card__hint">{t("firmware.download.hint")}</p>
          <div className="firmware-actions">
            <button
              type="button"
              className="btn btn--danger"
              disabled={!connected || downloadBusy}
              onClick={() => setDownloadConfirm(true)}
            >
              {downloadBusy
                ? t("common.saving")
                : t("firmware.download.button")}
            </button>
          </div>
        </div>

        <div className="card settings-card">
          <h2 className="settings-card__title">{t("flash.parts.title")}</h2>
          <p className="settings-card__hint">{t("flash.parts.hint")}</p>
          <dl className="about-card__list">
            {FLASH_PARTS.map((part) => (
              <div key={part.name}>
                <dt>{part.name}</dt>
                <dd className="mono">{part.detail}</dd>
              </div>
            ))}
          </dl>
        </div>

        <div className="card settings-card flash-card--wide">
          <h2 className="settings-card__title">{t("flash.notes.title")}</h2>
          <ul className="flash-notes">
            <li>{t("flash.notes.1")}</li>
            <li>{t("flash.notes.2")}</li>
            <li>{t("flash.notes.3")}</li>
            <li>{t("flash.notes.4")}</li>
          </ul>
        </div>
      </div>

      <ConfirmDialog
        open={downloadConfirm}
        title={t("firmware.download.confirmTitle")}
        message={t("firmware.download.confirmMessage")}
        confirmLabel={t("common.confirm")}
        cancelLabel={t("common.cancel")}
        tone="danger"
        busy={downloadBusy}
        onConfirm={() => void startDownloadMode()}
        onCancel={() => setDownloadConfirm(false)}
      />
    </section>
  );
}
