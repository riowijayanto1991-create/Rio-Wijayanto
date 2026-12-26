import assert from 'node:assert/strict';
import {
  computeTargetCaptureDimensions,
  estimateDataUrlByteSize,
  formatApproxPhotoSize,
  buildCameraConstraints,
  stopMediaStreamTracks,
  classifyCameraAccessError
} from '../src/utils/cameraCaptureUtils';

console.log('Running cameraCaptureUtils tests...');

// 1. Scaling respects maxDimension & aspect ratio without upscaling
assert.deepEqual(computeTargetCaptureDimensions(1920, 1080, 1280), { width: 1280, height: 720 });
assert.deepEqual(computeTargetCaptureDimensions(1080, 1920, 1280), { width: 720, height: 1280 });
assert.deepEqual(computeTargetCaptureDimensions(800, 600, 1280), { width: 800, height: 600 });
assert.deepEqual(computeTargetCaptureDimensions(0, 0, 1280), { width: 1280, height: 720 });

// 2. Data URL byte estimation & readable size formatting
const sampleBase64 = 'data:image/jpeg;base64,' + 'A'.repeat(400); // 400 base64 chars = 300 bytes
assert.equal(estimateDataUrlByteSize(sampleBase64), 300);
assert.equal(estimateDataUrlByteSize(''), 0);
assert.equal(formatApproxPhotoSize(45000), '44 KB');
assert.equal(formatApproxPhotoSize(1572864), '1.5 MB');

// 3. Camera constraints builder
const rearConstraints = buildCameraConstraints('environment');
assert.deepEqual(rearConstraints.audio, false);
assert.deepEqual((rearConstraints.video as MediaTrackConstraints).facingMode, { ideal: 'environment' });

const frontConstraints = buildCameraConstraints('user');
assert.deepEqual((frontConstraints.video as MediaTrackConstraints).facingMode, { ideal: 'user' });

// 4. Stream cleanup stops every track safely
let stoppedCount = 0;
const mockStream = {
  getTracks: () => [
    { stop: () => { stoppedCount++; } },
    { stop: () => { stoppedCount++; } }
  ]
} as unknown as MediaStream;
stopMediaStreamTracks(mockStream);
assert.equal(stoppedCount, 2);
stopMediaStreamTracks(null);

// 5. Error classification in Indonesian
assert.equal(classifyCameraAccessError({ name: 'NotAllowedError' }).code, 'PERMISSION_DENIED');
assert.equal(classifyCameraAccessError({ name: 'NotFoundError' }).code, 'NOT_FOUND');
assert.equal(classifyCameraAccessError({ name: 'NotReadableError' }).code, 'IN_USE');
assert.equal(classifyCameraAccessError({ name: 'OverconstrainedError' }).code, 'OVERCONSTRAINED');
assert.equal(classifyCameraAccessError({ name: 'NotSupportedError' }).code, 'NOT_SUPPORTED');

console.log('✓ All cameraCaptureUtils tests passed.');
