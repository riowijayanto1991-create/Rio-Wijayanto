import React, { useState, useRef, useEffect } from 'react';
import { 
  Camera, 
  Upload, 
  Trash2, 
  Eye, 
  X, 
  AlertCircle, 
  Image as ImageIcon,
  CheckCircle2,
  ZoomIn
} from 'lucide-react';
import { CameraCaptureModal } from './CameraCaptureModal';
import { useI18n } from '../i18n/I18nContext';

interface DocumentationUploadProps {
  photos: string[];
  onPhotosChange: (photos: string[]) => void;
  keterangan?: string;
  onKeteranganChange?: (keterangan: string) => void;
  maxPhotos?: number;
  sectionNumber?: string;
  title?: string;
  subtitle?: string;
  placeholderKeterangan?: string;
  themeColor?: 'sky' | 'amber' | 'red' | 'teal';
  captureContextLabel?: string;
  openCameraNonce?: number;
}

/**
 * Utility to compress an image file to high-efficiency base64 JPEG
 * Resizes max dimension to 1280px and quality 0.8 to preserve crispness
 * while keeping file sizes small (~60-120 KB) for reliable Firestore storage and PDF rendering.
 */
export const compressImageFile = (file: File): Promise<string> => {
  return new Promise((resolve, reject) => {
    // Check if valid image
    if (!file.type.startsWith('image/')) {
      reject(new Error('INVALID_IMAGE_FILE'));
      return;
    }

    const reader = new FileReader();
    reader.onerror = () => reject(new Error('READ_IMAGE_FAILED'));
    reader.onload = (e) => {
      const img = new Image();
      img.onerror = () => reject(new Error('PROCESS_IMAGE_FAILED'));
      img.onload = () => {
        const MAX_DIMENSION = 1280;
        let width = img.width;
        let height = img.height;

        if (width > height) {
          if (width > MAX_DIMENSION) {
            height = Math.round((height * MAX_DIMENSION) / width);
            width = MAX_DIMENSION;
          }
        } else {
          if (height > MAX_DIMENSION) {
            width = Math.round((width * MAX_DIMENSION) / height);
            height = MAX_DIMENSION;
          }
        }

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;

        const ctx = canvas.getContext('2d');
        if (!ctx) {
          // Fallback to original data url
          resolve(e.target?.result as string);
          return;
        }

        // Fill with white background in case of transparent PNG
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);

        const dataUrl = canvas.toDataURL('image/jpeg', 0.8);
        resolve(dataUrl);
      };
      img.src = e.target?.result as string;
    };
    reader.readAsDataURL(file);
  });
};

export const DocumentationUpload: React.FC<DocumentationUploadProps> = ({
  photos = [],
  onPhotosChange,
  keterangan = '',
  onKeteranganChange,
  maxPhotos = 5,
  sectionNumber,
  title,
  subtitle,
  placeholderKeterangan,
  themeColor = 'sky',
  captureContextLabel,
  openCameraNonce = 0
}) => {
  const { t } = useI18n();
  const resolvedTitle = title ?? t('forms.upload.defaultTitle');
  const resolvedSubtitle = subtitle ?? t('forms.upload.defaultSubtitle');
  const resolvedPlaceholder = placeholderKeterangan ?? t('forms.upload.defaultPlaceholder');

  const [isDragging, setIsDragging] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [previewModalIndex, setPreviewModalIndex] = useState<number | null>(null);
  const [isCameraModalOpen, setIsCameraModalOpen] = useState<boolean>(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const photosRef = useRef<string[]>(photos);
  photosRef.current = photos;

  const remainingSlots = Math.max(0, maxPhotos - photos.length);

  useEffect(() => {
    if (openCameraNonce <= 0) return;
    setErrorMessage(null);
    if (photosRef.current.length >= maxPhotos) {
      setErrorMessage(t('forms.upload.maxReachedError', { max: maxPhotos }));
      return;
    }
    setIsCameraModalOpen(true);
  }, [openCameraNonce, maxPhotos, t]);

  const handleOpenLiveCamera = () => {
    setErrorMessage(null);
    if (photosRef.current.length >= maxPhotos) {
      setErrorMessage(t('forms.upload.maxReachedError', { max: maxPhotos }));
      return;
    }
    setIsCameraModalOpen(true);
  };

  const handleCameraCaptured = (dataUrl: string) => {
    const current = photosRef.current;
    if (current.length >= maxPhotos) {
      setErrorMessage(t('forms.upload.maxReachedError', { max: maxPhotos }));
      return;
    }
    const next = [...current, dataUrl];
    photosRef.current = next;
    onPhotosChange(next);
  };

  // Theme styling helpers
  const themeClasses = {
    sky: {
      borderLeft: 'border-sky-600',
      bgHeader: 'bg-slate-100',
      textHeader: 'text-slate-800',
      badge: 'bg-sky-100 text-sky-800 border-sky-300',
      activeRing: 'focus:ring-sky-500',
      buttonBg: 'bg-sky-600 hover:bg-sky-700 text-white',
      dropActive: 'border-sky-500 bg-sky-50/60'
    },
    amber: {
      borderLeft: 'border-amber-600',
      bgHeader: 'bg-amber-50',
      textHeader: 'text-amber-900',
      badge: 'bg-amber-100 text-amber-800 border-amber-300',
      activeRing: 'focus:ring-amber-500',
      buttonBg: 'bg-amber-600 hover:bg-amber-700 text-white',
      dropActive: 'border-amber-500 bg-amber-50/60'
    },
    red: {
      borderLeft: 'border-red-600',
      bgHeader: 'bg-red-50',
      textHeader: 'text-red-900',
      badge: 'bg-red-100 text-red-800 border-red-300',
      activeRing: 'focus:ring-red-500',
      buttonBg: 'bg-red-600 hover:bg-red-700 text-white',
      dropActive: 'border-red-500 bg-red-50/60'
    },
    teal: {
      borderLeft: 'border-teal-600',
      bgHeader: 'bg-teal-50',
      textHeader: 'text-teal-900',
      badge: 'bg-teal-100 text-teal-800 border-teal-300',
      activeRing: 'focus:ring-teal-500',
      buttonBg: 'bg-teal-600 hover:bg-teal-700 text-white',
      dropActive: 'border-teal-500 bg-teal-50/60'
    }
  }[themeColor];

  const handleFiles = async (files: FileList | File[]) => {
    setErrorMessage(null);
    const fileArray = Array.from(files);

    if (fileArray.length === 0) return;

    if (photos.length >= maxPhotos) {
      setErrorMessage(t('forms.upload.maxReachedError', { max: maxPhotos }));
      return;
    }

    const allowedFiles = fileArray.slice(0, remainingSlots);
    if (fileArray.length > remainingSlots) {
      setErrorMessage(t('forms.upload.partialAddedError', { remaining: remainingSlots, max: maxPhotos }));
    }

    setIsProcessing(true);
    try {
      const processedDataUrls: string[] = [];
      for (const file of allowedFiles) {
        if (!file.type.startsWith('image/')) {
          setErrorMessage(t('forms.upload.skippedNonImage'));
          continue;
        }
        const compressed = await compressImageFile(file);
        processedDataUrls.push(compressed);
      }

      if (processedDataUrls.length > 0) {
        onPhotosChange([...photos, ...processedDataUrls]);
      }
    } catch {
      setErrorMessage(t('forms.upload.processError'));
    } finally {
      setIsProcessing(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
      if (cameraInputRef.current) {
        cameraInputRef.current.value = '';
      }
    }
  };

  const handleRemovePhoto = (indexToRemove: number) => {
    const next = photos.filter((_, idx) => idx !== indexToRemove);
    onPhotosChange(next);
    if (previewModalIndex === indexToRemove) {
      setPreviewModalIndex(null);
    }
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    if (photos.length < maxPhotos) {
      setIsDragging(true);
    }
  };

  const handleDragLeave = () => {
    setIsDragging(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      handleFiles(e.dataTransfer.files);
    }
  };

  return (
    <div className="space-y-4">
      {/* Section Header */}
      <div className={`flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-3.5 py-2 rounded-lg border-l-4 ${themeClasses.borderLeft} ${themeClasses.bgHeader}`}>
        <div className="flex items-center gap-2">
          <Camera className="w-4 h-4 text-slate-700 shrink-0" />
          <span className={`text-sm font-bold ${themeClasses.textHeader}`}>
            {sectionNumber ? `${sectionNumber}. ` : ''}{resolvedTitle}
          </span>
        </div>
        <div className="flex items-center gap-2">
          <span className={`text-xs px-2.5 py-0.5 rounded-full font-bold border font-mono ${themeClasses.badge}`}>
            {t('forms.upload.photoCounter', { current: photos.length, max: maxPhotos })}
          </span>
          {photos.length >= maxPhotos && (
            <span className="text-[11px] font-semibold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-300 flex items-center gap-1">
              <CheckCircle2 className="w-3 h-3" /> {t('forms.upload.maxReachedBadge')}
            </span>
          )}
        </div>
      </div>

      <p className="text-xs text-slate-500 -mt-2">
        {resolvedSubtitle}
      </p>

      {/* Error / Notification Banner */}
      {errorMessage && (
        <div className="p-3 bg-amber-50 border border-amber-300 rounded-lg text-xs text-amber-900 flex items-start gap-2 animate-in fade-in">
          <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
          <div className="flex-1">{errorMessage}</div>
          <button 
            type="button" 
            onClick={() => setErrorMessage(null)} 
            className="text-amber-700 hover:text-amber-900 p-0.5 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Photo Grid Preview */}
      {photos.length > 0 && (
        <div className="space-y-2">
          <label className="block text-xs font-bold text-slate-700">
            {t('forms.upload.uploadedCount', { count: photos.length })}
          </label>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-3">
            {photos.map((url, idx) => (
              <div 
                key={idx}
                className="group relative rounded-lg overflow-hidden border border-slate-200 bg-slate-100 aspect-4/3 shadow-xs hover:shadow-md transition"
              >
                <img 
                  src={url} 
                  alt={t('forms.upload.photoIndex', { index: idx + 1 })}
                  className="w-full h-full object-cover"
                />

                {/* Index badge */}
                <div className="absolute top-1.5 left-1.5 bg-slate-900/80 text-white font-mono text-[10px] font-bold px-1.5 py-0.5 rounded shadow">
                  {t('forms.upload.photoIndex', { index: idx + 1 })}
                </div>

                {/* Overlay actions */}
                <div className="absolute inset-0 bg-slate-950/50 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-2 p-1">
                  <button
                    type="button"
                    onClick={() => setPreviewModalIndex(idx)}
                    className="p-1.5 bg-white/90 hover:bg-white text-slate-800 rounded-full transition shadow hover:scale-105 cursor-pointer"
                    title={t('forms.upload.zoomPhotoTitle')}
                  >
                    <ZoomIn className="w-4 h-4 text-sky-700" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleRemovePhoto(idx)}
                    className="p-1.5 bg-rose-600 hover:bg-rose-700 text-white rounded-full transition shadow hover:scale-105 cursor-pointer"
                    title={t('forms.upload.deletePhotoTitle')}
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}

            {/* Empty slots placeholders if less than maxPhotos */}
            {Array.from({ length: maxPhotos - photos.length }).map((_, slotIdx) => (
              <div 
                key={`empty-${slotIdx}`}
                onClick={() => photos.length < maxPhotos && fileInputRef.current?.click()}
                className={`rounded-lg border-2 border-dashed border-slate-200 aspect-4/3 flex flex-col items-center justify-center text-slate-400 p-2 text-center transition cursor-pointer hover:border-slate-300 hover:bg-slate-50/50 ${
                  photos.length >= maxPhotos ? 'pointer-events-none opacity-40' : ''
                }`}
              >
                <ImageIcon className="w-5 h-5 mb-1 text-slate-300" />
                <span className="text-[10px] font-medium text-slate-400">
                  {t('forms.upload.emptySlot', { index: photos.length + slotIdx + 1 })}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Upload Dropzone / Button Area */}
      {photos.length < maxPhotos ? (
        <div
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          onClick={() => fileInputRef.current?.click()}
          className={`border-2 border-dashed rounded-xl p-5 text-center transition cursor-pointer flex flex-col items-center justify-center gap-2 ${
            isDragging 
              ? themeClasses.dropActive 
              : 'border-slate-300 hover:border-slate-400 bg-slate-50/50 hover:bg-slate-50'
          }`}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            multiple
            className="hidden"
            onChange={(e) => {
              if (e.target.files && e.target.files.length > 0) {
                handleFiles(e.target.files);
              }
            }}
          />
          <input
            ref={cameraInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            className="hidden"
            onChange={(e) => {
              if (e.target.files && e.target.files.length > 0) {
                handleFiles(e.target.files);
              }
            }}
          />

          <div className="p-3 bg-white rounded-full shadow-xs border border-slate-200 text-slate-600">
            {isProcessing ? (
              <div className="w-6 h-6 border-2 border-sky-600 border-t-transparent rounded-full animate-spin" />
            ) : (
              <Camera className="w-6 h-6 text-slate-600" />
            )}
          </div>

          <div className="space-y-2">
            <p className="text-xs font-bold text-slate-800">
              {isProcessing
                ? t('forms.upload.processingText')
                : t('forms.upload.dropHint')}
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  handleOpenLiveCamera();
                }}
                disabled={isProcessing}
                className={`px-4 py-2 min-h-[44px] rounded-lg text-xs font-bold flex items-center gap-1.5 shadow-xs transition cursor-pointer ${themeClasses.buttonBg}`}
              >
                <Camera className="w-4 h-4" />
                <span>{t('forms.takePhoto')}</span>
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  fileInputRef.current?.click();
                }}
                disabled={isProcessing}
                className="px-4 py-2 min-h-[44px] rounded-lg text-xs font-bold bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 flex items-center gap-1.5 shadow-2xs transition cursor-pointer"
              >
                <Upload className="w-4 h-4" />
                <span>{t('forms.upload.pickFromGallery')}</span>
              </button>
            </div>
            <p className="text-[11px] text-slate-500">
              {t('forms.upload.formatHint', { max: maxPhotos, remaining: remainingSlots })}
            </p>
            <p className="text-[10px] text-slate-400">
              {t('forms.upload.compressHint')}
            </p>
          </div>
        </div>
      ) : (
        <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-center text-xs text-slate-500 flex items-center justify-center gap-1.5">
          <CheckCircle2 className="w-4 h-4 text-emerald-600" />
          <span>{t('forms.upload.allSlotsFilled', { max: maxPhotos })}</span>
        </div>
      )}

      {/* Keterangan / Deskripsi Dokumentasi */}
      {onKeteranganChange && (
        <div className="space-y-1">
          <label className="block text-xs font-bold text-slate-700">
            {t('forms.upload.notesLabel')}
          </label>
          <textarea
            value={keterangan}
            onChange={(e) => onKeteranganChange(e.target.value)}
            rows={2}
            placeholder={resolvedPlaceholder}
            className={`w-full p-2.5 border border-slate-300 rounded-lg text-xs text-slate-800 placeholder-slate-400 outline-hidden transition ${themeClasses.activeRing} focus:ring-1 focus:border-transparent`}
          />
        </div>
      )}

      {/* Full Size Image Preview Modal */}
      {previewModalIndex !== null && photos[previewModalIndex] && (
        <div 
          className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in"
          onClick={() => setPreviewModalIndex(null)}
        >
          <div 
            className="relative max-w-4xl max-h-[90vh] bg-white rounded-xl overflow-hidden shadow-2xl flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="px-4 py-3 bg-slate-900 text-white flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ImageIcon className="w-4 h-4 text-sky-400" />
                <span className="text-xs font-bold font-mono">
                  {t('forms.upload.previewTitle', { current: previewModalIndex + 1, total: photos.length })}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleRemovePhoto(previewModalIndex)}
                  className="px-2.5 py-1 bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold rounded flex items-center gap-1 transition cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" /> {t('forms.upload.deletePhotoTitle')}
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewModalIndex(null)}
                  className="p-1 rounded-full text-slate-400 hover:text-white hover:bg-slate-800 transition cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Modal Body: Image */}
            <div className="p-3 bg-slate-100 flex items-center justify-center overflow-auto max-h-[75vh]">
              <img 
                src={photos[previewModalIndex]} 
                alt={t('forms.upload.previewTitle', { current: previewModalIndex + 1, total: photos.length })}
                className="max-h-[70vh] max-w-full object-contain rounded border border-slate-300 shadow-sm"
              />
            </div>

            {/* Modal Footer */}
            <div className="p-3 bg-white border-t border-slate-200 flex items-center justify-between text-xs text-slate-600">
              <span>{t('forms.upload.previewFooterHint')}</span>
              <div className="flex items-center gap-2">
                {previewModalIndex > 0 && (
                  <button
                    type="button"
                    onClick={() => setPreviewModalIndex(previewModalIndex - 1)}
                    className="px-2.5 py-1 border border-slate-300 rounded hover:bg-slate-50 cursor-pointer font-medium"
                  >
                    {t('forms.upload.prevBtn')}
                  </button>
                )}
                {previewModalIndex < photos.length - 1 && (
                  <button
                    type="button"
                    onClick={() => setPreviewModalIndex(previewModalIndex + 1)}
                    className="px-2.5 py-1 border border-slate-300 rounded hover:bg-slate-50 cursor-pointer font-medium"
                  >
                    {t('forms.upload.nextBtn')}
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Live Device Camera Modal */}
      <CameraCaptureModal
        isOpen={isCameraModalOpen}
        onClose={() => setIsCameraModalOpen(false)}
        onCapturePhoto={handleCameraCaptured}
        onFallbackSystemCamera={() => cameraInputRef.current?.click()}
        remainingSlots={remainingSlots}
        maxPhotos={maxPhotos}
        currentPhotoCount={photos.length}
        contextLabel={captureContextLabel || resolvedTitle}
      />
    </div>
  );
};
