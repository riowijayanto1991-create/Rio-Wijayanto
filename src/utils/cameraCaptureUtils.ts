export type CameraFacingMode = 'environment' | 'user';

export interface TargetCaptureDimensions {
  width: number;
  height: number;
}

export interface CapturedPhotoFrame {
  dataUrl: string;
  width: number;
  height: number;
  approxBytes: number;
}

export type CameraErrorCode =
  | 'NOT_SUPPORTED'
  | 'PERMISSION_DENIED'
  | 'NOT_FOUND'
  | 'IN_USE'
  | 'OVERCONSTRAINED'
  | 'UNKNOWN';

export interface ClassifiedCameraError {
  code: CameraErrorCode;
  message: string;
}

export const DEFAULT_CAPTURE_MAX_DIMENSION = 1280;
export const DEFAULT_CAPTURE_JPEG_QUALITY = 0.8;

/**
 * Computes scaled target dimensions preserving aspect ratio without upscaling small frames.
 */
export function computeTargetCaptureDimensions(
  sourceWidth: number,
  sourceHeight: number,
  maxDimension: number = DEFAULT_CAPTURE_MAX_DIMENSION
): TargetCaptureDimensions {
  if (!Number.isFinite(sourceWidth) || !Number.isFinite(sourceHeight) || sourceWidth <= 0 || sourceHeight <= 0) {
    return { width: 1280, height: 720 };
  }
  const safeMax = Math.max(160, Math.round(maxDimension));
  if (sourceWidth <= safeMax && sourceHeight <= safeMax) {
    return {
      width: Math.round(sourceWidth),
      height: Math.round(sourceHeight)
    };
  }

  if (sourceWidth >= sourceHeight) {
    return {
      width: safeMax,
      height: Math.max(1, Math.round((sourceHeight * safeMax) / sourceWidth))
    };
  }

  return {
    width: Math.max(1, Math.round((sourceWidth * safeMax) / sourceHeight)),
    height: safeMax
  };
}

/**
 * Estimates binary byte size of a base64 Data URL string.
 */
export function estimateDataUrlByteSize(dataUrl: string): number {
  if (!dataUrl || typeof dataUrl !== 'string') return 0;
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx === -1) return 0;
  const base64 = dataUrl.slice(commaIdx + 1);
  if (!base64) return 0;
  const padding = base64.endsWith('==') ? 2 : base64.endsWith('=') ? 1 : 0;
  return Math.max(0, Math.floor((base64.length * 3) / 4) - padding);
}

/**
 * Formats byte count into readable KB / MB text in Indonesian locale.
 */
export function formatApproxPhotoSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  if (bytes < 1024 * 1024) {
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/**
 * Builds MediaStreamConstraints for getUserMedia prioritizing rear field camera ('environment').
 */
export function buildCameraConstraints(facingMode: CameraFacingMode): MediaStreamConstraints {
  return {
    video: {
      facingMode: { ideal: facingMode },
      width: { ideal: 1920 },
      height: { ideal: 1080 }
    },
    audio: false
  };
}

/**
 * Stops all active tracks on a MediaStream safely so the camera hardware indicator turns off immediately.
 */
export function stopMediaStreamTracks(stream: MediaStream | null | undefined): void {
  if (!stream) return;
  try {
    const tracks = typeof stream.getTracks === 'function' ? stream.getTracks() : [];
    tracks.forEach((track) => {
      try {
        track.stop();
      } catch {
        // Ignore individual track stop errors
      }
    });
  } catch {
    // Ignore stream cleanup failures
  }
}

/**
 * Maps browser MediaDevices error names into clear Indonesian operational guidance.
 */
export function classifyCameraAccessError(error: unknown): ClassifiedCameraError {
  if (!error) {
    return {
      code: 'UNKNOWN',
      message: 'Tidak dapat mengakses kamera perangkat. Gunakan tombol kamera sistem atau pilih dari galeri.'
    };
  }

  const errObj = error as { name?: string; message?: string };
  const name = String(errObj.name || '');

  if (name === 'NotAllowedError' || name === 'PermissionDeniedError' || name === 'SecurityError') {
    return {
      code: 'PERMISSION_DENIED',
      message:
        'Izin akses kamera ditolak atau dibatasi browser. Aktifkan izin Kamera pada bilah alamat browser, atau gunakan kamera sistem di bawah.'
    };
  }

  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
    return {
      code: 'NOT_FOUND',
      message:
        'Perangkat kamera tidak ditemukan. Pastikan kamera terhubung atau gunakan tombol unggah foto dari galeri.'
    };
  }

  if (name === 'NotReadableError' || name === 'TrackStartError' || name === 'AbortError') {
    return {
      code: 'IN_USE',
      message:
        'Kamera sedang digunakan aplikasi lain atau gagal dimulai. Tutup aplikasi kamera lain lalu coba kembali.'
    };
  }

  if (name === 'OverconstrainedError' || name === 'ConstraintNotSatisfiedError') {
    return {
      code: 'OVERCONSTRAINED',
      message:
        'Resolusi kamera yang diminta tidak didukung perangkat ini. Coba ganti kamera atau gunakan kamera sistem.'
    };
  }

  if (name === 'NotSupportedError') {
    return {
      code: 'NOT_SUPPORTED',
      message:
        'Browser ini tidak mendukung pratinjau kamera langsung. Silakan gunakan tombol kamera sistem atau galeri.'
    };
  }

  return {
    code: 'UNKNOWN',
    message:
      errObj.message ||
      'Gagal mengakses kamera perangkat. Silakan coba lagi atau gunakan kamera sistem / galeri.'
  };
}

/**
 * Captures the current live video frame into a compressed JPEG Data URL (max 1280px, quality 0.8)
 * sized safely for Firestore report storage and PDF embedding.
 */
export function captureVideoFrameToDataUrl(
  video: HTMLVideoElement,
  options?: {
    maxDimension?: number;
    quality?: number;
    mirrorHorizontal?: boolean;
  }
): CapturedPhotoFrame {
  const sourceWidth = video.videoWidth;
  const sourceHeight = video.videoHeight;
  if (!sourceWidth || !sourceHeight) {
    throw new Error('Aliran kamera belum siap. Tunggu sesaat hingga gambar tampil.');
  }

  const maxDim = options?.maxDimension ?? DEFAULT_CAPTURE_MAX_DIMENSION;
  const quality = options?.quality ?? DEFAULT_CAPTURE_JPEG_QUALITY;
  const { width, height } = computeTargetCaptureDimensions(sourceWidth, sourceHeight, maxDim);

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Browser tidak mendukung pemrosesan kanvas foto.');
  }

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, width, height);

  if (options?.mirrorHorizontal) {
    ctx.translate(width, 0);
    ctx.scale(-1, 1);
  }

  ctx.drawImage(video, 0, 0, width, height);

  const dataUrl = canvas.toDataURL('image/jpeg', quality);
  return {
    dataUrl,
    width,
    height,
    approxBytes: estimateDataUrlByteSize(dataUrl)
  };
}
