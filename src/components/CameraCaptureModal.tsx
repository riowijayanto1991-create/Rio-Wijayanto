import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  Camera,
  X,
  RefreshCw,
  Check,
  RotateCcw,
  Upload,
  AlertTriangle,
  Plus
} from 'lucide-react';
import {
  CameraFacingMode,
  CapturedPhotoFrame,
  CameraErrorCode,
  buildCameraConstraints,
  captureVideoFrameToDataUrl,
  classifyCameraAccessError,
  formatApproxPhotoSize,
  stopMediaStreamTracks
} from '../utils/cameraCaptureUtils';
import { useI18n } from '../i18n/I18nContext';

interface CameraCaptureModalProps {
  isOpen: boolean;
  onClose: () => void;
  onCapturePhoto: (dataUrl: string) => void;
  onFallbackSystemCamera?: () => void;
  remainingSlots: number;
  maxPhotos: number;
  currentPhotoCount: number;
  contextLabel?: string;
}

const CAMERA_ERR_KEY: Record<CameraErrorCode, string> = {
  NOT_SUPPORTED: 'forms.camera.errNotSupported',
  PERMISSION_DENIED: 'forms.camera.errPermissionDenied',
  NOT_FOUND: 'forms.camera.errNotFound',
  IN_USE: 'forms.camera.errInUse',
  OVERCONSTRAINED: 'forms.camera.errOverconstrained',
  UNKNOWN: 'forms.camera.errUnknown'
};

export const CameraCaptureModal: React.FC<CameraCaptureModalProps> = ({
  isOpen,
  onClose,
  onCapturePhoto,
  onFallbackSystemCamera,
  remainingSlots,
  maxPhotos,
  currentPhotoCount,
  contextLabel
}) => {
  const { t } = useI18n();
  const resolvedContext = contextLabel ?? t('forms.camera.defaultContext');

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const [facingMode, setFacingMode] = useState<CameraFacingMode>('environment');
  const [isStarting, setIsStarting] = useState<boolean>(false);
  const [isVideoReady, setIsVideoReady] = useState<boolean>(false);
  const [errorCode, setErrorCode] = useState<CameraErrorCode | null>(null);
  const [errorCustomKey, setErrorCustomKey] = useState<string | null>(null);
  const [capturedFrame, setCapturedFrame] = useState<CapturedPhotoFrame | null>(null);
  const [retryNonce, setRetryNonce] = useState<number>(0);

  const errorMessage = errorCustomKey
    ? t(errorCustomKey)
    : errorCode
      ? t(CAMERA_ERR_KEY[errorCode])
      : null;

  const stopActiveStream = useCallback(() => {
    stopMediaStreamTracks(streamRef.current);
    streamRef.current = null;
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setIsVideoReady(false);
  }, []);

  useEffect(() => {
    if (!isOpen) {
      stopActiveStream();
      setCapturedFrame(null);
      setErrorCode(null);
      setErrorCustomKey(null);
      return;
    }

    if (capturedFrame) {
      // Stop live stream while user inspects captured snapshot
      stopActiveStream();
      return;
    }

    let cancelled = false;

    const startCamera = async () => {
      setIsStarting(true);
      setErrorCode(null);
      setErrorCustomKey(null);
      setIsVideoReady(false);

      if (typeof navigator === 'undefined' || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setIsStarting(false);
        setErrorCode('NOT_SUPPORTED');
        return;
      }

      let acquiredStream: MediaStream | null = null;
      try {
        try {
          acquiredStream = await navigator.mediaDevices.getUserMedia(buildCameraConstraints(facingMode));
        } catch (primaryErr: unknown) {
          const errName = (primaryErr as { name?: string })?.name;
          if (errName === 'OverconstrainedError' || errName === 'ConstraintNotSatisfiedError') {
            // Fallback gracefully for desktop webcams without facingMode support
            acquiredStream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
          } else {
            throw primaryErr;
          }
        }

        if (cancelled) {
          stopMediaStreamTracks(acquiredStream);
          return;
        }

        streamRef.current = acquiredStream;
        if (videoRef.current) {
          videoRef.current.srcObject = acquiredStream;
          try {
            await videoRef.current.play();
          } catch {
            // Autoplay promise may already resolve on loadedmetadata
          }
        }
      } catch (err) {
        if (!cancelled) {
          stopMediaStreamTracks(acquiredStream);
          const classified = classifyCameraAccessError(err);
          setErrorCode(classified.code);
        }
      } finally {
        if (!cancelled) {
          setIsStarting(false);
        }
      }
    };

    void startCamera();

    return () => {
      cancelled = true;
      stopActiveStream();
    };
  }, [isOpen, facingMode, capturedFrame, retryNonce, stopActiveStream]);

  // Esc key handler for quick modal dismissal
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleShutterCapture = () => {
    if (!videoRef.current) return;
    try {
      const frame = captureVideoFrameToDataUrl(videoRef.current, {
        mirrorHorizontal: facingMode === 'user'
      });
      setCapturedFrame(frame);
      setErrorCode(null);
      setErrorCustomKey(null);
    } catch {
      setErrorCustomKey('forms.camera.captureError');
    }
  };

  const handleUsePhoto = (keepOpenForMore: boolean) => {
    if (!capturedFrame) return;
    onCapturePhoto(capturedFrame.dataUrl);
    if (keepOpenForMore && remainingSlots > 1) {
      setCapturedFrame(null);
    } else {
      setCapturedFrame(null);
      onClose();
    }
  };

  const handleSwitchCamera = () => {
    setCapturedFrame(null);
    setFacingMode((prev) => (prev === 'environment' ? 'user' : 'environment'));
  };

  const handleTriggerSystemFallback = () => {
    stopActiveStream();
    onClose();
    if (onFallbackSystemCamera) {
      setTimeout(() => onFallbackSystemCamera(), 80);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/90 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={t('forms.camera.dialogAria')}
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl bg-slate-900 text-white rounded-2xl border border-slate-700 shadow-2xl overflow-hidden flex flex-col max-h-[92vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-4 py-3 bg-slate-950 border-b border-slate-800 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <Camera className="w-4 h-4 text-sky-400 shrink-0" />
              <h3 className="text-sm font-bold text-white truncate">{t('forms.camera.headerTitle')}</h3>
              <span className="text-[11px] font-mono text-slate-300 bg-slate-800 px-2 py-0.5 rounded border border-slate-700 shrink-0">
                {currentPhotoCount}/{maxPhotos}
              </span>
            </div>
            <p className="text-[11px] text-slate-400 truncate mt-0.5">{resolvedContext}</p>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {!capturedFrame && (
              <button
                type="button"
                onClick={handleSwitchCamera}
                className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition"
                title={t('forms.camera.switchCameraTitle')}
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">{t('forms.camera.switchCameraBtn')}</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer transition"
              title={t('forms.camera.closeCameraTitle')}
              aria-label={t('forms.camera.closeCameraTitle')}
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Camera Viewfinder or Captured Preview */}
        <div className="relative bg-black flex items-center justify-center min-h-[280px] sm:min-h-[360px] max-h-[62vh] overflow-hidden">
          {capturedFrame ? (
            <img
              src={capturedFrame.dataUrl}
              alt={t('forms.camera.capturedAlt')}
              className="w-full h-full max-h-[62vh] object-contain"
            />
          ) : errorMessage ? (
            <div className="p-6 text-center max-w-md space-y-3">
              <div className="w-12 h-12 rounded-full bg-amber-500/20 border border-amber-400/40 flex items-center justify-center mx-auto text-amber-300">
                <AlertTriangle className="w-6 h-6" />
              </div>
              <p className="text-xs sm:text-sm text-slate-200 leading-relaxed">{errorMessage}</p>
              <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setRetryNonce((n) => n + 1)}
                  className="px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 text-xs font-semibold text-white flex items-center gap-1.5 cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>{t('forms.camera.retryBtn')}</span>
                </button>
                {onFallbackSystemCamera && (
                  <button
                    type="button"
                    onClick={handleTriggerSystemFallback}
                    className="px-3.5 py-2 rounded-lg bg-sky-600 hover:bg-sky-500 text-xs font-bold text-white flex items-center gap-1.5 cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>{t('forms.camera.systemCameraBtn')}</span>
                  </button>
                )}
              </div>
            </div>
          ) : (
            <>
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                onLoadedMetadata={() => setIsVideoReady(true)}
                onCanPlay={() => setIsVideoReady(true)}
                className={`w-full h-full max-h-[62vh] object-cover ${
                  facingMode === 'user' ? '-scale-x-100' : ''
                }`}
              />
              {(isStarting || !isVideoReady) && (
                <div className="absolute inset-0 bg-slate-950/75 flex flex-col items-center justify-center gap-2 text-xs text-slate-300">
                  <div className="w-7 h-7 border-2 border-sky-400 border-t-transparent rounded-full animate-spin" />
                  <span>{t('forms.camera.connecting')}</span>
                </div>
              )}
              {isVideoReady && (
                <div className="pointer-events-none absolute inset-4 border border-white/20 rounded-xl" />
              )}
            </>
          )}
        </div>

        {/* Bottom Controls */}
        <div className="px-4 py-3.5 bg-slate-950 border-t border-slate-800 flex flex-wrap items-center justify-between gap-3">
          {capturedFrame ? (
            <>
              <div className="text-xs text-slate-300 font-mono">
                {capturedFrame.width}×{capturedFrame.height} px • ~{formatApproxPhotoSize(capturedFrame.approxBytes)}
              </div>
              <div className="flex flex-wrap items-center gap-2 ml-auto">
                <button
                  type="button"
                  onClick={() => setCapturedFrame(null)}
                  className="px-3.5 py-2 min-h-[42px] rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-slate-200 flex items-center gap-1.5 cursor-pointer transition"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>{t('forms.camera.retakeBtn')}</span>
                </button>
                {remainingSlots > 1 && (
                  <button
                    type="button"
                    onClick={() => handleUsePhoto(true)}
                    className="px-3.5 py-2 min-h-[42px] rounded-lg bg-sky-700 hover:bg-sky-600 text-xs font-bold text-white flex items-center gap-1.5 cursor-pointer transition"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{t('forms.camera.saveAddMore')}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => handleUsePhoto(false)}
                  className="px-4 py-2 min-h-[42px] rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-bold text-white flex items-center gap-1.5 cursor-pointer shadow-sm transition"
                >
                  <Check className="w-4 h-4" />
                  <span>{t('forms.camera.usePhotoBtn')}</span>
                </button>
              </div>
            </>
          ) : (
            <>
              <div className="flex items-center gap-2 text-[11px] text-slate-400">
                <span>
                  {t('forms.camera.modeLabel')} <strong className="text-slate-200">{facingMode === 'environment' ? t('forms.camera.rearCamera') : t('forms.camera.frontCamera')}</strong>
                </span>
                {onFallbackSystemCamera && (
                  <button
                    type="button"
                    onClick={handleTriggerSystemFallback}
                    className="text-sky-400 hover:text-sky-300 underline font-medium cursor-pointer ml-1"
                  >
                    {t('forms.camera.chooseFile')}
                  </button>
                )}
              </div>
              <button
                type="button"
                onClick={handleShutterCapture}
                disabled={!isVideoReady || Boolean(errorMessage) || remainingSlots <= 0}
                className="px-5 py-2.5 min-h-[44px] rounded-xl bg-sky-600 hover:bg-sky-500 disabled:bg-slate-700 disabled:text-slate-400 text-white text-xs font-bold flex items-center gap-2 cursor-pointer shadow-md transition ml-auto"
              >
                <Camera className="w-4 h-4" />
                <span>{t('forms.camera.captureBtn')}</span>
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
