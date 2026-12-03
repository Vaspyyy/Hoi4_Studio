import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Crosshair,
  Globe,
  Maximize2,
  Paintbrush,
  RefreshCw,
} from "lucide-react";
import { useStudio } from "../state/studioStore";

type MapMode = "political" | "states" | "mod_edits";

const VERT_SRC = `#version 300 es
precision highp float;
const vec2 POS[4] = vec2[4](
  vec2(-1.0, -1.0),
  vec2( 1.0, -1.0),
  vec2(-1.0,  1.0),
  vec2( 1.0,  1.0)
);
out vec2 v_screen;
void main() {
  vec2 p = POS[gl_VertexID];
  v_screen = p * 0.5 + 0.5;
  gl_Position = vec4(p, 0.0, 1.0);
}
`;

const FRAG_SRC = `#version 300 es
precision highp float;

uniform sampler2D u_stateTex;
uniform sampler2D u_lutTex;
uniform vec2 u_viewport;
uniform vec2 u_texSize;
uniform vec2 u_pan;
uniform float u_zoom;
uniform float u_hoveredState;
uniform float u_selectedState;

in vec2 v_screen;
out vec4 fragColor;

vec3 sampleState(vec2 uv, out float stateId, out float kind) {
  vec4 raw = texture(u_stateTex, uv);
  float r = floor(raw.r * 255.0 + 0.5);
  float g = floor(raw.g * 255.0 + 0.5);
  kind = floor(raw.b * 255.0 + 0.5);
  stateId = r + g * 256.0;
  vec2 lutUv = vec2((r + 0.5) / 256.0, (g + 0.5) / 256.0);
  return texture(u_lutTex, lutUv).rgb;
}

void main() {
  // Screen pixel from top-left -> normalized map UV
  vec2 px = vec2(v_screen.x * u_viewport.x, (1.0 - v_screen.y) * u_viewport.y);
  vec2 mapPx = (px - u_pan) / u_zoom;
  vec2 uv = mapPx / u_texSize;

  if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) {
    fragColor = vec4(0.06, 0.075, 0.095, 1.0);
    return;
  }

  float sid;
  float kind;
  vec3 col = sampleState(uv, sid, kind);

  // Ocean / Lake styling
  if (kind < 0.5) {
    // Subtle ocean bathymetry gradient
    float lat = abs(uv.y - 0.5) * 2.0;
    vec3 sea = mix(vec3(0.085, 0.115, 0.155), vec3(0.065, 0.085, 0.115), lat);
    fragColor = vec4(sea, 1.0);
    return;
  }
  if (kind > 1.5) {
    fragColor = vec4(0.095, 0.13, 0.175, 1.0);
    return;
  }

  // Unowned / wasteland land
  if (sid < 0.5) {
    col = vec3(0.19, 0.20, 0.21);
  }

  // Crisp 4-neighbor coastlines, country borders & state borders
  vec2 stepUv = vec2(1.0) / u_texSize;
  float sL, kL, sR, kR, sU, kU, sD, kD;
  vec3 cL = sampleState(uv - vec2(stepUv.x, 0.0), sL, kL);
  vec3 cR = sampleState(uv + vec2(stepUv.x, 0.0), sR, kR);
  vec3 cU = sampleState(uv - vec2(0.0, stepUv.y), sU, kU);
  vec3 cD = sampleState(uv + vec2(0.0, stepUv.y), sD, kD);

  bool coast = (kL < 0.5 || kR < 0.5 || kU < 0.5 || kD < 0.5 || kL > 1.5 || kR > 1.5 || kU > 1.5 || kD > 1.5);
  bool diffState = (sL != sid || sR != sid || sU != sid || sD != sid);
  bool diffOwner = (
    (sL > 0.5 && length(cL - col) > 0.015) ||
    (sR > 0.5 && length(cR - col) > 0.015) ||
    (sU > 0.5 && length(cU - col) > 0.015) ||
    (sD > 0.5 && length(cD - col) > 0.015)
  );

  // Subtle matte shading so colors feel cohesive with graphite IDE
  col = mix(col, vec3(dot(col, vec3(0.299, 0.587, 0.114))), 0.14) * 0.88;

  if (sid > 0.5 && abs(sid - u_selectedState) < 0.5) {
    col = mix(col, vec3(0.95, 0.96, 1.0), 0.32);
    if (diffState || coast) {
      col = vec3(0.95, 0.97, 1.0);
    }
  } else if (sid > 0.5 && abs(sid - u_hoveredState) < 0.5) {
    col = mix(col, vec3(1.0, 1.0, 1.0), 0.18);
  }

  if (coast) {
    col *= 0.42;
  } else if (diffOwner) {
    col *= 0.45;
  } else if (diffState) {
    float stateLine = clamp(0.84 - (u_zoom - 1.0) * 0.04, 0.68, 0.88);
    col *= stateLine;
  }

  fragColor = vec4(col, 1.0);
}
`;

function compileShader(
  gl: WebGL2RenderingContext,
  type: number,
  source: string,
): WebGLShader {
  const sh = gl.createShader(type);
  if (!sh) throw new Error("Failed to allocate WebGL2 shader");
  gl.shaderSource(sh, source);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(sh) ?? "Shader compile error";
    gl.deleteShader(sh);
    throw new Error(log);
  }
  return sh;
}

function hashStateColor(stateId: number): [number, number, number] {
  const h = (stateId * 2654435761) >>> 0;
  const r = 72 + ((h & 0xff) % 135);
  const g = 72 + (((h >> 8) & 0xff) % 135);
  const b = 72 + (((h >> 16) & 0xff) % 135);
  return [r, g, b];
}

export const WorldMapPanel: React.FC = () => {
  const {
    worldMap,
    worldMapLoading,
    activeState,
    overview,
    activeTree,
    mapFocusRequest,
    loadWorldMap,
    openState,
    paintStateOwner,
  } = useStudio();

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);

  const glRef = useRef<WebGL2RenderingContext | null>(null);
  const progRef = useRef<WebGLProgram | null>(null);
  const stateTexRef = useRef<WebGLTexture | null>(null);
  const lutTexRef = useRef<WebGLTexture | null>(null);
  const pixelBufRef = useRef<Uint8ClampedArray | null>(null);
  const texDimsRef = useRef<{ w: number; h: number }>({ w: 0, h: 0 });
  const texReadyRef = useRef(false);

  const [mapMode, setMapMode] = useState<MapMode>("political");
  const [paintMode, setPaintMode] = useState(false);
  const [paintTag, setPaintTag] = useState(
    overview?.countries[0]?.tag ?? activeTree?.country_tag ?? "GER",
  );
  const [hoveredStateId, setHoveredStateId] = useState<number>(0);
  const [cursorPos, setCursorPos] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [cam, setCam] = useState<{ x: number; y: number; zoom: number }>({
    x: 0,
    y: 0,
    zoom: 0.55,
  });

  const dragRef = useRef<{
    active: boolean;
    moved: boolean;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
  }>({ active: false, moved: false, startX: 0, startY: 0, origX: 0, origY: 0 });

  useEffect(() => {
    if (!worldMap && !worldMapLoading) {
      void loadWorldMap(false);
    }
  }, [loadWorldMap, worldMap, worldMapLoading]);

  // Fit world helper
  const fitWorld = useCallback(() => {
    const stage = stageRef.current;
    if (!stage || !worldMap || !worldMap.width) return;
    const rect = stage.getBoundingClientRect();
    const zoom = Math.min(rect.width / worldMap.width, rect.height / worldMap.height) * 0.98;
    const x = (rect.width - worldMap.width * zoom) / 2;
    const y = (rect.height - worldMap.height * zoom) / 2;
    setCam({ x, y, zoom: Math.max(0.15, zoom) });
  }, [worldMap]);

  const focusEurope = useCallback(() => {
    const stage = stageRef.current;
    if (!stage || !worldMap || !worldMap.width) return;
    const rect = stage.getBoundingClientRect();
    const zoom = (rect.width / worldMap.width) * 3.1;
    // HOI4 Europe sits roughly around normalized (0.53, 0.30)
    const cx = worldMap.width * 0.53;
    const cy = worldMap.height * 0.3;
    setCam({
      x: rect.width / 2 - cx * zoom,
      y: rect.height / 2 - cy * zoom,
      zoom,
    });
  }, [worldMap]);

  // Respond to Explorer "click state" camera jump
  useEffect(() => {
    if (!mapFocusRequest || !worldMap || !stageRef.current) return;
    const entry = worldMap.states[String(mapFocusRequest.stateId)];
    if (!entry) return;
    const rect = stageRef.current.getBoundingClientRect();
    const targetZoom = Math.max(cam.zoom, 2.2);
    setCam({
      x: rect.width / 2 - entry.cx * worldMap.width * targetZoom,
      y: rect.height / 2 - entry.cy * worldMap.height * targetZoom,
      zoom: targetZoom,
    });
  }, [mapFocusRequest]); // eslint-disable-line react-hooks/exhaustive-deps

  // Initialize WebGL2 context + shader program once
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const gl = canvas.getContext("webgl2", { antialias: false, alpha: false });
    if (!gl) return;
    glRef.current = gl;

    const vs = compileShader(gl, gl.VERTEX_SHADER, VERT_SRC);
    const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAG_SRC);
    const prog = gl.createProgram()!;
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    progRef.current = prog;

    const stateTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, stateTex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    stateTexRef.current = stateTex;

    const lutTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, lutTex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    lutTexRef.current = lutTex;

    return () => {
      gl.deleteTexture(stateTex);
      gl.deleteTexture(lutTex);
      gl.deleteProgram(prog);
      glRef.current = null;
      progRef.current = null;
      texReadyRef.current = false;
    };
  }, [worldMap?.available]);

  const drawFrame = useCallback(() => {
    const gl = glRef.current;
    const prog = progRef.current;
    const canvas = canvasRef.current;
    if (!gl || !prog || !canvas || !texReadyRef.current) return;

    const dpr = window.devicePixelRatio || 1;
    const cssW = canvas.clientWidth || 1;
    const cssH = canvas.clientHeight || 1;
    const targetW = Math.floor(cssW * dpr);
    const targetH = Math.floor(cssH * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }

    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.useProgram(prog);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, stateTexRef.current);
    gl.uniform1i(gl.getUniformLocation(prog, "u_stateTex"), 0);

    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, lutTexRef.current);
    gl.uniform1i(gl.getUniformLocation(prog, "u_lutTex"), 1);

    gl.uniform2f(gl.getUniformLocation(prog, "u_viewport"), cssW, cssH);
    gl.uniform2f(
      gl.getUniformLocation(prog, "u_texSize"),
      texDimsRef.current.w,
      texDimsRef.current.h,
    );
    gl.uniform2f(gl.getUniformLocation(prog, "u_pan"), cam.x, cam.y);
    gl.uniform1f(gl.getUniformLocation(prog, "u_zoom"), cam.zoom);
    gl.uniform1f(gl.getUniformLocation(prog, "u_hoveredState"), hoveredStateId);
    gl.uniform1f(
      gl.getUniformLocation(prog, "u_selectedState"),
      activeState?.id ?? 0,
    );

    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }, [activeState?.id, cam, hoveredStateId]);

  // Upload 256x256 State Color LUT whenever states/colors/mapMode changes (<1ms!)
  const uploadLut = useCallback(() => {
    const gl = glRef.current;
    const lutTex = lutTexRef.current;
    if (!gl || !lutTex || !worldMap) return;

    const lut = new Uint8Array(256 * 256 * 4);
    for (const st of Object.values(worldMap.states)) {
      const sid = st.id;
      if (sid <= 0 || sid >= 65536) continue;
      let rgb: [number, number, number] = [110, 114, 120];
      if (mapMode === "political") {
        rgb = worldMap.country_colors[st.owner] ?? [108, 112, 118];
      } else if (mapMode === "states") {
        rgb = hashStateColor(sid);
      } else {
        rgb = st.is_mod_overridden ? [218, 174, 88] : [64, 68, 74];
      }
      const idx = sid * 4;
      lut[idx] = rgb[0];
      lut[idx + 1] = rgb[1];
      lut[idx + 2] = rgb[2];
      lut[idx + 3] = 255;
    }

    gl.bindTexture(gl.TEXTURE_2D, lutTex);
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.RGBA,
      256,
      256,
      0,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      lut,
    );
    drawFrame();
  }, [drawFrame, mapMode, worldMap]);

  // Decode State-ID PNG once into WebGL2 texture + CPU picking buffer
  useEffect(() => {
    if (!worldMap?.available || !worldMap.state_id_png_data_uri) return;
    let cancelled = false;
    const img = new Image();
    img.onload = () => {
      if (cancelled) return;
      const gl = glRef.current;
      const stateTex = stateTexRef.current;
      if (!gl || !stateTex) return;

      const off = document.createElement("canvas");
      off.width = img.width;
      off.height = img.height;
      const ctx = off.getContext("2d", { willReadFrequently: true });
      if (!ctx) return;
      ctx.drawImage(img, 0, 0);
      const imageData = ctx.getImageData(0, 0, img.width, img.height);
      pixelBufRef.current = imageData.data;
      texDimsRef.current = { w: img.width, h: img.height };

      gl.bindTexture(gl.TEXTURE_2D, stateTex);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.RGBA,
        img.width,
        img.height,
        0,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        imageData.data,
      );
      texReadyRef.current = true;
      uploadLut();
      fitWorld();
    };
    img.src = worldMap.state_id_png_data_uri;
    return () => {
      cancelled = true;
    };
  }, [worldMap?.state_id_png_data_uri]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    uploadLut();
  }, [uploadLut]);

  useEffect(() => {
    drawFrame();
  }, [drawFrame]);

  // Resize observer so WebGL2 canvas stays sharp when Dockview splits resize
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const ro = new ResizeObserver(() => drawFrame());
    ro.observe(stage);
    return () => ro.disconnect();
  }, [drawFrame]);

  const pickStateAt = useCallback(
    (clientX: number, clientY: number): number => {
      const canvas = canvasRef.current;
      const buf = pixelBufRef.current;
      const { w, h } = texDimsRef.current;
      if (!canvas || !buf || !w || !h) return 0;
      const rect = canvas.getBoundingClientRect();
      const sx = clientX - rect.left;
      const sy = clientY - rect.top;
      const mx = Math.floor((sx - cam.x) / cam.zoom);
      const my = Math.floor((sy - cam.y) / cam.zoom);
      if (mx < 0 || my < 0 || mx >= w || my >= h) return 0;
      const offset = (my * w + mx) * 4;
      const kind = buf[offset + 2];
      if (kind !== 1) return 0;
      return buf[offset] + (buf[offset + 1] << 8);
    },
    [cam],
  );

  const onWheel = (e: React.WheelEvent) => {
    e.preventDefault();
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;
    const factor = e.deltaY < 0 ? 1.18 : 1 / 1.18;
    setCam((prev) => {
      const nextZoom = Math.min(18, Math.max(0.22, prev.zoom * factor));
      const wx = (mx - prev.x) / prev.zoom;
      const wy = (my - prev.y) / prev.zoom;
      return {
        x: mx - wx * nextZoom,
        y: my - wy * nextZoom,
        zoom: nextZoom,
      };
    });
  };

  const onMouseDown = (e: React.MouseEvent) => {
    if (e.button !== 0) return;
    dragRef.current = {
      active: true,
      moved: false,
      startX: e.clientX,
      startY: e.clientY,
      origX: cam.x,
      origY: cam.y,
    };
  };

  const onMouseMove = (e: React.MouseEvent) => {
    const rect = stageRef.current?.getBoundingClientRect();
    if (rect) {
      setCursorPos({ x: e.clientX - rect.left, y: e.clientY - rect.top });
    }
    if (dragRef.current.active) {
      const dx = e.clientX - dragRef.current.startX;
      const dy = e.clientY - dragRef.current.startY;
      if (Math.abs(dx) > 3 || Math.abs(dy) > 3) {
        dragRef.current.moved = true;
      }
      if (dragRef.current.moved) {
        setCam((prev) => ({
          ...prev,
          x: dragRef.current.origX + dx,
          y: dragRef.current.origY + dy,
        }));
      }
      return;
    }
    const sid = pickStateAt(e.clientX, e.clientY);
    if (sid !== hoveredStateId) {
      setHoveredStateId(sid);
    }
  };

  const onMouseUp = (e: React.MouseEvent) => {
    const wasMoved = dragRef.current.moved;
    dragRef.current.active = false;
    if (!wasMoved) {
      const sid = pickStateAt(e.clientX, e.clientY);
      if (sid > 0) {
        if (paintMode && paintTag.trim().length === 3) {
          void paintStateOwner(sid, paintTag.trim().toUpperCase(), true);
        } else {
          void openState(sid, false);
        }
      }
    }
  };

  const hoveredEntry = useMemo(
    () => (hoveredStateId > 0 && worldMap ? worldMap.states[String(hoveredStateId)] ?? null : null),
    [hoveredStateId, worldMap],
  );

  const countryTagOptions = useMemo(() => {
    const set = new Set<string>();
    for (const c of overview?.countries ?? []) set.add(c.tag);
    if (worldMap) {
      for (const tag of Object.keys(worldMap.country_names)) set.add(tag);
    }
    return Array.from(set).sort();
  }, [overview, worldMap]);

  if (worldMapLoading && !worldMap) {
    return (
      <div className="domain-stage">
        <div className="domain-empty">
          <Globe size={24} className="dim" />
          <div style={{ fontWeight: 560, color: "var(--text-0)" }}>
            Loading HOI4 World Map into WebGL2...
          </div>
          <div className="dim" style={{ fontSize: 12 }}>
            Encoding provinces & states directly into GPU lookup textures.
          </div>
        </div>
      </div>
    );
  }

  if (worldMap && !worldMap.available) {
    return (
      <div className="domain-stage">
        <div className="domain-empty">
          <Globe size={24} className="dim" />
          <div style={{ fontWeight: 560, color: "var(--text-0)" }}>
            World Map Assets Not Found
          </div>
          <div className="dim" style={{ maxWidth: 420, fontSize: 12 }}>
            {worldMap.reason}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", flex: 1, minHeight: 0 }}>
      <div className="panel-toolbar">
        <div className="topbar-group">
          <button
            className={`btn ghost-btn ${mapMode === "political" ? "active" : ""}`}
            style={{ height: 24, padding: "0 8px", fontSize: 11.5 }}
            onClick={() => setMapMode("political")}
          >
            Political
          </button>
          <button
            className={`btn ghost-btn ${mapMode === "states" ? "active" : ""}`}
            style={{ height: 24, padding: "0 8px", fontSize: 11.5 }}
            onClick={() => setMapMode("states")}
          >
            States
          </button>
          <button
            className={`btn ghost-btn ${mapMode === "mod_edits" ? "active" : ""}`}
            style={{ height: 24, padding: "0 8px", fontSize: 11.5 }}
            onClick={() => setMapMode("mod_edits")}
          >
            Mod Edits
          </button>

          <div className="sep" />

          <button
            className={`btn ghost-btn ${paintMode ? "active" : ""}`}
            style={{ height: 24, padding: "0 8px", fontSize: 11.5 }}
            onClick={() => setPaintMode((v) => !v)}
            title="Click states on map to transfer ownership"
          >
            <Paintbrush size={12} />
            <span>Paint Owner</span>
          </button>
          {paintMode && (
            <input
              className="input mono"
              list="map-tag-list"
              style={{ width: 64, height: 24, padding: "2px 6px" }}
              maxLength={3}
              value={paintTag}
              onChange={(e) => setPaintTag(e.target.value.toUpperCase())}
              placeholder="TAG"
            />
          )}
          <datalist id="map-tag-list">
            {countryTagOptions.map((t) => (
              <option key={t} value={t} />
            ))}
          </datalist>
        </div>

        <div className="topbar-group">
          <button
            className="btn ghost-btn"
            style={{ height: 24, padding: "0 7px", fontSize: 11 }}
            onClick={focusEurope}
            title="Zoom to Europe"
          >
            <Crosshair size={12} />
            <span>Europe</span>
          </button>
          <button
            className="btn ghost-btn icon-only"
            style={{ height: 24 }}
            onClick={fitWorld}
            title="Fit full world"
          >
            <Maximize2 size={12} />
          </button>
          <button
            className="btn ghost-btn icon-only"
            style={{ height: 24 }}
            onClick={() => void loadWorldMap(true)}
            title="Refresh world map data"
          >
            <RefreshCw size={12} />
          </button>
        </div>
      </div>

      <div
        ref={stageRef}
        className="map-stage"
        onMouseLeave={() => {
          dragRef.current.active = false;
          setHoveredStateId(0);
        }}
      >
        <canvas
          ref={canvasRef}
          className={`map-canvas ${paintMode ? "painting" : ""}`}
          onWheel={onWheel}
          onMouseDown={onMouseDown}
          onMouseMove={onMouseMove}
          onMouseUp={onMouseUp}
        />

        {hoveredEntry && (
          <div
            className="map-hud-tooltip"
            style={{
              left: Math.min(
                cursorPos.x + 14,
                Math.max(12, (stageRef.current?.clientWidth ?? 500) - 210),
              ),
              top: Math.max(10, cursorPos.y - 54),
            }}
          >
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
              <span style={{ fontWeight: 600, fontSize: 12, color: "var(--text-0)" }}>
                {hoveredEntry.name}
              </span>
              <span className="mono dim">#{hoveredEntry.id}</span>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 3, fontSize: 11.5 }}>
              {hoveredEntry.owner && worldMap?.country_colors[hoveredEntry.owner] && (
                <span
                  className="color-swatch"
                  style={{
                    background: `rgb(${worldMap.country_colors[hoveredEntry.owner].join(",")})`,
                  }}
                />
              )}
              <span className="muted">
                {hoveredEntry.owner
                  ? `${worldMap?.country_names[hoveredEntry.owner] ?? hoveredEntry.owner} (${hoveredEntry.owner})`
                  : "Unowned"}
              </span>
              {hoveredEntry.is_mod_overridden && (
                <span className="badge warn">Mod</span>
              )}
            </div>
          </div>
        )}

        <div className="map-legend-pill">
          <span className="mono">{Math.round(cam.zoom * 100)}%</span>
          <span>·</span>
          <span>
            {paintMode
              ? `Click any state to assign to ${paintTag || "TAG"}`
              : "Click a state to inspect · Drag to pan · Scroll to zoom"}
          </span>
        </div>
      </div>
    </div>
  );
};
