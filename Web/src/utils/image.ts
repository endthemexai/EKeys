/**
 * Profile 图标读取：校验 PNG ≤4096B、宽高 ≤48×48，返回裸 Base64。
 * 设备 0x11 要求单行 <6144B，4KB PNG 的 Base64 约 5.5KB。
 */

export const ICON_MAX_BYTES = 4096;
export const ICON_MAX_SIZE = 48;

export async function readPngIcon(file: File): Promise<string> {
  if (file.type !== "image/png" && !/\.png$/i.test(file.name)) {
    throw new Error("not a png");
  }
  if (file.size <= 0 || file.size > ICON_MAX_BYTES) {
    throw new Error("png size must be 1B~4096B");
  }

  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ""));
    reader.onerror = () => reject(new Error("failed to read png"));
    reader.readAsDataURL(file);
  });

  const image = new Image();
  await new Promise<void>((resolve, reject) => {
    image.onload = () => resolve();
    image.onerror = () => reject(new Error("invalid png"));
    image.src = dataUrl;
  });

  if (
    image.naturalWidth < 1 ||
    image.naturalHeight < 1 ||
    image.naturalWidth > ICON_MAX_SIZE ||
    image.naturalHeight > ICON_MAX_SIZE
  ) {
    throw new Error(`png must be <=${ICON_MAX_SIZE}x${ICON_MAX_SIZE}`);
  }

  const comma = dataUrl.indexOf(",");
  if (comma < 0) throw new Error("invalid png data");
  return dataUrl.slice(comma + 1);
}
