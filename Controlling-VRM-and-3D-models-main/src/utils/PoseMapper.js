import * as THREE from 'three';

/**
 * Advanced Pose Mapper for accurate MediaPipe to VRM bone mapping
 * Based on research from Three.js VRM documentation and pose retargeting papers
 */
export class PoseMapper {
  constructor() {
    // MediaPipe Pose landmark indices
    this.POSE_LANDMARKS = {
      NOSE: 0,
      LEFT_EYE_INNER: 1,
      LEFT_EYE: 2,
      LEFT_EYE_OUTER: 3,
      RIGHT_EYE_INNER: 4,
      RIGHT_EYE: 5,
      RIGHT_EYE_OUTER: 6,
      LEFT_EAR: 7,
      RIGHT_EAR: 8,
      MOUTH_LEFT: 9,
      MOUTH_RIGHT: 10,
      LEFT_SHOULDER: 11,
      RIGHT_SHOULDER: 12,
      LEFT_ELBOW: 13,
      RIGHT_ELBOW: 14,
      LEFT_WRIST: 15,
      RIGHT_WRIST: 16,
      LEFT_PINKY: 17,
      RIGHT_PINKY: 18,
      LEFT_INDEX: 19,
      RIGHT_INDEX: 20,
      LEFT_THUMB: 21,
      RIGHT_THUMB: 22,
      LEFT_HIP: 23,
      RIGHT_HIP: 24,
      LEFT_KNEE: 25,
      RIGHT_KNEE: 26,
      LEFT_ANKLE: 27,
      RIGHT_ANKLE: 28,
      LEFT_HEEL: 29,
      RIGHT_HEEL: 30,
      LEFT_FOOT_INDEX: 31,
      RIGHT_FOOT_INDEX: 32
    };

    // VRM bone name mapping
    this.VRM_BONES = {
      hips: 'hips',
      spine: 'spine',
      chest: 'chest',
      upperChest: 'upperChest',
      neck: 'neck',
      head: 'head',
      leftShoulder: 'leftShoulder',
      leftUpperArm: 'leftUpperArm',
      leftLowerArm: 'leftLowerArm',
      leftHand: 'leftHand',
      rightShoulder: 'rightShoulder',
      rightUpperArm: 'rightUpperArm',
      rightLowerArm: 'rightLowerArm',
      rightHand: 'rightHand'
    };
  }

  /**
   * Calculate vector between two 3D points
   */
  calculateVector(pointA, pointB) {
    return new THREE.Vector3(
      pointB.x - pointA.x,
      pointB.y - pointA.y,
      (pointB.z || 0) - (pointA.z || 0)
    );
  }

  /**
   * Calculate rotation quaternion to align vector A with vector B
   */
  calculateRotationBetweenVectors(vectorA, vectorB) {
    const quaternion = new THREE.Quaternion();
    vectorA.normalize();
    vectorB.normalize();
    quaternion.setFromUnitVectors(vectorA, vectorB);
    return quaternion;
  }

  /**
   * Convert quaternion to Euler angles
   */
  quaternionToEuler(quaternion) {
    const euler = new THREE.Euler();
    euler.setFromQuaternion(quaternion, 'XYZ');
    return euler;
  }

  /**
   * Calculate bone rotation based on joint positions using proper vector math
   */
  calculateBoneRotation(parentJoint, currentJoint, childJoint, restDirection = new THREE.Vector3(0, 1, 0)) {
    if (!parentJoint || !currentJoint || !childJoint) {
      return new THREE.Euler(0, 0, 0);
    }

    // Calculate the current direction vector from current joint to child joint
    const currentDirection = this.calculateVector(currentJoint, childJoint);

    // Calculate rotation needed to align rest direction with current direction
    const rotationQuaternion = this.calculateRotationBetweenVectors(restDirection, currentDirection);

    // Convert to Euler angles
    const euler = this.quaternionToEuler(rotationQuaternion);

    return euler;
  }

  /**
   * Map MediaPipe pose landmarks to VRM bone rotations with high accuracy
   */
  mapPoseToVRM(poseLandmarks) {
    if (!poseLandmarks || poseLandmarks.length < 33) {
      console.warn('Insufficient pose landmarks for accurate mapping');
      return {};
    }

    const landmarks = poseLandmarks;
    const boneRotations = {};

    try {
      // Get key landmarks
      const nose = landmarks[this.POSE_LANDMARKS.NOSE];
      const leftShoulder = landmarks[this.POSE_LANDMARKS.LEFT_SHOULDER];
      const rightShoulder = landmarks[this.POSE_LANDMARKS.RIGHT_SHOULDER];
      const leftElbow = landmarks[this.POSE_LANDMARKS.LEFT_ELBOW];
      const rightElbow = landmarks[this.POSE_LANDMARKS.RIGHT_ELBOW];
      const leftWrist = landmarks[this.POSE_LANDMARKS.LEFT_WRIST];
      const rightWrist = landmarks[this.POSE_LANDMARKS.RIGHT_WRIST];
      const leftHip = landmarks[this.POSE_LANDMARKS.LEFT_HIP];
      const rightHip = landmarks[this.POSE_LANDMARKS.RIGHT_HIP];

      // Calculate reference points
      const shoulderCenter = {
        x: (leftShoulder.x + rightShoulder.x) / 2,
        y: (leftShoulder.y + rightShoulder.y) / 2,
        z: ((leftShoulder.z || 0) + (rightShoulder.z || 0)) / 2
      };

      const hipCenter = {
        x: (leftHip.x + rightHip.x) / 2,
        y: (leftHip.y + rightHip.y) / 2,
        z: ((leftHip.z || 0) + (rightHip.z || 0)) / 2
      };

      // SPINE/CHEST ROTATION - Calculate based on shoulder-hip alignment
      const spineVector = this.calculateVector(hipCenter, shoulderCenter);
      const restSpineDirection = new THREE.Vector3(0, 1, 0); // VRM rest pose: spine points up
      const spineRotation = this.calculateRotationBetweenVectors(restSpineDirection, spineVector);
      const spineEuler = this.quaternionToEuler(spineRotation);

      boneRotations.spine = {
        x: spineEuler.x * 0.3,
        y: spineEuler.y * 0.5,
        z: spineEuler.z * 0.3
      };

      // CHEST ROTATION - Based on shoulder alignment
      const shoulderVector = this.calculateVector(leftShoulder, rightShoulder);
      const restShoulderDirection = new THREE.Vector3(1, 0, 0); // VRM rest pose: shoulders point right
      const chestRotation = this.calculateRotationBetweenVectors(restShoulderDirection, shoulderVector);
      const chestEuler = this.quaternionToEuler(chestRotation);

      boneRotations.chest = {
        x: chestEuler.x * 0.4,
        y: chestEuler.y * 0.6,
        z: chestEuler.z * 0.4
      };

      // HEAD/NECK ROTATION - Based on head direction relative to shoulders
      if (nose) {
        const headVector = this.calculateVector(shoulderCenter, nose);
        const restHeadDirection = new THREE.Vector3(0, 1, 0); // VRM rest pose: head points up
        const headRotation = this.calculateRotationBetweenVectors(restHeadDirection, headVector);
        const headEuler = this.quaternionToEuler(headRotation);

        boneRotations.head = {
          x: Math.max(-Math.PI/3, Math.min(Math.PI/3, headEuler.x)),
          y: Math.max(-Math.PI/2, Math.min(Math.PI/2, headEuler.y)),
          z: Math.max(-Math.PI/4, Math.min(Math.PI/4, headEuler.z))
        };

        boneRotations.neck = {
          x: headEuler.x * 0.3,
          y: headEuler.y * 0.3,
          z: headEuler.z * 0.3
        };
      }

      // LEFT ARM CHAIN
      if (leftShoulder && leftElbow && leftWrist) {
        // Left Upper Arm - from shoulder to elbow
        const leftUpperArmEuler = this.calculateBoneRotation(
          shoulderCenter,
          leftShoulder,
          leftElbow,
          new THREE.Vector3(-1, 0, 0) // VRM rest pose: left arm points left
        );

        boneRotations.leftUpperArm = {
          x: Math.max(-Math.PI, Math.min(Math.PI, leftUpperArmEuler.x)),
          y: Math.max(-Math.PI/2, Math.min(Math.PI/2, leftUpperArmEuler.y)),
          z: Math.max(-Math.PI, Math.min(Math.PI/4, leftUpperArmEuler.z))
        };

        // Left Lower Arm - from elbow to wrist
        const leftLowerArmEuler = this.calculateBoneRotation(
          leftShoulder,
          leftElbow,
          leftWrist,
          new THREE.Vector3(-1, 0, 0) // VRM rest pose: forearm continues left
        );

        boneRotations.leftLowerArm = {
          x: Math.max(-Math.PI/2, Math.min(0, leftLowerArmEuler.x)),
          y: Math.max(-Math.PI/2, Math.min(Math.PI/2, leftLowerArmEuler.y)),
          z: Math.max(-Math.PI/4, Math.min(Math.PI/4, leftLowerArmEuler.z))
        };
      }

      // RIGHT ARM CHAIN
      if (rightShoulder && rightElbow && rightWrist) {
        // Right Upper Arm - from shoulder to elbow
        const rightUpperArmEuler = this.calculateBoneRotation(
          shoulderCenter,
          rightShoulder,
          rightElbow,
          new THREE.Vector3(1, 0, 0) // VRM rest pose: right arm points right
        );

        boneRotations.rightUpperArm = {
          x: Math.max(-Math.PI, Math.min(Math.PI, rightUpperArmEuler.x)),
          y: Math.max(-Math.PI/2, Math.min(Math.PI/2, rightUpperArmEuler.y)),
          z: Math.max(-Math.PI/4, Math.min(Math.PI, rightUpperArmEuler.z))
        };

        // Right Lower Arm - from elbow to wrist
        const rightLowerArmEuler = this.calculateBoneRotation(
          rightShoulder,
          rightElbow,
          rightWrist,
          new THREE.Vector3(1, 0, 0) // VRM rest pose: forearm continues right
        );

        boneRotations.rightLowerArm = {
          x: Math.max(-Math.PI/2, Math.min(0, rightLowerArmEuler.x)),
          y: Math.max(-Math.PI/2, Math.min(Math.PI/2, rightLowerArmEuler.y)),
          z: Math.max(-Math.PI/4, Math.min(Math.PI/4, rightLowerArmEuler.z))
        };
      }

      // SHOULDER ADJUSTMENTS - Fine-tune shoulder positions
      if (leftShoulder && rightShoulder) {
        const leftShoulderOffset = this.calculateVector(shoulderCenter, leftShoulder);
        const rightShoulderOffset = this.calculateVector(shoulderCenter, rightShoulder);

        boneRotations.leftShoulder = {
          x: leftShoulderOffset.y * 2,
          y: leftShoulderOffset.z * 2,
          z: leftShoulderOffset.x * 1
        };

        boneRotations.rightShoulder = {
          x: rightShoulderOffset.y * 2,
          y: rightShoulderOffset.z * 2,
          z: rightShoulderOffset.x * 1
        };
      }

      console.log('Advanced pose mapping calculated:', boneRotations);
      return boneRotations;

    } catch (error) {
      console.error('Error in advanced pose mapping:', error);
      return {};
    }
  }

  /**
   * Apply pose to VRM model using normalized pose system
   */
  applyPoseToVRM(vrm, boneRotations) {
    if (!vrm || !vrm.humanoid) {
      console.warn('VRM or humanoid not available');
      return;
    }

    try {
      // Use VRM's normalized pose system for better accuracy
      const currentPose = vrm.humanoid.getNormalizedPose();

      // Apply calculated rotations to the pose
      Object.entries(boneRotations).forEach(([boneName, rotations]) => {
        if (currentPose[boneName]) {
          // Convert Euler angles to quaternion for VRM
          const euler = new THREE.Euler(
            rotations.x || 0,
            rotations.y || 0,
            rotations.z || 0,
            'XYZ'
          );
          const quaternion = new THREE.Quaternion().setFromEuler(euler);

          // Apply to VRM pose
          currentPose[boneName] = {
            rotation: [quaternion.x, quaternion.y, quaternion.z, quaternion.w]
          };
        }
      });

      // Set the normalized pose
      vrm.humanoid.setNormalizedPose(currentPose);

    } catch (error) {
      console.error('Error applying pose to VRM:', error);

      // Fallback to direct bone manipulation
      Object.entries(boneRotations).forEach(([boneName, rotations]) => {
        const bone = vrm.humanoid.getNormalizedBoneNode(boneName);
        if (bone) {
          bone.rotation.x = rotations.x || 0;
          bone.rotation.y = rotations.y || 0;
          bone.rotation.z = rotations.z || 0;
        }
      });
    }
  }
}

export default PoseMapper;
