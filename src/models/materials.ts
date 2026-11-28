import * as THREE from 'three';

const cache = new Map<string, THREE.MeshStandardMaterial>();

/** Flad-skygget low-poly materiale. Genbruges, så vi ikke laver hundredvis af kopier. */
export function mat(color: number, opts: { metalness?: number; roughness?: number } = {}): THREE.MeshStandardMaterial {
  const key = `${color}|${opts.metalness ?? 0.05}|${opts.roughness ?? 0.9}`;
  let m = cache.get(key);
  if (!m) {
    m = new THREE.MeshStandardMaterial({ color, flatShading: true, roughness: opts.roughness ?? 0.9, metalness: opts.metalness ?? 0.05 });
    cache.set(key, m);
  }
  return m;
}
