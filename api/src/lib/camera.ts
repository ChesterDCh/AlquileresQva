import 'dotenv/config';
import { spawn } from 'node:child_process';

const ffmpegPath = process.env.FFMPEG_PATH || 'ffmpeg';
const rtspUrl = process.env.CAMERA_RTSP_URL || '';
const maxBytes = 15 * 1024 * 1024;

export const cameraRtspUrl = rtspUrl;
export const cameraRtspEnabled = Boolean(rtspUrl);

/**
 * Toma una foto JPEG del stream RTSP configurado usando ffmpeg.
 * Devuelve null si la cámara no responde o ffmpeg no está instalado.
 */
export function captureRtspFrame(url = rtspUrl, timeoutMs = 20_000): Promise<Buffer | null> {
  if (!url) return Promise.resolve(null);

  return new Promise((resolve) => {
    const args = [
      '-hide_banner',
      '-loglevel',
      'error',
      '-rtsp_transport',
      'tcp',
      '-i',
      url,
      '-frames:v',
      '1',
      '-vf',
      'scale=1280:-2',
      '-q:v',
      '3',
      '-f',
      'image2pipe',
      '-vcodec',
      'mjpeg',
      'pipe:1',
    ];

    const child = spawn(ffmpegPath, args, { windowsHide: true });
    const chunks: Buffer[] = [];
    let size = 0;
    let finished = false;

    const finish = (result: Buffer | null) => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      if (!child.killed) child.kill();
      resolve(result);
    };

    const timer = setTimeout(() => {
      console.warn('[Cámara] Tiempo de espera agotado al capturar el stream RTSP.');
      finish(null);
    }, timeoutMs);

    child.stdout?.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size > maxBytes) {
        console.warn('[Cámara] La captura supera el tamaño máximo permitido.');
        finish(null);
        return;
      }
      chunks.push(chunk);
    });

    child.stderr?.on('data', (chunk: Buffer) => {
      const text = chunk.toString().trim();
      if (text) console.warn('[Cámara] ffmpeg:', text.slice(0, 300));
    });

    child.on('error', (error) => {
      console.warn('[Cámara] No se pudo ejecutar ffmpeg:', error.message);
      finish(null);
    });

    child.on('close', (code) => {
      if (finished) return;
      const buffer = Buffer.concat(chunks);
      const isJpeg = buffer.length > 3 && buffer[0] === 0xff && buffer[1] === 0xd8;
      if (code === 0 && isJpeg) finish(buffer);
      else finish(null);
    });
  });
}
