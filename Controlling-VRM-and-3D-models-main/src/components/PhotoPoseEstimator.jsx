import { useRef, useState, useCallback } from 'react';
import { Pose } from '@mediapipe/pose';
import { drawConnectors, drawLandmarks } from '@mediapipe/drawing_utils';
import PoseMapper from '../utils/PoseMapper';

const PhotoPoseEstimator = ({ onPoseExtracted, isEnabled = false }) => {
  const [uploadedImage, setUploadedImage] = useState(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [detectedPose, setDetectedPose] = useState(null);
  const [error, setError] = useState(null);
  const canvasRef = useRef(null);
  const fileInputRef = useRef(null);
  const poseRef = useRef(null);
  const poseMapperRef = useRef(new PoseMapper());

  // Map photo pose to VRM bones using advanced PoseMapper
  const mapPhotoToVRM = useCallback((poseLandmarks) => {
    return poseMapperRef.current.mapPoseToVRM(poseLandmarks);
  }, []);

  // Initialize MediaPipe Pose for photo processing
  const initializePose = useCallback(async () => {
    if (poseRef.current) return poseRef.current;

    const pose = new Pose({
      locateFile: (file) => {
        return `https://cdn.jsdelivr.net/npm/@mediapipe/pose/${file}`;
      }
    });

    pose.setOptions({
      modelComplexity: 2, // Higher complexity for better static image analysis
      smoothLandmarks: false, // No smoothing needed for static images
      enableSegmentation: false,
      minDetectionConfidence: 0.8,
      minTrackingConfidence: 0.5
    });

    poseRef.current = pose;
    return pose;
  }, []);

  // Handle file upload
  const handleFileUpload = useCallback(async (event) => {
    const file = event.target.files[0];
    if (!file) return;

    // Validate file type
    if (!file.type.startsWith('image/')) {
      setError('Please upload a valid image file');
      return;
    }

    setError(null);
    setIsProcessing(true);

    try {
      // Create image element
      const img = new Image();
      const imageUrl = URL.createObjectURL(file);

      img.onload = async () => {
        setUploadedImage(imageUrl);

        // Process the image with MediaPipe
        const pose = await initializePose();

        pose.onResults((results) => {
          // Draw results on canvas
          if (canvasRef.current) {
            const canvas = canvasRef.current;
            const ctx = canvas.getContext('2d');

            canvas.width = img.width;
            canvas.height = img.height;

            ctx.save();
            ctx.clearRect(0, 0, canvas.width, canvas.height);
            ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

            if (results.poseLandmarks) {
              drawConnectors(ctx, results.poseLandmarks, Pose.POSE_CONNECTIONS, {
                color: '#00FF00',
                lineWidth: 4
              });
              drawLandmarks(ctx, results.poseLandmarks, {
                color: '#FF0000',
                lineWidth: 2,
                radius: 6
              });

              // Extract pose and apply to VRM
              const vrmRotations = mapPhotoToVRM(results.poseLandmarks);
              setDetectedPose(vrmRotations);

              if (onPoseExtracted) {
                onPoseExtracted(vrmRotations);
              }
            } else {
              setError('No pose detected in the image. Try a clearer photo with a visible person.');
            }

            ctx.restore();
          }

          setIsProcessing(false);
        });

        // Send image to MediaPipe
        await pose.send({ image: img });
      };

      img.onerror = () => {
        setError('Failed to load the image');
        setIsProcessing(false);
      };

      img.src = imageUrl;

    } catch (error) {
      console.error('Error processing image:', error);
      setError('Failed to process the image');
      setIsProcessing(false);
    }
  }, [initializePose, mapPhotoToVRM, onPoseExtracted]);

  // Clear uploaded image
  const clearImage = useCallback(() => {
    setUploadedImage(null);
    setDetectedPose(null);
    setError(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  }, []);

  // Apply detected pose to VRM
  const applyPoseToVRM = useCallback(() => {
    if (detectedPose && onPoseExtracted) {
      onPoseExtracted(detectedPose);
    }
  }, [detectedPose, onPoseExtracted]);

  if (!isEnabled) {
    return (
      <div className="text-center p-4 bg-gray-100 rounded-lg">
        <p className="text-gray-600">Photo pose estimation is disabled</p>
        <p className="text-sm text-gray-500">Enable to upload photos and extract poses</p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Upload Section */}
      <div className="border-2 border-dashed border-gray-300 rounded-lg p-6 text-center">
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          onChange={handleFileUpload}
          className="hidden"
        />

        {!uploadedImage ? (
          <div>
            <div className="text-4xl mb-2">📸</div>
            <p className="text-gray-600 mb-2">Upload a photo to extract pose</p>
            <button
              onClick={() => fileInputRef.current?.click()}
              className="px-4 py-2 bg-blue-500 hover:bg-blue-600 text-white rounded-lg transition-colors"
            >
              Choose Photo
            </button>
            <p className="text-xs text-gray-500 mt-2">
              Supports JPG, PNG, WebP formats
            </p>
          </div>
        ) : (
          <div>
            <p className="text-green-600 mb-2">✅ Photo uploaded successfully</p>
            <div className="flex justify-center space-x-2">
              <button
                onClick={() => fileInputRef.current?.click()}
                className="px-3 py-1 text-sm bg-gray-100 hover:bg-gray-200 rounded transition-colors"
              >
                Change Photo
              </button>
              <button
                onClick={clearImage}
                className="px-3 py-1 text-sm bg-red-100 hover:bg-red-200 text-red-600 rounded transition-colors"
              >
                Clear
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Processing Status */}
      {isProcessing && (
        <div className="text-center p-4 bg-blue-50 border border-blue-200 rounded-lg">
          <div className="animate-spin rounded-full h-6 w-6 border-b-2 border-blue-600 mx-auto mb-2"></div>
          <p className="text-blue-700">Analyzing pose in photo...</p>
        </div>
      )}

      {/* Error Display */}
      {error && (
        <div className="p-4 bg-red-50 border border-red-200 rounded-lg">
          <p className="text-red-600 text-sm">{error}</p>
        </div>
      )}

      {/* Results Canvas */}
      {uploadedImage && (
        <div className="space-y-2">
          <h4 className="font-medium">Pose Detection Results:</h4>
          <canvas
            ref={canvasRef}
            className="w-full h-auto border border-gray-300 rounded-lg bg-black max-h-96"
          />

          {detectedPose && (
            <div className="flex justify-between items-center p-3 bg-green-50 border border-green-200 rounded-lg">
              <div>
                <p className="text-green-700 font-medium">✅ Pose detected successfully!</p>
                <p className="text-sm text-green-600">
                  Found {Object.keys(detectedPose).length} bone rotations
                </p>
              </div>
              <button
                onClick={applyPoseToVRM}
                className="px-4 py-2 bg-green-500 hover:bg-green-600 text-white rounded-lg transition-colors"
              >
                Apply to VRM
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default PhotoPoseEstimator;
