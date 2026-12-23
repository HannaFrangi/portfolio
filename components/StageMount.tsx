"use client";

import { Component, type ReactNode } from "react";
import dynamic from "next/dynamic";

// WebGL only runs in the browser; the page reads fine without it.
const Stage = dynamic(() => import("./three/Stage"), { ssr: false });

/**
 * WebGL can be blocked (locked-down work laptops, remote desktops, old GPUs) or fail halfway.
 * Without this boundary that error took the whole page with it. Now only the 3D goes: the page
 * is marked html[data-gl="none"], and globals.css puts the flat stand-ins in its place.
 */
class StageBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch() {
    const { dataset } = document.documentElement;
    dataset.gl = "none";
    delete dataset.portrait; // brings the static portrait back if the 3D one had taken over
  }

  render() {
    return this.state.failed ? null : this.props.children;
  }
}

export default function StageMount() {
  return (
    <StageBoundary>
      <Stage />
    </StageBoundary>
  );
}
