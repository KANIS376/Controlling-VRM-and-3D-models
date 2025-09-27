import { useEffect, useRef, useState, useCallback } from 'react';
import { Pose } from '@mediapipe/pose';
import { Hands } from '@mediapipe/hands';
import { Camera } from '@mediapipe/camera_utils';
import { drawConnectors, drawLandmarks } from '@mediapipe/drawing_utils';
import PoseMapper from '../utils/PoseMapper';

const MediaPipeCamera = ({ onPoseUpdate, onHandsUpdate, isEnabled = false }) => {
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const poseRef = useRef(null);
  const handsRef = useRef(null);
  const cameraRef = useRef(null);
  const poseMapperRef = useRef(new PoseMapper());
  const [isInitialized, setIsInitialized] = useState(false);
  const [error, setError] = useState(null);

  // Map MediaPipe pose to VRM bones using advanced PoseMapper
  const mapPoseToVRM = useCallback((poseLandmarks) => {
    return poseMapperRef.current.mapPoseToVRM(poseLandmarks);
  }, []);

  // Map MediaPipe hands to VRM finger bones with correct handedness
  const mapHandsToVRM = useCallback((handsResults) => {
    if (!handsResults || !handsResults.multiHandLandmarks) return {};

    const boneRotations = {};

    handsResults.multiHandLandmarks.forEach((landmarks, index) => {
      const handedness = handsResults.multiHandedness[index];
      // MediaPipe returns mirrored handedness, so we need to flip it
      const isLeft = handedness.label === 'Right'; // Flip because of camera mirroring
      const prefix = isLeft ? 'left' : 'right';

      try {
        // Hand landmarks indices
        const WRIST = 0;
        const THUMB_TIP = 4, THUMB_IP = 3, THUMB_MCP = 2, THUMB_CMC = 1;
        const INDEX_TIP = 8, INDEX_DIP = 7, INDEX_PIP = 6, INDEX_MCP = 5;
        const MIDDLE_TIP = 12, MIDDLE_DIP = 11, MIDDLE_PIP = 10, MIDDLE_MCP = 9;
        const RING_TIP = 16, RING_DIP = 15, RING_PIP = 14, RING_MCP = 13;
        const PINKY_TIP = 20, PINKY_DIP = 19, PINKY_PIP = 18, PINKY_MCP = 17;

        // Calculate finger rotations based on curl
        const calculateFingerCurl = (tip, pip, mcp) => {
          const angle1 = Math.atan2(landmarks[pip].y - landmarks[mcp].y, landmarks[pip].x - landmarks[mcp].x);
          const angle2 = Math.atan2(landmarks[tip].y - landmarks[pip].y, landmarks[tip].x - landmarks[pip].x);
          return Math.abs(angle2 - angle1) * 0.5;
        };

        // Thumb
        if (landmarks[THUMB_TIP] && landmarks[THUMB_IP] && landmarks[THUMB_MCP]) {
          const thumbCurl = calculateFingerCurl(THUMB_TIP, THUMB_IP, THUMB_MCP);
          boneRotations[`${prefix}ThumbProximal`] = {
            x: Math.max(-Math.PI/4, Math.min(Math.PI/4, thumbCurl))
          };
        }

        // Index finger
        if (landmarks[INDEX_TIP] && landmarks[INDEX_PIP] && landmarks[INDEX_MCP]) {
          const indexCurl = calculateFingerCurl(INDEX_TIP, INDEX_PIP, INDEX_MCP);
          boneRotations[`${prefix}IndexProximal`] = {
            x: Math.max(0, Math.min(Math.PI/2, indexCurl))
          };
        }

        // Middle finger
        if (landmarks[MIDDLE_TIP] && landmarks[MIDDLE_PIP] && landmarks[MIDDLE_MCP]) {
          const middleCurl = calculateFingerCurl(MIDDLE_TIP, MIDDLE_PIP, MIDDLE_MCP);
          boneRotations[`${prefix}MiddleProximal`] = {
            x: Math.max(0, Math.min(Math.PI/2, middleCurl))
          };
        }

        // Ring finger
        if (landmarks[RING_TIP] && landmarks[RING_PIP] && landmarks[RING_MCP]) {
          const ringCurl = calculateFingerCurl(RING_TIP, RING_PIP, RING_MCP);
          boneRotations[`${prefix}RingProximal`] = {
            x: Math.max(0, Math.min(Math.PI/2, ringCurl))
          };
        }

        // Pinky finger
        if (landmarks[PINKY_TIP] && landmarks[PINKY_PIP] && landmarks[PINKY_MCP]) {
          const pinkyCurl = calculateFingerCurl(PINKY_TIP, PINKY_PIP, PINKY_MCP);
          boneRotations[`${prefix}LittleProximal`] = {
            x: Math.max(0, Math.min(Math.PI/2, pinkyCurl))
          };
        }

      } catch (error) {
        console.error('Error mapping hands to VRM:', error);
      }
    });

    return boneRotations;
  }, []);

  // Initialize MediaPipe
  useEffect(() => {
    if (!isEnabled) return;

    const initializeMediaPipe = async () => {
      try {
        // Initialize Pose
        const pose = new Pose({
          locateFile: (file) => {
            return `https://cdn.jsdelivr.net/npm/@mediapipe/pose/${file}`;
          }
        });

        pose.setOptions({
          modelComplexity: 1,
          smoothLandmarks: true,
          enableSegmentation: false,
          smoothSegmentation: false,
          minDetectionConfidence: 0.7,
          minTrackingConfidence: 0.5
        });

        pose.onResults((results) => {
          // Draw pose on canvas
          if (canvasRef.current && results.image) {
            const canvas = canvasRef.current;
            const ctx = canvas.getContext('2d');
            canvas.width = results.image.width;
            canvas.height = results.image.height;

            ctx.save();
            ctx.clearRect(0, 0, canvas.width, canvas.height);

            // Flip the image horizontally to match user's perspective
            ctx.scale(-1, 1);
            ctx.translate(-canvas.width, 0);
            ctx.drawImage(results.image, 0, 0, canvas.width, canvas.height);

            if (results.poseLandmarks) {
              // Flip landmarks back for drawing
              const flippedLandmarks = results.poseLandmarks.map(landmark => ({
                ...landmark,
                x: 1 - landmark.x
              }));

              drawConnectors(ctx, flippedLandmarks, Pose.POSE_CONNECTIONS, {color: '#00FF00', lineWidth: 2});
              drawLandmarks(ctx, flippedLandmarks, {color: '#FF0000', lineWidth: 2});
            }
            ctx.restore();
          }

          // Process pose landmarks (use original coordinates for calculations)
          if (results.poseLandmarks && onPoseUpdate) {
            const vrmRotations = mapPoseToVRM(results.poseLandmarks);
            onPoseUpdate(vrmRotations);
          }
        });

        poseRef.current = pose;

        // Initialize Hands
        const hands = new Hands({
          locateFile: (file) => {
            return `https://cdn.jsdelivr.net/npm/@mediapipe/hands/${file}`;
          }
        });

        hands.setOptions({
          maxNumHands: 2,
          modelComplexity: 1,
          minDetectionConfidence: 0.7,
          minTrackingConfidence: 0.5
        });

        hands.onResults((results) => {
          if (results.multiHandLandmarks && onHandsUpdate) {
            const vrmRotations = mapHandsToVRM(results);
            onHandsUpdate(vrmRotations);
          }
        });

        handsRef.current = hands;

        // Initialize Camera
        if (videoRef.current) {
          const camera = new Camera(videoRef.current, {
            onFrame: async () => {
              if (poseRef.current && handsRef.current && videoRef.current) {
                await poseRef.current.send({image: videoRef.current});
                await handsRef.current.send({image: videoRef.current});
              }
            },
            width: 640,
            height: 480
          });

          cameraRef.current = camera;
          await camera.start();
          setIsInitialized(true);
        }

      } catch (error) {
        console.error('Error initializing MediaPipe:', error);
        setError(error.message);
      }
    };

    initializeMediaPipe();

    return () => {
      if (cameraRef.current) {
        cameraRef.current.stop();
      }
    };
  }, [isEnabled, mapPoseToVRM, mapHandsToVRM, onPoseUpdate, onHandsUpdate]);

  if (!isEnabled) {
    return (
      <div className="text-center p-4 bg-gray-100 rounded-lg">
        <p className="text-gray-600">Camera tracking is disabled</p>
        <p className="text-sm text-gray-500">Enable camera to control VRM with your movements</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="text-center p-4 bg-red-50 border border-red-200 rounded-lg">
        <p className="text-red-600 font-semibold">Camera Error</p>
        <p className="text-sm text-red-500">{error}</p>
      </div>
    );
  }

  return (
    <div className="relative">
      <video
        ref={videoRef}
        className="hidden"
        playsInline
      />
      <canvas
        ref={canvasRef}
        className="w-full h-auto border border-gray-300 rounded-lg bg-black"
        style={{ maxHeight: '300px' }}
      />
      {!isInitialized && (
        <div className="absolute inset-0 flex items-center justify-center bg-black bg-opacity-50 rounded-lg">
          <div className="text-white text-center">
            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-white mx-auto mb-2"></div>
            <p>Initializing camera...</p>
          </div>
        </div>
      )}
      {isInitialized && (
        <div className="absolute top-2 left-2 bg-green-500 text-white text-xs px-2 py-1 rounded">
          Live Tracking Active
        </div>
      )}
      <div className="absolute bottom-2 left-2 bg-black bg-opacity-50 text-white text-xs px-2 py-1 rounded">
        Mirror view - Move naturally
      </div>
    </div>
  );
};

export default MediaPipeCamera;
