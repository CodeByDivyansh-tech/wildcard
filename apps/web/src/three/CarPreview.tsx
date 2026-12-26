import { Canvas, useFrame } from "@react-three/fiber";
import { useRef } from "react";
import type * as THREE from "three";
import type { CarModel } from "@toli/shared";
import { Kart, mat } from "./models";
import { prefersReducedMotion, usePageVisible } from "./support";

/** The chosen car on a slowly turning stand, in the racing lobby. */
export default function CarPreview({ model, color }: { model: CarModel; color: number }) {
  const visible = usePageVisible();
  const still = prefersReducedMotion();
  return (
    <Canvas
      dpr={[1, 1.75]}
      frameloop={still ? "demand" : visible ? "always" : "never"}
      camera={{ position: [4.2, 3, 5.2], fov: 32 }}
      gl={{ antialias: true, alpha: true, powerPreference: "low-power" }}
      onCreated={({ gl, camera }) => {
        gl.setClearColor(0x000000, 0);
        camera.lookAt(0, 0.7, 0);
      }}
      aria-label={`Your car: ${model}`}
    >
      <ambientLight intensity={1.3} />
      <hemisphereLight args={["#fffaf0", "#2a2f37", 1.1]} />
      <directionalLight position={[5, 8, 4]} intensity={2.2} />
      <Stand model={model} color={color} still={still} />
    </Canvas>
  );
}

function Stand({ model, color, still }: { model: CarModel; color: number; still: boolean }) {
  const g = useRef<THREE.Group>(null);
  useFrame((_, dt) => {
    if (g.current && !still) g.current.rotation.y += Math.min(dt, 0.05) * 0.6;
  });
  return (
    <group ref={g} rotation={[0, 0.7, 0]}>
      <mesh position={[0, -0.05, 0]} material={mat("#343a44", 0.9)}>
        <cylinderGeometry args={[2.3, 2.4, 0.1, 40]} />
      </mesh>
      <mesh position={[0, 0.005, 0]} rotation={[-Math.PI / 2, 0, 0]} material={mat("#39b8ad", 0.6)}>
        <ringGeometry args={[2.15, 2.25, 40]} />
      </mesh>
      <Kart model={model} color={color} idleSpin={2} />
    </group>
  );
}
