---
name: spline
description: "Interactive 3D scenes, WebGL shaders, glowing city-grid visuals, cinematic VFX landing pages, particle systems, React Three Fiber, Three.js, postprocessing Bloom, or Spline integrations. Activate ONLY when the user explicitly asks for 3D, high-graphic, cinematic VFX, shaders, or invokes /spline."
---

# Cinematic 3D & WebGL VFX Engineering Skill (`/spline`)

Use this skill **only** when explicitly requested for high-graphic 3D visuals, WebGL shaders, React Three Fiber (R3F), Three.js scenes, particle fields, postprocessing Bloom, or Spline scenes. Keep standard CRUD pages, forms, data tables, Leaflet GIS maps, and mobile field views lightweight 2D by default.

---

## 1. Progressive Disclosure & Strict Bundle Isolation

Never eagerly import `three`, `@react-three/fiber`, `@react-three/drei`, `@react-three/postprocessing`, or `postprocessing` into page components, layouts, or shared utilities.

- Place all 3D/WebGL code strictly under `src/components/vfx/`.
- Load the heavy WebGL canvas component **exclusively** through `React.lazy(() => import('./CivicScene3D'))` wrapped inside `<WebGLErrorBoundary>` and `<Suspense fallback={<StaticGradientFallback />}>`.
- Configure `build.rollupOptions.output.manualChunks` in `vite.config.ts` so `three`, `@react-three/*`, and `postprocessing` bundle into an isolated lazy vendor chunk that never downloads on non-3D routes (such as `/submit`, `/complaints`, `/profile`, `/tasks/:id`).

```ts
// vite.config.ts manualChunks pattern
build: {
  rollupOptions: {
    output: {
      manualChunks(id) {
        if (
          id.includes('node_modules/three') ||
          id.includes('node_modules/@react-three') ||
          id.includes('node_modules/postprocessing') ||
          id.includes('node_modules/troika')
        ) {
          return 'vfx-three';
        }
      },
    },
  },
}
```

---

## 2. React Version Compatibility Matrix (Check `package.json` First)

Always inspect `react` and `react-dom` in the target app's `package.json` **before** installing packages so peer dependencies resolve cleanly on both local machines and Vercel Linux CI builds:

- **React 18 (`^18.x`)**:
  ```bash
  npm install three @react-three/fiber@^8 @react-three/drei@^9 @react-three/postprocessing@^2 postprocessing
  npm install -D @types/three
  ```
- **React 19 (`^19.x`)**:
  ```bash
  npm install three @react-three/fiber@^9 @react-three/drei@^10 @react-three/postprocessing@^3 postprocessing
  npm install -D @types/three
  ```

Avoid `--legacy-peer-deps` hacks unless unavoidable; verify clean resolution and strict `tsc -b --force` compilation after installation.

---

## 3. Procedural Lighting & Self-Contained Shaders (Zero External CDN Assets)

External `.hdr`, `.exr`, or `.splinecode` CDN URLs frequently fail due to CORS restrictions, corporate proxies, offline environments, or broken upstream hosts.

- Use **procedural studio lighting** via `@react-three/drei`'s `<Environment resolution={128}>` with `<Lightformer>` panels paired with `ambientLight`, `directionalLight`, and `pointLight` rigs.
- Build geometry procedurally using `THREE.BufferGeometry`, `InstancedMesh`, custom `ShaderMaterial` (GLSL vertex/fragment shaders), glowing emissive materials (`toneMapped={false}` for selective Bloom), and clean spline curves (`CatmullRomCurve3`).
- For selective Bloom without blowing out UI readability:
  ```tsx
  <EffectComposer multisampling={0}>
    <Bloom mipmapBlur luminanceThreshold={1} intensity={0.45} />
  </EffectComposer>
  ```
  Drive selective glow via emissive colors with intensity `> 1.0` (e.g., `[0.2, 2.2, 1.6]`) and `toneMapped={false}`.

---

## 4. Accessibility, GPU Hygiene & Performance Guardrails

- **Reduced Motion**: Detect `window.matchMedia('(prefers-reduced-motion: reduce)')` (listening for live changes). When enabled, skip mounting WebGL completely and render the sleek CSS gradient fallback instead.
- **WebGL Fallback**: Catch runtime WebGL context creation or shader compilation failures inside `WebGLErrorBoundary` AND verify `canvas.getContext('webgl2') || canvas.getContext('webgl')` before mounting `<Canvas>`. Listen for `webglcontextlost` and degrade gracefully.
- **Resolution Cap**: Always cap canvas pixel ratio to `dpr={[1, 1.5]}` and set `gl={{ antialias: true, alpha: true, powerPreference: 'high-performance' }}`.
- **Tab Visibility Pause**: Track `document.visibilityState === 'visible'` and switch `<Canvas frameloop={isVisible ? 'always' : 'demand'}>` (or pause `useFrame` deltas) so background tabs consume zero GPU.
- **Resource Disposal**: Memoize `BufferGeometry` and `ShaderMaterial`/`Material` objects and explicitly call `.dispose()` inside `useEffect` cleanup functions on unmount to prevent GPU memory leaks during client-side route navigation.
- **Subtle Mouse Parallax**: Lerp camera or root group rotation gently in `useFrame` with clamped delta (`Math.min(delta, 0.05)`) using window pointer listeners so parallax works smoothly even when the canvas itself has `pointer-events-none`.

---

## 5. Crisp 2D UI Layering & Readability

- Decorative 3D backdrops **must** be placed in an `absolute inset-0 pointer-events-none select-none overflow-hidden` container with `aria-hidden="true"`.
- Keep all interactive buttons, links, inputs, OAuth widgets, OTP inputs, and bilingual labels in sharp **2D HTML/Tailwind layers** (`relative z-10`) above the canvas.
- Always pair 3D canvases with a subtle radial/linear contrast scrim (`bg-gradient-to-r from-.../85 via-.../55 to-.../30`) and frosted glassmorphism (`backdrop-blur-md bg-.../60 border border-white/15`) on floating cards so both English and Tamil (`தமிழ்`) text maintain WCAG AA+ legibility.
