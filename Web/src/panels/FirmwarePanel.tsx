/**
 * FirmwarePanel — 0x0B 固件信息 / OTA 与 0x14 USB 下载模式。
 */

import { useState } from "react";
import { useI18n } from "../i18n/useI18n.tsx";
import type { EKeysDevice } from "../hooks/useEKeysDevice";
import { ConfirmDialog } from "../components/ConfirmDialog";
import {
  ErrorBanner,
  PanelHead,
  TextRow,
} from "../components/settings/controls";

export function FirmwarePanel({ device }: { device: EKeysDevice }) {
  const { t } = useI18n();
  const { snapshot, connected, error } = device;
  const firmware = snapshot.firmware;
  const info = snapshot.info;

  const [url, setUrl] = useState("");
  const [checksum, setChecksum] = useState("");
  const [otaConfirm, setOtaConfirm] = useState(false);
  const [otaBusy, setOtaBusy] = useState(false);
  const [downloadConfirm, setDownloadConfirm] = useState(false);
  const [downloadBusy, setDownloadBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [warn, setWarn] = useState(false);

  const requestOta = () => {
    setMessage("");
    setWarn(false);
    if (!/^https?:\/\/\S+$/i.test(url.trim())) {
      setWarn(true);
      setMessage(t("firmware.ota.invalidUrl"));
      return;
    }
    if (!/^[0-9a-fA-F]{32}$/.test(checksum.trim())) {
      setWarn(true);
      setMessage(t("firmware.ota.invalidChecksum"));
      return;
    }
    setOtaConfirm(true);
  };

  const startOta = async () => {
    setOtaConfirm(false);
    setOtaBusy(true);
    setMessage("");
    setWarn(false);
    try {
      await device.ota(url.trim(), checksum.trim().toLowerCase());
      setMessage(t("firmware.ota.started"));
    } catch (e) {
      setWarn(true);
      setMessage(e instanceof Error ? e.message : String(e));
    } finally {
      setOtaBusy(false);
    }
  };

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

  return (
    <section className="settings-panel">
      <PanelHead
        eyebrow={t("firmware.eyebrow")}
        title={t("firmware.title")}
        lede={t("firmware.lede")}
        right={
          <button
            type="button"
            className="btn btn--ghost"
            disabled={!connected}
            onClick={() => void device.refreshFirmware()}
          >
            {t("common.refresh")}
          </button>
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
            <dd className="mono">{firmware?.version || info?.firmware_version || "—"}</dd>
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
          <h2 className="settings-card__title">{t("firmware.ota.title")}</h2>
          <p className="settings-card__hint">{t("firmware.ota.hint")}</p>
          <TextRow
            label={t("firmware.ota.url")}
            value={url}
            placeholder="http://192.168.31.1/firmware.bin"
            monospace
            onChange={setUrl}
          />
          <TextRow
            label={t("firmware.ota.checksum")}
            value={checksum}
            placeholder="0123456789abcdef0123456789abcdef"
            monospace
            maxLength={32}
            onChange={setChecksum}
          />
          <div className="firmware-actions">
            <button
              type="button"
              className="btn btn--primary"
              disabled={!connected || otaBusy}
              onClick={requestOta}
            >
              {otaBusy ? t("firmware.ota.busy") : t("firmware.ota.start")}
            </button>
          </div>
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
          <p className="ota-local-note">{t("app.footerProtocol")}</p>
        </div>
      </div>

      <ConfirmDialog
        open={otaConfirm}
        title={t("firmware.ota.confirmTitle")}
        message={t("firmware.ota.confirmMessage")}
        confirmLabel={t("common.confirm")}
        cancelLabel={t("common.cancel")}
        busy={otaBusy}
        onConfirm={() => void startOta()}
        onCancel={() => setOtaConfirm(false)}
      />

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
