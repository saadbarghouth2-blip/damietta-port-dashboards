import { useEffect, useMemo, useRef, useState } from 'react';
import type { MouseEvent, PointerEvent } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { PortFeature, QualityMode, StyleDef, YearMode } from '../types';
import { asText, nf } from '../utils/format';
import type { Formatters, MessageKey } from '../i18n';

type Scene3DMapProps = {
  features: PortFeature[];
  allFeaturesForBounds: PortFeature[];
  styles: Record<string, StyleDef>;
  selectedId: string | null;
  onSelect: (feature: PortFeature | null) => void;
  quality: QualityMode;
  yearMode: YearMode;
  localeDir?: 'rtl' | 'ltr';
  translateData?: (value: unknown, fallback?: unknown) => string;
  t?: (key: MessageKey, params?: Record<string, string | number>) => string;
  format?: Formatters;
};

type Bounds = { minLon: number; maxLon: number; minLat: number; maxLat: number; centerLon: number; centerLat: number; scale: number; width: number; depth: number };
type XY = [number, number];

type HoverState = { feature: PortFeature; x: number; y: number } | null;
type MapCamera = THREE.OrthographicCamera;

type CacheMaterial = THREE.MeshStandardMaterial | THREE.LineBasicMaterial | THREE.MeshBasicMaterial;
type SymbolKind = 'context' | 'surface' | 'building' | 'tank' | 'terminal' | 'berth' | 'road' | 'rail' | 'crane' | 'gate' | 'point';

type SymbolSpec = {
  color: string;
  accent?: string;
  height: number;
  y: number;
  opacity: number;
  renderOrder: number;
  kind: SymbolKind;
};

const TILE_SIZE = 256;
const ESRI_IMAGERY_TILE_URL = 'https://services.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}';
const OSM_TILE_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const MAX_BASEMAP_TILES = 36;
const TILE_LOAD_TIMEOUT_MS = 4500;
const EARTH_CURVE_RADIUS = 2600;

type BasemapSource = {
  name: string;
  label: string;
  url: string;
};

const BASEMAP_SOURCES: BasemapSource[] = [
  { name: 'osm', label: 'OpenStreetMap', url: OSM_TILE_URL },
  { name: 'satellite', label: 'Satellite', url: ESRI_IMAGERY_TILE_URL }
];

type LayerRole = 'context' | 'surface' | 'asset' | 'line' | 'point';

const contextLayers = new Set(['PortBoundary', 'FunctionalZones', 'LandParcels', 'DepthAreas', 'WaterBasins', 'NavigationChannel', 'TurningBasin']);
const surfaceLayers = new Set(['StorageYards', 'ParkingAreas', 'Breakwaters']);
const assetLayers = new Set(['AdministrativeBuildings', 'Warehouses', 'Tanks', 'Terminals']);
const lineLayers = new Set(['Roads', 'Railways', 'Berths', 'QuayWalls', 'UtilityLines', 'FencesWalls']);
const pointLayers = new Set(['TerminalEquipment', 'UtilityPoints', 'Gates', 'Bollards', 'Fenders', 'TrafficControlPoints']);

const layerSymbols: Record<string, SymbolSpec> = {
  PortBoundary: { color: '#eaffff', accent: '#00c8ff', height: 0.45, y: 0.8, opacity: 0.28, renderOrder: 2, kind: 'context' },
  FunctionalZones: { color: '#4ed6ff', accent: '#dcfbff', height: 0.75, y: 1.0, opacity: 0.32, renderOrder: 4, kind: 'context' },
  LandParcels: { color: '#e5f4ea', accent: '#ffffff', height: 0.35, y: 0.7, opacity: 0.24, renderOrder: 3, kind: 'context' },
  Terminals: { color: '#00d4ff', accent: '#e6feff', height: 5.2, y: 2.0, opacity: 0.66, renderOrder: 22, kind: 'terminal' },
  Berths: { color: '#ffd33d', accent: '#fff8c7', height: 0.9, y: 4.0, opacity: 1, renderOrder: 46, kind: 'berth' },
  QuayWalls: { color: '#ffffff', accent: '#4fe4ff', height: 0.8, y: 3.6, opacity: 1, renderOrder: 42, kind: 'berth' },
  Roads: { color: '#313b42', accent: '#ffffff', height: 0.5, y: 3.0, opacity: 1, renderOrder: 34, kind: 'road' },
  Railways: { color: '#0c151a', accent: '#ffd166', height: 0.45, y: 3.35, opacity: 1, renderOrder: 36, kind: 'rail' },
  Warehouses: { color: '#2487ff', accent: '#d8efff', height: 11.5, y: 4.8, opacity: 0.94, renderOrder: 56, kind: 'building' },
  AdministrativeBuildings: { color: '#86afff', accent: '#ffffff', height: 15.5, y: 5.1, opacity: 0.94, renderOrder: 58, kind: 'building' },
  Tanks: { color: '#f3f8ff', accent: '#1b6fff', height: 13, y: 5.0, opacity: 0.96, renderOrder: 60, kind: 'tank' },
  TerminalEquipment: { color: '#ff9f1c', accent: '#fff05a', height: 18, y: 7.2, opacity: 1, renderOrder: 74, kind: 'crane' },
  UtilityLines: { color: '#9d7cff', accent: '#ded3ff', height: 0.35, y: 3.45, opacity: 0.85, renderOrder: 38, kind: 'road' },
  UtilityPoints: { color: '#c99dff', accent: '#f0dbff', height: 8, y: 5.8, opacity: 0.94, renderOrder: 68, kind: 'point' },
  Gates: { color: '#4de0a0', accent: '#d9fff0', height: 9, y: 6.2, opacity: 1, renderOrder: 72, kind: 'gate' },
  StorageYards: { color: '#20e0a8', accent: '#cffef3', height: 1.4, y: 1.8, opacity: 0.52, renderOrder: 18, kind: 'surface' },
  ParkingAreas: { color: '#5f7f8c', accent: '#e9f5f8', height: 0.9, y: 1.65, opacity: 0.48, renderOrder: 16, kind: 'surface' },
  Breakwaters: { color: '#c4b99a', accent: '#fff1bd', height: 1.1, y: 2.3, opacity: 0.58, renderOrder: 24, kind: 'surface' },
  WaterBasins: { color: '#2d9ed0', accent: '#b9edff', height: 0.2, y: 0.45, opacity: 0.25, renderOrder: 5, kind: 'surface' },
  DepthAreas: { color: '#247fae', accent: '#a9e4ff', height: 0.15, y: 0.4, opacity: 0.18, renderOrder: 4, kind: 'surface' },
  NavigationChannel: { color: '#45b6e8', accent: '#d7f7ff', height: 0.2, y: 0.55, opacity: 0.28, renderOrder: 6, kind: 'surface' },
  TurningBasin: { color: '#43aee0', accent: '#d7f7ff', height: 0.2, y: 0.55, opacity: 0.28, renderOrder: 6, kind: 'surface' },
  Bollards: { color: '#ffe08a', accent: '#fff7ce', height: 6, y: 5.6, opacity: 1, renderOrder: 70, kind: 'point' },
  Fenders: { color: '#ffd166', accent: '#fff7ce', height: 5, y: 5.4, opacity: 1, renderOrder: 70, kind: 'point' },
  FencesWalls: { color: '#bdd2d9', accent: '#ffffff', height: 0.6, y: 3.1, opacity: 0.78, renderOrder: 32, kind: 'road' },
  TrafficControlPoints: { color: '#ff6b87', accent: '#ffd3dc', height: 8, y: 5.9, opacity: 1, renderOrder: 70, kind: 'point' }
};

const defaultSymbol: SymbolSpec = { color: '#74c7ff', accent: '#e8f9ff', height: 4, y: 2.5, opacity: 0.72, renderOrder: 28, kind: 'point' };

function set2DCameraFrustum(camera: MapCamera, width: number, height: number, bounds: Bounds) {
  const aspect = width / Math.max(1, height);
  const viewHeight = Math.max(bounds.depth, bounds.width / Math.max(0.1, aspect)) * 1.06;
  const viewWidth = viewHeight * aspect;
  camera.left = -viewWidth / 2;
  camera.right = viewWidth / 2;
  camera.top = viewHeight / 2;
  camera.bottom = -viewHeight / 2;
  camera.updateProjectionMatrix();
}

function cameraZoomForView(width: number, height: number, bounds: Bounds, mode: 'fit' | 'full' | 'close') {
  const aspect = width / Math.max(1, height);
  const mapAspect = bounds.width / Math.max(1, bounds.depth);
  const widePanelBoost = Math.sqrt(Math.max(1, aspect / Math.max(0.1, mapAspect)));
  if (mode === 'full') return 1;
  if (mode === 'close') return Math.min(2.35, Math.max(1.55, widePanelBoost * 0.82));
  return Math.min(1.5, Math.max(1.08, widePanelBoost * 0.54));
}

function applyCameraView(camera: MapCamera, controls: OrbitControls | null, width: number, height: number, bounds: Bounds, mode: 'fit' | 'full' | 'close') {
  set2DCameraFrustum(camera, width, height, bounds);
  camera.position.set(0, 1200, 0.1);
  camera.up.set(0, 0, -1);
  camera.lookAt(0, 0, 0);
  camera.zoom = cameraZoomForView(width, height, bounds, mode);
  camera.updateProjectionMatrix();
  if (controls) {
    controls.target.set(0, 0, 0);
    controls.update();
  }
}

function collectLonLat(value: unknown, out: XY[]) {
  if (!Array.isArray(value)) return;
  if (value.length >= 2 && typeof value[0] === 'number' && typeof value[1] === 'number') {
    out.push([value[0], value[1]]);
    return;
  }
  for (const item of value) collectLonLat(item, out);
}

function coordinatesOf(feature: PortFeature): XY[] {
  const out: XY[] = [];
  collectLonLat(feature.geometry.coordinates, out);
  return out;
}

function computeBounds(features: PortFeature[]): Bounds {
  let minLon = Infinity, maxLon = -Infinity, minLat = Infinity, maxLat = -Infinity;
  for (const f of features) {
    const coords = coordinatesOf(f);
    for (const [lon, lat] of coords) {
      if (Number.isFinite(lon) && Number.isFinite(lat)) {
        minLon = Math.min(minLon, lon);
        maxLon = Math.max(maxLon, lon);
        minLat = Math.min(minLat, lat);
        maxLat = Math.max(maxLat, lat);
      }
    }
  }
  if (!Number.isFinite(minLon)) {
    minLon = 31.72; maxLon = 31.78; minLat = 31.44; maxLat = 31.52;
  }
  const lonPad = Math.max((maxLon - minLon) * 0.12, 0.004);
  const latPad = Math.max((maxLat - minLat) * 0.12, 0.004);
  minLon -= lonPad;
  maxLon += lonPad;
  minLat -= latPad;
  maxLat += latPad;
  const centerLon = (minLon + maxLon) / 2;
  const centerLat = (minLat + maxLat) / 2;
  const metersX = Math.max(1, (maxLon - minLon) * 111_320 * Math.cos(centerLat * Math.PI / 180));
  const metersZ = Math.max(1, (maxLat - minLat) * 110_540);
  const maxDim = Math.max(metersX, metersZ);
  const scale = 920 / maxDim;
  return { minLon, maxLon, minLat, maxLat, centerLon, centerLat, scale, width: metersX * scale, depth: metersZ * scale };
}

function project(lon: number, lat: number, b: Bounds): THREE.Vector3 {
  const x = (lon - b.centerLon) * 111_320 * Math.cos(b.centerLat * Math.PI / 180) * b.scale;
  const z = -(lat - b.centerLat) * 110_540 * b.scale;
  return new THREE.Vector3(x, 0, z);
}

function expandBoundsForAspect(bounds: Bounds, aspect: number): Bounds {
  const targetAspect = Math.max(1, aspect);
  const currentAspect = bounds.width / Math.max(1, bounds.depth);
  if (currentAspect >= targetAspect) return bounds;

  const targetWidth = bounds.depth * targetAspect;
  const extraMeters = Math.max(0, (targetWidth - bounds.width) / bounds.scale);
  const extraLon = extraMeters / (111_320 * Math.cos(bounds.centerLat * Math.PI / 180));
  const minLon = bounds.minLon - extraLon / 2;
  const maxLon = bounds.maxLon + extraLon / 2;
  const metersX = Math.max(1, (maxLon - minLon) * 111_320 * Math.cos(bounds.centerLat * Math.PI / 180));

  return {
    ...bounds,
    minLon,
    maxLon,
    width: metersX * bounds.scale
  };
}

function lonLatToTile(lon: number, lat: number, zoom: number) {
  const n = 2 ** zoom;
  const latRad = lat * Math.PI / 180;
  return {
    x: Math.floor((lon + 180) / 360 * n),
    y: Math.floor((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2 * n)
  };
}

function tileToLonLat(x: number, y: number, zoom: number) {
  const n = 2 ** zoom;
  const lon = x / n * 360 - 180;
  const latRad = Math.atan(Math.sinh(Math.PI * (1 - 2 * y / n)));
  return { lon, lat: latRad * 180 / Math.PI };
}

function tileUrl(template: string, z: number, x: number, y: number) {
  return template.replace('{z}', String(z)).replace('{x}', String(x)).replace('{y}', String(y));
}

function loadImage(src: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    const timeout = window.setTimeout(() => reject(new Error(`Timed out loading tile: ${src}`)), TILE_LOAD_TIMEOUT_MS);
    img.crossOrigin = 'anonymous';
    img.decoding = 'async';
    img.onload = () => {
      window.clearTimeout(timeout);
      resolve(img);
    };
    img.onerror = () => {
      window.clearTimeout(timeout);
      reject(new Error(`Failed to load tile: ${src}`));
    };
    img.src = src;
  });
}

function basemapZoomForQuality(bounds: Bounds, quality: QualityMode) {
  const preferred = quality === 'full' ? 13 : quality === 'balanced' ? 13 : 12;
  for (let zoom = preferred; zoom >= 11; zoom -= 1) {
    const nw = lonLatToTile(bounds.minLon, bounds.maxLat, zoom);
    const se = lonLatToTile(bounds.maxLon, bounds.minLat, zoom);
    const cols = se.x - nw.x + 1;
    const rows = se.y - nw.y + 1;
    if (cols > 0 && rows > 0 && cols * rows <= MAX_BASEMAP_TILES) return zoom;
  }
  return 11;
}

async function createTiledBasemap(bounds: Bounds, quality: QualityMode, source: BasemapSource, projectionBounds = bounds) {
  const zoom = basemapZoomForQuality(bounds, quality);
  const nwTile = lonLatToTile(bounds.minLon, bounds.maxLat, zoom);
  const seTile = lonLatToTile(bounds.maxLon, bounds.minLat, zoom);
  const x0 = nwTile.x;
  const y0 = nwTile.y;
  const x1 = seTile.x;
  const y1 = seTile.y;
  const cols = x1 - x0 + 1;
  const rows = y1 - y0 + 1;

  if (cols <= 0 || rows <= 0 || cols * rows > MAX_BASEMAP_TILES) {
    throw new Error(`Basemap tile range is invalid: ${cols}x${rows}`);
  }

  const canvas = document.createElement('canvas');
  canvas.width = cols * TILE_SIZE;
  canvas.height = rows * TILE_SIZE;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Cannot create basemap canvas');
  ctx.fillStyle = source.name === 'osm' ? '#d7e2d8' : '#7d9e9a';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const jobs: Array<Promise<void>> = [];
  let loadedTiles = 0;
  for (let y = y0; y <= y1; y += 1) {
    for (let x = x0; x <= x1; x += 1) {
      jobs.push(loadImage(tileUrl(source.url, zoom, x, y)).then((img) => {
        ctx.drawImage(img, (x - x0) * TILE_SIZE, (y - y0) * TILE_SIZE, TILE_SIZE, TILE_SIZE);
        loadedTiles += 1;
      }));
    }
  }
  await Promise.allSettled(jobs);
  if (loadedTiles === 0) throw new Error(`No tiles loaded from ${source.label}`);

  const tileNorthWest = tileToLonLat(x0, y0, zoom);
  const tileSouthEast = tileToLonLat(x1 + 1, y1 + 1, zoom);
  const lonSpan = tileSouthEast.lon - tileNorthWest.lon;
  const latSpan = tileNorthWest.lat - tileSouthEast.lat;
  const cropX = Math.max(0, Math.floor(((bounds.minLon - tileNorthWest.lon) / lonSpan) * canvas.width));
  const cropY = Math.max(0, Math.floor(((tileNorthWest.lat - bounds.maxLat) / latSpan) * canvas.height));
  const cropW = Math.min(canvas.width - cropX, Math.ceil(((bounds.maxLon - bounds.minLon) / lonSpan) * canvas.width));
  const cropH = Math.min(canvas.height - cropY, Math.ceil(((bounds.maxLat - bounds.minLat) / latSpan) * canvas.height));
  const textureCanvas = document.createElement('canvas');
  textureCanvas.width = Math.max(1, cropW);
  textureCanvas.height = Math.max(1, cropH);
  const textureCtx = textureCanvas.getContext('2d');
  if (!textureCtx) throw new Error('Cannot crop basemap canvas');
  textureCtx.drawImage(canvas, cropX, cropY, cropW, cropH, 0, 0, textureCanvas.width, textureCanvas.height);

  const texture = new THREE.CanvasTexture(textureCanvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  texture.needsUpdate = true;

  const nw = project(bounds.minLon, bounds.maxLat, projectionBounds);
  const se = project(bounds.maxLon, bounds.minLat, projectionBounds);

  return {
    texture,
    width: Math.abs(se.x - nw.x),
    depth: Math.abs(se.z - nw.z),
    centerX: (nw.x + se.x) / 2,
    centerZ: (nw.z + se.z) / 2,
    zoom,
    tiles: cols * rows,
    source
  };
}

async function createBestAvailableBasemap(bounds: Bounds, quality: QualityMode, projectionBounds = bounds) {
  let lastError: unknown;
  for (const source of BASEMAP_SOURCES) {
    try {
      return await createTiledBasemap(bounds, quality, source, projectionBounds);
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError instanceof Error ? lastError : new Error('No basemap source loaded');
}

function createFallbackBaseTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const gradient = ctx.createLinearGradient(0, 0, 256, 256);
    gradient.addColorStop(0, '#0b3b56');
    gradient.addColorStop(0.5, '#082d45');
    gradient.addColorStop(1, '#041c31');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 256, 256);
    ctx.strokeStyle = 'rgba(97, 207, 255, 0.14)';
    ctx.lineWidth = 0.5;
    for (let i = 0; i < 256; i += 32) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, 256);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, i);
      ctx.lineTo(256, i);
      ctx.stroke();
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.repeat.set(8, 8);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function createRaisedPlaneGeometry(width: number, depth: number, segments = 48, relief = 1.8) {
  const geometry = new THREE.PlaneGeometry(width, depth, segments, segments);
  const positions = geometry.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < positions.count; i += 1) {
    const x = positions.getX(i);
    const y = positions.getY(i);
    const wave = Math.sin(x * 0.018) * 0.45 + Math.cos(y * 0.015) * 0.35 + Math.sin((x + y) * 0.01) * 0.2;
    positions.setZ(i, wave * relief);
  }
  positions.needsUpdate = true;
  geometry.computeVertexNormals();
  return geometry;
}

function mapCurveY(_x: number, _z: number) {
  return 0;
}

function createMapPlaneGeometry(width: number, depth: number, _offsetX = 0, _offsetZ = 0) {
  return new THREE.PlaneGeometry(width, depth, 1, 1);
}

function conformGeometryToMapCurve(geometry: THREE.BufferGeometry) {
  geometry.computeVertexNormals();
}

function isRing(raw: unknown): raw is XY[] {
  return Array.isArray(raw) && raw.length > 0 && Array.isArray(raw[0]) && typeof raw[0][0] === 'number';
}

function polygonParts(feature: PortFeature): XY[][][] {
  const c = feature.geometry.coordinates;
  if (feature.geometry.type === 'Polygon') return Array.isArray(c) ? [c as XY[][]] : [];
  if (feature.geometry.type === 'MultiPolygon') return Array.isArray(c) ? c as XY[][][] : [];
  return [];
}

function lineParts(feature: PortFeature): XY[][] {
  const c = feature.geometry.coordinates;
  if (feature.geometry.type === 'LineString') return isRing(c) ? [c] : [];
  if (feature.geometry.type === 'MultiLineString') return Array.isArray(c) ? c as XY[][] : [];
  return [];
}

function pointParts(feature: PortFeature): XY[] {
  const c = feature.geometry.coordinates;
  if (feature.geometry.type === 'Point' && Array.isArray(c) && typeof c[0] === 'number') return [c as XY];
  if (feature.geometry.type === 'MultiPoint' && Array.isArray(c)) return c as XY[];
  return [];
}

function sampleRing(ring: XY[], quality: QualityMode) {
  const max = quality === 'full' ? 650 : quality === 'balanced' ? 260 : 110;
  if (ring.length <= max) return ring;
  const step = Math.ceil(ring.length / max);
  const sampled: XY[] = [];
  for (let i = 0; i < ring.length; i += step) sampled.push(ring[i]);
  if (ring[0] && sampled[sampled.length - 1] !== ring[ring.length - 1]) sampled.push(ring[ring.length - 1]);
  return sampled;
}

function sampleLine(line: XY[], quality: QualityMode) {
  const max = quality === 'full' ? 900 : quality === 'balanced' ? 380 : 160;
  if (line.length <= max) return line;
  const step = Math.ceil(line.length / max);
  const sampled: XY[] = [];
  for (let i = 0; i < line.length; i += step) sampled.push(line[i]);
  const last = line[line.length - 1];
  if (last && sampled[sampled.length - 1] !== last) sampled.push(last);
  return sampled;
}

function safeColor(feature: PortFeature, styles: Record<string, StyleDef>): string {
  const spec = symbolSpecForLayer(feature.properties.layer);
  if (spec.color) return spec.color;
  const style = styles[feature.properties.layer];
  if (style?.fill) return style.fill;
  return '#74c7ff';
}

function symbolSpecForLayer(layer: string): SymbolSpec {
  return layerSymbols[layer] ?? defaultSymbol;
}

function layerRole(feature: PortFeature): LayerRole {
  const layer = feature.properties.layer;
  if (contextLayers.has(layer)) return 'context';
  if (surfaceLayers.has(layer)) return 'surface';
  if (assetLayers.has(layer)) return 'asset';
  if (lineLayers.has(layer) || feature.geometry.type.includes('Line')) return 'line';
  if (pointLayers.has(layer) || feature.geometry.type.includes('Point')) return 'point';
  return feature.geometry.type.includes('Polygon') ? 'surface' : 'point';
}

function roleRenderOrder(role: LayerRole, year: string) {
  const base = role === 'context' ? 1 : role === 'surface' ? 10 : role === 'line' ? 20 : role === 'asset' ? 30 : 40;
  return base + (year === '2026' ? 1 : 0);
}

function featureRenderOrder(feature: PortFeature, role: LayerRole) {
  return symbolSpecForLayer(feature.properties.layer).renderOrder + (feature.properties.year === '2026' ? 1 : 0) + (role === 'line' ? 2 : 0);
}

function featureYOffset(feature: PortFeature, role: LayerRole, yearMode: YearMode) {
  const spec = symbolSpecForLayer(feature.properties.layer);
  const compareLift = yearMode === 'compare' && feature.properties.year === '2026' ? 0.55 : 0;
  const baselineDrop = feature.properties.year === '2016' ? (role === 'context' ? 0.12 : 0.35) : 0;
  return Math.max(0.25, spec.y + compareLift - baselineDrop);
}

function featureHeight(feature: PortFeature, yearMode: YearMode): number {
  const spec = symbolSpecForLayer(feature.properties.layer);
  if (spec.kind === 'context') return feature.properties.year === '2016' && yearMode === 'compare' ? spec.height * 0.45 : spec.height;
  if (spec.kind === 'surface') return feature.properties.year === '2016' && yearMode === 'compare' ? spec.height * 0.5 : spec.height;
  if (['berth', 'road', 'rail'].includes(spec.kind)) return spec.height;
  if (spec.kind === 'crane' || spec.kind === 'gate' || spec.kind === 'point') return spec.height;

  const area = Number(feature.properties.area_sqm ?? feature.properties.Shape_Area ?? 0);
  const areaLift = area > 0 ? Math.min(5.5, Math.log10(area + 10) * 0.55) : 1.5;
  const yearLift = yearMode === 'compare' && feature.properties.year === '2026' ? 1.2 : 0;
  const changeLift = feature.properties.changeClass === 'added' ? 1.4 : feature.properties.changeClass === 'updated' ? 0.8 : 0;
  return Math.max(1.1, spec.height + areaLift + yearLift + changeLift);
}

function materialKey(feature: PortFeature, geometry: 'polygon' | 'line' | 'point', styles: Record<string, StyleDef>, yearMode: YearMode) {
  const color = safeColor(feature, styles);
  return `${geometry}|${feature.properties.layer}|${feature.properties.year}|${feature.properties.changeClass ?? 'none'}|${yearMode}|${layerRole(feature)}|${color}`;
}

function createMaterial(feature: PortFeature, geometry: 'polygon' | 'line' | 'point', styles: Record<string, StyleDef>, yearMode: YearMode): CacheMaterial {
  const role = layerRole(feature);
  const spec = symbolSpecForLayer(feature.properties.layer);
  const color = new THREE.Color(safeColor(feature, styles));
  if (feature.properties.year === '2016') color.multiplyScalar(yearMode === 'compare' ? 0.48 : 0.74);
  if (feature.properties.changeClass === 'added') color.offsetHSL(0.02, 0.1, 0.08);

  const opacity =
    feature.properties.year === '2016' && yearMode === 'compare' ? Math.max(0.1, spec.opacity * 0.45) :
    geometry === 'line' ? Math.max(0.72, spec.opacity) :
    spec.opacity;
  
  if (geometry === 'line') {
    return new THREE.LineBasicMaterial({ 
      color, 
      transparent: true, 
      opacity,
      linewidth: 1.5
    });
  }
  
  if (geometry === 'point') {
    return new THREE.MeshStandardMaterial({ 
      color, 
      transparent: true, 
      opacity: 0.98,
      emissive: color.clone().multiplyScalar(0.15),
      emissiveIntensity: 0.8,
      roughness: 0.48,
      metalness: 0.08,
      side: THREE.FrontSide
    });
  }
  
  return new THREE.MeshStandardMaterial({ 
    color, 
    transparent: true, 
    opacity, 
    side: THREE.DoubleSide, 
    emissive: color.clone().multiplyScalar(role === 'asset' ? 0.045 : 0.015),
    emissiveIntensity: role === 'asset' ? 0.45 : 0.18,
    roughness: role === 'asset' ? 0.58 : 0.82,
    metalness: 0.04,
    flatShading: false
  });
}

function createTubeMaterial(feature: PortFeature, styles: Record<string, StyleDef>, yearMode: YearMode) {
  const spec = symbolSpecForLayer(feature.properties.layer);
  const color = new THREE.Color(safeColor(feature, styles));
  if (feature.properties.year === '2016') color.multiplyScalar(yearMode === 'compare' ? 0.7 : 0.86);
  return new THREE.MeshStandardMaterial({
    color,
    transparent: true,
    opacity: feature.properties.year === '2016' && yearMode === 'compare' ? Math.max(0.48, spec.opacity * 0.6) : Math.max(0.76, spec.opacity),
    roughness: 0.45,
    metalness: 0.12,
    emissive: color.clone().multiplyScalar(0.08),
    emissiveIntensity: 0.45
  });
}

function createOutlineMaterial(feature: PortFeature, styles: Record<string, StyleDef>, yearMode: YearMode) {
  const role = layerRole(feature);
  const spec = symbolSpecForLayer(feature.properties.layer);
  const color = new THREE.Color(safeColor(feature, styles));
  if (spec.accent) color.set(spec.accent);
  if (feature.properties.year === '2016' && yearMode === 'compare') color.multiplyScalar(0.55);
  return new THREE.LineBasicMaterial({
    color,
    transparent: true,
    opacity: feature.properties.year === '2016' && yearMode === 'compare' ? 0.3 : role === 'context' ? 0.72 : 0.92
  });
}

function makeShapeFromRing(ring: XY[], bounds: Bounds) {
  const sampled = sampleRing(ring, 'full');
  const pts = sampled.map(([lon, lat]) => {
    const p = project(lon, lat, bounds);
    return new THREE.Vector2(p.x, -p.z);
  });
  if (pts.length < 3) return null;
  return new THREE.Shape(pts);
}

function addFeatureMetadata(object: THREE.Object3D, feature: PortFeature, kind: string) {
  object.userData.feature = feature;
  object.userData.featureId = feature.id;
  object.userData.layer = feature.properties.layer;
  object.userData.kind = kind;
  object.traverse((child) => {
    child.userData.feature = feature;
    child.userData.featureId = feature.id;
    child.userData.layer = feature.properties.layer;
    child.userData.kind = kind;
  });
}

function lineRadiusForFeature(feature: PortFeature, quality: QualityMode) {
  const layer = feature.properties.layer;
  const qualityBoost = quality === 'full' ? 1.25 : quality === 'fast' ? 0.95 : 1.1;
  if (layer === 'Berths') return 3.4 * qualityBoost;
  if (layer === 'QuayWalls') return 2.45 * qualityBoost;
  if (layer === 'Roads') return 1.75 * qualityBoost;
  if (layer === 'Railways') return 1.15 * qualityBoost;
  if (layer === 'UtilityLines') return 0.85 * qualityBoost;
  if (layer === 'FencesWalls') return 1.05 * qualityBoost;
  return 0.95 * qualityBoost;
}

function createLineTube(points: THREE.Vector3[], feature: PortFeature, styles: Record<string, StyleDef>, quality: QualityMode, yearMode: YearMode) {
  const curve = new THREE.CatmullRomCurve3(points, false, 'centripetal', 0.18);
  const tubularSegments = Math.max(8, Math.min(quality === 'full' ? 220 : 120, points.length * 3));
  const radialSegments = quality === 'fast' ? 5 : 7;
  const geometry = new THREE.TubeGeometry(curve, tubularSegments, lineRadiusForFeature(feature, quality), radialSegments, false);
  return new THREE.Mesh(geometry, createTubeMaterial(feature, styles, yearMode));
}

function applyObjectRenderOrder(object: THREE.Object3D, renderOrder: number) {
  object.renderOrder = renderOrder;
  object.traverse((child) => {
    child.renderOrder = renderOrder;
  });
}

function createCraneSymbol(feature: PortFeature, styles: Record<string, StyleDef>, height: number, quality: QualityMode) {
  const spec = symbolSpecForLayer(feature.properties.layer);
  const color = new THREE.Color(safeColor(feature, styles));
  const accent = new THREE.Color(spec.accent ?? '#ffe29a');
  const group = new THREE.Group();
  const baseMat = new THREE.MeshStandardMaterial({ color: '#5f6f76', roughness: 0.6, metalness: 0.18 });
  const craneMat = new THREE.MeshStandardMaterial({ color, roughness: 0.42, metalness: 0.12, emissive: color.clone().multiplyScalar(0.08), emissiveIntensity: 0.4 });
  const accentMat = new THREE.MeshStandardMaterial({ color: accent, roughness: 0.45, metalness: 0.08 });
  const base = new THREE.Mesh(new THREE.BoxGeometry(5.8, 1.4, 4.2), baseMat);
  base.position.y = 0.7;
  group.add(base);
  const mast = new THREE.Mesh(new THREE.BoxGeometry(1.25, height, 1.25), craneMat);
  mast.position.y = height / 2 + 1.2;
  group.add(mast);
  const armLength = quality === 'fast' ? 10 : 14;
  const arm = new THREE.Mesh(new THREE.BoxGeometry(armLength, 0.85, 0.85), accentMat);
  arm.position.set(armLength / 2 - 0.7, height + 1.4, 0);
  group.add(arm);
  const counter = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.9, 0.9), craneMat);
  counter.position.set(-2.7, height + 1.35, 0);
  group.add(counter);
  if (quality !== 'fast') {
    const hook = new THREE.Mesh(new THREE.BoxGeometry(0.55, 3.4, 0.55), accentMat);
    hook.position.set(armLength - 1.4, height - 0.6, 0);
    group.add(hook);
  }
  return group;
}

function createGateSymbol(feature: PortFeature, styles: Record<string, StyleDef>, height: number) {
  const color = new THREE.Color(safeColor(feature, styles));
  const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.5, metalness: 0.08, emissive: color.clone().multiplyScalar(0.07), emissiveIntensity: 0.45 });
  const group = new THREE.Group();
  const left = new THREE.Mesh(new THREE.BoxGeometry(1.3, height, 1.3), mat);
  const right = new THREE.Mesh(new THREE.BoxGeometry(1.3, height, 1.3), mat);
  const top = new THREE.Mesh(new THREE.BoxGeometry(7, 1.15, 1.2), mat);
  left.position.set(-3, height / 2, 0);
  right.position.set(3, height / 2, 0);
  top.position.set(0, height + 0.15, 0);
  group.add(left, right, top);
  return group;
}

function createPointSymbol(feature: PortFeature, styles: Record<string, StyleDef>, height: number, quality: QualityMode) {
  const spec = symbolSpecForLayer(feature.properties.layer);
  const color = new THREE.Color(safeColor(feature, styles));
  const radius =
    spec.kind === 'crane' ? 4.8 :
    spec.kind === 'gate' ? 4.2 :
    feature.properties.changeClass === 'added' ? 3.8 : 3.1;
  const geometry = new THREE.CylinderGeometry(radius, radius, 0.72, quality === 'full' ? 24 : 16);
  geometry.translate(0, 0.36, 0);
  const mat = new THREE.MeshStandardMaterial({
    color,
    transparent: true,
    opacity: Math.max(0.88, spec.opacity),
    emissive: color.clone().multiplyScalar(0.12),
    emissiveIntensity: 0.65,
    roughness: 0.5,
    metalness: 0.08
  });
  return new THREE.Mesh(geometry, mat);
}

function createShipGroup(length: number, beam: number, color: string) {
  const group = new THREE.Group();
  const hullMat = new THREE.MeshStandardMaterial({ color, roughness: 0.55, metalness: 0.15 });
  const deckMat = new THREE.MeshStandardMaterial({ color: '#eef4f4', roughness: 0.5, metalness: 0.06 });
  const stackColors = ['#3db7e8', '#ffcf5a', '#f06d55', '#6ce0a8'];
  const hull = new THREE.Mesh(new THREE.BoxGeometry(length, 3.2, beam), hullMat);
  hull.position.y = 1.6;
  group.add(hull);
  const bow = new THREE.Mesh(new THREE.ConeGeometry(beam / 2, length * 0.22, 4), hullMat);
  bow.rotation.z = -Math.PI / 2;
  bow.rotation.y = Math.PI / 4;
  bow.position.set(length * 0.58, 1.6, 0);
  group.add(bow);
  const deck = new THREE.Mesh(new THREE.BoxGeometry(length * 0.38, 4.2, beam * 0.72), deckMat);
  deck.position.set(-length * 0.18, 5.1, 0);
  group.add(deck);
  for (let i = 0; i < 6; i += 1) {
    const mat = new THREE.MeshStandardMaterial({ color: stackColors[i % stackColors.length], roughness: 0.62, metalness: 0.03 });
    const box = new THREE.Mesh(new THREE.BoxGeometry(length * 0.1, 2.2, beam * 0.18), mat);
    box.position.set(-length * 0.08 + (i % 3) * length * 0.11, 6.1 + Math.floor(i / 3) * 2.1, -beam * 0.18 + (i % 2) * beam * 0.36);
    group.add(box);
  }
  return group;
}

function addHarborShips(scene: THREE.Scene, bounds: Bounds) {
  const positions = [
    { x: -0.22, z: -0.2, r: -0.15, l: 42, b: 9, c: '#2f6fa6' },
    { x: 0.02, z: -0.28, r: 0.08, l: 50, b: 10, c: '#2c8794' },
    { x: 0.24, z: -0.12, r: 0.18, l: 38, b: 8, c: '#315b7f' },
    { x: -0.06, z: 0.18, r: -0.35, l: 34, b: 7.5, c: '#596a75' },
    { x: 0.32, z: 0.22, r: 0.42, l: 46, b: 9.5, c: '#376f9d' }
  ];
  for (const pos of positions) {
    const ship = createShipGroup(pos.l, pos.b, pos.c);
    const x = bounds.width * pos.x;
    const z = bounds.depth * pos.z;
    ship.scale.y = 0.08;
    ship.position.set(x, 2.1, z);
    ship.rotation.y = pos.r;
    ship.renderOrder = 52;
    ship.traverse((child) => {
      child.renderOrder = 52;
      child.userData.synthetic = 'harbor-ship';
    });
    scene.add(ship);
  }
}

function disposeObject(obj: THREE.Object3D) {
  obj.traverse((child) => {
    const mesh = child as THREE.Mesh | THREE.Line;
    const geometry = mesh.geometry as THREE.BufferGeometry | undefined;
    const material = mesh.material as THREE.Material | THREE.Material[] | undefined;
    if (geometry) geometry.dispose();
    if (Array.isArray(material)) material.forEach((m) => m.dispose());
    else if (material) material.dispose();
  });
}

function disposeMaterialTexture(material: THREE.Material | THREE.Material[] | undefined) {
  const mats = Array.isArray(material) ? material : material ? [material] : [];
  for (const mat of mats) {
    const maybeMapped = mat as THREE.Material & { map?: THREE.Texture | null };
    if (maybeMapped.map) maybeMapped.map.dispose();
  }
}

function findFeatureObject(object: THREE.Object3D | null): THREE.Object3D | null {
  let current = object;
  while (current) {
    if (current.userData?.feature) return current;
    current = current.parent;
  }
  return null;
}

function labelForQuality(q: QualityMode, t: NonNullable<Scene3DMapProps['t']>) {
  if (q === 'fast') return t('scene.quality.fast');
  if (q === 'balanced') return t('scene.quality.balanced');
  return t('scene.quality.full');
}

export default function Scene3DMap({ features, allFeaturesForBounds, styles, selectedId, onSelect, quality, yearMode, localeDir = 'rtl', translateData, t: translate, format }: Scene3DMapProps) {
  const td = translateData ?? ((value: unknown, fallback?: unknown) => asText(fallback ?? value));
  const t = translate ?? ((key: MessageKey, params?: Record<string, string | number>) => params ? String(key).replace(/\{(\w+)\}/g, (_, p) => String(params[p] ?? '')) : String(key));
  const fmt = format ?? { number: (value: unknown) => nf.format(Number(value) || 0), area: (value: unknown) => asText(value), length: (value: unknown) => asText(value), delta: (value: number) => String(value), text: (value: unknown) => asText(value) };
  const mountRef = useRef<HTMLDivElement | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<MapCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const cameraModeRef = useRef<'fit' | 'full' | 'close'>('fit');
  const featureGroupRef = useRef<THREE.Group | null>(null);
  const baseMeshRef = useRef<THREE.Mesh | null>(null);
  const raycasterRef = useRef(new THREE.Raycaster());
  const pointerRef = useRef(new THREE.Vector2());
  const selectedRef = useRef<string | null>(null);
  const [hover, setHover] = useState<HoverState>(null);
  const [sceneStats, setSceneStats] = useState({ meshes: 0, vertices: 0 });
  const [basemapStats, setBasemapStats] = useState({ mode: 'Fallback', tiles: 0, zoom: 0 });
  const bounds = useMemo(() => computeBounds(allFeaturesForBounds), [allFeaturesForBounds]);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#9fc9dc');
    sceneRef.current = scene;

    const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 3000);
    cameraRef.current = camera;

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
    renderer.setSize(mount.clientWidth, mount.clientHeight);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.shadowMap.enabled = false;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    mount.appendChild(renderer.domElement);
    rendererRef.current = renderer;

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.065;
    controls.zoomSpeed = 0.85;
    controls.panSpeed = 0.7;
    controls.enableRotate = false;
    controls.screenSpacePanning = true;
    controls.minZoom = 0.85;
    controls.maxZoom = 7;
    controls.target.set(0, 0, 0);
    controlsRef.current = controls;
    applyCameraView(camera, controls, mount.clientWidth, mount.clientHeight, bounds, 'fit');

    const ambientLight = new THREE.AmbientLight(0xffffff, 1.08);
    scene.add(ambientLight);
    
    const mainSun = new THREE.DirectionalLight(0xffffff, 0.38);
    mainSun.position.set(0, 400, 0);
    mainSun.castShadow = false;
    scene.add(mainSun);

    const baseGeometry = createMapPlaneGeometry(bounds.width, bounds.depth);
    const baseMaterial = new THREE.MeshStandardMaterial({
      map: createFallbackBaseTexture(),
      color: '#ffffff',
      transparent: true, 
      opacity: 1,
      side: THREE.DoubleSide,
      roughness: 0.9,
      metalness: 0,
      emissive: '#000000',
      emissiveIntensity: 0
    });
    const base = new THREE.Mesh(baseGeometry, baseMaterial);
    base.receiveShadow = true;
    base.rotation.x = -Math.PI / 2;
    base.position.y = -0.9;
    scene.add(base);
    baseMeshRef.current = base;

    addHarborShips(scene, bounds);

    const featureGroup = new THREE.Group();
    featureGroup.name = 'DamiettaPortFeatures2D';
    scene.add(featureGroup);
    featureGroupRef.current = featureGroup;

    let raf = 0;
    const renderLoop = () => {
      controls.update();
      renderer.render(scene, camera);
      raf = requestAnimationFrame(renderLoop);
    };
    raf = requestAnimationFrame(renderLoop);

    const resize = () => {
      const w = mount.clientWidth;
      const h = mount.clientHeight;
      renderer.setSize(w, h);
      applyCameraView(camera, controls, w, h, bounds, cameraModeRef.current);
    };
    window.addEventListener('resize', resize);

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
      controls.dispose();
      disposeObject(featureGroup);
      if (baseMeshRef.current) disposeMaterialTexture(baseMeshRef.current.material);
      scene.clear();
      renderer.dispose();
      renderer.domElement.remove();
      baseMeshRef.current = null;
    };
  }, [bounds.width, bounds.depth, quality]);

  useEffect(() => {
    let cancelled = false;
    const base = baseMeshRef.current;
    if (!base) return;

    setBasemapStats({ mode: 'Loading basemap', tiles: 0, zoom: 0 });
    const mount = mountRef.current;
    const aspect = mount ? mount.clientWidth / Math.max(1, mount.clientHeight) : 1;
    const basemapBounds = expandBoundsForAspect(bounds, aspect);

    createBestAvailableBasemap(basemapBounds, quality, bounds)
      .then((basemap) => {
        if (cancelled) {
          basemap.texture.dispose();
          return;
        }
        const material = base.material as THREE.MeshStandardMaterial;
        const oldMap = material.map;
        base.geometry.dispose();
        base.geometry = createMapPlaneGeometry(basemap.width, basemap.depth, basemap.centerX, basemap.centerZ);
        base.position.set(basemap.centerX, -0.9, basemap.centerZ);
        material.map = basemap.texture;
        material.color.set('#ffffff');
        material.opacity = 0.88;
        material.emissive.set('#000000');
        material.emissiveIntensity = 0;
        material.needsUpdate = true;
        if (oldMap) oldMap.dispose();
        setBasemapStats({ mode: basemap.source.label, tiles: basemap.tiles, zoom: basemap.zoom });
      })
      .catch(() => {
        if (cancelled) return;
        const material = base.material as THREE.MeshStandardMaterial;
        const oldMap = material.map;
        base.geometry.dispose();
        base.geometry = createMapPlaneGeometry(basemapBounds.width, basemapBounds.depth);
        base.position.set(0, -0.9, 0);
        material.map = createFallbackBaseTexture();
        material.color.set('#0c3852');
        material.opacity = 0.96;
        material.emissive.set('#001422');
        material.emissiveIntensity = 0.05;
        material.needsUpdate = true;
        if (oldMap) oldMap.dispose();
        setBasemapStats({ mode: 'Fallback', tiles: 0, zoom: 0 });
      });

    return () => {
      cancelled = true;
    };
  }, [bounds, quality]);

  useEffect(() => {
    const group = featureGroupRef.current;
    if (!group) return;
    for (const child of [...group.children]) {
      group.remove(child);
      disposeObject(child);
    }

    const materialCache = new Map<string, CacheMaterial>();
    let meshes = 0;
    let vertices = 0;
    const sorted = [...features].sort((a, b) => {
      const ga = a.geometry.type.includes('Polygon') ? 0 : a.geometry.type.includes('Line') ? 1 : 2;
      const gb = b.geometry.type.includes('Polygon') ? 0 : b.geometry.type.includes('Line') ? 1 : 2;
      return ga - gb;
    });

    const getMaterial = (feature: PortFeature, kind: 'polygon' | 'line' | 'point') => {
      const key = materialKey(feature, kind, styles, yearMode);
      let mat = materialCache.get(key);
      if (!mat) {
        mat = createMaterial(feature, kind, styles, yearMode);
        materialCache.set(key, mat);
      }
      return mat;
    };

    const addObject = (object: THREE.Object3D, feature: PortFeature, kind: string) => {
      addFeatureMetadata(object, feature, kind);
      group.add(object);
      meshes += 1;
      object.traverse((child) => {
        const geometry = (child as THREE.Mesh).geometry as THREE.BufferGeometry | undefined;
        const pos = geometry?.attributes?.position;
        if (pos) vertices += pos.count;
      });
    };

    for (const feature of sorted) {
      const role = layerRole(feature);
      const height = featureHeight(feature, yearMode);
      const yOffset = featureYOffset(feature, role, yearMode);
      if (feature.geometry.type.includes('Polygon')) {
        const parts = polygonParts(feature);
        for (const poly of parts) {
          const outer = poly[0];
          if (!outer || outer.length < 3) continue;
          const shape = makeShapeFromRing(sampleRing(outer, quality), bounds);
          if (!shape) continue;
          if (quality !== 'fast' && Array.isArray(poly)) {
            const holes = poly.slice(1, quality === 'full' ? 5 : 2);
            for (const holeRing of holes) {
              if (!holeRing || holeRing.length < 3) continue;
              const pathPoints = sampleRing(holeRing, quality).map(([lon, lat]) => {
                const p = project(lon, lat, bounds);
                return new THREE.Vector2(p.x, -p.z);
              });
              if (pathPoints.length >= 3) shape.holes.push(new THREE.Path(pathPoints));
            }
          }
          const geometry = new THREE.ShapeGeometry(shape);
          geometry.rotateX(-Math.PI / 2);
          geometry.translate(0, yOffset * 0.08, 0);
          conformGeometryToMapCurve(geometry);
          geometry.computeBoundingSphere();
          const mesh = new THREE.Mesh(geometry, (getMaterial(feature, 'polygon') as THREE.Material).clone());
          mesh.renderOrder = featureRenderOrder(feature, role);
          mesh.castShadow = false;
          mesh.receiveShadow = false;
          addObject(mesh, feature, 'polygon');

          const area = Number(feature.properties.area_sqm ?? feature.properties.Shape_Area ?? 0);
          const shouldOutline = role === 'context' || role === 'asset' || (role === 'surface' && area > 15000);
          if (shouldOutline) {
            const edges = new THREE.EdgesGeometry(geometry, 24);
            const outline = new THREE.LineSegments(edges, createOutlineMaterial(feature, styles, yearMode));
            outline.renderOrder = mesh.renderOrder + 2;
            addObject(outline, feature, 'polygon-outline');
          }
        }
      } else if (feature.geometry.type.includes('LineString')) {
        const lines = lineParts(feature);
        for (const line of lines) {
          const sampled = sampleLine(line, quality);
          if (sampled.length < 2) continue;
          const pts = sampled.map(([lon, lat]) => {
            const p = project(lon, lat, bounds);
            p.y = yOffset * 0.08;
            return p;
          });
          const lineObj = createLineTube(pts, feature, styles, quality, yearMode);
          lineObj.castShadow = false;
          lineObj.receiveShadow = false;
          lineObj.renderOrder = featureRenderOrder(feature, 'line');
          addObject(lineObj, feature, 'line');
          if (feature.properties.layer === 'Railways' && quality !== 'fast') {
            const accentPts = pts.map((point) => point.clone().add(new THREE.Vector3(0, 0.55, 0)));
            const railAccentGeometry = new THREE.BufferGeometry().setFromPoints(accentPts);
            const railAccent = new THREE.Line(railAccentGeometry, new THREE.LineBasicMaterial({ color: symbolSpecForLayer('Railways').accent, transparent: true, opacity: 0.95 }));
            railAccent.renderOrder = lineObj.renderOrder + 2;
            addObject(railAccent, feature, 'rail-accent');
          }
        }
      } else if (feature.geometry.type.includes('Point')) {
        const pts = pointParts(feature);
        for (const [lon, lat] of pts) {
          const p = project(lon, lat, bounds);
          const curvedY = yOffset * 0.08;
          const isAdded = feature.properties.changeClass === 'added';
          const symbol = createPointSymbol(feature, styles, Math.max(5, height), quality);
          symbol.castShadow = false;
          symbol.receiveShadow = false;
          symbol.position.set(p.x, curvedY, p.z);
          applyObjectRenderOrder(symbol, featureRenderOrder(feature, 'point'));
          addObject(symbol, feature, symbolSpecForLayer(feature.properties.layer).kind);
          
          // Add glow effect for added features
          if (isAdded && quality !== 'fast') {
            const glowGeometry = new THREE.CylinderGeometry(5.8, 5.8, 0.35, 18);
            glowGeometry.translate(0, 0.18, 0);
            const glowMat = new THREE.MeshBasicMaterial({
              color: safeColor(feature, styles),
              transparent: true,
              opacity: 0.15,
              side: THREE.FrontSide
            });
            const glow = new THREE.Mesh(glowGeometry, glowMat);
            glow.renderOrder = featureRenderOrder(feature, 'point') + 1;
            glow.position.set(p.x, curvedY, p.z);
            addObject(glow, feature, 'point-glow');
          }
        }
      }
    }

    setSceneStats({ meshes, vertices });
  }, [features, quality, bounds, styles, yearMode]);

  useEffect(() => {
    selectedRef.current = selectedId;
    const group = featureGroupRef.current;
    if (!group) return;
    group.traverse((object) => {
      const featureId = object.userData?.featureId as string | undefined;
      if (!featureId) return;
      const material = (object as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
      const mats = Array.isArray(material) ? material : material ? [material] : [];
      for (const m of mats) {
        const anyMat = m as THREE.MeshLambertMaterial | THREE.LineBasicMaterial;
        if (featureId === selectedId) {
          anyMat.opacity = 1;
          if ('emissive' in anyMat && anyMat.emissive) anyMat.emissive.set('#ffffff').multiplyScalar(0.18);
        } else {
          if (m.transparent) {
            const feature = object.userData.feature as PortFeature | undefined;
            const role = feature ? layerRole(feature) : 'asset';
            anyMat.opacity =
              feature?.properties.year === '2016' && yearMode === 'compare' ? 0.28 :
              role === 'context' ? 0.24 :
              role === 'surface' ? 0.5 :
              object.userData.kind === 'polygon-outline' ? 0.86 :
              role === 'asset' ? 0.9 : 0.96;
          }
          if ('emissive' in anyMat && anyMat.emissive) anyMat.emissive.set('#000000');
        }
      }
    });
  }, [selectedId, yearMode]);

  function pick(event: PointerEvent<HTMLDivElement> | MouseEvent<HTMLDivElement>, shouldSelect: boolean) {
    const renderer = rendererRef.current;
    const camera = cameraRef.current;
    const group = featureGroupRef.current;
    if (!renderer || !camera || !group) return;
    const rect = renderer.domElement.getBoundingClientRect();
    pointerRef.current.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    pointerRef.current.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
    const raycaster = raycasterRef.current;
    raycaster.params.Line.threshold = 4;
    raycaster.setFromCamera(pointerRef.current, camera);
    const hits = raycaster.intersectObjects(group.children, true);
    const hitObj = hits.length ? findFeatureObject(hits[0].object) : null;
    const feature = hitObj?.userData?.feature as PortFeature | undefined;
    if (feature) {
      setHover({ feature, x: event.clientX - rect.left, y: event.clientY - rect.top });
      renderer.domElement.style.cursor = 'pointer';
      if (shouldSelect) onSelect(feature);
    } else {
      setHover(null);
      renderer.domElement.style.cursor = 'move';
      if (shouldSelect) onSelect(null);
    }
  }

  function resetCamera(mode: 'iso' | 'top' | 'low') {
    const camera = cameraRef.current;
    const controls = controlsRef.current;
    const mount = mountRef.current;
    if (!camera || !mount) return;
    const nextMode = mode === 'top' ? 'full' : mode === 'low' ? 'close' : 'fit';
    cameraModeRef.current = nextMode;
    applyCameraView(camera, controls, mount.clientWidth, mount.clientHeight, bounds, nextMode);
  }

  return <div className="sceneWrap">
    <div className="sceneToolbar" dir={localeDir}>
      <button onClick={() => resetCamera('iso')}>{t('scene.iso')}</button>
      <button onClick={() => resetCamera('top')}>{t('scene.top')}</button>
      <button onClick={() => resetCamera('low')}>{t('scene.low')}</button>
      <span>{t('scene.visibleAssets', { count: fmt.number(features.length) })}</span>
      <span>{t('scene.meshes', { count: fmt.number(sceneStats.meshes) })}</span>
      <span>{labelForQuality(quality, t)}</span>
      <span>{basemapStats.mode === 'Satellite' || basemapStats.mode === 'OpenStreetMap' ? t('scene.basemap', { name: basemapStats.mode, tiles: fmt.number(basemapStats.tiles) }) : basemapStats.mode === 'Loading basemap' ? t('scene.basemapLoading') : basemapStats.mode}</span>
    </div>
    <div
      ref={mountRef}
      className="sceneCanvas"
      onPointerMove={(event) => pick(event, false)}
      onPointerDown={() => setHover(null)}
      onClick={(event) => pick(event, true)}
    />
    <div className="mapLegend" dir={localeDir}>
      <b>{t('scene.legendTitle')}</b>
      <span><i style={{ background: layerSymbols.Berths.color }} />{t('scene.legend.berths')}</span>
      <span><i className="legendCrane" />{t('scene.legend.cranes')}</span>
      <span><i className="legendShip" />{t('scene.legend.ships')}</span>
      <span><i style={{ background: layerSymbols.Roads.color }} />{t('scene.legend.roads')}</span>
      <span><i style={{ background: layerSymbols.Railways.color }} />{t('scene.legend.rail')}</span>
      <span><i style={{ background: layerSymbols.Warehouses.color }} />{t('scene.legend.warehouses')}</span>
      <span><i style={{ background: layerSymbols.Tanks.color }} />{t('scene.legend.tanks')}</span>
      <span><i style={{ background: layerSymbols.StorageYards.color }} />{t('scene.legend.yards')}</span>
      <span><i style={{ background: layerSymbols.PortBoundary.accent }} />{t('scene.legend.boundaries')}</span>
    </div>
    <div className="sceneHint" dir={localeDir}>{t('scene.hint')}</div>
    <div className="mapAttribution" dir={localeDir}>{t('scene.attribution')}</div>
    {hover && <div className="mapTooltip" style={{ left: Math.min(hover.x + 14, 560), top: Math.max(hover.y - 12, 10) }} dir={localeDir}>
      <b>{fmt.text(hover.feature.properties.asset_id)}</b>
      <span>{td(hover.feature.properties.layer, hover.feature.properties.layerAliasAr)} - {hover.feature.properties.year}</span>
      <small>{td(hover.feature.properties.changeClass, hover.feature.properties.changeLabelAr)}</small>
    </div>}
  </div>;
}
