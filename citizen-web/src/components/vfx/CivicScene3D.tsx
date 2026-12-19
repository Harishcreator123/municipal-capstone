import { useEffect, useMemo, useRef } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { Environment, Lightformer } from '@react-three/drei';
import { Bloom, EffectComposer } from '@react-three/postprocessing';
import * as THREE from 'three';
import type { CitizenSceneVariant } from './WebGLErrorBoundary';

interface CivicScene3DProps {
  variant: CitizenSceneVariant;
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

/* ============================================================================
 * VARIANT 1: HERO — Glowing Isometric City-Block Wireframe Grid, Pulsing
 * Civic Beacon Pillars, Telemetry Routing Arcs & Floating Data-Node Particles
 * ========================================================================== */

const GRID_VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vWorldPos;
  void main() {
    vUv = uv;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const GRID_FRAGMENT_SHADER = /* glsl */ `
  uniform float uTime;
  varying vec2 vUv;
  varying vec3 vWorldPos;

  void main() {
    vec2 coord = vWorldPos.xz * 0.85;
    vec2 grid = abs(fract(coord - 0.5) - 0.5) / fwidth(coord);
    float line = min(grid.x, grid.y);
    float gridMask = 1.0 - min(line, 1.0);

    vec2 majorCoord = vWorldPos.xz * 0.2125;
    vec2 majorGrid = abs(fract(majorCoord - 0.5) - 0.5) / fwidth(majorCoord);
    float majorMask = 1.0 - min(min(majorGrid.x, majorGrid.y), 1.0);

    float dist = length(vWorldPos.xz);
    float radialFade = smoothstep(13.5, 2.0, dist);

    // Serene slow expanding civic pulse ring sweeping across the city grid
    float waveRadius = mod(uTime * 1.3, 13.0);
    float wave = exp(-pow((dist - waveRadius) * 1.05, 2.0)) * 0.65;

    vec3 baseCol = vec3(0.039, 0.102, 0.133);
    vec3 minorCol = vec3(0.28, 0.68, 0.64);
    vec3 majorCol = vec3(0.37, 0.92, 0.83);
    vec3 waveCol = vec3(0.49, 0.83, 0.99);

    vec3 color = baseCol;
    color += minorCol * gridMask * 0.34;
    color += majorCol * majorMask * 0.56;
    color += waveCol * wave * (0.22 + gridMask * 0.65);

    float alpha = clamp((gridMask * 0.38 + majorMask * 0.54 + wave * 0.42 + 0.14) * radialFade, 0.0, 0.86);
    gl_FragColor = vec4(color, alpha);
  }
`;

interface CityBlockSpec {
  x: number;
  z: number;
  w: number;
  d: number;
  h: number;
  phase: number;
}

interface BeaconSpec {
  x: number;
  z: number;
  height: number;
  color: [number, number, number];
  phase: number;
}

const HERO_BEACONS: BeaconSpec[] = [
  { x: 0.0, z: 0.0, height: 3.0, color: [0.45, 1.65, 1.55], phase: 0.0 },
  { x: -3.6, z: -1.8, height: 1.95, color: [0.5, 1.48, 1.25], phase: 1.1 },
  { x: 3.8, z: -1.4, height: 2.25, color: [0.52, 1.42, 1.75], phase: 2.2 },
  { x: 2.2, z: 2.6, height: 1.8, color: [0.45, 1.5, 1.35], phase: 3.4 },
  { x: -2.8, z: 2.4, height: 1.85, color: [0.55, 1.45, 1.68], phase: 4.5 },
  { x: 5.4, z: 1.2, height: 1.6, color: [0.52, 1.52, 1.28], phase: 5.3 },
];

function HeroCityBlocks() {
  const solidRef = useRef<THREE.InstancedMesh>(null);
  const wireRef = useRef<THREE.InstancedMesh>(null);

  const blocks = useMemo<CityBlockSpec[]>(() => {
    const list: CityBlockSpec[] = [];
    let seed = 42;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) % 4294967296;
      return seed / 4294967296;
    };

    for (let gx = -5; gx <= 5; gx += 1) {
      for (let gz = -4; gz <= 4; gz += 1) {
        const x = gx * 1.45;
        const z = gz * 1.45;
        const dist = Math.hypot(x, z);
        // Leave central avenues & outer corners breathing cleanly
        if (dist < 1.1 || dist > 8.2 || (Math.abs(gx) === 0 && Math.abs(gz) <= 2)) continue;
        if (rand() < 0.34) continue;
        const distFactor = Math.max(0.25, 1 - dist / 9.5);
        const h = 0.38 + rand() * 1.95 * distFactor;
        const w = 0.55 + rand() * 0.42;
        const d = 0.55 + rand() * 0.42;
        list.push({ x, z, w, d, h, phase: rand() * Math.PI * 2 });
      }
    }
    return list;
  }, []);

  const boxGeo = useMemo(() => new THREE.BoxGeometry(1, 1, 1), []);
  const solidMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: '#0e2832',
        emissive: '#0c2d35',
        emissiveIntensity: 0.35,
        metalness: 0.62,
        roughness: 0.34,
        transparent: true,
        opacity: 0.84,
      }),
    []
  );
  const wireMat = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        color: '#5eead4',
        wireframe: true,
        transparent: true,
        opacity: 0.18,
      }),
    []
  );

  useEffect(() => {
    const dummy = new THREE.Object3D();
    blocks.forEach((b, idx) => {
      dummy.position.set(b.x, b.h * 0.5, b.z);
      dummy.scale.set(b.w, b.h, b.d);
      dummy.updateMatrix();
      solidRef.current?.setMatrixAt(idx, dummy.matrix);

      dummy.scale.set(b.w * 1.015, b.h * 1.015, b.d * 1.015);
      dummy.updateMatrix();
      wireRef.current?.setMatrixAt(idx, dummy.matrix);
    });
    if (solidRef.current) solidRef.current.instanceMatrix.needsUpdate = true;
    if (wireRef.current) wireRef.current.instanceMatrix.needsUpdate = true;
  }, [blocks]);

  useEffect(() => {
    return () => {
      boxGeo.dispose();
      solidMat.dispose();
      wireMat.dispose();
    };
  }, [boxGeo, solidMat, wireMat]);

  return (
    <group>
      <instancedMesh ref={solidRef} args={[boxGeo, solidMat, blocks.length]} />
      <instancedMesh ref={wireRef} args={[boxGeo, wireMat, blocks.length]} />
    </group>
  );
}

function HeroCivicBeaconsAndArcs() {
  const ringRefs = useRef<Array<THREE.Mesh | null>>([]);
  const packetRefs = useRef<Array<THREE.Mesh | null>>([]);

  const { curves, tubeGeos, pillarGeo, orbGeo, ringGeo, arcMat } = useMemo(() => {
    const hub = new THREE.Vector3(HERO_BEACONS[0].x, HERO_BEACONS[0].height * 0.72, HERO_BEACONS[0].z);
    const builtCurves = HERO_BEACONS.slice(1).map((b) => {
      const start = new THREE.Vector3(b.x, b.height * 0.75, b.z);
      const mid = start.clone().lerp(hub, 0.5);
      mid.y += 1.45 + Math.hypot(b.x, b.z) * 0.16;
      return new THREE.CatmullRomCurve3([start, mid, hub]);
    });
    const builtTubes = builtCurves.map((c) => new THREE.TubeGeometry(c, 36, 0.022, 6, false));
    return {
      curves: builtCurves,
      tubeGeos: builtTubes,
      pillarGeo: new THREE.CylinderGeometry(0.045, 0.11, 1, 12, 1, true),
      orbGeo: new THREE.SphereGeometry(0.11, 12, 12),
      ringGeo: new THREE.RingGeometry(0.28, 0.36, 32),
      arcMat: new THREE.MeshBasicMaterial({
        color: '#2dd4bf',
        transparent: true,
        opacity: 0.34,
      }),
    };
  }, []);

  useEffect(() => {
    return () => {
      tubeGeos.forEach((g) => g.dispose());
      pillarGeo.dispose();
      orbGeo.dispose();
      ringGeo.dispose();
      arcMat.dispose();
    };
  }, [tubeGeos, pillarGeo, orbGeo, ringGeo, arcMat]);

  useFrame((state) => {
    const t = state.clock.getElapsedTime();

    HERO_BEACONS.forEach((b, idx) => {
      const ring = ringRefs.current[idx];
      if (ring) {
        const cycle = (t * 0.34 + b.phase) % 1;
        const scale = 0.7 + cycle * 2.4;
        ring.scale.set(scale, scale, 1);
        const mat = ring.material as THREE.MeshBasicMaterial;
        mat.opacity = (1 - cycle) * 0.5;
      }
    });

    curves.forEach((curve, idx) => {
      const pkt = packetRefs.current[idx];
      if (pkt) {
        const u = (t * 0.14 + idx * 0.21) % 1;
        curve.getPointAt(u, pkt.position);
      }
    });
  });

  return (
    <group>
      {HERO_BEACONS.map((b, idx) => (
        <group key={`${b.x}-${b.z}`} position={[b.x, 0, b.z]}>
          {/* Glowing vertical beacon shaft */}
          <mesh position={[0, b.height * 0.5, 0]} scale={[1, b.height, 1]} geometry={pillarGeo}>
            <meshBasicMaterial
              color={b.color}
              toneMapped={false}
              transparent
              opacity={0.42}
              side={THREE.DoubleSide}
              depthWrite={false}
              blending={THREE.AdditiveBlending}
            />
          </mesh>
          {/* Floating beacon crown */}
          <mesh position={[0, b.height, 0]} geometry={orbGeo}>
            <meshBasicMaterial color={b.color} toneMapped={false} />
          </mesh>
          {/* Expanding pulse ring at ward base */}
          <mesh
            ref={(el) => {
              ringRefs.current[idx] = el;
            }}
            position={[0, 0.04, 0]}
            rotation={[-Math.PI / 2, 0, 0]}
            geometry={ringGeo}
          >
            <meshBasicMaterial
              color={b.color}
              toneMapped={false}
              transparent
              opacity={0.55}
              side={THREE.DoubleSide}
              depthWrite={false}
            />
          </mesh>
        </group>
      ))}

      {/* Connecting route arcs + travelling glowing packets */}
      {tubeGeos.map((geo, idx) => (
        <mesh key={idx} geometry={geo} material={arcMat} />
      ))}
      {curves.map((_, idx) => (
        <mesh
          key={`pkt-${idx}`}
          ref={(el) => {
            packetRefs.current[idx] = el;
          }}
          geometry={orbGeo}
          scale={0.7}
        >
          <meshBasicMaterial color={[0.45, 2.6, 2.15]} toneMapped={false} />
        </mesh>
      ))}
    </group>
  );
}

function FloatingParticles({
  count = 150,
  spreadX = 14,
  spreadY = 5.5,
  spreadZ = 11,
  color = '#5eead4',
}: {
  count?: number;
  spreadX?: number;
  spreadY?: number;
  spreadZ?: number;
  color?: string;
}) {
  const pointsRef = useRef<THREE.Points>(null);

  const { geometry, speeds } = useMemo(() => {
    const positions = new Float32Array(count * 3);
    const vel = new Float32Array(count);
    let seed = 1337;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    for (let i = 0; i < count; i += 1) {
      positions[i * 3] = (rand() - 0.5) * spreadX;
      positions[i * 3 + 1] = rand() * spreadY;
      positions[i * 3 + 2] = (rand() - 0.5) * spreadZ;
      vel[i] = 0.08 + rand() * 0.16;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    return { geometry: geo, speeds: vel };
  }, [count, spreadX, spreadY, spreadZ]);

  const material = useMemo(
    () =>
      new THREE.PointsMaterial({
        color,
        size: 0.085,
        transparent: true,
        opacity: 0.72,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    [color]
  );

  useEffect(() => {
    return () => {
      geometry.dispose();
      material.dispose();
    };
  }, [geometry, material]);

  useFrame((_, delta) => {
    if (!pointsRef.current) return;
    const dt = Math.min(delta, 0.05);
    const posAttr = geometry.getAttribute('position') as THREE.BufferAttribute;
    const arr = posAttr.array as Float32Array;
    for (let i = 0; i < count; i += 1) {
      arr[i * 3 + 1] += speeds[i] * dt;
      if (arr[i * 3 + 1] > spreadY) {
        arr[i * 3 + 1] = 0.1;
      }
    }
    posAttr.needsUpdate = true;
  });

  return <points ref={pointsRef} geometry={geometry} material={material} />;
}

function HeroCityScene() {
  const rootRef = useRef<THREE.Group>(null);
  const gridMatRef = useRef<THREE.ShaderMaterial>(null);
  const pointer = useWindowPointerParallax();

  const { gridGeo, gridMat } = useMemo(() => {
    const geo = new THREE.PlaneGeometry(26, 26, 1, 1);
    const mat = new THREE.ShaderMaterial({
      vertexShader: GRID_VERTEX_SHADER,
      fragmentShader: GRID_FRAGMENT_SHADER,
      uniforms: {
        uTime: { value: 0 },
      },
      transparent: true,
      depthWrite: false,
    });
    return { gridGeo: geo, gridMat: mat };
  }, []);

  useEffect(() => {
    return () => {
      gridGeo.dispose();
      gridMat.dispose();
    };
  }, [gridGeo, gridMat]);

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05);
    if (gridMatRef.current) {
      gridMatRef.current.uniforms.uTime.value = state.clock.getElapsedTime();
    }
    if (rootRef.current) {
      const targetRotY = 0.42 + pointer.current.x * 0.14;
      const targetRotX = 0.08 + pointer.current.y * 0.06;
      rootRef.current.rotation.y = THREE.MathUtils.lerp(rootRef.current.rotation.y, targetRotY, dt * 2.5);
      rootRef.current.rotation.x = THREE.MathUtils.lerp(rootRef.current.rotation.x, targetRotX, dt * 2.5);
    }
  });

  return (
    <group ref={rootRef} position={[2.2, -1.65, -0.8]} rotation={[0.08, 0.42, 0]}>
      <mesh rotation={[-Math.PI / 2, 0, 0]} geometry={gridGeo}>
        <primitive ref={gridMatRef} object={gridMat} attach="material" />
      </mesh>
      <HeroCityBlocks />
      <HeroCivicBeaconsAndArcs />
      <FloatingParticles count={130} spreadX={14} spreadY={5} spreadZ={11} color="#86efac" />
    </group>
  );
}

/* ============================================================================
 * VARIANT 2: AUTH — Rotating Holographic Civic-Globe / Shield Node Network
 * with Orbiting Light Rings
 * ========================================================================== */

function AuthHologramScene() {
  const rootRef = useRef<THREE.Group>(null);
  const globeRef = useRef<THREE.Group>(null);
  const ring1Ref = useRef<THREE.Mesh>(null);
  const ring2Ref = useRef<THREE.Mesh>(null);
  const ring3Ref = useRef<THREE.Mesh>(null);
  const nodesRef = useRef<THREE.InstancedMesh>(null);
  const pointer = useWindowPointerParallax();

  const { icoGeo, coreGeo, nodeGeo, nodePositions, ring1Geo, ring2Geo, ring3Geo, nodeMat } =
    useMemo(() => {
      const ico = new THREE.IcosahedronGeometry(1.72, 1);
      const posAttr = ico.getAttribute('position');
      const seen = new Set<string>();
      const verts: THREE.Vector3[] = [];
      for (let i = 0; i < posAttr.count; i += 1) {
        const vx = posAttr.getX(i);
        const vy = posAttr.getY(i);
        const vz = posAttr.getZ(i);
        const key = `${vx.toFixed(2)}_${vy.toFixed(2)}_${vz.toFixed(2)}`;
        if (!seen.has(key)) {
          seen.add(key);
          verts.push(new THREE.Vector3(vx, vy, vz));
        }
      }
      return {
        icoGeo: ico,
        coreGeo: new THREE.OctahedronGeometry(0.86, 0),
        nodeGeo: new THREE.SphereGeometry(0.055, 10, 10),
        nodePositions: verts,
        ring1Geo: new THREE.TorusGeometry(2.25, 0.018, 12, 84),
        ring2Geo: new THREE.TorusGeometry(2.62, 0.015, 12, 84),
        ring3Geo: new THREE.TorusGeometry(2.96, 0.012, 12, 84),
        nodeMat: new THREE.MeshBasicMaterial({
          color: new THREE.Color(0.35, 2.2, 1.8),
          toneMapped: false,
        }),
      };
    }, []);

  useEffect(() => {
    const dummy = new THREE.Object3D();
    nodePositions.forEach((v, idx) => {
      dummy.position.copy(v);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      nodesRef.current?.setMatrixAt(idx, dummy.matrix);
    });
    if (nodesRef.current) nodesRef.current.instanceMatrix.needsUpdate = true;
  }, [nodePositions]);

  useEffect(() => {
    return () => {
      icoGeo.dispose();
      coreGeo.dispose();
      nodeGeo.dispose();
      ring1Geo.dispose();
      ring2Geo.dispose();
      ring3Geo.dispose();
      nodeMat.dispose();
    };
  }, [icoGeo, coreGeo, nodeGeo, ring1Geo, ring2Geo, ring3Geo, nodeMat]);

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05);
    const t = state.clock.getElapsedTime();
    if (globeRef.current) {
      globeRef.current.rotation.y += dt * 0.13;
      globeRef.current.rotation.x = Math.sin(t * 0.22) * 0.12;
    }
    if (ring1Ref.current) {
      ring1Ref.current.rotation.z += dt * 0.21;
    }
    if (ring2Ref.current) {
      ring2Ref.current.rotation.z -= dt * 0.16;
    }
    if (ring3Ref.current) {
      ring3Ref.current.rotation.z += dt * 0.11;
    }
    if (rootRef.current) {
      rootRef.current.rotation.y = THREE.MathUtils.lerp(
        rootRef.current.rotation.y,
        pointer.current.x * 0.18,
        dt * 1.8
      );
      rootRef.current.rotation.x = THREE.MathUtils.lerp(
        rootRef.current.rotation.x,
        pointer.current.y * 0.11,
        dt * 1.8
      );
    }
  });

  return (
    <group ref={rootRef} position={[0, 0.1, 0]}>
      <group ref={globeRef}>
        {/* Outer geodesic wireframe lattice */}
        <mesh geometry={icoGeo}>
          <meshBasicMaterial color="#5eead4" wireframe transparent opacity={0.28} />
        </mesh>
        {/* Inner translucent holographic shield crystal */}
        <mesh geometry={coreGeo}>
          <meshStandardMaterial
            color="#0f3d47"
            emissive="#147972"
            emissiveIntensity={0.45}
            metalness={0.78}
            roughness={0.22}
            transparent
            opacity={0.76}
          />
        </mesh>
        {/* Glowing geodesic network nodes */}
        <instancedMesh ref={nodesRef} args={[nodeGeo, nodeMat, nodePositions.length]} />
      </group>

      {/* Three serene orbiting light rings (seafoam, sky-blue, soft lavender-blue) */}
      <mesh ref={ring1Ref} geometry={ring1Geo} rotation={[Math.PI * 0.36, 0.28, 0]}>
        <meshBasicMaterial color={[0.42, 1.55, 1.42]} toneMapped={false} transparent opacity={0.72} />
      </mesh>
      <mesh ref={ring2Ref} geometry={ring2Geo} rotation={[Math.PI * 0.62, -0.45, 0.3]}>
        <meshBasicMaterial color={[0.55, 1.25, 1.75]} toneMapped={false} transparent opacity={0.6} />
      </mesh>
      <mesh ref={ring3Ref} geometry={ring3Geo} rotation={[Math.PI * 0.18, 0.68, -0.2]}>
        <meshBasicMaterial color={[0.92, 0.85, 1.55]} toneMapped={false} transparent opacity={0.5} />
      </mesh>

      <FloatingParticles count={85} spreadX={7.5} spreadY={6.5} spreadZ={5} color="#7dd3fc" />
    </group>
  );
}

export default function CivicScene3D({ variant, isVisible, onContextLost }: CivicScene3DProps) {
  const cameraConfig =
    variant === 'hero'
      ? { position: [0, 4.6, 10.6] as [number, number, number], fov: 40 }
      : { position: [0, 0.1, 6.4] as [number, number, number], fov: 42 };

  return (
    <Canvas
      dpr={[1, 1.5]}
      frameloop={isVisible ? 'always' : 'demand'}
      camera={cameraConfig}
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
      <fog attach="fog" args={['#0A1A22', 8.5, 22]} />
      <ambientLight intensity={0.42} color="#b5efe4" />
      <directionalLight position={[6, 10, 6]} intensity={0.95} color="#7dd3fc" />
      <pointLight position={[-5, 4, 3]} intensity={0.75} color="#86efac" distance={18} />

      {/* Procedural studio reflections — zero external HDR CDN requests */}
      <Environment resolution={128}>
        <Lightformer
          form="rect"
          intensity={1.75}
          color="#5eead4"
          scale={[10, 4, 1]}
          position={[0, 6, -4]}
          rotation={[Math.PI / 3, 0, 0]}
        />
        <Lightformer
          form="ring"
          intensity={1.35}
          color="#7dd3fc"
          scale={6}
          position={[-6, 3, 4]}
          rotation={[0, Math.PI / 3, 0]}
        />
        <Lightformer
          form="rect"
          intensity={1.15}
          color="#a5b4fc"
          scale={[8, 3, 1]}
          position={[6, 2, 4]}
          rotation={[0, -Math.PI / 3, 0]}
        />
      </Environment>

      {variant === 'hero' ? <HeroCityScene /> : <AuthHologramScene />}

      <EffectComposer multisampling={0}>
        <Bloom mipmapBlur luminanceThreshold={1} intensity={0.32} />
      </EffectComposer>
    </Canvas>
  );
}
