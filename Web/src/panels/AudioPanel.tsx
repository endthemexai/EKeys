/**
 * AudioPanel — 音效文件上传 / 删除 / 试播与 11 键绑定（0x16 / 0x17）。
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { useI18n } from "../i18n/useI18n.tsx";
import type { EKeysDevice } from "../hooks/useEKeysDevice";
import { ConfirmDialog } from "../components/ConfirmDialog";
import {
  ErrorBanner,
  PanelHead,
} from "../components/settings/controls";
import {
  AUDIO_MAX_BYTES,
  emptyPads,
  formatBytes,
  isValidAudioName,
  normalizeAudioName,
  type AudioListResult,
  type AudioPad,
} from "../protocol/audio";

export function AudioPanel({ device }: { device: EKeysDevice }) {
  const { t } = useI18n();
  const { connected, error } = device;
  const { listAudio, listPads } = device;

  const [list, setList] = useState<AudioListResult | null>(null);
  const [pads, setPads] = useState<AudioPad[]>(emptyPads());
  const [loading, setLoading] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [uploadName, setUploadName] = useState("");
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [busyKey, setBusyKey] = useState<number | null>(null);
  const [playing, setPlaying] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [message, setMessage] = useState("");
  const [warn, setWarn] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const [nextList, nextPads] = await Promise.all([
        listAudio(),
        listPads(),
      ]);
      if (nextList) setList(nextList);
      if (nextPads) setPads(nextPads);
    } catch (e) {
      setWarn(true);
      setMessage(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }, [listAudio, listPads]);

  useEffect(() => {
    if (!connected) {
      setList(null);
      setPads(emptyPads());
      setPlaying("");
      return;
    }
    void refresh();
  }, [connected, refresh]);

  const usedRatio =
    list && list.total_bytes > 0
      ? Math.min(1, list.used_bytes / list.total_bytes)
      : 0;

  const handlePickFile = (picked: File | null) => {
    setMessage("");
    setWarn(false);
    setFile(picked);
    setProgress(0);
    setUploadName(picked ? normalizeAudioName(picked.name) : "");
  };

  const handleUpload = async () => {
    if (!file) return;
    setMessage("");
    setWarn(false);
    if (!isValidAudioName(uploadName)) {
      setWarn(true);
      setMessage(t("audio.invalidName"));
      return;
    }
    if (file.size <= 0 || file.size > AUDIO_MAX_BYTES) {
      setWarn(true);
      setMessage(t("audio.tooLarge"));
      return;
    }
    setUploading(true);
    setProgress(0);
    try {
      await device.uploadAudio(file, uploadName, (ratio) =>
        setProgress(ratio),
      );
      setMessage(t("audio.uploadDone"));
      setFile(null);
      setUploadName("");
      if (fileInputRef.current) fileInputRef.current.value = "";
      await refresh();
    } catch (e) {
      setWarn(true);
      setMessage(`${t("audio.uploadFailed")} · ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setUploading(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    setMessage("");
    setWarn(false);
    try {
      const nextPads = await device.deleteAudio(deleteTarget);
      if (nextPads) setPads(nextPads);
      setMessage(t("audio.deleteDone"));
      setDeleteTarget(null);
      await refresh();
    } catch (e) {
      setWarn(true);
      setMessage(e instanceof Error ? e.message : String(e));
    } finally {
      setDeleting(false);
    }
  };

  const handleBind = async (key: number, nextFile: string) => {
    setBusyKey(key);
    setMessage("");
    setWarn(false);
    try {
      const nextPads = await device.setPad(key, nextFile);
      if (nextPads) setPads(nextPads);
      setMessage(t("audio.bound"));
    } catch (e) {
      setWarn(true);
      setMessage(e instanceof Error ? e.message : String(e));
    } finally {
      setBusyKey(null);
    }
  };

  const handlePlay = async (name: string) => {
    setMessage("");
    setWarn(false);
    try {
      await device.playFile(name);
      setPlaying(name);
    } catch (e) {
      setPlaying("");
      setWarn(true);
      setMessage(`${t("audio.playFailed")} · ${e instanceof Error ? e.message : String(e)}`);
    }
  };

  const handleStop = async () => {
    try {
      await device.stopAudio();
      setPlaying("");
    } catch (e) {
      setWarn(true);
      setMessage(e instanceof Error ? e.message : String(e));
    }
  };

  const files = list?.files ?? [];

  return (
    <section className="settings-panel">
      <PanelHead
        eyebrow={t("audio.eyebrow")}
        title={t("audio.title")}
        lede={t("audio.lede")}
        right={
          <button
            type="button"
            className="btn btn--ghost"
            disabled={!connected || loading}
            onClick={() => void refresh()}
          >
            {t("audio.refresh")}
          </button>
        }
      />

      {error && <ErrorBanner error={error} />}

      {!connected ? (
        <div className="card">
          <p className="app-empty">{t("common.notConnected")}</p>
        </div>
      ) : (
        <>
          {message && (
            <p className={`app-note ${warn ? "app-note--warn" : ""}`}>
              {message}
            </p>
          )}

          <div className="card settings-card">
            <h2 className="settings-card__title">{t("audio.usage")}</h2>
            <div className="audio-usage">
              <div className="audio-usage__bar">
                <div
                  className="audio-usage__bar-fill"
                  style={{ width: `${usedRatio * 100}%` }}
                />
              </div>
              <div className="audio-usage__meta">
                {t("audio.used")} {formatBytes(list?.used_bytes ?? 0)} ·{" "}
                {t("audio.free")} {formatBytes(list?.free_bytes ?? 0)} ·{" "}
                {t("audio.total")} {formatBytes(list?.total_bytes ?? 0)}
              </div>
            </div>

            <div className="audio-upload">
              <input
                ref={fileInputRef}
                type="file"
                accept=".mp3,.wav,audio/mpeg,audio/wav"
                onChange={(e) => handlePickFile(e.target.files?.[0] ?? null)}
              />
              <input
                className="app-input"
                style={{ maxWidth: 220 }}
                value={uploadName}
                placeholder={t("audio.name")}
                maxLength={24}
                onChange={(e) => setUploadName(e.target.value)}
              />
              <button
                type="button"
                className="btn btn--primary"
                disabled={!file || uploading}
                onClick={() => void handleUpload()}
              >
                {uploading ? t("audio.uploading") : t("audio.upload")}
              </button>
              {file && (
                <span className="settings-row__hint">
                  {formatBytes(file.size)}
                </span>
              )}
            </div>
            <p className="settings-card__hint">{t("audio.nameHint")}</p>

            {(uploading || progress > 0) && (
              <div className="audio-progress">
                <div className="audio-progress__head">
                  <span>{uploading ? t("audio.uploading") : t("audio.uploadDone")}</span>
                  <span className="mono">{Math.round(progress * 100)}%</span>
                </div>
                <div className="audio-progress__bar">
                  <div
                    className="audio-progress__bar-fill"
                    style={{ width: `${progress * 100}%` }}
                  />
                </div>
              </div>
            )}
          </div>

          <div className="settings-panel__grid">
            <div className="card settings-card">
              <h2 className="settings-card__title">{t("audio.files.title")}</h2>
              {files.length === 0 ? (
                <p className="app-empty">{t("audio.files.empty")}</p>
              ) : (
                <ul className="audio-files">
                  {files.map((item) => (
                    <li className="audio-files__row" key={item.name}>
                      <div className="audio-files__info">
                        <span className="audio-files__name mono">
                          {item.name}
                        </span>
                        <span className="audio-files__size">
                          {formatBytes(item.size)}
                        </span>
                      </div>
                      <div className="audio-files__actions">
                        <button
                          type="button"
                          className="btn btn--ghost"
                          onClick={() => void handlePlay(item.name)}
                        >
                          {t("audio.play")}
                        </button>
                        <button
                          type="button"
                          className="btn btn--ghost audio-files__delete"
                          onClick={() => setDeleteTarget(item.name)}
                        >
                          {t("audio.delete")}
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
              <div className="app-actions">
                <button
                  type="button"
                  className="btn btn--ghost"
                  disabled={!playing}
                  onClick={() => void handleStop()}
                >
                  {t("audio.stop")}
                </button>
                {playing && (
                  <span className="settings-row__hint mono">
                    {t("audio.playing")}: {playing}
                  </span>
                )}
              </div>
            </div>

            <div className="card settings-card">
              <h2 className="settings-card__title">{t("audio.pads.title")}</h2>
              <p className="settings-card__hint">{t("audio.pads.hint")}</p>
              <div className="audio-pads">
                {pads.map((pad) => (
                  <div className="audio-pads__row" key={pad.key}>
                    <span className="audio-pads__key mono">
                      {t("audio.pads.key").replace("{n}", String(pad.key))}
                    </span>
                    <span className="audio-pads__file">
                      {pad.file || t("audio.pads.unbound")}
                    </span>
                    <div className="audio-pads__actions">
                      <select
                        className="app-select"
                        style={{ width: 150 }}
                        value={pad.file}
                        disabled={busyKey === pad.key}
                        onChange={(e) =>
                          void handleBind(pad.key, e.target.value)
                        }
                      >
                        <option value="">{t("audio.unbind")}</option>
                        {files.map((item) => (
                          <option key={item.name} value={item.name}>
                            {item.name}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        className="btn btn--ghost"
                        disabled={!pad.file}
                        onClick={() => pad.file && void handlePlay(pad.file)}
                      >
                        {t("audio.play")}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </>
      )}

      <ConfirmDialog
        open={deleteTarget !== null}
        title={t("audio.confirmDelete.title")}
        message={t("audio.confirmDelete.message").replace(
          "{name}",
          deleteTarget ?? "",
        )}
        confirmLabel={t("common.delete")}
        cancelLabel={t("common.cancel")}
        tone="danger"
        busy={deleting}
        onConfirm={() => void handleDelete()}
        onCancel={() => setDeleteTarget(null)}
      />
    </section>
  );
}
