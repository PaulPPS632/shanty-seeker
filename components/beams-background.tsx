"use client";

import dynamic from "next/dynamic";
import { useEffect, useState, type ComponentProps } from "react";

import type BeamsType from "./beams";

const Beams = dynamic(() => import("./beams"), { ssr: false });

function isWebGLAvailable() {
  try {
    const canvas = document.createElement("canvas");
    return !!(canvas.getContext("webgl2") || canvas.getContext("webgl"));
  } catch {
    return false;
  }
}

export default function BeamsBackground(props: ComponentProps<typeof BeamsType>) {
  const [webglOk, setWebglOk] = useState<boolean | null>(null);

  useEffect(() => {
    setWebglOk(isWebGLAvailable());
  }, []);

  if (webglOk === false) {
    return (
      <div className="h-full w-full bg-gradient-to-br from-black via-neutral-900 to-black" />
    );
  }

  if (webglOk === null) return null;

  return <Beams {...props} />;
}
