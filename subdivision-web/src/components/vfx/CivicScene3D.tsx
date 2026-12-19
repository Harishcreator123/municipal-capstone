import { useEffect, useMemo, useRef } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { Environment, Lightformer } from '@react-three/drei';
import { Bloom, EffectComposer } from '@react-three/postprocessing';
import * as THREE from 'three';
import type { SubdivisionSceneVariant } from './WebGLErrorBoundary';

interface CivicScene3DProps {
  variant: SubdivisionSceneVariant;
  isVisible: boolean;
  onContextLost?: () => void;
}

function useWindowPointerParallax() {
  const pointer = useRef({ x: 0, y: 0 });

  useEffect(() => {
    const onMove = (event: PointerEvent) => {
      if (window.innerWidth === 0 || window.innerHeight === 0) return;
      pointer.current.x = (event.clientX / window.innerWidth) * 2 - 1;
      pointer.current.y = (event.clientY / window.innerHeight) * 2 - 1;
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    return () => window.removeEventListener('pointermove', onMove);
  }, []);

  return pointer;
}

/** Deterministic topographical heightfield shared by terrain mesh, ward boundaries, and field beacons */
function getTopoElevation(x: number, z: number): number {
  const h1 = Math.sin(x * 0.42 + 0.4) * Math.cos(z * 0.48 - 0.2) * 0.85;
  const h2 = Math.sin((x + z) * 0.28) * 0.42;
  const ridge = Math.exp(-Math.pow((x - 1.5) * 0.32, 2)) * Math.cos(z * 0.35) * 0.55;
  return h1 + h2 + ridge;
}

const TOPO_CONTOUR_VERT = /* glsl */ `
  varying vec3 vWorldPos;
  varying float vHeight;
  void main() {
    vHeight = position.y;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const TOPO_CONTOUR_FRAG = /* glsl */ `
  uniform float uTime;
  varying vec3 vWorldPos;
  varying float vHeight;

  void main() {
    float dist = length(vWorldPos.xz);
    float fade = smoothstep(13.0, 2.5, dist);

    // Topographical contour rings derived from height
    float cVal = vHeight * 3.4;
    float contour = abs(fract(cVal - 0.5) - 0.5) / max(fwidth(cVal), 0.001);
    float contourLine = 1.0 - min(contour, 1.0);

    // Serene slow sweeping dispatch wave across terrain
    float sweep = exp(-pow((vWorldPos.x - (mod(uTime * 1.25, 22.0) - 11.0)) * 0.58, 2.0));

    vec3 lowCol = vec3(0.035, 0.11, 0.094);
    vec3 highCol = vec3(0.055, 0.21, 0.165);
    vec3 baseCol = mix(lowCol, highCol, clamp((vHeight + 1.2) / 2.6, 0.0, 1.0));
    vec3 contourCol = vec3(0.28, 0.96, 0.78);
    vec3 sweepCol = vec3(0.37, 1.32, 1.15);

    vec3 col = baseCol + contourCol * contourLine * 0.42 + sweepCol * sweep * (0.14 + contourLine * 0.52);
    float alpha = clamp((0.48 + contourLine * 0.36 + sweep * 0.20) * fade, 0.0, 0.88);
    gl_FragColor = vec4(col, alpha);
  }
`;

interface FieldUnitMarker {
  x: number;
  z: number;
  color: [number, number, number];
  phase: number;
}

const FIELD_UNITS: FieldUnitMarker[] = [
  { x: 0.0, z: 0.0, color: [0.38, 1.62, 1.28], phase: 0.0 },
  { x: -4.2, z: -1.8, color: [0.36, 1.48, 1.15], phase: 0.9 },
  { x: -2.6, z: 2.8, color: [0.42, 1.54, 1.32], phase: 1.8 },
  { x: 3.4, z: -2.5, color: [1.68, 1.32, 0.55], phase: 2.7 },
  { x: 4.6, z: 1.4, color: [0.38, 1.45, 1.18], phase: 3.6 },
  { x: 1.2, z: 3.4, color: [0.44, 1.52, 1.35], phase: 4.5 },
  { x: -1.1, z: -3.6, color: [0.4, 1.42, 1.12], phase: 5.2 },
];

const WARD_POLYGONS: Array<Array<[number, number]>> = [
  [
    [-5.4, -3.2],
    [-1.2, -3.9],
    [-0.4, -0.5],
    [-4.8, 0.4],
    [-5.4, -3.2],
  ],
  [
    [-0.4, -0.5],
    [4.6, -3.4],
    [5.6, 1.1],
    [0.8, 1.8],
    [-0.4, -0.5],
  ],
  [
    [-4.6, 0.9],
    [0.6, 1.9],
    [2.4, 4.4],
    [-3.8, 4.1],
    [-4.6, 0.9],
  ],
];

function SubdivisionTopographicalScene() {
  const rootRef = useRef<THREE.Group>(null);
  const topoMatRef = useRef<THREE.ShaderMaterial>(null);
  const ringRefs = useRef<Array<THREE.Mesh | null>>([]);
  const packetRefs = useRef<Array<THREE.Mesh | null>>([]);
  const pointer = useWindowPointerParallax();

  const {
    terrainGeo,
    topoMat,
    wireMat,
    wardTubeGeos,
    wardLineMat,
    routeCurves,
    routeTubeGeos,
    routeMat,
    pinGeo,
    orbGeo,
    ringGeo,
    particleGeo,
    particleMat,
  } = useMemo(() => {
    // Displaced terrain mesh oriented horizontally (X-Z plane, Y = elevation)
    const plane = new THREE.PlaneGeometry(22, 16, 56, 40);
    plane.rotateX(-Math.PI / 2);
    const pos = plane.getAttribute('position');
    for (let i = 0; i < pos.count; i += 1) {
      const px = pos.getX(i);
      const pz = pos.getZ(i);
      pos.setY(i, getTopoElevation(px, pz));
    }
    plane.computeVertexNormals();

    const tMat = new THREE.ShaderMaterial({
      vertexShader: TOPO_CONTOUR_VERT,
      fragmentShader: TOPO_CONTOUR_FRAG,
      uniforms: { uTime: { value: 0 } },
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

    const wMat = new THREE.MeshBasicMaterial({
      color: '#10b981',
      wireframe: true,
      transparent: true,
      opacity: 0.16,
    });

    // Draped glowing ward boundary corridors
    const wardGeos = WARD_POLYGONS.map((poly) => {
      const pts: THREE.Vector3[] = [];
      for (let seg = 0; seg < poly.length - 1; seg += 1) {
        const [x0, z0] = poly[seg];
        const [x1, z1] = poly[seg + 1];
        const steps = 10;
        for (let s = 0; s < steps; s += 1) {
          const f = s / steps;
          const x = THREE.MathUtils.lerp(x0, x1, f);
          const z = THREE.MathUtils.lerp(z0, z1, f);
          pts.push(new THREE.Vector3(x, getTopoElevation(x, z) + 0.08, z));
        }
      }
      const [lx, lz] = poly[poly.length - 1];
      pts.push(new THREE.Vector3(lx, getTopoElevation(lx, lz) + 0.08, lz));
      const curve = new THREE.CatmullRomCurve3(pts, false);
      return new THREE.TubeGeometry(curve, 64, 0.028, 6, false);
    });

    const wardMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(0.36, 1.28, 1.05),
      toneMapped: false,
      transparent: true,
      opacity: 0.52,
    });

    // Dispatch arcs linking subdivision depot (FIELD_UNITS[0]) to active field teams
    const depot = FIELD_UNITS[0];
    const depotPos = new THREE.Vector3(depot.x, getTopoElevation(depot.x, depot.z) + 1.15, depot.z);
    const curves = FIELD_UNITS.slice(1).map((u) => {
      const target = new THREE.Vector3(u.x, getTopoElevation(u.x, u.z) + 0.9, u.z);
      const mid = depotPos.clone().lerp(target, 0.5);
      mid.y += 1.35;
      return new THREE.CatmullRomCurve3([depotPos, mid, target]);
    });
    const rGeos = curves.map((c) => new THREE.TubeGeometry(c, 32, 0.02, 6, false));
    const rMat = new THREE.MeshBasicMaterial({
      color: '#34d399',
      transparent: true,
      opacity: 0.34,
    });

    // Subtle drifting field telemetry particles
    const pCount = 110;
    const pPos = new Float32Array(pCount * 3);
    let seed = 777;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    for (let i = 0; i < pCount; i += 1) {
      const px = (rand() - 0.5) * 14;
      const pz = (rand() - 0.5) * 10;
      pPos[i * 3] = px;
      pPos[i * 3 + 1] = getTopoElevation(px, pz) + 0.6 + rand() * 3.2;
      pPos[i * 3 + 2] = pz;
    }
    const pGeo = new THREE.BufferGeometry();
    pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
    const pMat = new THREE.PointsMaterial({
      color: '#6ee7b7',
      size: 0.075,
      transparent: true,
      opacity: 0.65,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    return {
      terrainGeo: plane,
      topoMat: tMat,
      wireMat: wMat,
      wardTubeGeos: wardGeos,
      wardLineMat: wardMat,
      routeCurves: curves,
      routeTubeGeos: rGeos,
      routeMat: rMat,
      pinGeo: new THREE.CylinderGeometry(0.03, 0.065, 1, 10, 1, true),
      orbGeo: new THREE.SphereGeometry(0.11, 12, 12),
      ringGeo: new THREE.RingGeometry(0.22, 0.31, 28),
      particleGeo: pGeo,
      particleMat: pMat,
    };
  }, []);

  useEffect(() => {
    return () => {
      terrainGeo.dispose();
      topoMat.dispose();
      wireMat.dispose();
      wardTubeGeos.forEach((g) => g.dispose());
      wardLineMat.dispose();
      routeTubeGeos.forEach((g) => g.dispose());
      routeMat.dispose();
      pinGeo.dispose();
      orbGeo.dispose();
      ringGeo.dispose();
      particleGeo.dispose();
      particleMat.dispose();
    };
  }, [
    terrainGeo,
    topoMat,
    wireMat,
    wardTubeGeos,
    wardLineMat,
    routeTubeGeos,
    routeMat,
    pinGeo,
    orbGeo,
    ringGeo,
    particleGeo,
    particleMat,
  ]);

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05);
    const t = state.clock.getElapsedTime();

    if (topoMatRef.current) {
      topoMatRef.current.uniforms.uTime.value = t;
    }

    FIELD_UNITS.forEach((u, idx) => {
      const ring = ringRefs.current[idx];
      if (ring) {
        const cycle = (t * 0.33 + u.phase) % 1;
        const sc = 0.6 + cycle * 2.2;
        ring.scale.set(sc, sc, 1);
        (ring.material as THREE.MeshBasicMaterial).opacity = (1 - cycle) * 0.54;
      }
    });

    routeCurves.forEach((curve, idx) => {
      const pkt = packetRefs.current[idx];
      if (pkt) {
        const u = (t * 0.15 + idx * 0.16) % 1;
        curve.getPointAt(u, pkt.position);
      }
    });

    if (rootRef.current) {
      rootRef.current.rotation.y = THREE.MathUtils.lerp(
        rootRef.current.rotation.y,
        -0.18 + pointer.current.x * 0.12,
        dt * 1.8
      );
      rootRef.current.rotation.x = THREE.MathUtils.lerp(
        rootRef.current.rotation.x,
        0.08 + pointer.current.y * 0.045,
        dt * 1.8
      );
    }
  });

  return (
    <group ref={rootRef} position={[0, -1.45, 0]} rotation={[0.08, -0.18, 0]}>
      {/* Topographical contour surface */}
      <mesh geometry={terrainGeo}>
        <primitive ref={topoMatRef} object={topoMat} attach="material" />
      </mesh>
      {/* Subtle topographical wireframe overlay */}
      <mesh position={[0, 0.025, 0]} geometry={terrainGeo} material={wireMat} />

      {/* Draped glowing ward boundaries */}
      {wardTubeGeos.map((geo, idx) => (
        <mesh key={idx} geometry={geo} material={wardLineMat} />
      ))}

      {/* Field team node beacons */}
      {FIELD_UNITS.map((u, idx) => {
        const baseElev = getTopoElevation(u.x, u.z);
        const h = idx === 0 ? 1.2 : 0.92;
        return (
          <group key={`${u.x}-${u.z}`} position={[u.x, baseElev, u.z]}>
            <mesh position={[0, h * 0.5, 0]} scale={[1, h, 1]} geometry={pinGeo}>
              <meshBasicMaterial
                color={u.color}
                toneMapped={false}
                transparent
                opacity={0.48}
                side={THREE.DoubleSide}
                depthWrite={false}
                blending={THREE.AdditiveBlending}
              />
            </mesh>
            <mesh position={[0, h, 0]} geometry={orbGeo} scale={idx === 0 ? 1.25 : 0.95}>
              <meshBasicMaterial color={u.color} toneMapped={false} />
            </mesh>
            <mesh
              ref={(el) => {
                ringRefs.current[idx] = el;
              }}
              position={[0, 0.06, 0]}
              rotation={[-Math.PI / 2, 0, 0]}
              geometry={ringGeo}
            >
              <meshBasicMaterial
                color={u.color}
                toneMapped={false}
                transparent
                opacity={0.65}
                side={THREE.DoubleSide}
                depthWrite={false}
              />
            </mesh>
          </group>
        );
      })}

      {/* Dispatch route arcs & moving pulses */}
      {routeTubeGeos.map((geo, idx) => (
        <mesh key={idx} geometry={geo} material={routeMat} />
      ))}
      {routeCurves.map((_, idx) => (
        <mesh
          key={`pkt-${idx}`}
          ref={(el) => {
            packetRefs.current[idx] = el;
          }}
          geometry={orbGeo}
          scale={0.65}
        >
          <meshBasicMaterial color={FIELD_UNITS[idx + 1].color} toneMapped={false} />
        </mesh>
      ))}

      <points geometry={particleGeo} material={particleMat} />
    </group>
  );
}

export default function CivicScene3D({ isVisible, onContextLost }: CivicScene3DProps) {
  return (
    <Canvas
      dpr={[1, 1.5]}
      frameloop={isVisible ? 'always' : 'demand'}
      camera={{ position: [0, 5.1, 10.2], fov: 42 }}
      gl={{ antialias: true, alpha: true, powerPreference: 'high-performance' }}
      onCreated={({ gl }) => {
        const handleLost = (e: Event) => {
          e.preventDefault();
          onContextLost?.();
        };
        gl.domElement.addEventListener('webglcontextlost', handleLost, false);
      }}
      style={{ width: '100%', height: '100%', pointerEvents: 'none' }}
    >
      <fog attach="fog" args={['#091C18', 8.5, 21]} />
      <ambientLight intensity={0.38} color="#b5f0df" />
      <directionalLight position={[6, 10, 5]} intensity={0.95} color="#5eead4" />
      <pointLight position={[-6, 4, 3]} intensity={0.72} color="#34d399" distance={18} />

      <Environment resolution={128}>
        <Lightformer
          form="rect"
          intensity={1.65}
          color="#34d399"
          scale={[12, 4, 1]}
          position={[0, 6, -5]}
          rotation={[Math.PI / 3, 0, 0]}
        />
        <Lightformer
          form="ring"
          intensity={1.25}
          color="#5eead4"
          scale={6}
          position={[-6, 3, 4]}
          rotation={[0, Math.PI / 3, 0]}
        />
        <Lightformer
          form="rect"
          intensity={1.05}
          color="#d4aa61"
          scale={[8, 3, 1]}
          position={[6, 2, 4]}
          rotation={[0, -Math.PI / 3, 0]}
        />
      </Environment>

      <SubdivisionTopographicalScene />

      <EffectComposer multisampling={0}>
        <Bloom mipmapBlur luminanceThreshold={1} intensity={0.32} />
      </EffectComposer>
    </Canvas>
  );
}
