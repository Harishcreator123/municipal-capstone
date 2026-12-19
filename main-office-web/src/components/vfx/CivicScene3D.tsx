import { useEffect, useMemo, useRef } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { Environment, Lightformer } from '@react-three/drei';
import { Bloom, EffectComposer } from '@react-three/postprocessing';
import * as THREE from 'three';
import type { CommandSceneVariant } from './WebGLErrorBoundary';

interface CivicScene3DProps {
  variant: CommandSceneVariant;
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
 * COMMAND TERRAIN RADAR SHADER — Sweeping Radar Ring + Tactical Grid
 * ========================================================================== */

const RADAR_VERTEX_SHADER = /* glsl */ `
  varying vec3 vWorldPos;
  varying float vElev;
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    vElev = position.z;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const RADAR_FRAGMENT_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uOpacityScale;
  varying vec3 vWorldPos;
  varying float vElev;

  void main() {
    vec2 p = vWorldPos.xz;
    float dist = length(p);

    // Tactical grid lines
    vec2 g = abs(fract(p * 0.9 - 0.5) - 0.5) / fwidth(p * 0.9);
    float gridLine = 1.0 - min(min(g.x, g.y), 1.0);

    // Concentric radar range rings
    float ringFreq = abs(fract(dist * 0.42 - 0.5) - 0.5) / fwidth(dist * 0.42);
    float rangeRing = (1.0 - min(ringFreq, 1.0)) * smoothstep(12.5, 0.8, dist);

    // Sweeping radar cone
    float angle = atan(p.y, p.x);
    float sweepAngle = mod(-uTime * 0.72, 6.2831853) - 3.1415926;
    float deltaAngle = mod(angle - sweepAngle + 6.2831853, 6.2831853);
    float sweepBeam = smoothstep(0.95, 0.0, deltaAngle) * smoothstep(12.0, 0.5, dist);
    float leadingEdge = exp(-pow(deltaAngle * 22.0, 2.0)) * smoothstep(11.8, 0.6, dist);

    // Expanding sonar pulse ring
    float pulseR = mod(uTime * 2.4, 11.5);
    float pulseRing = exp(-pow((dist - pulseR) * 2.2, 2.0)) * smoothstep(11.5, 1.0, dist);

    float fade = smoothstep(13.2, 2.5, dist);

    vec3 baseCol = vec3(0.025, 0.045, 0.11);
    vec3 gridCol = vec3(0.24, 0.36, 0.82);
    vec3 sweepCol = vec3(0.16, 1.15, 0.95);
    vec3 edgeCol = vec3(0.35, 1.95, 1.55);

    vec3 col = baseCol;
    col += gridCol * gridLine * 0.36;
    col += vec3(0.28, 0.52, 1.15) * rangeRing * 0.45;
    col += sweepCol * sweepBeam * 0.35;
    col += edgeCol * (leadingEdge * 0.95 + pulseRing * 0.55);
    col += vec3(0.12, 0.25, 0.65) * clamp(vElev * 0.35, 0.0, 0.25);

    float alpha = clamp((gridLine * 0.38 + rangeRing * 0.45 + sweepBeam * 0.38 + leadingEdge * 0.85 + pulseRing * 0.45 + 0.18) * fade * uOpacityScale, 0.0, 0.94);
    gl_FragColor = vec4(col, alpha);
  }
`;

interface IncidentBeacon {
  x: number;
  z: number;
  height: number;
  color: [number, number, number];
  speed: number;
  phase: number;
}

const COMMAND_BEACONS: IncidentBeacon[] = [
  // Red: Urgent / SOS
  { x: -3.2, z: 1.5, height: 2.25, color: [2.5, 0.38, 0.48], speed: 1.25, phase: 0.0 },
  { x: 3.6, z: -2.1, height: 2.1, color: [2.4, 0.36, 0.44], speed: 1.15, phase: 1.4 },
  // Amber: Medium / SLA Watch
  { x: -1.8, z: -3.1, height: 1.75, color: [2.35, 1.48, 0.25], speed: 0.78, phase: 2.1 },
  { x: 4.1, z: 1.9, height: 1.65, color: [2.25, 1.42, 0.24], speed: 0.82, phase: 3.5 },
  { x: -4.6, z: -1.4, height: 1.55, color: [2.15, 1.38, 0.26], speed: 0.72, phase: 4.2 },
  // Emerald: Cleared / Normal Ward Telemetry
  { x: 1.9, z: 3.1, height: 1.45, color: [0.22, 1.95, 1.25], speed: 0.55, phase: 0.9 },
  { x: 0.8, z: -4.2, height: 1.4, color: [0.22, 1.85, 1.25], speed: 0.58, phase: 2.7 },
  { x: -3.5, z: 3.4, height: 1.35, color: [0.24, 1.9, 1.35], speed: 0.6, phase: 5.0 },
];

function CommandTerrainBlocks() {
  const meshRef = useRef<THREE.InstancedMesh>(null);

  const blocks = useMemo(() => {
    const arr: Array<{ x: number; z: number; w: number; d: number; h: number }> = [];
    let seed = 909;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) % 4294967296;
      return seed / 4294967296;
    };
    for (let gx = -5; gx <= 5; gx += 1) {
      for (let gz = -4; gz <= 4; gz += 1) {
        const x = gx * 1.55;
        const z = gz * 1.55;
        const dist = Math.hypot(x, z);
        if (dist < 1.6 || dist > 8.6 || rand() < 0.45) continue;
        const h = 0.28 + rand() * 1.35 * Math.max(0.25, 1 - dist / 10);
        arr.push({ x, z, w: 0.5 + rand() * 0.4, d: 0.5 + rand() * 0.4, h });
      }
    }
    return arr;
  }, []);

  const geo = useMemo(() => new THREE.BoxGeometry(1, 1, 1), []);
  const mat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: '#0e1834',
        emissive: '#1e1b4b',
        emissiveIntensity: 0.45,
        metalness: 0.72,
        roughness: 0.3,
        transparent: true,
        opacity: 0.78,
      }),
    []
  );

  useEffect(() => {
    const dummy = new THREE.Object3D();
    blocks.forEach((b, idx) => {
      dummy.position.set(b.x, b.h * 0.5, b.z);
      dummy.scale.set(b.w, b.h, b.d);
      dummy.updateMatrix();
      meshRef.current?.setMatrixAt(idx, dummy.matrix);
    });
    if (meshRef.current) meshRef.current.instanceMatrix.needsUpdate = true;
  }, [blocks]);

  useEffect(() => {
    return () => {
      geo.dispose();
      mat.dispose();
    };
  }, [geo, mat]);

  return <instancedMesh ref={meshRef} args={[geo, mat, blocks.length]} />;
}

function CommandLoginScene() {
  const rootRef = useRef<THREE.Group>(null);
  const shaderRef = useRef<THREE.ShaderMaterial>(null);
  const ringRefs = useRef<Array<THREE.Mesh | null>>([]);
  const packetRefs = useRef<Array<THREE.Mesh | null>>([]);
  const pointer = useWindowPointerParallax();

  const {
    terrainGeo,
    terrainMat,
    spireGeo,
    needleGeo,
    orbGeo,
    ringGeo,
    curves,
    arcGeos,
    arcMat,
  } = useMemo(() => {
    const plane = new THREE.PlaneGeometry(24, 24, 48, 48);
    const pos = plane.getAttribute('position');
    for (let i = 0; i < pos.count; i += 1) {
      const px = pos.getX(i);
      const py = pos.getY(i);
      const dist = Math.hypot(px, py);
      const bump =
        Math.sin(px * 0.45) * Math.cos(py * 0.45) * 0.35 * THREE.MathUtils.smoothstep(dist, 2.2, 9.5);
      pos.setZ(i, bump);
    }
    plane.computeVertexNormals();

    const mat = new THREE.ShaderMaterial({
      vertexShader: RADAR_VERTEX_SHADER,
      fragmentShader: RADAR_FRAGMENT_SHADER,
      uniforms: {
        uTime: { value: 0 },
        uOpacityScale: { value: 1.0 },
      },
      transparent: true,
      depthWrite: false,
    });

    const hub = new THREE.Vector3(0, 2.4, 0);
    const builtCurves = COMMAND_BEACONS.slice(0, 6).map((b) => {
      const start = new THREE.Vector3(b.x, b.height, b.z);
      const mid = start.clone().lerp(hub, 0.5);
      mid.y += 1.35 + Math.hypot(b.x, b.z) * 0.14;
      return new THREE.CatmullRomCurve3([start, mid, hub]);
    });
    const builtArcs = builtCurves.map((c) => new THREE.TubeGeometry(c, 32, 0.02, 6, false));

    return {
      terrainGeo: plane,
      terrainMat: mat,
      spireGeo: new THREE.CylinderGeometry(0.05, 0.18, 2.6, 8),
      needleGeo: new THREE.CylinderGeometry(0.028, 0.06, 1, 10, 1, true),
      orbGeo: new THREE.SphereGeometry(0.11, 12, 12),
      ringGeo: new THREE.RingGeometry(0.24, 0.32, 28),
      curves: builtCurves,
      arcGeos: builtArcs,
      arcMat: new THREE.MeshBasicMaterial({
        color: '#6366f1',
        transparent: true,
        opacity: 0.38,
      }),
    };
  }, []);

  useEffect(() => {
    return () => {
      terrainGeo.dispose();
      terrainMat.dispose();
      spireGeo.dispose();
      needleGeo.dispose();
      orbGeo.dispose();
      ringGeo.dispose();
      arcGeos.forEach((g) => g.dispose());
      arcMat.dispose();
    };
  }, [terrainGeo, terrainMat, spireGeo, needleGeo, orbGeo, ringGeo, arcGeos, arcMat]);

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05);
    const t = state.clock.getElapsedTime();
    if (shaderRef.current) {
      shaderRef.current.uniforms.uTime.value = t;
    }

    COMMAND_BEACONS.forEach((b, idx) => {
      const ring = ringRefs.current[idx];
      if (ring) {
        const cycle = (t * b.speed * 0.55 + b.phase) % 1;
        const sc = 0.65 + cycle * 2.4;
        ring.scale.set(sc, sc, 1);
        (ring.material as THREE.MeshBasicMaterial).opacity = (1 - cycle) * 0.72;
      }
    });

    curves.forEach((curve, idx) => {
      const pkt = packetRefs.current[idx];
      if (pkt) {
        const u = (t * 0.28 + idx * 0.17) % 1;
        curve.getPointAt(u, pkt.position);
      }
    });

    if (rootRef.current) {
      rootRef.current.rotation.y = THREE.MathUtils.lerp(
        rootRef.current.rotation.y,
        0.22 + pointer.current.x * 0.16,
        dt * 2.4
      );
      rootRef.current.rotation.x = THREE.MathUtils.lerp(
        rootRef.current.rotation.x,
        0.06 + pointer.current.y * 0.06,
        dt * 2.4
      );
    }
  });

  return (
    <group ref={rootRef} position={[0, -1.6, 0]} rotation={[0.06, 0.22, 0]}>
      {/* Radar terrain plane */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} geometry={terrainGeo}>
        <primitive ref={shaderRef} object={terrainMat} attach="material" />
      </mesh>

      <CommandTerrainBlocks />

      {/* Central Command Spire */}
      <mesh position={[0, 1.3, 0]} geometry={spireGeo}>
        <meshStandardMaterial
          color="#1e1b4b"
          emissive="#4f46e5"
          emissiveIntensity={0.8}
          metalness={0.85}
          roughness={0.2}
        />
      </mesh>
      <mesh position={[0, 2.55, 0]} geometry={orbGeo} scale={1.35}>
        <meshBasicMaterial color={[0.45, 2.1, 2.4]} toneMapped={false} />
      </mesh>

      {/* Multi-priority Incident Beacons */}
      {COMMAND_BEACONS.map((b, idx) => (
        <group key={`${b.x}-${b.z}`} position={[b.x, 0, b.z]}>
          <mesh position={[0, b.height * 0.5, 0]} scale={[1, b.height, 1]} geometry={needleGeo}>
            <meshBasicMaterial
              color={b.color}
              toneMapped={false}
              transparent
              opacity={0.44}
              side={THREE.DoubleSide}
              depthWrite={false}
              blending={THREE.AdditiveBlending}
            />
          </mesh>
          <mesh position={[0, b.height, 0]} geometry={orbGeo}>
            <meshBasicMaterial color={b.color} toneMapped={false} />
          </mesh>
          <mesh
            ref={(el) => {
              ringRefs.current[idx] = el;
            }}
            position={[0, 0.05, 0]}
            rotation={[-Math.PI / 2, 0, 0]}
            geometry={ringGeo}
          >
            <meshBasicMaterial
              color={b.color}
              toneMapped={false}
              transparent
              opacity={0.65}
              side={THREE.DoubleSide}
              depthWrite={false}
            />
          </mesh>
        </group>
      ))}

      {/* Route arcs & packets */}
      {arcGeos.map((geo, idx) => (
        <mesh key={idx} geometry={geo} material={arcMat} />
      ))}
      {curves.map((_, idx) => (
        <mesh
          key={`pkt-${idx}`}
          ref={(el) => {
            packetRefs.current[idx] = el;
          }}
          geometry={orbGeo}
          scale={0.68}
        >
          <meshBasicMaterial color={COMMAND_BEACONS[idx].color} toneMapped={false} />
        </mesh>
      ))}
    </group>
  );
}

/* ============================================================================
 * DASHBOARD AMBIENT HEADER STRIP — Subtle Compact Command Horizon
 * ========================================================================== */

const STRIP_NODES: Array<{ x: number; y: number; z: number; color: [number, number, number] }> = [
  { x: -5.2, y: 0.4, z: -0.6, color: [0.3, 1.8, 1.4] },
  { x: -2.4, y: 0.75, z: -1.2, color: [0.5, 1.35, 2.3] },
  { x: 0.8, y: 0.55, z: -0.8, color: [2.2, 1.45, 0.3] },
  { x: 3.4, y: 0.85, z: -1.1, color: [0.3, 1.9, 1.5] },
  { x: 5.8, y: 0.45, z: -0.5, color: [2.3, 0.45, 0.55] },
];

function DashboardAmbientStripScene() {
  const shaderRef = useRef<THREE.ShaderMaterial>(null);
  const groupRef = useRef<THREE.Group>(null);

  const { planeGeo, planeMat, nodeGeo, arcGeo, arcMat } = useMemo(() => {
    const plane = new THREE.PlaneGeometry(22, 12, 1, 1);
    const mat = new THREE.ShaderMaterial({
      vertexShader: RADAR_VERTEX_SHADER,
      fragmentShader: RADAR_FRAGMENT_SHADER,
      uniforms: {
        uTime: { value: 0 },
        uOpacityScale: { value: 0.65 },
      },
      transparent: true,
      depthWrite: false,
    });
    const curve = new THREE.CatmullRomCurve3(
      STRIP_NODES.map((n) => new THREE.Vector3(n.x, n.y, n.z))
    );
    return {
      planeGeo: plane,
      planeMat: mat,
      nodeGeo: new THREE.SphereGeometry(0.11, 12, 12),
      arcGeo: new THREE.TubeGeometry(curve, 48, 0.022, 6, false),
      arcMat: new THREE.MeshBasicMaterial({
        color: '#818cf8',
        transparent: true,
        opacity: 0.38,
      }),
    };
  }, []);

  useEffect(() => {
    return () => {
      planeGeo.dispose();
      planeMat.dispose();
      nodeGeo.dispose();
      arcGeo.dispose();
      arcMat.dispose();
    };
  }, [planeGeo, planeMat, nodeGeo, arcGeo, arcMat]);

  useFrame((state) => {
    const t = state.clock.getElapsedTime();
    if (shaderRef.current) {
      shaderRef.current.uniforms.uTime.value = t * 0.6;
    }
    if (groupRef.current) {
      groupRef.current.position.y = -0.85 + Math.sin(t * 0.45) * 0.08;
    }
  });

  return (
    <group ref={groupRef} position={[1.4, -0.85, -1.2]} rotation={[0.14, -0.1, 0]}>
      <mesh rotation={[-Math.PI / 2, 0, 0]} geometry={planeGeo}>
        <primitive ref={shaderRef} object={planeMat} attach="material" />
      </mesh>
      <mesh geometry={arcGeo} material={arcMat} />
      {STRIP_NODES.map((n, idx) => (
        <mesh key={idx} position={[n.x, n.y, n.z]} geometry={nodeGeo}>
          <meshBasicMaterial color={n.color} toneMapped={false} />
        </mesh>
      ))}
    </group>
  );
}

export default function CivicScene3D({ variant, isVisible, onContextLost }: CivicScene3DProps) {
  const cameraConfig =
    variant === 'login'
      ? { position: [0, 5.2, 10.6] as [number, number, number], fov: 42 }
      : { position: [0, 2.0, 7.6] as [number, number, number], fov: 36 };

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
      <ambientLight intensity={0.4} color="#c7d2fe" />
      <directionalLight position={[6, 10, 6]} intensity={1.1} color="#818cf8" />
      <pointLight position={[-6, 4, 2]} intensity={0.85} color="#34d399" distance={18} />

      <Environment resolution={128}>
        <Lightformer
          form="rect"
          intensity={2.0}
          color="#6366f1"
          scale={[12, 4, 1]}
          position={[0, 6, -5]}
          rotation={[Math.PI / 3, 0, 0]}
        />
        <Lightformer
          form="ring"
          intensity={1.5}
          color="#34d399"
          scale={5}
          position={[6, 3, 4]}
          rotation={[0, -Math.PI / 3, 0]}
        />
        <Lightformer
          form="rect"
          intensity={1.2}
          color="#fbbf24"
          scale={[6, 2, 1]}
          position={[-6, 2, 3]}
          rotation={[0, Math.PI / 3, 0]}
        />
      </Environment>

      {variant === 'login' ? <CommandLoginScene /> : <DashboardAmbientStripScene />}

      <EffectComposer multisampling={0}>
        <Bloom
          mipmapBlur
          luminanceThreshold={1}
          intensity={variant === 'login' ? 0.45 : 0.35}
        />
      </EffectComposer>
    </Canvas>
  );
}
