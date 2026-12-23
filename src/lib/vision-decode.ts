/**
 * 드론·센티넬 픽셀 판독이 같은 프레임을 두 번 디코드하지 않도록 600px sRGB raw RGB 디코드를 한 번만 수행해 공유한다.
 * 두 판독 모두 폭 600px 정규화(`VISION_WIDTH` = `SENTINEL_VISION_WIDTH` = 600) 파이프라인이 같다.
 */
import sharp from "sharp";

export interface DecodedVisionFrame {
  rgb: Buffer;
  W: number;
  H: number;
}

export const VISION_DECODE_WIDTH = 600;

/**
 * 한 장을 폭 600px sRGB·알파 제거 raw RGB 로 디코드한다.
 * 실패(빈 버퍼·디코드 오류·채널 부족)하면 null — analyzeDroneVision/analyzeSentinelVision 의 기존 `continue` 와 동일하다.
 */
export async function decodeVisionFrame(
  img: { data: string },
  width: number = VISION_DECODE_WIDTH,
): Promise<DecodedVisionFrame | null> {
  try {
    const buf = Buffer.from(img.data, "base64");
    if (!buf.length) return null;
    const res = await sharp(buf)
      .resize({ width })
      .toColourspace("srgb")
      .removeAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    if (res.info.channels < 3) return null;
    return { rgb: res.data, W: res.info.width, H: res.info.height };
  } catch {
    return null;
  }
}
