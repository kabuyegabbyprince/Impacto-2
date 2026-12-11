import React, { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";

function createShapeFor4(): THREE.Shape {
  const shape = new THREE.Shape();
  // Clean geometric "4" contour
  shape.moveTo(0.55, -1.1);
  shape.lineTo(0.55, -0.25);
  shape.lineTo(0.95, -0.25);
  shape.lineTo(0.95, 0.2);
  shape.lineTo(0.55, 0.2);
  shape.lineTo(0.55, 1.1);
  shape.lineTo(0.05, 1.1);
  shape.lineTo(-0.95, -0.25);
  shape.lineTo(0.12, -0.25);
  shape.lineTo(0.12, -1.1);
  shape.closePath();

  // Strictly interior triangular cutout hole
  const hole = new THREE.Path();
  hole.moveTo(0.12, 0.65);
  hole.lineTo(-0.38, 0.18);
  hole.lineTo(0.12, 0.18);
  hole.closePath();
  shape.holes.push(hole);

  return shape;
}

function createShapeFor0(): THREE.Shape {
  const shape = new THREE.Shape();
  const w = 0.82;
  const h = 1.1;
  const r = 0.44;

  // Outer rounded rectangular border
  shape.moveTo(-w + r, -h);
  shape.lineTo(w - r, -h);
  shape.quadraticCurveTo(w, -h, w, -h + r);
  shape.lineTo(w, h - r);
  shape.quadraticCurveTo(w, h, w - r, h);
  shape.lineTo(-w + r, h);
  shape.quadraticCurveTo(-w, h, -w, h - r);
  shape.lineTo(-w, -h + r);
  shape.quadraticCurveTo(-w, -h, -w + r, -h);
  shape.closePath();

  // Inner cutout hole
  const hole = new THREE.Path();
  const hw = 0.42;
  const hh = 0.68;
  const hr = 0.22;
  hole.moveTo(-hw + hr, -hh);
  hole.quadraticCurveTo(-hw, -hh, -hw, -hh + hr);
  hole.lineTo(-hw, hh - hr);
  hole.quadraticCurveTo(-hw, hh, -hw + hr, hh);
  hole.lineTo(hw - hr, hh);
  hole.quadraticCurveTo(hw, hh, hw, hh - hr);
  hole.lineTo(hw, -hh + hr);
  hole.quadraticCurveTo(hw, -hh, hw - hr, -hh);
  hole.closePath();
  shape.holes.push(hole);

  return shape;
}

// Procedural contact shadow canvas texture
function createRadialShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext("2d")!;
  const gradient = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  gradient.addColorStop(0, "rgba(16, 185, 129, 0.45)");
  gradient.addColorStop(0.35, "rgba(5, 150, 105, 0.22)");
  gradient.addColorStop(0.7, "rgba(0, 0, 0, 0.12)");
  gradient.addColorStop(1, "rgba(0, 0, 0, 0)");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 128, 128);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export const Three404Scene: React.FC<{ className?: string }> = ({ className = "" }) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [isInteracting, setIsInteracting] = useState(false);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    // Detect software WebGL renderer for performance safety
    const isSoftwareGl = (() => {
      try {
        const gl = document.createElement("canvas").getContext("webgl2");
        if (!gl) return true;
        const ext = gl.getExtension("WEBGL_debug_renderer_info");
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
        const gpu = String(gl.getParameter(param));
        gl.getExtension("WEBGL_lose_context")?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return false;
      }
    })();

    const scene = new THREE.Scene();

    const width = container.clientWidth || 560;
    const height = container.clientHeight || 300;

    // Camera setup
    const camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 100);
    camera.position.set(0, 0.4, 6.0);

    // Renderer setup
    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      alpha: true,
      powerPreference: "high-performance"
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height);
    container.appendChild(renderer.domElement);

    // Studio environment map for rich metallic reflections
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envRT = pmremGenerator.fromScene(roomEnv, 0.04);
    scene.environment = envRT.texture;
    roomEnv.dispose();
    pmremGenerator.dispose();

    // Warm/Cool studio lighting rig
    const hemiLight = new THREE.HemisphereLight(0xd1fae5, 0x0f172a, 0.9);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0x10b981, 2.2);
    keyLight.position.set(4, 5, 5);
    scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight(0x38bdf8, 1.1);
    fillLight.position.set(-4, -2, 3);
    scene.add(fillLight);

    const backRimLight = new THREE.DirectionalLight(0xf59e0b, 1.5);
    backRimLight.position.set(0, 4, -4);
    scene.add(backRimLight);

    // Main 3D 404 Group
    const group404 = new THREE.Group();
    scene.add(group404);

    // Extruded digit geometries
    const extrudeSettings: THREE.ExtrudeGeometryOptions = {
      depth: 0.36,
      bevelEnabled: true,
      bevelSegments: 3,
      steps: 1,
      bevelSize: 0.06,
      bevelThickness: 0.06
    };

    const shape4 = createShapeFor4();
    const geo4Left = new THREE.ExtrudeGeometry(shape4, extrudeSettings);
    geo4Left.center();

    const shape0 = createShapeFor0();
    const geo0 = new THREE.ExtrudeGeometry(shape0, extrudeSettings);
    geo0.center();

    const geo4Right = new THREE.ExtrudeGeometry(shape4, extrudeSettings);
    geo4Right.center();

    // Physical PBR Materials
    const materialEmerald = new THREE.MeshStandardMaterial({
      color: 0x15803d,
      metalness: 0.78,
      roughness: 0.22,
      emissive: 0x064e3b,
      emissiveIntensity: 0.2
    });

    const materialBrightEmerald = new THREE.MeshStandardMaterial({
      color: 0x10b981,
      metalness: 0.85,
      roughness: 0.16,
      emissive: 0x047857,
      emissiveIntensity: 0.28
    });

    const mesh4Left = new THREE.Mesh(geo4Left, materialEmerald);
    mesh4Left.position.set(-1.85, 0, 0);
    group404.add(mesh4Left);

    const mesh0 = new THREE.Mesh(geo0, materialBrightEmerald);
    mesh0.position.set(0, 0, 0);
    group404.add(mesh0);

    const mesh4Right = new THREE.Mesh(geo4Right, materialEmerald);
    mesh4Right.position.set(1.85, 0, 0);
    group404.add(mesh4Right);

    // Spinning Amber Centerpiece Gem + Trio Ring (nod to Impacto's 3-circle emblem)
    const coreGeo = new THREE.OctahedronGeometry(0.32, 0);
    const coreMat = new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      metalness: 0.9,
      roughness: 0.12,
      emissive: 0xd97706,
      emissiveIntensity: 0.4
    });
    const coreMesh = new THREE.Mesh(coreGeo, coreMat);
    coreMesh.position.set(0, 0, 0);
    group404.add(coreMesh);

    const ringGeo = new THREE.TorusGeometry(0.46, 0.04, 12, 36);
    const ringMat = new THREE.MeshStandardMaterial({
      color: 0xfbbf24,
      metalness: 0.88,
      roughness: 0.15
    });
    const ringMesh = new THREE.Mesh(ringGeo, ringMat);
    ringMesh.rotation.x = Math.PI / 3;
    group404.add(ringMesh);

    // Contact Shadows below the 404 characters
    const shadowTex = createRadialShadowTexture();
    shadowTex.anisotropy = renderer.capabilities.getMaxAnisotropy();
    const shadowGeo = new THREE.PlaneGeometry(1.8, 0.75);
    const shadowMat = new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      opacity: 0.65,
      depthWrite: false
    });

    const shadowLeft = new THREE.Mesh(shadowGeo, shadowMat);
    shadowLeft.rotation.x = -Math.PI / 2;
    shadowLeft.position.set(-1.85, -1.55, 0);
    scene.add(shadowLeft);

    const shadowCenter = new THREE.Mesh(shadowGeo, shadowMat);
    shadowCenter.rotation.x = -Math.PI / 2;
    shadowCenter.position.set(0, -1.55, 0);
    scene.add(shadowCenter);

    const shadowRight = new THREE.Mesh(shadowGeo, shadowMat);
    shadowRight.rotation.x = -Math.PI / 2;
    shadowRight.position.set(1.85, -1.55, 0);
    scene.add(shadowRight);

    // Ambient floating particles
    const particleCount = 100;
    const particleGeo = new THREE.BufferGeometry();
    const particlePositions = new Float32Array(particleCount * 3);
    for (let i = 0; i < particleCount * 3; i += 3) {
      particlePositions[i] = (Math.random() - 0.5) * 12;
      particlePositions[i + 1] = (Math.random() - 0.5) * 8;
      particlePositions[i + 2] = (Math.random() - 0.5) * 6;
    }
    particleGeo.setAttribute("position", new THREE.BufferAttribute(particlePositions, 3));
    const particleMat = new THREE.PointsMaterial({
      color: 0x34d399,
      size: 0.045,
      transparent: true,
      opacity: 0.7,
      blending: THREE.AdditiveBlending
    });
    const particles = new THREE.Points(particleGeo, particleMat);
    scene.add(particles);

    // Pointer movement & drag mechanics
    let mouseX = 0;
    let mouseY = 0;
    let targetRotX = 0;
    let targetRotY = 0;
    let isDragging = false;
    let prevPointerX = 0;
    let prevPointerY = 0;
    let dragVelocityX = 0;
    let dragVelocityY = 0;

    const onPointerMove = (e: MouseEvent | TouchEvent) => {
      const clientX = "touches" in e ? e.touches[0].clientX : (e as MouseEvent).clientX;
      const clientY = "touches" in e ? e.touches[0].clientY : (e as MouseEvent).clientY;
      const rect = container.getBoundingClientRect();
      const x = ((clientX - rect.left) / (rect.width || 1)) * 2 - 1;
      const y = -(((clientY - rect.top) / (rect.height || 1)) * 2 - 1);

      if (isDragging) {
        const deltaX = clientX - prevPointerX;
        const deltaY = clientY - prevPointerY;
        dragVelocityX = deltaX * 0.005;
        dragVelocityY = deltaY * 0.005;
        targetRotY += dragVelocityX;
        targetRotX += dragVelocityY;
        prevPointerX = clientX;
        prevPointerY = clientY;
      } else {
        mouseX = x;
        mouseY = y;
      }
    };

    const onPointerDown = (e: MouseEvent | TouchEvent) => {
      isDragging = true;
      setIsInteracting(true);
      const clientX = "touches" in e ? e.touches[0].clientX : (e as MouseEvent).clientX;
      const clientY = "touches" in e ? e.touches[0].clientY : (e as MouseEvent).clientY;
      prevPointerX = clientX;
      prevPointerY = clientY;
    };

    const onPointerUp = () => {
      isDragging = false;
      setIsInteracting(false);
    };

    container.addEventListener("mousemove", onPointerMove);
    container.addEventListener("mousedown", onPointerDown);
    window.addEventListener("mouseup", onPointerUp);
    container.addEventListener("touchmove", onPointerMove, { passive: true });
    container.addEventListener("touchstart", onPointerDown, { passive: true });
    window.addEventListener("touchend", onPointerUp);

    // Resize handler
    const onResize = () => {
      if (!container) return;
      const w = container.clientWidth || 560;
      const h = container.clientHeight || 300;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener("resize", onResize);

    // Animation render loop
    let animId = 0;
    const clock = new THREE.Clock();

    const afterDraw = (cb: () => void) => {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl?.fenceSync ? gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) : null;
      if (!sync) {
        animId = window.setTimeout(cb, 80);
        return;
      }
      gl.flush();
      const poll = () => {
        const state = gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          animId = window.setTimeout(poll, 5);
        } else {
          gl.deleteSync(sync);
          animId = window.setTimeout(cb, 80);
        }
      };
      animId = window.setTimeout(poll, 5);
    };

    const renderTick = () => {
      const delta = Math.min(clock.getDelta(), 0.1);
      const time = clock.getElapsedTime();

      if (!isDragging) {
        targetRotY += dragVelocityX;
        targetRotX += dragVelocityY;
        dragVelocityX *= 0.94;
        dragVelocityY *= 0.94;

        targetRotX = THREE.MathUtils.damp(targetRotX, -mouseY * 0.25, 3.5, delta);
        targetRotY = THREE.MathUtils.damp(targetRotY, mouseX * 0.45, 3.5, delta);
      }

      group404.rotation.x = THREE.MathUtils.damp(group404.rotation.x, targetRotX, 8, delta);
      group404.rotation.y = THREE.MathUtils.damp(group404.rotation.y, targetRotY, 8, delta);

      mesh4Left.position.y = Math.sin(time * 2.2) * 0.08;
      mesh4Left.rotation.z = Math.sin(time * 1.5) * 0.04;

      mesh0.position.y = Math.sin(time * 2.2 + 1.2) * 0.1;
      mesh0.rotation.y = Math.sin(time * 1.2) * 0.05;

      mesh4Right.position.y = Math.sin(time * 2.2 + 2.4) * 0.08;
      mesh4Right.rotation.z = -Math.sin(time * 1.5) * 0.04;

      coreMesh.rotation.x += delta * 1.2;
      coreMesh.rotation.y += delta * 1.6;
      coreMesh.position.y = mesh0.position.y;

      ringMesh.rotation.y += delta * 0.9;
      ringMesh.rotation.z += delta * 0.5;
      ringMesh.position.y = mesh0.position.y;

      shadowLeft.scale.setScalar(1 - mesh4Left.position.y * 0.3);
      shadowCenter.scale.setScalar(1 - mesh0.position.y * 0.3);
      shadowRight.scale.setScalar(1 - mesh4Right.position.y * 0.3);

      particles.rotation.y = time * 0.04;
      particles.rotation.x = Math.sin(time * 0.03) * 0.05;

      renderer.render(scene, camera);

      if (isSoftwareGl) {
        afterDraw(renderTick);
      } else {
        animId = requestAnimationFrame(renderTick);
      }
    };

    renderTick();

    // Cleanup on unmount
    return () => {
      cancelAnimationFrame(animId);
      clearTimeout(animId);
      window.removeEventListener("resize", onResize);
      container.removeEventListener("mousemove", onPointerMove);
      container.removeEventListener("mousedown", onPointerDown);
      window.removeEventListener("mouseup", onPointerUp);
      container.removeEventListener("touchmove", onPointerMove);
      container.removeEventListener("touchstart", onPointerDown);
      window.removeEventListener("touchend", onPointerUp);

      geo4Left.dispose();
      geo0.dispose();
      geo4Right.dispose();
      coreGeo.dispose();
      ringGeo.dispose();
      shadowGeo.dispose();
      particleGeo.dispose();

      materialEmerald.dispose();
      materialBrightEmerald.dispose();
      coreMat.dispose();
      ringMat.dispose();
      shadowMat.dispose();
      shadowTex.dispose();
      particleMat.dispose();
      envRT.dispose();

      renderer.dispose();
      if (renderer.domElement.parentNode) {
        renderer.domElement.parentNode.removeChild(renderer.domElement);
      }
    };
  }, []);

  return (
    <div
      className={`relative w-full h-full cursor-grab active:cursor-grabbing select-none ${className}`}
      title="Click and drag to rotate in 3D"
    >
      <div ref={containerRef} className="w-full h-full" />
      <div className="absolute bottom-2.5 left-1/2 -translate-x-1/2 px-3 py-1 rounded-full bg-slate-900/75 border border-white/10 text-[10px] font-mono text-emerald-300 pointer-events-none">
        {isInteracting ? "Rotating 3D Scene" : "Interactive 3D • Drag to inspect"}
      </div>
    </div>
  );
};
