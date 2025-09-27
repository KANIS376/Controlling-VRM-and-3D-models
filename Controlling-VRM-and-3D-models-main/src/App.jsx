import { useState, useCallback, useMemo, useRef } from 'react';
import VRMViewer from './components/VRMViewer';
import MediaPipeCamera from './components/MediaPipeCamera';
import PhotoPoseEstimator from './components/PhotoPoseEstimator';
import TrackingInstructions from './components/TrackingInstructions'
import './App.css'

function App() {
  const [vrm, setVrm] = useState(null);
  const [availableBones, setAvailableBones] = useState([]);
  const [boneRotations, setBoneRotations] = useState({});
  const [cameraEnabled, setCameraEnabled] = useState(false);
  const [controlMode, setControlMode] = useState('manual'); // 'manual', 'camera', or 'photo'
  const [showInstructions, setShowInstructions] = useState(false);
  const vrmViewerRef = useRef(null);
  const updateTimeoutRef = useRef(null);

  const handleVRMLoaded = useCallback((vrmInstance, boneNames) => {
    setVrm(vrmInstance);
    setAvailableBones(boneNames);

    // Initialize bone rotations
    const initialRotations = {};
    boneNames.forEach(boneName => {
      initialRotations[boneName] = { x: 0, y: 0, z: 0 };
    });
    setBoneRotations(initialRotations);
  }, []);

  // Handle pose updates from MediaPipe
  const handlePoseUpdate = useCallback((poseRotations) => {
    if (controlMode !== 'camera' || !vrmViewerRef.current) return;

    // Use the advanced pose mapping system
    vrmViewerRef.current.applyPoseToVRM(poseRotations);

    // Update state for display (throttled)
    if (updateTimeoutRef.current) {
      clearTimeout(updateTimeoutRef.current);
    }

    updateTimeoutRef.current = setTimeout(() => {
      setBoneRotations(prev => {
        const updated = { ...prev };
        Object.entries(poseRotations).forEach(([boneName, rotations]) => {
          if (!updated[boneName]) updated[boneName] = { x: 0, y: 0, z: 0 };
          Object.entries(rotations).forEach(([axis, value]) => {
            updated[boneName][axis] = value;
          });
        });
        return updated;
      });
    }, 50);
  }, [controlMode]);

  // Handle hand updates from MediaPipe
  const handleHandsUpdate = useCallback((handRotations) => {
    if (controlMode !== 'camera' || !vrmViewerRef.current) return;

    Object.entries(handRotations).forEach(([boneName, rotations]) => {
      Object.entries(rotations).forEach(([axis, value]) => {
        if (vrmViewerRef.current) {
          vrmViewerRef.current.updateBoneRotation(boneName, axis, value);
        }
      });
    });
  }, [controlMode]);

  // Handle photo pose extraction
  const handlePhotoPoseExtracted = useCallback((poseRotations) => {
    if (!vrmViewerRef.current) return;

    // Use the advanced pose mapping system
    vrmViewerRef.current.applyPoseToVRM(poseRotations);

    // Update state for display
    setBoneRotations(prev => {
      const updated = { ...prev };
      Object.entries(poseRotations).forEach(([boneName, rotations]) => {
        if (!updated[boneName]) updated[boneName] = { x: 0, y: 0, z: 0 };
        Object.entries(rotations).forEach(([axis, value]) => {
          updated[boneName][axis] = value;
        });
      });
      return updated;
    });
  }, []);

  // Manual slider update (only works in manual mode)
  const updateBoneRotation = useCallback((boneName, axis, value) => {
    if (controlMode !== 'manual') return;

    if (vrmViewerRef.current) {
      vrmViewerRef.current.updateBoneRotation(boneName, axis, value);
    }

    setBoneRotations(prev => ({
      ...prev,
      [boneName]: {
        ...prev[boneName],
        [axis]: value
      }
    }));
  }, [controlMode]);

  // Reset all bones to neutral position
  const resetAllBones = useCallback(() => {
    if (vrm && vrm.humanoid) {
      availableBones.forEach(boneName => {
        const bone = vrm.humanoid.getNormalizedBoneNode(boneName);
        if (bone) {
          bone.rotation.x = 0;
          bone.rotation.y = 0;
          bone.rotation.z = 0;
        }
      });

      const resetRotations = {};
      availableBones.forEach(boneName => {
        resetRotations[boneName] = { x: 0, y: 0, z: 0 };
      });
      setBoneRotations(resetRotations);
    }
  }, [vrm, availableBones]);

  const toggleControlMode = useCallback(() => {
    let newMode;
    if (controlMode === 'manual') {
      newMode = 'camera';
    } else if (controlMode === 'camera') {
      newMode = 'photo';
    } else {
      newMode = 'manual';
    }

    setControlMode(newMode);

    if (newMode === 'camera') {
      setCameraEnabled(true);
      resetAllBones(); // Reset to neutral pose when switching to camera
    } else {
      setCameraEnabled(false);
    }
  }, [controlMode, resetAllBones]);

  // Filter bones for upper body only
  const upperBodyBones = useMemo(() => {
    return availableBones.filter(boneName => {
      const upperBodyKeywords = [
        'head', 'neck', 'chest', 'spine', 'shoulder', 'upperArm', 'lowerArm', 'hand',
        'thumb', 'index', 'middle', 'ring', 'little', 'eye', 'jaw'
      ];
      return upperBodyKeywords.some(keyword =>
        boneName.toLowerCase().includes(keyword.toLowerCase())
      );
    });
  }, [availableBones]);

  // Generate bone controls
  const boneControls = useMemo(() => {
    return upperBodyBones.map(boneName => {
      const currentRotation = boneRotations[boneName] || { x: 0, y: 0, z: 0 };

      return (
        <div key={boneName} className="mb-4 p-3 border border-gray-200 rounded-lg bg-gray-50">
          <h4 className="font-medium text-sm mb-2 text-gray-700">{boneName}</h4>

          {['x', 'y', 'z'].map(axis => (
            <div key={axis} className="mb-2">
              <div className="flex justify-between items-center mb-1">
                <label className="text-xs font-medium text-gray-600 uppercase">
                  {axis} Rotation
                </label>
                <span className="text-xs text-gray-500 font-mono">
                  {currentRotation[axis].toFixed(3)}
                </span>
              </div>
              <input
                type="range"
                min={-Math.PI}
                max={Math.PI}
                step={0.01}
                value={currentRotation[axis]}
                onChange={(e) => {
                  const value = parseFloat(e.target.value);
                  updateBoneRotation(boneName, axis, value);
                }}
                disabled={controlMode !== 'manual'}
                className={`w-full h-1 bg-gray-200 rounded-lg appearance-none cursor-pointer slider ${
                  controlMode !== 'manual' ? 'opacity-50 cursor-not-allowed' : ''
                }`}
              />
            </div>
          ))}
        </div>
      );
    });
  }, [upperBodyBones, boneRotations, updateBoneRotation, controlMode]);

  return (
    <div className="min-h-screen bg-gray-100">
      <div className="container mx-auto px-4 py-8">
        <header className="text-center mb-8">
          <h1 className="text-4xl font-bold text-gray-800 mb-2">VRM Joint Controller</h1>
          <p className="text-gray-600">Control VRM model joints with manual sliders, camera tracking, or photo pose estimation</p>
        </header>

        {/* Control Mode Toggle */}
        <div className="mb-6 bg-white rounded-lg shadow-sm border p-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-lg font-semibold mb-1">Control Mode</h3>
              <p className="text-sm text-gray-600">
                {controlMode === 'manual'
                  ? 'Use sliders to manually control joints'
                  : controlMode === 'camera'
                  ? 'Use camera to track your movements and control the VRM model'
                  : 'Upload a photo to extract and apply the pose to your VRM model'
                }
              </p>
            </div>
            <div className="flex space-x-2">
              {controlMode === 'camera' && (
                <button
                  onClick={() => setShowInstructions(!showInstructions)}
                  className="px-4 py-2 bg-gray-500 hover:bg-gray-600 text-white rounded-lg font-medium transition-all"
                >
                  📖 Help
                </button>
              )}
              <button
                onClick={toggleControlMode}
                className={`px-6 py-3 rounded-lg font-medium transition-all ${
                  controlMode === 'camera'
                    ? 'bg-green-500 hover:bg-green-600 text-white'
                    : controlMode === 'photo'
                    ? 'bg-purple-500 hover:bg-purple-600 text-white'
                    : 'bg-blue-500 hover:bg-blue-600 text-white'
                }`}
              >
                {controlMode === 'manual'
                  ? '📹 Camera Tracking'
                  : controlMode === 'camera'
                  ? '📸 Photo Pose'
                  : '🎛️ Manual Control'
                }
              </button>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* 3D Viewer */}
          <div className="lg:col-span-2 space-y-6">
            <div className="bg-white rounded-lg shadow-sm border p-4">
              <h2 className="text-xl font-semibold mb-4">3D Model Viewer</h2>
              <VRMViewer
                ref={vrmViewerRef}
                onVRMLoaded={handleVRMLoaded}
              />
            </div>

            {/* Camera Feed */}
            {controlMode === 'camera' && (
              <div className="bg-white rounded-lg shadow-sm border p-4">
                <h2 className="text-xl font-semibold mb-4">Camera Feed & Pose Detection</h2>
                <MediaPipeCamera
                  isEnabled={cameraEnabled}
                  onPoseUpdate={handlePoseUpdate}
                  onHandsUpdate={handleHandsUpdate}
                />
                <div className="mt-2 text-xs text-gray-500">
                  Position yourself in front of the camera. The system tracks your upper body movements.
                </div>
              </div>
            )}

            {/* Photo Pose Estimator */}
            {controlMode === 'photo' && (
              <div className="bg-white rounded-lg shadow-sm border p-4">
                <h2 className="text-xl font-semibold mb-4">Photo Pose Estimation</h2>
                <PhotoPoseEstimator
                  isEnabled={controlMode === 'photo'}
                  onPoseExtracted={handlePhotoPoseExtracted}
                />
                <div className="mt-2 text-xs text-gray-500">
                  Upload a photo with a clear view of a person to extract and apply their pose.
                </div>
              </div>
            )}
          </div>

          {/* Joint Controls */}
          <div className="lg:col-span-1">
            <div className="bg-white rounded-lg shadow-sm border p-4">
              <div className="flex justify-between items-center mb-4">
                <h2 className="text-xl font-semibold">
                  {controlMode === 'manual'
                    ? 'Manual Controls'
                    : controlMode === 'camera'
                    ? 'Live Tracking Data'
                    : 'Photo Pose Data'
                  }
                </h2>
                {upperBodyBones.length > 0 && (
                  <button
                    onClick={resetAllBones}
                    className="px-3 py-1 bg-red-500 hover:bg-red-600 text-white text-sm rounded-lg transition-all"
                  >
                    Reset All
                  </button>
                )}
              </div>

              {upperBodyBones.length === 0 ? (
                <div className="text-center py-8 text-gray-500">
                  <p>Loading joint controls...</p>
                  <p className="text-sm mt-2">Please wait for the VRM model to load</p>
                </div>
              ) : (
                <div className="space-y-4 max-h-96 overflow-y-auto">
                  {(controlMode === 'camera' || controlMode === 'photo') && (
                    <div className={`${
                      controlMode === 'camera' ? 'bg-blue-50 border-blue-200' : 'bg-purple-50 border-purple-200'
                    } border rounded-lg p-3 mb-4`}>
                      <p className={`text-sm ${
                        controlMode === 'camera' ? 'text-blue-700' : 'text-purple-700'
                      }`}>
                        <strong>
                          {controlMode === 'camera' ? 'Camera Mode Active:' : 'Photo Mode Active:'}
                        </strong> Sliders show {controlMode === 'camera' ? 'live tracking' : 'extracted pose'} data.
                        {controlMode === 'camera'
                          ? ' Move your body to control the VRM model!'
                          : ' Upload a photo to extract a new pose!'
                        }
                      </p>
                    </div>
                  )}
                  {boneControls}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Model Information */}
        {vrm && (
          <div className="mt-6 bg-white rounded-lg shadow-sm border p-4">
            <h3 className="text-lg font-semibold mb-2">Model Information</h3>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-sm">
              <div>
                <span className="font-medium">Upper Body Bones:</span> {upperBodyBones.length}
              </div>
              <div>
                <span className="font-medium">Control Mode:</span> {
                  controlMode === 'manual'
                    ? 'Manual Sliders'
                    : controlMode === 'camera'
                    ? 'Camera Tracking'
                    : 'Photo Pose'
                }
              </div>
              <div>
                <span className="font-medium">Model Name:</span> {vrm.meta?.title || 'Unnamed'}
              </div>
            </div>
            <div className="mt-2 text-xs text-gray-500">
              {controlMode === 'manual'
                ? 'Use the sliders to manually control each joint. Switch modes for automatic tracking.'
                : controlMode === 'camera'
                ? 'Your movements are being tracked and applied to the VRM model in real-time. Upper body only.'
                : 'Photo pose has been extracted and applied to the VRM model. Switch modes to try other controls.'
              }
            </div>
          </div>
        )}
      </div>

      {/* Instructions Modal */}
      {showInstructions && (
        <TrackingInstructions onClose={() => setShowInstructions(false)} />
      )}
    </div>
  );
}

export default App;
