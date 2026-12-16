import * as THREE from "three";

/** Camera target and distance, written by the camera rig each frame and read by LOD and labels. */
export const cameraState = {
  target: new THREE.Vector3(),
  distance: 3000,
  azimuth: 0,
  polar: 0.8,
};

export type PickHandler = (ray: THREE.Ray, hits: THREE.Intersection[]) => void;

/** Objects that can be clicked (near buildings, landmarks, stations); kept small for fast raycasts. */
export const pickables = new Set<THREE.Object3D>();
