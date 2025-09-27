import { useEffect, useRef, useState, forwardRef, useImperativeHandle, useCallback } from 'react';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { VRMLoaderPlugin, VRMUtils } from '@pixiv/three-vrm';
import PoseMapper from '../utils/PoseMapper';

const VRMViewer = forwardRef(({ onVRMLoaded, onBoneUpdate }, ref) => {
  const mountRef = useRef(null);
  const sceneRef = useRef(null);
  const rendererRef = useRef(null);
  const vrmRef = useRef(null);
  const animationIdRef = useRef(null);
  const controlsRef = useRef(null);
  const cameraRef = useRef(null);
  const poseMapperRef = useRef(new PoseMapper());
  const resizeObserverRef = useRef(null);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [loadingProgress, setLoadingProgress] = useState(0);

  // Throttle bone updates (apply directly to bone so we avoid React re-renders)
  const throttledBoneUpdate = useCallback((boneName, axis, value) => {
    if (vrmRef.current && vrmRef.current.humanoid) {
      try {
        const bone = vrmRef.current.humanoid.getNormalizedBoneNode(boneName);
        if (bone) {
          bone.rotation[axis] = value;
        }
      } catch (err) {
        console.error(`Error updating bone ${boneName}:`, err);
      }
    }
  }, []);

  useImperativeHandle(ref, () => ({
    updateBoneRotation: throttledBoneUpdate,
    applyPoseToVRM: (boneRotations) => {
      if (vrmRef.current) {
        poseMapperRef.current.applyPoseToVRM(vrmRef.current, boneRotations);
      }
    }
  }), [throttledBoneUpdate]);

  useEffect(() => {
    if (!mountRef.current) return;

    let isMounted = true;
    const container = mountRef.current;

    // --- Scene & renderer initialization ---
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0xf0f0f0);
    sceneRef.current = scene;

    // Remove any prior canvas if present (defensive)
    if (container.firstChild && container.firstChild.tagName === 'CANVAS') {
      container.removeChild(container.firstChild);
    }

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance'
    });

    // Pixel ratio (cap it for performance)
    const DPR = Math.min(window.devicePixelRatio || 1, 2);
    renderer.setPixelRatio(DPR);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    // We'll set _render_ size to container pixel size but keep the CSS size '100%'
    const setRendererSizeToContainer = () => {
      if (!container) return;
      const rect = container.getBoundingClientRect();
      const width = Math.max(1, Math.floor(rect.width));
      const height = Math.max(1, Math.floor(rect.height));
      // set internal buffer size (do not update DOM style here)
      renderer.setSize(width, height, false);
      // let canvas scale to container by CSS 100%
      renderer.domElement.style.width = '100%';
      renderer.domElement.style.height = '100%';
      renderer.domElement.style.display = 'block';
      // log for debugging
      // console.log('Renderer buffer set', width, height, 'DPR', DPR);
      return { width, height };
    };

    // Append canvas
    container.appendChild(renderer.domElement);
    rendererRef.current = renderer;

    // Camera: create with initial aspect from container
    const initialRect = container.getBoundingClientRect();
    const initialWidth = Math.max(1, Math.floor(initialRect.width));
    const initialHeight = Math.max(1, Math.floor(initialRect.height));
    const camera = new THREE.PerspectiveCamera(30.0, initialWidth / initialHeight, 0.1, 20.0);
    camera.position.set(0.0, 1.4, 3.0);
    cameraRef.current = camera;

    // Controls
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.screenSpacePanning = true;
    controls.target.set(0.0, 1.0, 0.0);
    controls.enableDamping = true;
    controls.dampingFactor = 0.05;
    controls.update();
    controlsRef.current = controls;

    // Lights / helpers
    const ambientLight = new THREE.AmbientLight(0xffffff, 0.6);
    scene.add(ambientLight);

    const directionalLight = new THREE.DirectionalLight(0xffffff, 0.8);
    directionalLight.position.set(1.0, 2.0, 1.0);
    scene.add(directionalLight);

    const gridHelper = new THREE.GridHelper(10, 10, 0x888888, 0xcccccc);
    gridHelper.position.y = -0.01;
    scene.add(gridHelper);

    // Set renderer size now
    setRendererSizeToContainer();

    // --- Load VRM ---
    const loader = new GLTFLoader();
    loader.register(parser => new VRMLoaderPlugin(parser));
    loader.crossOrigin = 'anonymous';

    loader.load(
      '/VRM1_Constraint_Twist_Sample.vrm',
      (gltf) => {
        if (!isMounted) return;
        const vrm = gltf.userData?.vrm;
        if (!vrm) {
          setError('No VRM data found in the loaded file');
          setLoading(false);
          return;
        }

        // Optimize & position
        VRMUtils.removeUnnecessaryVertices(gltf.scene);
        VRMUtils.combineSkeletons(gltf.scene);
        VRMUtils.combineMorphs(vrm);

        vrm.scene.position.set(0, 0, 0);
        vrm.scene.rotation.set(0, 0, 0);

        vrm.scene.traverse((obj) => {
          obj.frustumCulled = false;
          if (obj.isMesh) {
            obj.castShadow = false;
            obj.receiveShadow = false;
            if (obj.material) {
              obj.material.needsUpdate = true;
              if (obj.material.map) obj.material.map.generateMipmaps = false;
            }
          }
        });

        scene.add(vrm.scene);
        vrmRef.current = vrm;
        setLoading(false);

        // Extract bones and notify parent
        const humanoid = vrm.humanoid;
        const boneNames = [];
        if (humanoid) {
          const boneMap = humanoid.humanBones;
          for (const [boneName, boneInfo] of Object.entries(boneMap)) {
            if (boneInfo && boneInfo.node) boneNames.push(boneName);
          }
        }

        if (onVRMLoaded) onVRMLoaded(vrm, boneNames);

        // initial render
        renderer.render(scene, camera);
      },
      (progress) => {
        if (!isMounted) return;
        if (progress && progress.total) {
          const percent = Math.round(100.0 * (progress.loaded / progress.total));
          setLoadingProgress(percent);
        }
      },
      (err) => {
        if (!isMounted) return;
        console.error('Error loading VRM:', err);
        setError(`Failed to load VRM model: ${err.message || err}`);
        setLoading(false);
      }
    );

    // --- Animation loop ---
    const clock = new THREE.Clock();
    let lastFrameTime = 0;
    const targetFPS = 60;
    const frameInterval = 1000 / targetFPS;

    const animate = (now) => {
      if (!isMounted) return;
      animationIdRef.current = requestAnimationFrame(animate);

      if (now - lastFrameTime < frameInterval) return;
      lastFrameTime = now;

      const delta = clock.getDelta();
      if (controlsRef.current) controlsRef.current.update();
      if (vrmRef.current) {
        // update VRM with a safe delta
        vrmRef.current.update(Math.min(delta, 0.1));
      }
      if (rendererRef.current && sceneRef.current && cameraRef.current) {
        rendererRef.current.render(sceneRef.current, cameraRef.current);
      }
    };
    animate(0);

    // --- Resize handling (ResizeObserver for container-based resizing) ---
    const handleContainerResize = (width, height) => {
      if (!isMounted) return;
      if (cameraRef.current) {
        cameraRef.current.aspect = width / height;
        cameraRef.current.updateProjectionMatrix();
      }
      if (rendererRef.current) {
        // keep DPR, set buffer size (don't update inline px style)
        rendererRef.current.setSize(Math.max(1, Math.floor(width)), Math.max(1, Math.floor(height)), false);
      }
    };

    // use ResizeObserver so it responds to layout changes of the parent
    if (typeof ResizeObserver !== 'undefined') {
      resizeObserverRef.current = new ResizeObserver((entries) => {
        for (const entry of entries) {
          const cr = entry.contentRect;
          const w = Math.max(1, cr.width);
          const h = Math.max(1, cr.height);
          handleContainerResize(w, h);
        }
      });
      resizeObserverRef.current.observe(container);
    } else {
      // fallback to window resize
      const onWinResize = () => {
        const rect = container.getBoundingClientRect();
        handleContainerResize(rect.width, rect.height);
      };
      window.addEventListener('resize', onWinResize);
    }

    // Cleanup
    return () => {
      isMounted = false;

      if (animationIdRef.current) cancelAnimationFrame(animationIdRef.current);

      if (resizeObserverRef.current && resizeObserverRef.current.disconnect) {
        resizeObserverRef.current.disconnect();
      } else {
        window.removeEventListener('resize', () => {});
      }

      // Remove canvas from DOM
      if (renderer && renderer.domElement && container.contains(renderer.domElement)) {
        container.removeChild(renderer.domElement);
      }

      // Dispose controls
      if (controlsRef.current) {
        controlsRef.current.dispose();
      }

      // Dispose renderer
      try {
        renderer.forceContextLoss();
        renderer.dispose();
      } catch (e) {
        console.warn('Error disposing renderer:', e);
      }

      // Dispose scene geometries/materials if needed (lightweight)
      if (scene) {
        scene.traverse((child) => {
          if (child.geometry) {
            child.geometry.dispose();
          }
          if (child.material) {
            if (Array.isArray(child.material)) {
              child.material.forEach((m) => m && m.dispose && m.dispose());
            } else {
              child.material.dispose && child.material.dispose();
            }
          }
        });
      }

      sceneRef.current = null;
      rendererRef.current = null;
      vrmRef.current = null;
      controlsRef.current = null;
      cameraRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onVRMLoaded]);

  if (error) {
    return (
      <div className="flex items-center justify-center w-full h-96 bg-red-50 border border-red-200 rounded-lg">
        <div className="text-red-600 text-center">
          <p className="font-semibold">Error loading VRM model</p>
          <p className="text-sm">{error}</p>
          <p className="text-xs mt-2">Make sure the VRM file is in the public directory (e.g. /public/your.vrm)</p>
        </div>
      </div>
    );
  }

  return (
    <div className="relative">
      {loading && (
        <div className="absolute inset-0 flex items-center justify-center bg-white bg-opacity-90 z-10 rounded-lg">
          <div className="text-center">
            <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600 mx-auto mb-4"></div>
            <p className="text-gray-700 font-medium">Loading VRM model...</p>
            <p className="text-sm text-gray-500">{loadingProgress}% complete</p>
            <div className="w-48 bg-gray-200 rounded-full h-2 mt-2">
              <div
                className="bg-blue-600 h-2 rounded-full transition-all duration-300"
                style={{ width: `${loadingProgress}%` }}
              />
            </div>
          </div>
        </div>
      )}
      {/* mountRef must have non-zero width/height in layout (tailwind examples below) */}
      <div
        ref={mountRef}
        className="w-full h-96 border border-gray-200 rounded-lg overflow-hidden bg-gray-50"
      />
      {!loading && !error && (
        <div className="absolute bottom-2 left-2 bg-black bg-opacity-50 text-white text-xs px-2 py-1 rounded">
          Use mouse to rotate • Scroll to zoom • Move sliders to animate
        </div>
      )}
    </div>
  );
});

VRMViewer.displayName = 'VRMViewer';
export default VRMViewer;
