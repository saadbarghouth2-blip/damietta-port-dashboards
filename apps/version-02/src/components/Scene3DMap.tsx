import {sampleShipVoyage,initialVoyageSeconds} from '../utils/shipVoyages';
import {domainQuantity,formatDomain,domainMetricLabel} from '../utils/domainMetrics';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { MouseEvent } from 'react';
import '@arcgis/core/assets/esri/themes/light/main.css';
import esriConfig from '@arcgis/core/config';
import Camera from '@arcgis/core/Camera';
import ArcGISMap from '@arcgis/core/Map';
import Graphic from '@arcgis/core/Graphic';
import Extent from '@arcgis/core/geometry/Extent';
import Mesh from '@arcgis/core/geometry/Mesh';
import MeshTexture from '@arcgis/core/geometry/support/MeshTexture';
import Point from '@arcgis/core/geometry/Point';
import Polygon from '@arcgis/core/geometry/Polygon';
import Polyline from '@arcgis/core/geometry/Polyline';
import GraphicsLayer from '@arcgis/core/layers/GraphicsLayer';
import SceneView from '@arcgis/core/views/SceneView';
import Home from '@arcgis/core/widgets/Home';
import Compass from '@arcgis/core/widgets/Compass';
import type { PortFeature, QualityMode, StyleDef, YearMode } from '../types';
import { asText, nf } from '../utils/format';
import type { Formatters, MessageKey } from '../i18n';

type Scene3DMapProps = {
  features: PortFeature[];
  filterFocusKey?: string;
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
  legendYear?: string;
  legendLayers?: Array<{ id: string; label?: string; visible: boolean; count: number; metricDisplay?:string; metricTitle?:string }>;
  onToggleLayer?: (layerId: string) => void;
  onShowAllLayers?: () => void;
  onHideAllLayers?: () => void;
};

type XY = [number, number];
type Bounds = {
  minLon: number;
  maxLon: number;
  minLat: number;
  maxLat: number;
  centerLon: number;
  centerLat: number;
  widthMeters: number;
  depthMeters: number;
};
type ArcLayerKind = 'context' | 'surface' | 'building' | 'tank' | 'terminal' | 'line' | 'point' | 'crane' | 'gate';
type LayerSpec = {
  title: string;
  layerIds: string[];
  kind: ArcLayerKind;
  color: [number, number, number, number];
  outline: [number, number, number, number];
  height: number;
  lineWidth?: number;
  pointSize?: number;
  primitive?: 'cube' | 'cylinder' | 'sphere' | 'cone' | 'diamond';
};
type Primitive = NonNullable<LayerSpec['primitive']>;
type SymbolProfile = {
  color: [number, number, number, number];
  outline: [number, number, number, number];
  roof: [number, number, number, number];
  height: number;
  radius: number;
  lineWidth: number;
  primitive: Primitive;
  edgeSize: number;
};
type SceneQualityProfile = 'low' | 'medium' | 'high';
type TourKind = 'overview' | 'context' | 'terminals' | 'berths' | 'transport' | 'yards' | 'warehouses' | 'tanks' | 'gates' | 'cranes' | 'default';
type TourStop = {
  comparison?: { baseline:number; current:number; added:number; baselineMetric:number; currentMetric:number; metric:"area"|"length"|"count"; domainLayer:string };
  id: string;
  title: string;
  kind: TourKind;
  features: PortFeature[];
  bounds: Bounds;
  center: XY;
  count: number;
  area: number;
  length: number;
  detailRows: Array<{ label: string; value: string }>;
};

const navigationEssentialLayers = new Set([
  'PortBoundary',
  'StorageYards',
  'Warehouses',
  'AdministrativeBuildings',
  'Tanks',
  'Terminals',
  'Berths',
  'QuayWalls',
  'Railways',
  'TerminalEquipment',
  'Gates'
]);

const DEFAULT_T = (key: MessageKey, params?: Record<string, string | number>) =>
  params ? String(key).replace(/\{(\w+)\}/g, (_, p) => String(params[p] ?? '')) : String(key);
const DEFAULT_FORMAT: Formatters = {
  number: (value: unknown) => nf.format(Number(value) || 0),
  area: (value: unknown) => asText(value),
  length: (value: unknown) => asText(value),
  delta: (value: number) => String(value),
  text: (value: unknown) => asText(value)
};

const contextLayers = new Set(['PortBoundary', 'FunctionalZones', 'LandParcels', 'DepthAreas', 'WaterBasins', 'NavigationChannel', 'TurningBasin']);
const surfaceLayers = new Set(['StorageYards', 'ParkingAreas', 'Breakwaters']);
const assetLayers = new Set(['AdministrativeBuildings', 'Warehouses', 'Tanks', 'Terminals']);
const lineLayers = new Set(['Roads', 'Railways', 'Berths', 'QuayWalls', 'UtilityLines', 'FencesWalls']);
const pointLayers = new Set(['TerminalEquipment', 'UtilityPoints', 'Gates', 'Bollards', 'Fenders', 'TrafficControlPoints']);

const layerSpecs: LayerSpec[] = [
  { title: 'Context / land parcels', layerIds: ['PortBoundary', 'FunctionalZones', 'LandParcels'], kind: 'context', color: [206, 211, 214, 0.72], outline: [120, 126, 130, 0.85], height: 1.2 },
  { title: 'Water and navigation', layerIds: ['DepthAreas', 'WaterBasins', 'NavigationChannel', 'TurningBasin'], kind: 'surface', color: [123, 180, 203, 0.34], outline: [66, 139, 170, 0.55], height: 0.25 },
  { title: 'Storage yards', layerIds: ['StorageYards', 'ParkingAreas'], kind: 'surface', color: [184, 201, 183, 0.74], outline: [113, 139, 116, 0.78], height: 1.8 },
  { title: 'Warehouses', layerIds: ['Warehouses'], kind: 'building', color: [166, 181, 194, 0.96], outline: [75, 88, 102, 0.94], height: 20 },
  { title: 'Administrative buildings', layerIds: ['AdministrativeBuildings'], kind: 'building', color: [135, 158, 186, 0.96], outline: [58, 78, 106, 0.94], height: 26 },
  { title: 'Tanks', layerIds: ['Tanks'], kind: 'tank', color: [210, 215, 211, 0.98], outline: [103, 111, 108, 0.92], height: 24, primitive: 'cylinder' },
  { title: 'Terminals', layerIds: ['Terminals'], kind: 'terminal', color: [88, 143, 169, 0.86], outline: [41, 86, 111, 0.92], height: 18 },
  { title: 'Berths and quay walls', layerIds: ['Berths', 'QuayWalls'], kind: 'line', color: [230, 191, 100, 0.98], outline: [148, 112, 42, 1], height: 1, lineWidth: 6 },
  { title: 'Roads', layerIds: ['Roads'], kind: 'line', color: [232, 233, 229, 0.96], outline: [132, 138, 137, 0.95], height: 0.7, lineWidth: 5 },
  { title: 'Railways', layerIds: ['Railways'], kind: 'line', color: [108, 75, 47, 1], outline: [48, 39, 29, 1], height: 0.8, lineWidth: 4.5 },
  { title: 'Utilities and fences', layerIds: ['UtilityLines', 'FencesWalls'], kind: 'line', color: [154, 138, 214, 0.88], outline: [97, 82, 156, 0.9], height: 0.55, lineWidth: 2.5 },
  { title: 'Cranes and equipment', layerIds: ['TerminalEquipment'], kind: 'crane', color: [232, 151, 45, 1], outline: [141, 88, 32, 1], height: 28, pointSize: 11, primitive: 'cube' },
  { title: 'Gates', layerIds: ['Gates'], kind: 'gate', color: [55, 171, 116, 1], outline: [24, 99, 66, 1], height: 16, pointSize: 12, primitive: 'cube' },
  { title: 'Service points', layerIds: ['UtilityPoints', 'Bollards', 'Fenders', 'TrafficControlPoints'], kind: 'point', color: [96, 137, 169, 0.94], outline: [45, 82, 105, 1], height: 9, pointSize: 8, primitive: 'cylinder' },
  { title: 'Breakwaters', layerIds: ['Breakwaters'], kind: 'surface', color: [181, 174, 154, 0.78], outline: [122, 115, 96, 0.8], height: 2 }
];

const layerSpecById = new Map<string, LayerSpec>(layerSpecs.flatMap((spec) => spec.layerIds.map((id) => [id, spec])));

const fields = [
  { name: 'OBJECTID', alias: 'OBJECTID', type: 'oid' },
  { name: 'featureId', alias: 'Feature ID', type: 'string' },
  { name: 'asset_id', alias: 'Asset ID', type: 'string' },
  { name: 'layer', alias: 'Layer', type: 'string' },
  { name: 'layerLabel', alias: 'Layer label', type: 'string' },
  { name: 'year', alias: 'Year', type: 'string' },
  { name: 'changeClass', alias: 'Change class', type: 'string' },
  { name: 'changeLabel', alias: 'Change label', type: 'string' },
  { name: 'height_m', alias: 'Height', type: 'double' },
  { name: 'radius_m', alias: 'Radius', type: 'double' },
  { name: 'area_sqm', alias: 'Area', type: 'double' },
  { name: 'length_m', alias: 'Length', type: 'double' }
] as any[];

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
  for (const feature of features) {
    for (const [lon, lat] of coordinatesOf(feature)) {
      if (!Number.isFinite(lon) || !Number.isFinite(lat)) continue;
      minLon = Math.min(minLon, lon);
      maxLon = Math.max(maxLon, lon);
      minLat = Math.min(minLat, lat);
      maxLat = Math.max(maxLat, lat);
    }
  }
  if (!Number.isFinite(minLon)) {
    minLon = 31.72; maxLon = 31.79; minLat = 31.43; maxLat = 31.51;
  }
  const centerLon = (minLon + maxLon) / 2;
  const centerLat = (minLat + maxLat) / 2;
  const widthMeters = Math.max(100, (maxLon - minLon) * 111_320 * Math.cos(centerLat * Math.PI / 180));
  const depthMeters = Math.max(100, (maxLat - minLat) * 110_540);
  return { minLon, maxLon, minLat, maxLat, centerLon, centerLat, widthMeters, depthMeters };
}

function computeSceneBounds(features: PortFeature[]): Bounds {
  const boundary = features.filter((feature) => feature.properties.layer === 'PortBoundary' && feature.properties.year === '2026');
  if (boundary.length) return computeBounds(boundary);
  const operational = features.filter((feature) => !contextLayers.has(feature.properties.layer) && coordinatesOf(feature).length);
  return computeBounds(operational.length ? operational : features);
}

function ringParts(feature: PortFeature): number[][][] {
  const c = feature.geometry.coordinates;
  if (feature.geometry.type === 'Polygon' && Array.isArray(c)) return c as number[][][];
  if (feature.geometry.type === 'MultiPolygon' && Array.isArray(c)) return (c as number[][][][]).flat(1);
  return [];
}

function lineParts(feature: PortFeature): number[][][] {
  const c = feature.geometry.coordinates;
  if (feature.geometry.type === 'LineString' && Array.isArray(c)) return [c as number[][]];
  if (feature.geometry.type === 'MultiLineString' && Array.isArray(c)) return c as number[][][];
  return [];
}

function pointParts(feature: PortFeature): XY[] {
  const c = feature.geometry.coordinates;
  if (feature.geometry.type === 'Point' && Array.isArray(c) && typeof c[0] === 'number') return [c as XY];
  if (feature.geometry.type === 'MultiPoint' && Array.isArray(c)) return c as XY[];
  return [];
}

function centerOfFeature(feature: PortFeature): XY | null {
  const pts = coordinatesOf(feature);
  if (!pts.length) return null;
  let lon = 0;
  let lat = 0;
  for (const [x, y] of pts) {
    lon += x;
    lat += y;
  }
  return [lon / pts.length, lat / pts.length];
}

function renderPolygonAsObject(feature: PortFeature) {
  if (feature.properties.layer === 'Tanks') return true;
  if (feature.properties.layer !== 'StorageYards') return false;
  const storage = propText(feature, 'storage_type');
  return storage === 'silo' || storage === 'tank';
}

function layerRole(feature: PortFeature) {
  const layer = feature.properties.layer;
  if (contextLayers.has(layer)) return 'context';
  if (surfaceLayers.has(layer)) return 'surface';
  if (assetLayers.has(layer)) return 'asset';
  if (lineLayers.has(layer)) return 'line';
  if (pointLayers.has(layer)) return 'point';
  return feature.geometry.type.includes('Polygon') ? 'surface' : feature.geometry.type.includes('Line') ? 'line' : 'point';
}

function areaValue(feature: PortFeature) {
  return Number(feature.properties.area_sqm ?? feature.properties.Shape_Area ?? 0);
}

function lengthValue(feature: PortFeature) {
  return Number(feature.properties.length_m ?? feature.properties.Shape_Length ?? 0);
}

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value));
}

function propText(feature: PortFeature, key: string) {
  return String(feature.properties[key] ?? '').toLowerCase();
}

function withAlpha(color: [number, number, number, number], alpha: number): [number, number, number, number] {
  return [color[0], color[1], color[2], alpha];
}

function brighten(color: [number, number, number, number], amount: number): [number, number, number, number] {
  return [
    clamp(Math.round(color[0] + amount), 0, 255),
    clamp(Math.round(color[1] + amount), 0, 255),
    clamp(Math.round(color[2] + amount), 0, 255),
    color[3]
  ];
}

function qualityProfileFor(quality: QualityMode, moving = false): SceneQualityProfile {
  return moving ? 'low' : quality === 'fast' ? 'low' : 'medium';
}

function edgeSizeFor(feature: PortFeature, baseSize: number, quality: QualityMode) {
  const layer = feature.properties.layer;
  if (quality === 'full') return baseSize * 1.15;
  if (navigationEssentialLayers.has(layer)) {
    return Math.max(quality === 'fast' ? 0.5 : 0.65, baseSize * (quality === 'fast' ? 0.72 : 0.92));
  }
  // Keep outlines on major 3D assets, while avoiding thousands of costly secondary edges.
  if (quality === 'balanced' && assetLayers.has(layer)) return Math.max(0.38, baseSize * 0.62);
  if (quality === 'balanced' && ['StorageYards', 'ParkingAreas'].includes(layer)) return Math.max(0.4, baseSize * 0.68);
  if (quality === 'fast' && assetLayers.has(layer)) return Math.max(0.3, baseSize * 0.45);
  return 0;
}

function layerIdForSpec(spec: LayerSpec, geometry: 'polygon' | 'line' | 'point') {
  return `${geometry}:${spec.layerIds.join('|')}`;
}

function isNavigationEssentialLayer(layer: GraphicsLayer) {
  const ids = String(layer.id ?? '').split(':')[1]?.split('|') ?? [];
  return ids.some((id) => navigationEssentialLayers.has(id));
}

function stableHash(value: unknown) {
  const text = String(value ?? '');
  let hash = 0;
  for (let i = 0; i < text.length; i += 1) hash = (hash * 31 + text.charCodeAt(i)) >>> 0;
  return hash;
}

function stableRange(value: unknown, min: number, max: number, salt = 0) {
  const n = stableHash(`${value}:${salt}`) % 1000 / 1000;
  return min + (max - min) * n;
}

function assetKey(feature: PortFeature) {
  return feature.properties.asset_id ?? feature.id;
}

function varyColor(base: [number, number, number, number], feature: PortFeature, amount = 14, salt = 0): [number, number, number, number] {
  const shift = stableRange(assetKey(feature), -amount, amount, salt);
  return [
    clamp(Math.round(base[0] + shift), 0, 255),
    clamp(Math.round(base[1] + shift * 0.72), 0, 255),
    clamp(Math.round(base[2] + shift * 0.55), 0, 255),
    base[3]
  ];
}

function roofTone(feature: PortFeature, wall: [number, number, number, number], layer: string): [number, number, number, number] {
  const roofSeed = stableHash(assetKey(feature)) % 5;
  if (layer === 'Warehouses') {
    const roofs: [number, number, number, number][] = [
      [205, 213, 216, 0.96],
      [188, 197, 203, 0.96],
      [175, 185, 188, 0.96],
      [194, 186, 171, 0.96],
      [161, 176, 184, 0.96]
    ];
    return roofs[roofSeed];
  }
  if (layer === 'AdministrativeBuildings') return [210, 220, 226, 0.94];
  if (layer === 'Terminals') return brighten(wall, 28);
  if (layer === 'Tanks') return [235, 239, 237, 0.98];
  return brighten(wall, 18);
}

function profileForFeature(feature: PortFeature, yearMode: YearMode, quality: QualityMode = 'balanced'): SymbolProfile {
  const layer = feature.properties.layer;
  const spec = layerSpecById.get(layer);
  const role = layerRole(feature);
  const area = areaValue(feature);
  const footprint = area > 0 ? Math.sqrt(area) : 0;
  const yearLift = yearMode === 'compare' && feature.properties.year === '2026' ? 1.15 : 1;
  const changeLift = feature.properties.changeClass === 'added' ? 1.12 : feature.properties.changeClass === 'updated' ? 1.06 : 1;
  let color = spec?.color ?? [180, 190, 198, 0.92] as [number, number, number, number];
  let outline = spec?.outline ?? [90, 96, 102, 0.86] as [number, number, number, number];
  let roof = roofTone(feature, color, layer);
  let height = spec?.height ?? 8;
  let radius = area > 0 ? clamp(Math.sqrt(area / Math.PI) * 0.42, 5, 38) : spec?.pointSize ?? 8;
  let lineWidth = spec?.lineWidth ?? 3;
  let primitive: Primitive = spec?.primitive ?? 'cube';
  let edgeSize = 0.75;

  if (role === 'context') {
    height = layer === 'PortBoundary' ? 0.25 : layer === 'FunctionalZones' ? 0.65 : 0.35;
    edgeSize = layer === 'PortBoundary' ? 1.5 : 0.65;
    if (layer === 'PortBoundary') { color = [0, 0, 0, 0]; outline = [38, 153, 214, 0.98]; roof = color; }
    if (layer === 'LandParcels') {
      const isHugeHarborParcel = area > 450_000;
      const parcelPalette: [number, number, number, number][] = [
        [208, 198, 176, 0.88],
        [198, 190, 170, 0.88],
        [214, 206, 186, 0.88],
        [192, 196, 184, 0.88]
      ];
      color = isHugeHarborParcel
        ? [0, 0, 0, 0]
        : parcelPalette[stableHash(assetKey(feature)) % parcelPalette.length];
      outline = isHugeHarborParcel ? [140, 152, 164, 0.45] : [126, 118, 102, 0.85];
      roof = color;
    }
    if (layer === 'FunctionalZones') {
      const zone = propText(feature, 'zone_type');
      color = zone === 'storage' ? [176, 196, 168, 0.88]
        : zone === 'administrative' ? [176, 192, 214, 0.88]
        : zone === 'marine' ? [34, 98, 138, 0.9]
        : zone === 'transport' ? [204, 194, 168, 0.88]
        : zone === 'terminal' ? [166, 192, 206, 0.9]
        : [188, 196, 186, 0.86];
      outline = zone === 'marine' ? [24, 76, 112, 0.95] : [98, 112, 122, 0.88];
      roof = color;
    }
  }

  // Nested operational surfaces are opaque; the overall site boundary stays an outline.
  if (role === 'context' && layer !== 'PortBoundary' && color[3] > 0) { color = withAlpha(color, 1); roof = color; }

  if (['DepthAreas', 'WaterBasins', 'NavigationChannel', 'TurningBasin'].includes(layer)) {
    height = 0.25;
    edgeSize = 0.6;
    color = layer === 'NavigationChannel' || layer === 'TurningBasin'
      ? [24, 82, 122, 0.48]
      : layer === 'WaterBasins'
        ? [32, 96, 138, 0.55]
        : [46, 114, 154, 0.28];
    outline = [22, 74, 108, 0.9];
    roof = color;
  }

  if (layer === 'Breakwaters') {
    height = 2.4;
    color = [146, 140, 126, 0.96];
    outline = [88, 82, 72, 0.95];
    roof = color;
    edgeSize = 0.8;
  }

  if (layer === 'ParkingAreas') {
    height = 0.45;
    color = [92, 100, 110, 0.95];
    outline = [52, 60, 68, 0.95];
    roof = [104, 112, 122, 0.95];
  }

  if (layer === 'StorageYards') {
    const storage = propText(feature, 'storage_type');
    if (storage === 'container_yard') {
      const containerPalette: [number, number, number, number][] = [
        [204, 92, 48, 0.96],
        [38, 108, 172, 0.96],
        [40, 138, 102, 0.96],
        [188, 138, 52, 0.96],
        [152, 68, 62, 0.96]
      ];
      void containerPalette;
      height = 0.35;
      color = [153, 157, 150, 0.82];
      outline = [26, 40, 56, 0.94];
      roof = color;
      edgeSize = 0.65;
    }
    else if (storage === 'silo') { height = clamp(22 + footprint * 0.055, 24, 38); radius = clamp(radius * 0.48, 7, 16); primitive = 'cylinder'; color = varyColor([226, 218, 198, 0.99], feature, 8); outline = [96, 88, 74, 0.92]; roof = [240, 234, 218, 0.99]; edgeSize = 0.7; }
    else if (storage === 'tank') { height = clamp(12 + footprint * 0.038, 13, 24); radius = clamp(radius * 0.62, 8, 22); primitive = 'cylinder'; color = varyColor([230, 234, 232, 0.99], feature, 6); outline = [86, 94, 92, 0.9]; roof = [244, 246, 245, 0.99]; edgeSize = 0.7; }
    else if (storage === 'warehouse') { height = clamp(9.5 + footprint * 0.032, 10, 16); color = varyColor([168, 180, 188, 0.99], feature, 10); outline = [52, 64, 74, 0.92]; roof = roofTone(feature, color, 'Warehouses'); edgeSize = 0.7; }
    else { height = 0.85; color = varyColor([168, 182, 170, 0.92], feature, 8); outline = [78, 92, 84, 0.92]; roof = [184, 196, 186, 0.92]; edgeSize = 0.65; }
  }

  if (layer === 'Warehouses') {
    const sizeClass = footprint > 120 ? 1 : footprint > 65 ? 0.72 : 0.48;
    const warehousePalette: [number, number, number, number][] = [
      [168, 96, 74, 0.99],
      [126, 148, 168, 0.99],
      [196, 188, 174, 0.99],
      [114, 138, 122, 0.99],
      [152, 162, 172, 0.99]
    ];
    const baseWh = warehousePalette[stableHash(assetKey(feature)) % warehousePalette.length];
    height = clamp(9.5 + footprint * (0.042 + sizeClass * 0.018) + stableRange(assetKey(feature), -0.8, 2), 10, 20) * yearLift;
    color = varyColor(baseWh, feature, 8);
    roof = roofTone(feature, color, layer);
    outline = [38, 48, 58, 0.92];
    edgeSize = 0.85;
  }

  if (layer === 'AdministrativeBuildings') {
    const tower = footprint > 70 || String(feature.properties.asset_id ?? '').includes('033');
    const adminPalette: [number, number, number, number][] = [
      [178, 84, 60, 0.99],
      [74, 112, 154, 0.99],
      [194, 156, 112, 0.99],
      [72, 82, 94, 0.99],
      [96, 128, 108, 0.99]
    ];
    const baseAdmin = adminPalette[stableHash(assetKey(feature)) % adminPalette.length];
    height = clamp((tower ? 24 : 13) + footprint * (tower ? 0.1 : 0.065) + stableRange(assetKey(feature), -1, 3), tower ? 26 : 14, tower ? 46 : 28) * yearLift;
    color = varyColor(baseAdmin, feature, 8);
    roof = tower ? [222, 228, 234, 0.99] : [212, 218, 224, 0.99];
    outline = [28, 38, 48, 0.95];
    edgeSize = 0.9;
  }

  if (layer === 'Tanks') {
    height = clamp(14 + footprint * 0.065 + stableRange(feature.id, -1, 2.2), 15, 28) * yearLift;
    radius = clamp(Math.sqrt(Math.max(area, 250) / Math.PI) * 0.45, 8, 26);
    primitive = 'cylinder';
    color = varyColor([234, 238, 236, 0.99], feature, 6);
    roof = [245, 247, 246, 0.99];
    outline = [82, 92, 90, 0.9];
    edgeSize = 0.7;
  }

  if (layer === 'Terminals') {
    const terminal = propText(feature, 'terminal_type') || propText(feature, 'cargo_type');
    height = clamp(0.25 + footprint * 0.002, 0.35, 1.1);
    color = terminal === 'container' || terminal === 'containerized' ? [55, 139, 190, 0.28]
      : terminal === 'grain' ? [209, 177, 88, 0.28]
      : terminal === 'dry_bulk' ? [151, 137, 119, 0.28]
      : terminal === 'liquid_bulk' ? [68, 164, 151, 0.28]
      : terminal === 'general_cargo' ? [190, 112, 78, 0.28]
      : [105, 157, 178, 0.25];
    color = varyColor(color, feature, 12);
    roof = color;
    outline = [43, 87, 108, 0.82];
    edgeSize = 0.48;
  }

  if (layer === 'TerminalEquipment') {
    const equipment = propText(feature, 'equipment_type');
    const isCrane = equipment === '1';
    height = isCrane ? 36 : 16;
    radius = isCrane ? 7 : 6;
    primitive = 'cube';
    color = isCrane ? [224, 88, 38, 1] : [224, 162, 42, 0.99];
    roof = isCrane ? [244, 132, 64, 1] : [242, 196, 82, 1];
    outline = isCrane ? [104, 38, 16, 1] : [112, 78, 18, 1];
    edgeSize = 0.75;
  }

  if (layer === 'Gates') {
    const gate = propText(feature, 'gate_type');
    height = gate === 'main_gate' ? 8 : gate === 'truck_gate' ? 7 : 5.5;
    radius = gate === 'main_gate' ? 7.5 : gate === 'truck_gate' ? 6.5 : 5.5;
    primitive = 'cube';
    color = [152, 166, 176, 1];
    roof = [62, 82, 96, 0.98];
    outline = [48, 62, 74, 1];
  }

  if (['UtilityPoints', 'Bollards', 'Fenders', 'TrafficControlPoints'].includes(layer)) {
    height = layer === 'TrafficControlPoints' ? 4.2 : 2.2;
    radius = layer === 'TrafficControlPoints' ? 2.6 : 2.2;
    primitive = 'cylinder';
    color = [84, 102, 118, 0.96];
    outline = [44, 58, 70, 1];
    edgeSize = 0;
  }

  if (layer === 'Roads') {
    const road = propText(feature, 'road_class');
    lineWidth = road === 'main' ? 5.2 : road === 'truck_route' ? 4.4 : road === 'secondary' ? 3.4 : road === 'internal' ? 2.4 : Math.min(lineWidth, 3.2);
    color = road === 'truck_route' ? [86, 92, 98, 0.96] : [72, 78, 84, 0.96];
    outline = [142, 148, 152, 0.85];
  }

  if (layer === 'Railways') {
    lineWidth = 4.5;
    color = [91, 60, 37, 1];
    outline = [196, 179, 143, 1];
  }

  if (layer === 'Berths' || layer === 'QuayWalls') {
    const berth = propText(feature, 'berth_type') || propText(feature, 'cargo_type');
    const depth = propText(feature, 'depth_class');
    lineWidth = depth === '14_16m' ? 8.5 : depth === '12_14m' ? 6.8 : 5.2;
    color = berth === 'container' || berth === 'containerized' ? [196, 178, 142, 0.98]
      : berth === 'grain' ? [202, 188, 148, 0.98]
      : berth === 'dry_bulk' ? [168, 160, 146, 0.98]
      : berth === 'liquid_bulk' ? [132, 166, 162, 0.98]
      : [186, 176, 154, 0.98];
    outline = [108, 98, 82, 0.96];
  }

  if (feature.properties.changeClass === 'added') {
    color = brighten(color, 18);
    roof = brighten(roof, 16);
  }

  if (color[3] > 0) color = withAlpha(color, 1);
  if (roof[3] > 0) roof = withAlpha(roof, 1);
  edgeSize = edgeSizeFor(feature, edgeSize, quality);
  return { color, outline, roof, height, radius, lineWidth, primitive, edgeSize };
}

function heightForFeature(feature: PortFeature, yearMode: YearMode) {
  return profileForFeature(feature, yearMode, 'balanced').height;
}

function radiusForFeature(feature: PortFeature) {
  return profileForFeature(feature, '2026', 'balanced').radius;
}

function colorForFeature(feature: PortFeature, yearMode: YearMode): [number, number, number, number] {
  return profileForFeature(feature, yearMode, 'balanced').color;
}

function outlineForFeature(feature: PortFeature, yearMode: YearMode): [number, number, number, number] {
  return profileForFeature(feature, yearMode, 'balanced').outline;
}

function attributesFor(feature: PortFeature, objectId: number, td: (value: unknown, fallback?: unknown) => string, profile?: SymbolProfile) {
  return {
    OBJECTID: objectId,
    featureId: feature.id,
    asset_id: asText(feature.properties.asset_id ?? feature.id),
    layer: feature.properties.layer,
    layerLabel: td(feature.properties.layer, feature.properties.layerAliasAr),
    year: feature.properties.year,
    changeClass: asText(feature.properties.changeClass),
    changeLabel: td(feature.properties.changeClass, feature.properties.changeLabelAr),
    height_m: profile?.height ?? 0,
    radius_m: profile?.radius ?? 0,
    area_sqm: areaValue(feature),
    length_m: lengthValue(feature)
  };
}

function polygonSymbol(feature: PortFeature, profile: SymbolProfile): any {
  const layer = feature.properties.layer;
  if (contextLayers.has(layer) || layer === 'Terminals' || layer === 'ParkingAreas' || layer === 'StorageYards') {
    const fillLayer: any = {
      type: 'fill',
      material: { color: profile.color }
    };
    if (profile.edgeSize > 0) fillLayer.outline = { color: profile.outline, size: profile.edgeSize };
    return {
      type: 'polygon-3d',
      symbolLayers: [fillLayer]
    };
  }
  const symbolLayer: any = {
    type: 'extrude',
    size: profile.height,
    material: { color: profile.color }
  };
  if (profile.edgeSize > 0) symbolLayer.edges = { type: 'solid', color: profile.outline, size: profile.edgeSize };
  return {
    type: 'polygon-3d',
    symbolLayers: [symbolLayer]
  };
}

// Source features are immutable. Weak ownership releases geometry with the dataset;
// at most two style variants per feature avoid growing memory across filters/tours.
const detailedGeometryCache=new WeakMap<PortFeature,Map<string,Mesh>>();
function cachedDetailedMesh(feature:PortFeature,key:string,build:()=>Mesh):Mesh {
  let variants=detailedGeometryCache.get(feature);
  if(!variants){variants=new Map();detailedGeometryCache.set(feature,variants);}
  const cached=variants.get(key);if(cached)return cached;
  const mesh=build();if(variants.size>=2)variants.delete(variants.keys().next().value!);
  variants.set(key,mesh);return mesh;
}

function roadMesh(path: number[][], subtype: unknown, roadKey: string): Mesh {
  const elevation = (stableHash(roadKey) % 101) * .008;
  const width = Number(subtype) === 1 ? 14 : Number(subtype) === 2 ? 11 : 8;
  const position:number[]=[]; const faces:number[][]=[[],[],[]];
  const quad=(a:number[],b:number[],half:number,z:number,material:number)=>{
    const cos=Math.cos((a[1]+b[1])*.5*Math.PI/180);
    const dx=(b[0]-a[0])*111320*cos,dy=(b[1]-a[1])*110540,len=Math.hypot(dx,dy);
    if(len<.01)return;
    const ox=-dy/len*half/(111320*cos),oy=dx/len*half/110540,n=position.length/3;
    position.push(a[0]+ox,a[1]+oy,z+elevation,a[0]-ox,a[1]-oy,z+elevation,b[0]-ox,b[1]-oy,z+elevation,b[0]+ox,b[1]+oy,z+elevation);
    faces[material].push(n,n+1,n+2,n,n+2,n+3);
  };
  let cumulative=0;
  for(let i=1;i<path.length;i++){
    const a=path[i-1],b=path[i];
    const len=Math.hypot((b[0]-a[0])*111320*Math.cos(a[1]*Math.PI/180),(b[1]-a[1])*110540);
    quad(a,b,width/2+.45,1.2,0); quad(a,b,width/2,1.23,1);
    // Real metre-spaced paint, a continuous phase across bends.
    for(let d=Math.floor(cumulative/10)*10;d<cumulative+len;d+=10){
      const lo=Math.max(0,d-cumulative),hi=Math.min(len,d+5-cumulative);
      if(hi<=lo || len<.01)continue;
      const at=(t:number)=>[a[0]+(b[0]-a[0])*t/len,a[1]+(b[1]-a[1])*t/len];
      quad(at(lo),at(hi),.18,1.28,2);
    }
    // Thin white edge paint runs along both sides of the carriageway.
    const cos=Math.cos(a[1]*Math.PI/180),dx=(b[0]-a[0])*111320*cos,dy=(b[1]-a[1])*110540;
    if(len>.01)for(const side of [-1,1]){
      const ox=-dy/len*(width/2-.35)*side/(111320*cos),oy=dx/len*(width/2-.35)*side/110540;
      quad([a[0]+ox,a[1]+oy],[b[0]+ox,b[1]+oy],.09,1.28,2);
    }
    cumulative+=len;
  }
  return new Mesh({spatialReference:{wkid:4326},vertexAttributes:{position:new Float64Array(position)},components:faces.map((f,i)=>({faces:new Uint32Array(f),material:{color: i===0?[159,157,148,1]:i===1?[47,51,54,1]:[245,240,214,1],doubleSided:true}}))});
}

// Illustrative track fittings follow the exact source centerline. Dimensions
// describe the display model, not a surveyed gauge or an additional branch.
function railwayMesh(path:number[][]):Mesh{
 const positions:number[]=[],faces:number[][]=[[],[],[],[]];
 const quad=(a:number[],b:number[],half:number,z:number,material:number)=>{
  const scale=111320*Math.cos((a[1]+b[1])/2*Math.PI/180),dx=(b[0]-a[0])*scale,dy=(b[1]-a[1])*110540,len=Math.hypot(dx,dy);if(len<.001)return;
  const ox=-dy/len*half/scale,oy=dx/len*half/110540,n=positions.length/3;
  positions.push(a[0]+ox,a[1]+oy,z,a[0]-ox,a[1]-oy,z,b[0]-ox,b[1]-oy,z,b[0]+ox,b[1]+oy,z);faces[material].push(n,n+1,n+2,n,n+2,n+3);
 };
 let cumulative=0;
 for(let i=1;i<path.length;i++){
  const a=path[i-1],b=path[i],scale=111320*Math.cos(a[1]*Math.PI/180),dx=(b[0]-a[0])*scale,dy=(b[1]-a[1])*110540,len=Math.hypot(dx,dy);if(len<.001)continue;
  const nx=-dy/len,ny=dx/len,at=(d:number)=>[a[0]+(b[0]-a[0])*d/len,a[1]+(b[1]-a[1])*d/len];
  quad(a,b,1.8,1.70,0);
  for(let distance=Math.ceil(cumulative/.85)*.85;distance<cumulative+len;distance+=.85){const c=at(distance-cumulative);quad([c[0]-nx*1.35/scale,c[1]-ny*1.35/110540],[c[0]+nx*1.35/scale,c[1]+ny*1.35/110540],.13,1.94,1);}
  for(const side of [-1,1]){
   const ox=nx*.75*side/scale,oy=ny*.75*side/110540,p=[a[0]+ox,a[1]+oy],q=[b[0]+ox,b[1]+oy];
   quad(p,q,.14,2.08,2);quad(p,q,.065,2.18,3);
  }
  cumulative+=len;
 }
 const colors=[[106,101,90,1],[165,157,137,1],[67,61,54,1],[205,214,216,1]];
 return new Mesh({spatialReference:{wkid:4326},vertexAttributes:{position:new Float64Array(positions)},components:faces.map((f,i)=>({faces:new Uint32Array(f),material:{color:colors[i],doubleSided:true}}))});
}

function lineSymbol(feature: PortFeature, profile: SymbolProfile, quality: QualityMode): any {
  const layer = feature.properties.layer;
  if(layer==='Railways')return {type:'line-3d',symbolLayers:[{type:'line',size:5.4,material:{color:[76,53,35,1]}},{type:'line',size:1.5,material:{color:[225,211,174,1]},pattern:{type:'style',style:'dash'}}]};
  if (layer === 'Roads') {
    const cls = propText(feature, 'road_class');
    const roadW = cls === 'main' ? 14 : cls === 'secondary' ? 10 : 7;
    const asphaltColor: [number, number, number, number] = cls === 'main'
      ? [44, 50, 58, 1]
      : cls === 'secondary'
        ? [58, 64, 72, 1]
        : [74, 80, 88, 1];
    const layers: any[] = [
      {
        type: 'line',
        size: roadW + 2.4,
        material: { color: [142, 148, 156, 0.92] },
        cap: 'round',
        join: 'round'
      },
      {
        type: 'line',
        size: roadW,
        material: { color: asphaltColor },
        cap: 'round',
        join: 'round'
      }
    ];
    if (cls === 'main' || cls === 'secondary') {
      layers.push({
        type: 'line',
        size: 1.0,
        material: { color: [236, 240, 244, 0.9] },
        pattern: { type: 'style', style: 'dash' }
      });
    }
    return { type: 'line-3d', symbolLayers: layers };
  }
  const needsCasing = quality !== 'fast' && layer === 'Railways';
  const casingColor = [188, 178, 154, 0.92];
  const core = {
    type: 'line',
    size: profile.lineWidth,
    material: { color: profile.color },
    cap: 'round',
    join: 'round'
  };
  return {
    type: 'line-3d',
    symbolLayers: needsCasing ? [{
      type: 'line',
      size: profile.lineWidth + 1.1,
      material: { color: casingColor },
      cap: 'round',
      join: 'round'
    }, core] : [core]
  };
}

const TERMINAL_LABEL_AR: Record<string, string> = {
  grain: 'محطة الحبوب',
  container: 'محطة الحاويات',
  containerized: 'محطة الحاويات',
  dry_bulk: 'محطة الصب الجاف',
  liquid_bulk: 'محطة الصب السائل',
  general_cargo: 'محطة البضائع العامة',
  multipurpose: 'محطة متعددة الأغراض',
  ro_ro: 'محطة الرورو'
};

const GATE_LABEL_AR: Record<string, string> = {
  main_gate: 'البوابة الرئيسية',
  truck_gate: 'بوابة الشاحنات',
  staff_gate: 'بوابة الأفراد',
  customs_gate: 'البوابة الجمركية',
  rail_gate: 'بوابة السكك الحديدية'
};

const BERTH_LABEL_AR: Record<string, string> = {
  container: 'رصيف الحاويات',
  containerized: 'رصيف الحاويات',
  grain: 'رصيف الحبوب',
  dry_bulk: 'رصيف الصب الجاف',
  liquid_bulk: 'رصيف الصب السائل',
  general_cargo: 'رصيف بضائع عامة',
  multipurpose: 'رصيف متعدد الأغراض'
};

const pinIconCache = new Map<string, string>();

type LabelTheme = {
  iconKey: string;
  bg: [number, number, number, number];
  bgHex: string;
  accentHex: string;
  stem: [number, number, number, number];
};

const LABEL_THEME_BY_KIND: Record<string, LabelTheme> = {
  container: { iconKey: 'container', bg: [27, 56, 86, 0.95], bgHex: '#1b3856', accentHex: '#38bdf8', stem: [38, 153, 214, 0.96] },
  containerized: { iconKey: 'container', bg: [27, 56, 86, 0.95], bgHex: '#1b3856', accentHex: '#38bdf8', stem: [38, 153, 214, 0.96] },
  grain: { iconKey: 'grain', bg: [142, 86, 22, 0.95], bgHex: '#8e5616', accentHex: '#fbbf24', stem: [217, 149, 44, 0.96] },
  liquid_bulk: { iconKey: 'liquid_bulk', bg: [138, 44, 56, 0.95], bgHex: '#8a2c38', accentHex: '#fda4af', stem: [220, 76, 92, 0.96] },
  dry_bulk: { iconKey: 'dry_bulk', bg: [64, 78, 94, 0.95], bgHex: '#404e5e', accentHex: '#cbd5e1', stem: [120, 140, 160, 0.96] },
  general_cargo: { iconKey: 'general_cargo', bg: [28, 92, 138, 0.95], bgHex: '#1c5c8a', accentHex: '#7dd3fc', stem: [56, 162, 224, 0.96] },
  multipurpose: { iconKey: 'general_cargo', bg: [28, 92, 138, 0.95], bgHex: '#1c5c8a', accentHex: '#7dd3fc', stem: [56, 162, 224, 0.96] },
  ro_ro: { iconKey: 'general_cargo', bg: [54, 74, 136, 0.95], bgHex: '#364a88', accentHex: '#a5b4fc', stem: [99, 122, 214, 0.96] },
  main_gate: { iconKey: 'main_gate', bg: [15, 108, 94, 0.95], bgHex: '#0f6c5e', accentHex: '#5eead4', stem: [20, 184, 166, 0.96] },
  truck_gate: { iconKey: 'truck_gate', bg: [28, 104, 66, 0.95], bgHex: '#1c6842', accentHex: '#6ee7b7', stem: [34, 168, 104, 0.96] },
  staff_gate: { iconKey: 'staff_gate', bg: [62, 72, 132, 0.95], bgHex: '#3e4884', accentHex: '#a5b4fc', stem: [98, 114, 204, 0.96] },
  customs_gate: { iconKey: 'staff_gate', bg: [62, 72, 132, 0.95], bgHex: '#3e4884', accentHex: '#a5b4fc', stem: [98, 114, 204, 0.96] },
  berth: { iconKey: 'berth', bg: [20, 96, 134, 0.95], bgHex: '#146086', accentHex: '#38bdf8', stem: [48, 174, 232, 0.96] }
};

function getPinIconHref(iconKey: string, bgHex: string, accentHex: string): string {
  const cacheKey = `${iconKey}:${bgHex}`;
  const cached = pinIconCache.get(cacheKey);
  if (cached) return cached;

  let glyph = '';
  if (iconKey === 'container') {
    glyph = `<rect x="11" y="14" width="18" height="12" rx="1.4" fill="none" stroke="#fff" stroke-width="1.9"/><line x1="15.5" y1="14" x2="15.5" y2="26" stroke="#fff" stroke-width="1.5"/><line x1="20" y1="14" x2="20" y2="26" stroke="#fff" stroke-width="1.5"/><line x1="24.5" y1="14" x2="24.5" y2="26" stroke="#fff" stroke-width="1.5"/>`;
  } else if (iconKey === 'grain') {
    glyph = `<path d="M14.5 26.5V15a5.5 5.5 0 0 1 11 0v11.5M12 26.5h16M16.5 18h7" fill="none" stroke="#fff" stroke-width="1.9" stroke-linecap="round"/>`;
  } else if (iconKey === 'liquid_bulk') {
    glyph = `<path d="M20 11c4 5 5.5 7.8 5.5 10.6a5.5 5.5 0 0 1-11 0c0-2.8 1.5-5.6 5.5-10.6z" fill="none" stroke="#fff" stroke-width="1.9"/>`;
  } else if (iconKey === 'dry_bulk') {
    glyph = `<path d="M11 25.5l5.5-10 4.5 5.5 3.5-4.5 4.5 9z" fill="none" stroke="#fff" stroke-width="1.9" stroke-linejoin="round"/>`;
  } else if (iconKey === 'truck_gate') {
    glyph = `<rect x="11" y="15" width="11" height="8" rx="1.2" fill="none" stroke="#fff" stroke-width="1.8"/><path d="M22 17h4.5l2.5 3v3H22" fill="none" stroke="#fff" stroke-width="1.8" stroke-linejoin="round"/><circle cx="15" cy="25" r="1.8" fill="#fff"/><circle cx="25.5" cy="25" r="1.8" fill="#fff"/>`;
  } else if (iconKey === 'staff_gate') {
    glyph = `<path d="M20 11.5l7.5 3v5.5c0 4.5-3.2 7.5-7.5 9-4.3-1.5-7.5-4.5-7.5-9v-5.5l7.5-3z" fill="none" stroke="#fff" stroke-width="1.8" stroke-linejoin="round"/><path d="M17 20l2 2 4-4" fill="none" stroke="#fff" stroke-width="1.8" stroke-linecap="round"/>`;
  } else if (iconKey === 'main_gate') {
    glyph = `<path d="M12 26.5V15.5h16v11M15 15.5V13h10v2.5M12 20h16" fill="none" stroke="#fff" stroke-width="1.9" stroke-linecap="round"/>`;
  } else if (iconKey === 'berth') {
    glyph = `<path d="M20 11v14.5M15.5 15.5h9M13.5 21a6.5 6.5 0 0 0 13 0" fill="none" stroke="#fff" stroke-width="1.9" stroke-linecap="round"/>`;
  } else {
    glyph = `<path d="M12 24l2.2-7.5h11.6L28 24M15.5 16.5V13h9v3.5M11 26.5h18" fill="none" stroke="#fff" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>`;
  }

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40" viewBox="0 0 40 40"><circle cx="20" cy="20" r="17.5" fill="${bgHex}" stroke="#ffffff" stroke-width="2.4"/><circle cx="20" cy="20" r="14" fill="none" stroke="${accentHex}" stroke-width="1.2" stroke-opacity="0.85"/>${glyph}</svg>`;
  const href = `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
  pinIconCache.set(cacheKey, href);
  return href;
}

function formatLabelName(feature: PortFeature, td: (value: unknown, fallback?: unknown) => string) {
  const layer = feature.properties.layer;
  const assetId = asText(feature.properties.asset_id);
  const numMatch = assetId.match(/(\d+)$/);
  const shortNum = numMatch ? String(Number(numMatch[1])) : '';
  const rawName = feature.properties.name_ar ?? feature.properties.name_en;

  if (layer === 'Terminals') {
    const kind = propText(feature, 'terminal_type') || propText(feature, 'cargo_type');
    const base = TERMINAL_LABEL_AR[kind] ?? td(layer, feature.properties.layerAliasAr);
    if (rawName && String(rawName).trim()) return `${base} · ${String(rawName).trim()}`;
    return shortNum ? `${base} ${shortNum}` : base;
  }
  if (layer === 'Gates') {
    const kind = propText(feature, 'gate_type');
    const base = GATE_LABEL_AR[kind] ?? td(layer, feature.properties.layerAliasAr);
    if (rawName && String(rawName).trim()) return `${base} · ${String(rawName).trim()}`;
    return shortNum ? `${base} ${shortNum}` : base;
  }
  const kind = propText(feature, 'berth_type') || propText(feature, 'cargo_type');
  const base = BERTH_LABEL_AR[kind] ?? td(layer, feature.properties.layerAliasAr);
  if (rawName && String(rawName).trim()) return `${base} · ${String(rawName).trim()}`;
  return shortNum ? `${base} ${shortNum}` : base;
}

function landmarkLabelGraphic(feature: PortFeature, td: (value: unknown, fallback?: unknown) => string) {
  const layer = feature.properties.layer;
  if (!['Terminals', 'Gates', 'Berths'].includes(layer)) return null;
  const center = centerOfFeature(feature);
  if (!center) return null;
  const text = formatLabelName(feature, td);
  const isTerminal = layer === 'Terminals';
  const isGate = layer === 'Gates';
  const kindKey = isGate
    ? (propText(feature, 'gate_type') || 'main_gate')
    : (propText(feature, 'terminal_type') || propText(feature, 'berth_type') || propText(feature, 'cargo_type') || (isTerminal ? 'general_cargo' : 'berth'));
  const theme = LABEL_THEME_BY_KIND[kindKey] ?? (isGate ? LABEL_THEME_BY_KIND.main_gate : LABEL_THEME_BY_KIND.berth);
  return new Graphic({
    geometry: new Point({ longitude: center[0], latitude: center[1], spatialReference: { wkid: 4326 } }),
    attributes: { featureId: feature.id, landmarkLabel: text },
    symbol: {
      type: 'point-3d',
      verticalOffset: { screenLength: isTerminal ? 28 : 22, minWorldLength: 16, maxWorldLength: 75 },
      callout: {
        type: 'line',
        color: theme.stem,
        size: 1.4,
        border: { color: [255, 255, 255, 0.9] }
      },
      symbolLayers: [
        {
          type: 'icon',
          resource: { href: getPinIconHref(theme.iconKey, theme.bgHex, theme.accentHex) },
          size: isTerminal ? 21 : 19,
          anchor: 'bottom'
        },
        {
          type: 'text',
          text,
          size: 8,
          material: { color: [255, 255, 255, 1] },
          halo: { color: theme.bg, size: 0.7 },
          background: { color: theme.bg },
          font: { family: 'Segoe UI, Tahoma, Arial', weight: 'bold' },
          verticalAlignment: 'bottom',
          yoffset: 20
        }
      ]
    } as any
  });
}

// Batched local-metre geometry: one selectable mesh per asset, including its fittings.
type V3 = [number, number, number];
function assetMeshBuilder(center: XY) {
  const positions: number[] = [], components: any[] = [];
  const lonScale = 111320 * Math.cos(center[1] * Math.PI / 180);
  function part(vertices: V3[], faces: number[], color: number[]) {
    const offset = positions.length / 3;
    vertices.forEach(([x,y,z]) => positions.push(center[0] + x / lonScale, center[1] + y / 110540, z));
    components.push({ faces: new Uint32Array(faces.map(i => i + offset)), material: { color, doubleSided: true } });
  }
  function beam(a: V3, b: V3, width: number, color: number[], depth = width) {
    const d = b.map((v,i) => v-a[i]); const len = Math.hypot(...d) || 1;
    const n = d.map(v=>v/len); const side: V3 = Math.abs(n[2]) > .95 ? [1,0,0] : [-n[1],n[0],0];
    const sl = Math.hypot(...side); const u = side.map(v=>v/sl*width/2);
    const v = [n[1]*u[2]-n[2]*u[1], n[2]*u[0]-n[0]*u[2], n[0]*u[1]-n[1]*u[0]].map(x=>x/width*depth);
    const verts: V3[]=[];
    for (const end of [a,b]) for(const [su,sv] of [[-1,-1],[1,-1],[1,1],[-1,1]]) verts.push(end.map((x,i)=>x+su*u[i]+sv*v[i]) as V3);
    part(verts,[0,2,1,0,3,2,4,5,6,4,6,7,0,1,5,0,5,4,1,2,6,1,6,5,2,3,7,2,7,6,3,0,4,3,4,7],color);
  }
  function cylinder(x:number,y:number,z:number,r:number,h:number,color:number[],segments=28,topRadius=r) {
    const verts: V3[]=[]; const faces:number[]=[];
    for(let j=0;j<2;j++) for(let i=0;i<segments;i++){ const a=i*Math.PI*2/segments; const rad=j?topRadius:r; verts.push([x+Math.cos(a)*rad,y+Math.sin(a)*rad,z+j*h]); }
    verts.push([x,y,z],[x,y,z+h]);
    for(let i=0;i<segments;i++){const k=(i+1)%segments; faces.push(i,k,segments+k,i,segments+k,segments+i,segments*2,k,i,segments*2+1,segments+i,segments+k);}
    part(verts,faces,color);
  }
  function mesh() {
    // A material component is a draw call. Merge every repeated steel/paint
    // fitting into one component rather than one pass per beam or ladder rung.
    const batches=new Map<string,{faces:number[];material:any}>();
    for(const component of components){
      const key=JSON.stringify(component.material);
      let batch=batches.get(key);if(!batch){batch={faces:[],material:component.material};batches.set(key,batch);}
      for(const face of component.faces)batch.faces.push(face);
    }
    return new Mesh({spatialReference:{wkid:4326},vertexAttributes:{position:new Float64Array(positions)},components:[...batches.values()].map(b=>({faces:new Uint32Array(b.faces),material:b.material}))});
  }
  return {part,beam,cylinder,mesh};
}
function industrialAssetMesh(feature: PortFeature, profile: SymbolProfile, center: XY, quality: QualityMode) {
  const b = assetMeshBuilder(center); const h=profile.height; const steel=[181,191,195,1], dark=[54,65,70,1], paint=[220,153,48,1];
  const detailed=quality==='full';
  if(feature.properties.layer==='TerminalEquipment') {
    const span=clamp(profile.radius*2.4,18,32), rail=span*.45, boom=span*1.65;
    for(const x of [-span/2,span/2]) for(const y of [-rail/2,rail/2]) {
      b.beam([x,y,1],[x*.8,y*.8,h*.73],1.15,paint);
      b.beam([x-2,y,.8],[x+2,y,.8],1.6,dark,2);
      if(detailed) for(const dx of [-1.4,1.4]) b.cylinder(x+dx,y,.1,.65,.9,dark,10);
    }
    for(const y of [-rail*.4,rail*.4]) {
      b.beam([-span*.4,y,h*.73],[span*.4,y,h*.73],1.5,paint);
      b.beam([-span*.55,y,h*.78],[boom,y,h*.78],1,paint);
      b.beam([-span*.55,y,h*.9],[boom,y,h*.9],.65,paint);
      for(let x=-span*.5;x<boom;x+=5) b.beam([x,y,h*.78],[Math.min(x+5,boom),y,h*.9],.24,paint);
    }
    b.beam([0,-rail*.4,h*.73],[0,rail*.4,h*.73],1.8,paint);
    b.beam([span*.35,0,h*.73],[span*.35,0,h*.73+2.8],3.2,[49,83,104,1],3.4);
    b.beam([0,0,h*.86],[0,0,h*1.15],.7,paint);
    b.beam([0,0,h*1.15],[boom,0,h*.86],.18,steel);
    for(const y of [-1.4,1.4]) b.beam([boom*.72,y,h*.8],[boom*.72,y,h*.26],.11,dark);
    b.beam([boom*.72,-2,h*.26],[boom*.72,2,h*.26],.55,paint);
  } else {
    const r=Math.max(2,profile.radius/2), seg=detailed?48:32;
    b.cylinder(0,0,.1,r*1.08,.65,[123,130,128,1],seg);
    b.cylinder(0,0,.75,r,h-.75,[218,224,223,1],seg);
    for(const z of [h*.25,h*.5,h*.75,h-.15]) b.cylinder(0,0,z,r*1.013,.18,[151,166,168,1],seg);
    b.cylinder(0,0,h,r,Math.max(.9,r*.13),[235,238,233,1],seg,r*.12);
    b.cylinder(0,0,h+Math.max(.9,r*.13),Math.max(.45,r*.1),.45,dark,12);
    // Access ladder, safety cage and pipe manifold; naturally readable at close range.
    for(const y of [-.55,.55]) b.beam([r+.3,y,.7],[r+.3,y,h+.8],.1,dark);
    for(let z=1;z<h+.5;z+=.75) b.beam([r+.3,-.55,z],[r+.3,.55,z],.08,dark);
    b.beam([-r*.6,-r*.8,1],[-r*.6,-r*1.4,1],.35,steel);
    b.beam([-r*.6,-r*1.4,1],[-r*.6,-r*1.4,.2],.35,steel);
    if(detailed) for(let i=0;i<12;i++){const a=i*Math.PI/6;b.beam([Math.cos(a)*r,Math.sin(a)*r,h],[Math.cos(a)*r,Math.sin(a)*r,h+1],.07,dark);b.beam([Math.cos(a)*r,Math.sin(a)*r,h+1],[Math.cos(a+Math.PI/6)*r,Math.sin(a+Math.PI/6)*r,h+1],.07,dark);}
  }
  return b.mesh();
}
function industrialGraphic(feature:PortFeature, profile:SymbolProfile, center:XY, quality:QualityMode, attributes:any) {
  return new Graphic({geometry:cachedDetailedMesh(feature,`industrial:${quality}:${profile.height}:${profile.radius}:${profile.color.join()}`,()=>industrialAssetMesh(feature,profile,center,quality)),attributes,symbol:{type:'mesh-3d',symbolLayers:[{type:'fill'}]} as any});
}

function pointSymbol(feature: PortFeature, profile: SymbolProfile): any {
  const layer = feature.properties.layer;
  const baseLayer: any = {
    type: 'object',
    resource: { primitive: profile.primitive },
    width: Math.max(3, profile.radius),
    depth: Math.max(3, profile.radius),
    height: profile.height,
    anchor: 'bottom',
    material: { color: profile.color }
  };
  if (profile.edgeSize > 0) baseLayer.edges = { type: 'solid', color: profile.outline, size: profile.edgeSize };

  const isSilo = layer === 'StorageYards' && propText(feature, 'storage_type') === 'silo';
  const capHeight = isSilo ? 1.8 : 0.75;
  const capLayer: any = {
    type: 'object',
    resource: { primitive: isSilo ? 'cone' : 'cylinder' },
    width: Math.max(3, profile.radius * (isSilo ? 0.98 : 0.94)),
    depth: Math.max(3, profile.radius * (isSilo ? 0.98 : 0.94)),
    height: capHeight,
    anchor: 'relative',
    anchorPosition: { x: 0, y: 0, z: -0.5 - profile.height / capHeight },
    material: { color: profile.roof }
  };
  if (profile.edgeSize > 0) capLayer.edges = { type: 'solid', color: brighten(profile.outline, 20), size: Math.max(0.3, profile.edgeSize * 0.5) };

  if (layer === 'TerminalEquipment') {
    const mastHeight = profile.height;
    const boomHeight = 3.2;
    baseLayer.width = Math.max(3.2, profile.radius * 0.38);
    baseLayer.depth = Math.max(3.2, profile.radius * 0.38);
    baseLayer.resource = { primitive: 'cube' };
    const boomLayer: any = {
      type: 'object',
      resource: { primitive: 'cube' },
      width: Math.max(22, profile.radius * 3.2),
      depth: Math.max(3.2, profile.radius * 0.42),
      height: boomHeight,
      anchor: 'relative',
      anchorPosition: { x: 0.34, y: 0, z: -0.5 - mastHeight / boomHeight },
      material: { color: profile.roof },
      edges: { type: 'solid', color: profile.outline, size: 0.75 }
    };
    const cabHeight = 6;
    const cabLayer: any = {
      type: 'object',
      resource: { primitive: 'cube' },
      width: Math.max(7, profile.radius * 0.85),
      depth: Math.max(6, profile.radius * 0.72),
      height: cabHeight,
      anchor: 'relative',
      anchorPosition: { x: 0, y: 0, z: -0.5 - mastHeight * 0.72 / cabHeight },
      material: { color: [255, 209, 92, 1] },
      edges: { type: 'solid', color: profile.outline, size: 0.65 }
    };
    return { type: 'point-3d', symbolLayers: [baseLayer, boomLayer, cabLayer] };
  }

  if (layer === 'Gates') {
    baseLayer.width = Math.max(12, profile.radius * 1.55);
    baseLayer.depth = Math.max(4, profile.radius * 0.38);
    const beamHeight = 3;
    const beamLayer: any = {
      ...capLayer,
      resource: { primitive: 'cube' },
      width: Math.max(18, profile.radius * 2.2),
      depth: Math.max(4, profile.radius * 0.42),
      height: beamHeight,
      anchorPosition: { x: 0, y: 0, z: -0.5 - profile.height / beamHeight }
    };
    return { type: 'point-3d', symbolLayers: [baseLayer, beamLayer] };
  }

  const needsCap = layer === 'Tanks' || (layer === 'StorageYards' && ['tank', 'silo'].includes(propText(feature, 'storage_type')));
  return {
    type: 'point-3d',
    symbolLayers: needsCap ? [baseLayer, capLayer] : [baseLayer]
  };
}

function highlightSymbol(feature: PortFeature, geometryType: string = feature.geometry.type): any {
  const kind = geometryType.toLowerCase();
  if(kind==='mesh')return {type:'mesh-3d',symbolLayers:[{type:'fill',material:{color:[65,221,171,.28]},edges:{type:'solid',color:[255,224,90,1],size:1.8}}]};
  if (kind.includes('line')) {
    return {
      type: 'line-3d',
      symbolLayers: [
        { type: 'line', size: 15, material: { color: [50, 255, 198, 0.36] }, cap: 'round', join: 'round' },
        { type: 'line', size: 8, material: { color: [255, 247, 120, 1] }, cap: 'round', join: 'round' }
      ]
    };
  }
  if (kind.includes('point')) {
    const radius = radiusForFeature(feature) + 5;
    return {
      type: 'point-3d',
      symbolLayers: [
        { type: 'object', resource: { primitive: 'sphere' }, width: radius * 1.9, depth: radius * 1.9, height: radius * 1.9, material: { color: [50, 255, 198, 0.3] } },
        { type: 'object', resource: { primitive: 'sphere' }, width: radius, depth: radius, height: radius, material: { color: [255, 236, 90, 0.94] } }
      ]
    };
  }
  return {
    type: 'polygon-3d',
    symbolLayers: [
      {
        type: 'extrude',
        size: Math.max(2, heightForFeature(feature, 'compare') + 4),
        material: { color: [50, 255, 198, 0.24] },
        edges: { type: 'solid', color: [50, 255, 198, 1], size: 2.4 }
      },
      {
        type: 'extrude',
        size: Math.max(2, heightForFeature(feature, 'compare') + 1),
        material: { color: [255, 231, 92, 0.34] },
        edges: { type: 'solid', color: [255, 247, 150, 1], size: 1.35 }
      }
    ]
  };
}

function createGraphics(features: PortFeature[], td: (value: unknown, fallback?: unknown) => string, yearMode: YearMode, quality: QualityMode) {
  let objectId = 1;
  const polygons: Graphic[] = [];
  const lines: Graphic[] = [];
  const points: Graphic[] = [];
  const lookup = new Map<number, PortFeature>();
  const symbolCache = new Map<string, any>();

  const cachedPolygonSymbol = (feature: PortFeature, profile: SymbolProfile) => {
    const isFlat = contextLayers.has(feature.properties.layer) || feature.properties.layer === 'Terminals' || feature.properties.layer === 'ParkingAreas' || feature.properties.layer === 'StorageYards';
    const h = isFlat ? 0 : Math.round(profile.height);
    const key = `poly:${isFlat ? 'f' : 'e'}:${h}:${profile.color.join(',')}:${profile.outline.join(',')}:${profile.edgeSize.toFixed(1)}`;
    let sym = symbolCache.get(key);
    if (!sym) {
      sym = polygonSymbol(feature, { ...profile, height: h || profile.height });
      symbolCache.set(key, sym);
    }
    return sym;
  };

  const cachedLineSymbol = (feature: PortFeature, profile: SymbolProfile) => {
    const roadClass = feature.properties.layer === 'Roads' ? propText(feature, 'road_class') : '';
    const key = `line:${feature.properties.layer}:${roadClass}:${profile.lineWidth.toFixed(1)}:${profile.color.join(',')}:${quality}`;
    let sym = symbolCache.get(key);
    if (!sym) {
      sym = lineSymbol(feature, profile, quality);
      symbolCache.set(key, sym);
    }
    return sym;
  };

  let texturedCount = 0;
  const maxTextured = quality === 'fast' ? 120 : quality === 'full' ? 1500 : 550;
  const labels: Graphic[] = [];
  const labelCenters: XY[] = [];
  for (const feature of features) {
    const labelGraphic = landmarkLabelGraphic(feature, td);
    if (labelGraphic && labels.length < 24) {
      const pt = labelGraphic.geometry as Point;
      const x = pt.longitude ?? 0;
      const y = pt.latitude ?? 0;
      const tooClose = labelCenters.some(([lx, ly]) => Math.hypot(x - lx, y - ly) < 0.0012);
      if (!tooClose) {
        labelCenters.push([x, y]);
        labels.push(labelGraphic);
      }
    }
    const profile = profileForFeature(feature, yearMode, quality);
    if (feature.geometry.type.includes('Polygon')) {
      const rings = ringParts(feature);
      if (!rings.length) continue;
      const id = objectId++;
      lookup.set(id, feature);
      if (renderPolygonAsObject(feature)) {
        const center = centerOfFeature(feature);
        if (!center) continue;
        points.push(quality !== 'fast' && feature.properties.layer === 'Tanks' ? industrialGraphic(feature, profile, center, quality, attributesFor(feature,id,td,profile)) : new Graphic({
          geometry: new Point({ longitude: center[0], latitude: center[1], spatialReference: { wkid: 4326 } }),
          attributes: attributesFor(feature, id, td, profile),
          symbol: pointSymbol(feature, profile)
        }));
        continue;
      }
      const layerName = feature.properties.layer;
      const isWarehouseYard = layerName === 'StorageYards' && propText(feature, 'storage_type') === 'warehouse';
      const isTexturedBuilding = texturedCount < maxTextured
        && (layerName === 'AdministrativeBuildings'
          || layerName === 'Warehouses'
          || isWarehouseYard);
      if (isTexturedBuilding) {
        texturedCount++;
        const hash = stableHash(assetKey(feature));
        const facadeKind: FacadeKind = (layerName === 'Warehouses' || isWarehouseYard)
          ? 'warehouse'
          : hash % 3 === 0 ? 'glass' : hash % 3 === 1 ? 'brick' : 'sandstone';
        polygons.push(new Graphic({
          geometry: cachedDetailedMesh(feature,`building:${profile.height}:${facadeKind}:${profile.roof.join()}`,()=>createExtrudedBuildingMesh(rings, profile.height, facadeKind, profile.roof)),
          attributes: attributesFor(feature, id, td, profile),
          symbol: {
            type: 'mesh-3d',
            symbolLayers: [{
              type: 'fill',
              edges: undefined
            }]
          } as any
        }));
      } else if (layerName === 'StorageYards' && propText(feature, 'storage_type') === 'container_yard') {
        polygons.push(new Graphic({
          geometry: new Polygon({ rings, spatialReference: { wkid: 4326 } }),
          attributes: attributesFor(feature, id, td, profile),
          symbol: {
            type: 'polygon-3d',
            symbolLayers: [{
              type: 'fill',
              material: { color: [144, 154, 164, 1] },
              outline: { color: [52, 68, 84, 0.95], size: 0.9 }
            }]
          } as any
        }));
      } else {
        polygons.push(new Graphic({
          geometry: new Polygon({ rings, spatialReference: { wkid: 4326 } }),
          attributes: attributesFor(feature, id, td, profile),
          symbol: cachedPolygonSymbol(feature, profile)
        }));
      }
    } else if (feature.geometry.type.includes('LineString')) {
      const sym = cachedLineSymbol(feature, profile);
      for (const paths of lineParts(feature)) {
        if (!paths.length) continue;
        const id = objectId++;
        lookup.set(id, feature);
        if(feature.properties.layer==='Roads') {
          lines.push(new Graphic({geometry:cachedDetailedMesh(feature,`road:${paths.length}:${paths[0]?.join()}:${paths[paths.length-1]?.join()}`,()=>roadMesh(paths,feature.properties.subtype_code,feature.id)),attributes:attributesFor(feature,id,td,profile),symbol:{type:'mesh-3d',symbolLayers:[{type:'fill'}]} as any}));
          continue;
        }
        if(feature.properties.layer==='Railways'){
          const attributes=attributesFor(feature,id,td,profile);
          lines.push(new Graphic({geometry:cachedDetailedMesh(feature,`rail-v1:${paths.length}:${paths[0]?.join()}:${paths[paths.length-1]?.join()}`,()=>railwayMesh(paths)),attributes,symbol:{type:'mesh-3d',symbolLayers:[{type:'fill'}]} as any}));
          lines.push(new Graphic({geometry:new Polyline({paths:[paths.map(p=>[p[0],p[1],2.5])],hasZ:true,spatialReference:{wkid:4326}}),attributes:{...attributes,railOverview:true},symbol:sym}));
          continue;
        }
        lines.push(new Graphic({
          geometry: new Polyline({ paths: [paths], spatialReference: { wkid: 4326 } }),
          attributes: attributesFor(feature, id, td, profile),
          symbol: sym
        }));
      }
    } else if (feature.geometry.type.includes('Point')) {
      for (const [longitude, latitude] of pointParts(feature)) {
        const id = objectId++;
        lookup.set(id, feature);
        points.push(quality !== 'fast' && ['Tanks','TerminalEquipment'].includes(feature.properties.layer) ? industrialGraphic(feature,profile,[longitude,latitude],quality,attributesFor(feature,id,td,profile)) : new Graphic({
          geometry: new Point({ longitude, latitude, spatialReference: { wkid: 4326 } }),
          attributes: attributesFor(feature, id, td, profile),
          symbol: pointSymbol(feature, profile)
        }));
      }
    }
  }
  return { polygons, lines, points, labels, lookup };
}

function layerTitle(spec: LayerSpec, td: (value: unknown, fallback?: unknown) => string) {
  return spec.layerIds.length === 1 ? td(spec.layerIds[0], spec.title) : spec.title;
}

function sourceForSpec(spec: LayerSpec, graphics: Graphic[]) {
  const ids = new Set(spec.layerIds);
  return graphics.filter((graphic) => ids.has(String(graphic.attributes?.layer)));
}

// Flat source surfaces are static geometry, not repeatedly rasterized terrain decals.
// Fill triangles and every ring edge remain, including holes and multipart outlines.
function staticSurfaceGraphic(graphic:Graphic):Graphic {
  if(graphic.geometry?.type!=='polygon')return graphic;
  const symbolLayer=(graphic.symbol as any)?.symbolLayers?.getItemAt(0);
  if(symbolLayer?.type!=='fill')return graphic;
  const polygon=graphic.geometry as Polygon,fill=symbolLayer.material?.color,outline=symbolLayer.outline;
  const z=graphic.attributes.layer==='FunctionalZones'?.04:graphic.attributes.layer==='LandParcels'?.08:graphic.attributes.layer==='Terminals'?.12:.18;
  const position:number[]=[],colors:number[]=[],faces:number[]=[];
  const rgba=(c:any)=>c?[c.r,c.g,c.b,Math.round((c.a??1)*255)]:[255,255,255,255];
  if(fill && fill.a>0){
    const flat=Mesh.createFromPolygon(polygon),p=flat.vertexAttributes.position,col=rgba(fill);
    for(let i=0;i<p.length;i+=3){position.push(p[i],p[i+1],z);colors.push(...col);}
    for(const component of flat.components??[])for(const index of component.faces??[])faces.push(index);
  }
  if(outline?.color){
    const col=rgba(outline.color),half=Math.max(.2,Number(outline.size)||.5)*.5;
    for(const ring of polygon.rings)for(let i=1;i<ring.length;i++){
      const a=ring[i-1],b=ring[i],mx=111320*Math.cos(a[1]*Math.PI/180),dx=(b[0]-a[0])*mx,dy=(b[1]-a[1])*110540,len=Math.hypot(dx,dy);if(len<.01)continue;
      const ox=-dy/len*half/mx,oy=dx/len*half/110540,n=position.length/3;
      position.push(a[0]+ox,a[1]+oy,z+.015,a[0]-ox,a[1]-oy,z+.015,b[0]-ox,b[1]-oy,z+.015,b[0]+ox,b[1]+oy,z+.015);
      for(let j=0;j<4;j++)colors.push(...col);faces.push(n,n+1,n+2,n,n+2,n+3);
    }
  }
  if(!faces.length)return graphic;
  return new Graphic({geometry:new Mesh({spatialReference:{wkid:4326},vertexAttributes:{position:new Float64Array(position),color:new Uint8Array(colors)},components:[{faces:new Uint32Array(faces),material:{color:[255,255,255,1],doubleSided:true}}]}),symbol:{type:'mesh-3d',symbolLayers:[{type:'fill'}]} as any,attributes:graphic.attributes});
}

function staticPrimitiveGraphic(graphic:Graphic):Graphic {
  if(graphic.geometry?.type!=='point')return graphic;
  const layers=(graphic.symbol as any)?.symbolLayers;if(!layers?.length||layers.some((l:any)=>l.type!=='object'||!l.resource?.primitive))return graphic;
  const pt=graphic.geometry as Point,lon=pt.longitude??pt.x,lat=pt.latitude??pt.y,mx=111320*Math.cos(lat*Math.PI/180);
  const position:number[]=[],faces:number[]=[],color:number[]=[];
  for(const layer of layers){
    const w=Number(layer.width)||1,d=Number(layer.depth)||w,h=Number(layer.height)||1,anchor=layer.anchorPosition;
    const cx=anchor?-anchor.x*w:0,cy=anchor?-anchor.y*d:0,cz=layer.anchor==='bottom'?h/2:layer.anchor==='top'?-h/2:anchor?-anchor.z*h:0;
    const heading=(layer.heading??0)*Math.PI/180,cs=Math.cos(heading),sn=Math.sin(heading),material=layer.material?.color;
    const rgb=material?[material.r,material.g,material.b,Math.round((material.a??1)*255)]:[255,255,255,255];
    const add=(x:number,y:number,z:number)=>{const px=x+cx,py=y+cy;position.push(lon+(px*cs+py*sn)/mx,lat+(-px*sn+py*cs)/110540,(pt.z??0)+cz+z);color.push(...rgb)};
    const n=position.length/3,primitive=layer.resource.primitive;
    if(primitive==='cube'||primitive==='diamond'){
      for(const z of [-h/2,h/2])for(const [x,y] of [[-w/2,-d/2],[w/2,-d/2],[w/2,d/2],[-w/2,d/2]])add(x,y,z);
      faces.push(...[0,2,1,0,3,2,4,5,6,4,6,7,0,1,5,0,5,4,1,2,6,1,6,5,2,3,7,2,7,6,3,0,4,3,4,7].map(i=>n+i));
    }else if(primitive==='sphere'){
      const cols=24,rows=16;
      for(let r=0;r<=rows;r++){const p=-Math.PI/2+r*Math.PI/rows;for(let c=0;c<=cols;c++){const a=c*Math.PI*2/cols;add(Math.cos(p)*Math.cos(a)*w/2,Math.cos(p)*Math.sin(a)*d/2,Math.sin(p)*h/2)}}
      for(let r=0;r<rows;r++)for(let c=0;c<cols;c++){const a=n+r*(cols+1)+c,b=a+cols+1;faces.push(a,a+1,b+1,a,b+1,b)}
    }else{
      const count=32;
      for(let r=0;r<2;r++)for(let c=0;c<count;c++){const a=c*Math.PI*2/count,k=primitive==='cone'&&r===1?0:1;add(Math.cos(a)*w/2*k,Math.sin(a)*d/2*k,(r-.5)*h)}
      add(0,0,-h/2);add(0,0,h/2);
      for(let c=0;c<count;c++){const next=(c+1)%count;faces.push(n+c,n+next,n+count+next,n+c,n+count+next,n+count+c,n+count*2,n+next,n+c,n+count*2+1,n+count+c,n+count+next)}
    }
  }
  return new Graphic({geometry:new Mesh({spatialReference:{wkid:4326},vertexAttributes:{position:new Float64Array(position),color:new Uint8Array(color)},components:[{faces:new Uint32Array(faces),material:{color:[255,255,255,1],doubleSided:true}}]}),symbol:{type:'mesh-3d',symbolLayers:[{type:'fill'}]} as any,attributes:graphic.attributes});
}

const batchTextureIds=new WeakMap<object,number>();let nextBatchTextureId=1;
function batchStaticMeshes(graphics:Graphic[]):Graphic[]{
  const output:Graphic[]=[],buckets=new Map<string,Graphic[]>();
  for(const source of graphics){
    const graphic=staticPrimitiveGraphic(source);
    if(graphic.geometry?.type!=='mesh'){output.push(graphic);continue;}
    const mesh=graphic.geometry as Mesh,p=mesh.vertexAttributes.position;
    if(!p.length){output.push(graphic);continue;}
    const key=`${graphic.attributes.layer}:${graphic.attributes.year}:${Math.floor(p[0]*111320/2000)}:${Math.floor(p[1]*110540/2000)}`;
    const group=buckets.get(key)??[];group.push(graphic);buckets.set(key,group);
  }
  for(const bucket of buckets.values())for(let start=0;start<bucket.length;start+=128){
    const group=bucket.slice(start,start+128);if(group.length===1){output.push(group[0]);continue;}
    const meshes=group.map(g=>g.geometry as Mesh),vertexCount=meshes.reduce((n,m)=>n+m.vertexAttributes.position.length/3,0);
    const position=new Float64Array(vertexCount*3),uv=new Float32Array(vertexCount*2);
    const color=new Uint8Array(vertexCount*4);color.fill(255);
    const materials=new Map<string,{material:any;faces:number[]}>();let offset=0;
    for(const mesh of meshes){
      const va=mesh.vertexAttributes;position.set(va.position,offset*3);if(va.uv)uv.set(va.uv,offset*2);if(color&&va.color)color.set(va.color,offset*4);
      for(const component of mesh.components??[]){
        const material=component.material,texture=material?.colorTexture;let textureId=0;
        if(texture){if(!batchTextureIds.has(texture))batchTextureIds.set(texture,nextBatchTextureId++);textureId=batchTextureIds.get(texture)!;}
        const key=textureId?JSON.stringify(['texture',textureId,material?.color?.toJSON(),material?.doubleSided]):JSON.stringify(['solid',material?.doubleSided]);
        const batchMaterial=textureId?material:{color:[255,255,255,1],doubleSided:material?.doubleSided??true};
        let batch=materials.get(key);if(!batch){batch={material:batchMaterial,faces:[]};materials.set(key,batch);}
        const tint=material?.color;
        for(const face of component.faces??[]){
          batch.faces.push(face+offset);
          if(!textureId){
            const target=(face+offset)*4,source=face*4;
            color[target]=Math.round((va.color?.[source]??255)*(tint?.r??255)/255);
            color[target+1]=Math.round((va.color?.[source+1]??255)*(tint?.g??255)/255);
            color[target+2]=Math.round((va.color?.[source+2]??255)*(tint?.b??255)/255);
            color[target+3]=Math.round((va.color?.[source+3]??255)*(tint?.a??1));
          }
        }
      }
      offset+=va.position.length/3;
    }
    output.push(new Graphic({geometry:new Mesh({spatialReference:{wkid:4326},vertexAttributes:{position,uv,color},components:[...materials.values()].map(b=>({material:b.material,faces:new Uint32Array(b.faces)}))}),symbol:group[0].symbol,attributes:{...group[0].attributes,batchMembers:group.map(g=>Number(g.attributes.OBJECTID))}}));
  }
  return output.map(graphic=>{
    if(graphic.geometry?.type!=='mesh')return graphic;
    const mesh=graphic.geometry as Mesh,va=mesh.vertexAttributes,position=new Float64Array(va.position.length);
    for(let i=0;i<position.length;i+=3){const latitude=clamp(va.position[i+1],-85.05112878,85.05112878);position[i]=va.position[i]*Math.PI/180*6378137;position[i+1]=6378137*Math.log(Math.tan(Math.PI/4+latitude*Math.PI/360));position[i+2]=va.position[i+2];}
    return new Graphic({geometry:new Mesh({spatialReference:{wkid:3857},vertexAttributes:{position,uv:va.uv,color:va.color},components:mesh.components}),symbol:graphic.symbol,attributes:graphic.attributes});
  });
}

function createLayers(graphics: { polygons: Graphic[]; lines: Graphic[]; points: Graphic[]; labels: Graphic[] }, td: (value: unknown, fallback?: unknown) => string) {
  const layers: GraphicsLayer[] = [];
  for (const spec of layerSpecs) {
    const polygonSource = batchStaticMeshes(sourceForSpec(spec, graphics.polygons));
    const isWaterLayer = spec.layerIds.includes('WaterBasins') || spec.layerIds.includes('NavigationChannel');
    if (polygonSource.length) {
      layers.push(new GraphicsLayer({
        id: layerIdForSpec(spec, 'polygon'),
        title: layerTitle(spec, td),
        graphics: polygonSource,
        elevationInfo: isWaterLayer ? { mode: 'relative-to-ground', offset: 0.2 } : { mode: 'on-the-ground' }
      }));
    }
    const rawLines=sourceForSpec(spec,graphics.lines),overview=rawLines.filter(g=>g.attributes?.railOverview),lineSource=batchStaticMeshes(rawLines.filter(g=>!g.attributes?.railOverview));
    if (lineSource.length) layers.push(new GraphicsLayer({ id: layerIdForSpec(spec, 'line'), title: layerTitle(spec, td), graphics: lineSource, elevationInfo: { mode: 'relative-to-ground', offset: 0.75 } }));
    if(overview.length)layers.push(new GraphicsLayer({id:layerIdForSpec(spec,'line')+':overview',title:layerTitle(spec,td),listMode:'hide',graphics:overview,maxScale:1800,elevationInfo:{mode:'relative-to-ground',offset:.75}}));
    const pointSource = batchStaticMeshes(sourceForSpec(spec, graphics.points));
    if (pointSource.length) layers.push(new GraphicsLayer({ id: layerIdForSpec(spec, 'point'), title: layerTitle(spec, td), graphics: pointSource, elevationInfo: { mode: 'relative-to-ground' } }));
  }
  if (graphics.labels.length) {
    layers.push(new GraphicsLayer({ id: 'landmark-labels', title: 'Labels', listMode: 'hide', graphics: graphics.labels, elevationInfo: { mode: 'relative-to-ground', offset: 4 } }));
  }
  return layers;
}

function applyNavigationLayerVisibility(layers: GraphicsLayer[], _moving: boolean) {
  for (const layer of layers) {
    // Rendering quality drops while moving, but landmarks must never disappear.
    if (layer.id !== 'landmark-labels') layer.visible = true;
  }
}

function layerIdsForGraphicsLayer(layer: GraphicsLayer) {
  return String(layer.id ?? '').split(':')[1]?.split('|') ?? [];
}

function applyTourLayerVisibility(layers: GraphicsLayer[], stop: TourStop | null) {
  if (!stop) {
    applyNavigationLayerVisibility(layers, false);
    return;
  }
  const active = new Set(stop.features.map((feature) => feature.properties.layer));
  const context = new Set(['PortBoundary', 'FunctionalZones', 'LandParcels', 'Roads', 'Railways', 'Berths', 'QuayWalls']);
  for (const layer of layers) {
    const ids = layerIdsForGraphicsLayer(layer);
    layer.visible = ids.some((id) => active.has(id) || context.has(id));
  }
}

function applyScenePerformance(view: SceneView, quality: QualityMode, moving = false) {
  const profile=qualityProfileFor(quality,moving);
  if(view.qualityProfile!==profile)view.qualityProfile=profile;
  // Geometry is always detailed; expensive sun shadow passes stay disabled.
}

function treeSymbol(scale = 1): any {
  const trunkH = 3.2 * scale;
  const crownH = 5.8 * scale;
  const crownW = 5.6 * scale;
  return {
    type: 'point-3d',
    symbolLayers: [
      {
        type: 'object',
        resource: { primitive: 'cylinder' },
        width: 0.72 * scale,
        depth: 0.72 * scale,
        height: trunkH,
        anchor: 'bottom',
        material: { color: [98, 68, 42, 1] }
      },
      {
        type: 'object',
        resource: { primitive: 'sphere' },
        width: crownW,
        depth: crownW,
        height: crownH,
        anchor: 'relative',
        anchorPosition: { x: 0, y: 0, z: -0.5 - trunkH / crownH },
        material: { color: [62, 126, 48, 1] }
      },
      {
        type: 'object',
        resource: { primitive: 'sphere' },
        width: crownW * 0.72,
        depth: crownW * 0.72,
        height: crownH * 0.68,
        anchor: 'relative',
        anchorPosition: { x: 0, y: 0, z: -0.95 - trunkH / (crownH * 0.68) },
        material: { color: [84, 150, 62, 1] }
      }
    ]
  };
}

type FacadeKind = 'brick' | 'glass' | 'sandstone' | 'warehouse' | 'container';

const facadeTextureCache = new Map<FacadeKind, MeshTexture>();

function getFacadeTexture(kind: FacadeKind): MeshTexture {
  const cached = facadeTextureCache.get(kind);
  if (cached) return cached;
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  if (kind === 'brick' || kind === 'sandstone') {
    const base = kind === 'brick' ? '#9e4c38' : '#dcd3c3';
    const band = kind === 'brick' ? '#7a3728' : '#b7ac99';
    const trim = kind === 'brick' ? '#cbd5e1' : '#948876';
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, 256, 256);

    // Subtle masonry courses
    ctx.fillStyle = 'rgba(0,0,0,0.06)';
    for (let y = 0; y < 256; y += 8) ctx.fillRect(0, y, 256, 1);

    // Top parapet cornice
    ctx.fillStyle = trim;
    ctx.fillRect(0, 0, 256, 10);

    // Upper 3 office floors with recessed windows & reflections
    for (let row = 0; row < 3; row++) {
      const y = row * 60 + 12;
      ctx.fillStyle = band;
      ctx.fillRect(0, y, 256, 6);
      for (let col = 0; col < 4; col++) {
        const x = col * 64 + 10;
        ctx.fillStyle = '#1e293b';
        ctx.fillRect(x, y + 10, 44, 42);
        const grad = ctx.createLinearGradient(x, y + 10, x + 44, y + 52);
        grad.addColorStop(0, '#7ab0d8');
        grad.addColorStop(0.55, '#3b6d96');
        grad.addColorStop(1, '#1e3a56');
        ctx.fillStyle = grad;
        ctx.fillRect(x + 3, y + 13, 38, 36);
        // Window mullion + sill
        ctx.fillStyle = '#334155';
        ctx.fillRect(x + 21, y + 13, 2, 36);
        ctx.fillStyle = trim;
        ctx.fillRect(x - 2, y + 52, 48, 4);
      }
    }

    // Ground floor lobby & glazed entrance arcade
    ctx.fillStyle = band;
    ctx.fillRect(0, 192, 256, 8);
    ctx.fillStyle = '#334155';
    ctx.fillRect(0, 200, 256, 56);
    for (let col = 0; col < 4; col++) {
      const x = col * 64 + 8;
      ctx.fillStyle = '#6ea4cc';
      ctx.fillRect(x, 206, 48, 50);
      ctx.fillStyle = 'rgba(255,255,255,0.22)';
      ctx.fillRect(x + 3, 208, 16, 46);
    }
    ctx.fillStyle = '#1b3856';
    ctx.fillRect(0, 198, 256, 6);
  } else if (kind === 'glass') {
    ctx.fillStyle = '#1b3248';
    ctx.fillRect(0, 0, 256, 256);
    for (let row = 0; row < 4; row++) {
      const y = row * 64;
      ctx.fillStyle = '#476582';
      ctx.fillRect(0, y, 256, 8);
      ctx.fillStyle = '#94a3b8';
      ctx.fillRect(0, y + 8, 256, 2);
      for (let col = 0; col < 4; col++) {
        const x = col * 64 + 3;
        const grad = ctx.createLinearGradient(x, y + 10, x + 58, y + 60);
        grad.addColorStop(0, (row + col) % 2 === 0 ? '#74aed9' : '#538bb8');
        grad.addColorStop(1, '#264d73');
        ctx.fillStyle = grad;
        ctx.fillRect(x, y + 10, 58, 50);
        ctx.fillStyle = 'rgba(255,255,255,0.2)';
        ctx.beginPath();
        ctx.moveTo(x, y + 10);
        ctx.lineTo(x + 24, y + 10);
        ctx.lineTo(x + 8, y + 60);
        ctx.lineTo(x, y + 60);
        ctx.closePath();
        ctx.fill();
      }
    }
  } else if (kind === 'warehouse') {
    ctx.fillStyle = '#b4bfc9';
    ctx.fillRect(0, 0, 256, 256);
    for (let x = 0; x < 256; x += 8) {
      ctx.fillStyle = x % 16 === 0 ? '#9aa6b4' : '#c6d0da';
      ctx.fillRect(x, 0, 4, 256);
    }
    // Corporate navy fascia band & clerestory windows
    ctx.fillStyle = '#1b3856';
    ctx.fillRect(0, 0, 256, 14);
    ctx.fillStyle = '#2c3e50';
    ctx.fillRect(0, 28, 256, 24);
    ctx.fillStyle = '#6da2cb';
    for (let x = 12; x < 256; x += 40) ctx.fillRect(x, 32, 28, 16);
    // Concrete plinth & rolling loading bay doors
    ctx.fillStyle = '#64748b';
    ctx.fillRect(0, 244, 256, 12);
    for (let x = 16; x < 256; x += 80) {
      ctx.fillStyle = '#334155';
      ctx.fillRect(x, 156, 52, 100);
      ctx.fillStyle = '#475569';
      ctx.fillRect(x + 4, 162, 44, 94);
      ctx.fillStyle = 'rgba(255,255,255,0.12)';
      for (let ry = 170; ry < 250; ry += 12) ctx.fillRect(x + 4, ry, 44, 2);
      ctx.fillStyle = '#e09a2b';
      ctx.fillRect(x - 4, 238, 4, 18);
      ctx.fillRect(x + 52, 238, 4, 18);
    }
  } else {
    const colors = ['#c4512b', '#2668a8', '#2a8560', '#c48f2b'];
    for (let row = 0; row < 4; row++) {
      ctx.fillStyle = colors[row % colors.length];
      ctx.fillRect(0, row * 64, 256, 60);
      ctx.fillStyle = 'rgba(0,0,0,0.22)';
      ctx.fillRect(0, row * 64 + 60, 256, 4);
      for (let x = 8; x < 256; x += 16) {
        ctx.fillStyle = 'rgba(255,255,255,0.12)';
        ctx.fillRect(x, row * 64 + 4, 6, 52);
      }
    }
  }

  const tex = new MeshTexture({ url: canvas.toDataURL('image/png'), wrap: 'repeat' });
  facadeTextureCache.set(kind, tex);
  return tex;
}

function createExtrudedBuildingMesh(
  rings: number[][][],
  height: number,
  facadeKind: FacadeKind,
  roofColor: [number, number, number, number]
): Mesh {
  const polygon = new Polygon({ rings, spatialReference: { wkid: 4326 } });
  const roofMesh = Mesh.createFromPolygon(polygon, {
    material: { color: roofColor }
  });
  const roofPos = roofMesh.vertexAttributes.position;
  for (let i = 2; i < roofPos.length; i += 3) {
    roofPos[i] = height;
  }

  const wallPositions: number[] = [];
  const wallUvs: number[] = [];
  const wallFaces: number[] = [];
  let vIdx = 0;

  for (const ring of rings) {
    for (let i = 0; i < ring.length - 1; i++) {
      const p0 = ring[i];
      const p1 = ring[i + 1];
      if (!p0 || !p1) continue;
      const latMid = (p0[1] + p1[1]) * 0.5;
      const dx = (p1[0] - p0[0]) * 111_320 * Math.cos(latMid * Math.PI / 180);
      const dy = (p1[1] - p0[1]) * 110_540;
      const segLen = Math.hypot(dx, dy);
      if (segLen < 0.2) continue;
      const uRep = Math.max(.25, segLen / (facadeKind === 'warehouse' ? 24 : 16));
      const vRep = facadeKind === 'warehouse' ? 1 : Math.max(.25, height / 14);

      wallPositions.push(
        p0[0], p0[1], 0,
        p1[0], p1[1], 0,
        p1[0], p1[1], height,
        p0[0], p0[1], height
      );
      wallUvs.push(
        0, vRep,
        uRep, vRep,
        uRep, 0,
        0, 0
      );
      wallFaces.push(vIdx, vIdx + 1, vIdx + 2, vIdx, vIdx + 2, vIdx + 3);
      vIdx += 4;
    }
  }

  const roofCount = roofPos.length / 3;
  const roofFaces = roofMesh.components?.[0]?.faces ?? new Uint32Array(0);
  const allPos = new Float64Array(roofPos.length + wallPositions.length);
  allPos.set(roofPos, 0);
  allPos.set(wallPositions, roofPos.length);

  const roofUv = roofMesh.vertexAttributes.uv ?? new Float32Array(roofCount * 2);
  const allUv = new Float32Array(roofUv.length + wallUvs.length);
  allUv.set(roofUv, 0);
  allUv.set(wallUvs, roofUv.length);

  const shiftedWallFaces = new Uint32Array(wallFaces.length);
  for (let i = 0; i < wallFaces.length; i++) shiftedWallFaces[i] = wallFaces[i] + roofCount;

  const building = new Mesh({
    spatialReference: { wkid: 4326 },
    vertexAttributes: {
      position: allPos,
      uv: allUv
    },
    components: [
      {
        faces: roofFaces,
        material: { color: roofColor, doubleSided: true }
      },
      {
        faces: shiftedWallFaces,
        material: { colorTexture: getFacadeTexture(facadeKind), doubleSided: true }
      }
    ]
  });
  const ring=rings[0];
  if (!ring || ring.length<4) return building;
  const center:XY=[ring.slice(0,-1).reduce((sum,p)=>sum+p[0],0)/(ring.length-1),ring.slice(0,-1).reduce((sum,p)=>sum+p[1],0)/(ring.length-1)];
  const scale=111320*Math.cos(center[1]*Math.PI/180);
  const pts=ring.map(p=>[(p[0]-center[0])*scale,(p[1]-center[1])*110540]);
  let longest=0,angle=0;
  for(let i=0;i<pts.length-1;i++){const dx=pts[i+1][0]-pts[i][0],dy=pts[i+1][1]-pts[i][1];if(Math.hypot(dx,dy)>longest){longest=Math.hypot(dx,dy);angle=Math.atan2(dy,dx);}}
  const c=Math.cos(angle),sn=Math.sin(angle);
  const local=pts.map(([x,y])=>[x*c+y*sn,-x*sn+y*c]);
  const xs=local.map(p=>p[0]),ys=local.map(p=>p[1]);
  const xmin=Math.min(...xs),xmax=Math.max(...xs),ymin=Math.min(...ys),ymax=Math.max(...ys),mid=(ymin+ymax)/2;
  const roof=assetMeshBuilder(center);
  const P=(x:number,y:number,z:number):V3=>[x*c-y*sn,x*sn+y*c,z];
  if(facadeKind==='warehouse' && ring.length===5){
    const ridge=height+clamp((ymax-ymin)*.12,1.5,4.5);
    roof.part([P(xmin,ymin,height),P(xmax,ymin,height),P(xmax,mid,ridge),P(xmin,mid,ridge),P(xmin,ymax,height),P(xmax,ymax,height)],[0,1,2,0,2,3,3,2,5,3,5,4,0,3,4,1,5,2],[166,178,182,1]);
    const count=Math.min(18,Math.max(3,Math.floor((xmax-xmin)/7)));
    for(let i=0;i<=count;i++){const x=xmin+(xmax-xmin)*i/count;roof.beam(P(x,ymin,height+.08),P(x,mid,ridge+.08),.13,[122,139,145,1]);roof.beam(P(x,mid,ridge+.08),P(x,ymax,height+.08),.13,[122,139,145,1]);}
    roof.beam(P(xmin,mid,ridge+.1),P(xmax,mid,ridge+.1),.3,[218,223,218,1]);
    for(const x of [xmin*.5,xmax*.5]) roof.beam(P(x,mid,ridge),P(x,mid,ridge+1),1.2,[100,116,122,1],2.5);
  } else {
    // Low parapet and roof plant follow the actual footprint; no extraneous building envelope.
    for(let i=0;i<pts.length-1;i++) roof.beam([pts[i][0],pts[i][1],height+.3],[pts[i+1][0],pts[i+1][1],height+.3],.55,[193,193,181,1]);
    if(xmax-xmin>8 && ymax-ymin>8) {
      roof.beam(P(0,-1,height+.1),P(0,-1,height+1.4),2.5,[157,166,165,1],3.8);
      roof.cylinder(0,0,height+1.4,.65,.18,[64,77,80,1],16);
    }
  }
  const details=roof.mesh(),detailPos=details.vertexAttributes.position;
  const positions=new Float64Array(allPos.length+detailPos.length);positions.set(allPos);positions.set(detailPos,allPos.length);
  const uv=new Float32Array(positions.length/3*2);uv.set(allUv);
  return new Mesh({spatialReference:{wkid:4326},vertexAttributes:{position:positions,uv},components:[...(building.components??[]),...(details.components??[]).map(component=>({faces:new Uint32Array(Array.from(component.faces??[]).map(i=>i+allPos.length/3)),material:component.material}))]});
}

function pointInRing(lon: number, lat: number, ring: number[][]) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0];
    const yi = ring[i][1];
    const xj = ring[j][0];
    const yj = ring[j][1];
    const intersect = (yi > lat) !== (yj > lat) && lon < ((xj - xi) * (lat - yi)) / ((yj - yi) || 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

const CONTAINER_COLORS: Array<[number, number, number, number]> = [
  [36, 108, 166, 1],
  [198, 92, 48, 1],
  [38, 128, 86, 1],
  [28, 62, 114, 1],
  [198, 138, 42, 1],
  [162, 54, 88, 1]
];

function containerStackSymbol(heading: number, tiers: number, c1: [number, number, number, number], c2: [number, number, number, number]): any {
  const layers: any[] = [
    {
      type: 'object',
      resource: { primitive: 'cube' },
      width: 3.2,
      depth: 12.2,
      height: 2.8,
      heading,
      anchor: 'bottom',
      material: { color: c1 }
    }
  ];
  if (tiers >= 2) {
    layers.push({
      type: 'object',
      resource: { primitive: 'cube' },
      width: 3.15,
      depth: 12.1,
      height: 2.8,
      heading,
      anchor: 'relative',
      anchorPosition: { x: 0, y: 0, z: -1.5 },
      material: { color: c2 }
    });
  }
  if (tiers >= 3) {
    layers.push({
      type: 'object',
      resource: { primitive: 'cube' },
      width: 3.1,
      depth: 12.0,
      height: 2.8,
      heading,
      anchor: 'relative',
      anchorPosition: { x: 0, y: 0, z: -2.5 },
      material: { color: c1 }
    });
  }
  return { type: 'point-3d', symbolLayers: layers };
}

function createContainerStacks(features: PortFeature[]): { graphics: Graphic[]; features: PortFeature[]; oids: number[] } {
  const graphics:Graphic[]=[], parents:PortFeature[]=[],oids:number[]=[];
  const yards=features.filter(f=>f.properties.layer==='StorageYards'&&['container_yard','open_yard'].includes(propText(f,'storage_type')));
  for(const feature of yards){
    const container=propText(feature,'storage_type')==='container_yard';
    const groups=feature.geometry.type==='MultiPolygon' ? feature.geometry.coordinates as number[][][][] : [feature.geometry.coordinates as number[][][]];
    const positions:number[]=[],faces:number[]=[],colors:number[]=[];
    let placed=0;
    for(const rings of groups){
      const outer=rings[0]; if(!outer||outer.length<4)continue;
      const center:XY=[outer[0][0],outer[0][1]],mx=111320*Math.cos(center[1]*Math.PI/180),my=110540;
      let longest=0,angle=0;
      for(let i=1;i<outer.length;i++){const dx=(outer[i][0]-outer[i-1][0])*mx,dy=(outer[i][1]-outer[i-1][1])*my,len=Math.hypot(dx,dy);if(len>longest){longest=len;angle=Math.atan2(dy,dx);}}
      const cs=Math.cos(angle),sn=Math.sin(angle);
      const project=(p:number[])=>{const x=(p[0]-center[0])*mx,y=(p[1]-center[1])*my;return [x*cs+y*sn,-x*sn+y*cs]};
      const world=(u:number,v:number):XY=>[center[0]+(u*cs-v*sn)/mx,center[1]+(u*sn+v*cs)/my];
      const local=outer.map(project),minU=Math.min(...local.map(p=>p[0])),maxU=Math.max(...local.map(p=>p[0])),minV=Math.min(...local.map(p=>p[1])),maxV=Math.max(...local.map(p=>p[1]));
      const stepU=container?13.2:24,stepV=container?3.2:18;
      const halfU=container?6.1:4,halfV=container?1.22:2.8;
      const inside=(p:XY)=>pointInRing(p[0],p[1],outer)&&!rings.slice(1).some(h=>pointInRing(p[0],p[1],h));
      // Budget scales with surveyed area, and sampling remains even over large yards.
      const estimated=(maxU-minU)*(maxV-minV)/(stepU*stepV);
      const stride=Math.max(1,Math.ceil(Math.sqrt(estimated/1800)));
      let row=0;
      for(let v=minV+halfV+3;v<maxV-halfV-3;v+=stepV*stride+(++row%6===0&&container?9:0)){
        let col=0;
        for(let u=minU+halfU+3;u<maxU-halfU-3;u+=stepU*stride+(++col%4===0&&container?9:0)){
          if(!container && stableHash(feature.id+':'+row+':'+col)%3===0)continue;
          const corners=[world(u-halfU,v-halfV),world(u+halfU,v-halfV),world(u+halfU,v+halfV),world(u-halfU,v+halfV)];
          if(!inside(world(u,v))||!corners.every(inside))continue;
          // Exclude enclosed holes even when all box corners lie outside the hole.
          if(rings.slice(1).some(h=>h.some(p=>{const [x,y]=project(p);return x>u-halfU&&x<u+halfU&&y>v-halfV&&y<v+halfV})))continue;
          if(!container){
            // One illustrative shipping lot: recognizable crate or strapped bundle,
            // with all details kept in the same vertex-colored yard mesh/material.
            const quad=(vertices:number[][],rgb:number[])=>{
              const n=positions.length/3;
              for(const [x,y,z] of vertices){const p=world(x,y);positions.push(p[0],p[1],z);colors.push(rgb[0],rgb[1],rgb[2],255);}
              faces.push(n,n+1,n+2,n,n+2,n+3);
            };
            const box=(x0:number,y0:number,x1:number,y1:number,z0:number,z1:number,rgb:number[])=>{
              quad([[x0,y0,z1],[x1,y0,z1],[x1,y1,z1],[x0,y1,z1]],rgb);
              const dark=rgb.map(n=>Math.round(n*.73)),mid=rgb.map(n=>Math.round(n*.88));
              quad([[x0,y0,z0],[x1,y0,z0],[x1,y0,z1],[x0,y0,z1]],dark);
              quad([[x1,y1,z0],[x0,y1,z0],[x0,y1,z1],[x1,y1,z1]],dark);
              quad([[x0,y1,z0],[x0,y0,z0],[x0,y0,z1],[x0,y1,z1]],mid);
              quad([[x1,y0,z0],[x1,y1,z0],[x1,y1,z1],[x1,y0,z1]],mid);
              quad([[x0,y1,z0],[x1,y1,z0],[x1,y0,z0],[x0,y0,z0]],dark);
            };
            const x0=u-halfU,x1=u+halfU,y0=v-halfV,y1=v+halfV;
            const wood=[166,137,93],pallet=[105,83,54],strap=[54,61,63],seam=[105,85,57];
            // Raised pallet runners make the purpose and silhouette clear.
            for(const y of [v-halfV*.64,v+halfV*.64])box(x0,y-.24,x1,y+.24,.65,1.02,pallet);
            const bundle=placed%3===1,top=bundle?2.26:3.05;
            if(bundle){
              for(let i=0;i<3;i++){const ya=y0+i*(halfV*2/3);box(x0,ya+.05,x1,ya+halfV*2/3-.05,1.02,top,i%2?[133,143,146]:[149,154,148]);}
            }else{
              box(x0,y0+.04,x1,y1-.04,1.02,top,wood);
              // Plank joints are thin face quads, not additional draw calls.
              for(const z of [1.55,2.12,2.68]){
                quad([[x0,y0+.025,z],[x1,y0+.025,z],[x1,y0+.025,z+.035],[x0,y0+.025,z+.035]],seam);
                quad([[x1,y1-.025,z],[x0,y1-.025,z],[x0,y1-.025,z+.035],[x1,y1-.025,z+.035]],seam);
              }
            }
            for(const x of [u-halfU*.53,u+halfU*.53]){
              quad([[x-.1,y0,top+.018],[x+.1,y0,top+.018],[x+.1,y1,top+.018],[x-.1,y1,top+.018]],strap);
              quad([[x-.1,y0+.018,1.02],[x+.1,y0+.018,1.02],[x+.1,y0+.018,top],[x-.1,y0+.018,top]],strap);
              quad([[x+.1,y1-.018,1.02],[x-.1,y1-.018,1.02],[x-.1,y1-.018,top],[x+.1,y1-.018,top]],strap);
            }
            placed++;
            continue;
          }
          const tiers=2+stableHash(feature.id+':'+placed)%2;
          for(let tier=0;tier<tiers;tier++){
            const n=positions.length/3,z=.65+tier*2.7,color=container?CONTAINER_COLORS[(placed+tier+stableHash(feature.id))%CONTAINER_COLORS.length]:[[158,133,96,1],[126,128,119,1],[168,154,124,1]][placed%3];
            for(const height of [z,z+2.58])for(const c of corners){positions.push(c[0],c[1],height);colors.push(color[0],color[1],color[2],255);}
            faces.push(...[0,2,1,0,3,2,4,5,6,4,6,7,0,1,5,0,5,4,1,2,6,1,6,5,2,3,7,2,7,6,3,0,4,3,4,7].map(i=>i+n));
          }
          placed++;
        }
      }
    }
    if(!placed)continue;
    const oid=920000+graphics.length;
    graphics.push(new Graphic({geometry:new Mesh({spatialReference:{wkid:4326},vertexAttributes:{position:new Float64Array(positions),color:new Uint8Array(colors)},components:[{faces:new Uint32Array(faces),material:{color:[255,255,255,1],doubleSided:true}}]}),attributes:{OBJECTID:oid,featureId:feature.id,asset_id:feature.properties.asset_id,layer:'StorageYards',year:feature.properties.year,representation:'Illustrative cargo layout / توزيع توضيحي'},symbol:{type:'mesh-3d',symbolLayers:[{type:'fill'}]} as any}));
    parents.push(feature);oids.push(oid);
  }
  return {graphics,features:parents,oids};
}

function truckSymbol(heading: number, cabColor: [number, number, number, number], trailerColor: [number, number, number, number]): any {
  return {
    type: 'point-3d',
    symbolLayers: [
      {
        type: 'object',
        resource: { primitive: 'cube' },
        width: 2.5,
        depth: 9.2,
        height: 2.9,
        heading,
        anchor: 'bottom',
        material: { color: trailerColor }
      },
      {
        type: 'object',
        resource: { primitive: 'cube' },
        width: 2.4,
        depth: 2.8,
        height: 2.5,
        heading,
        anchor: 'relative',
        anchorPosition: { x: 0, y: 2.2, z: -0.5 },
        material: { color: cabColor }
      }
    ]
  };
}

function streetLampSymbol(): any {
  return {
    type: 'point-3d',
    symbolLayers: [
      {
        type: 'object',
        resource: { primitive: 'cylinder' },
        width: 0.36,
        depth: 0.36,
        height: 9.5,
        anchor: 'bottom',
        material: { color: [62, 74, 86, 1] }
      },
      {
        type: 'object',
        resource: { primitive: 'cube' },
        width: 1.4,
        depth: 0.55,
        height: 0.35,
        anchor: 'relative',
        anchorPosition: { x: 0, y: 0, z: -27.5 },
        material: { color: [255, 240, 185, 1] }
      }
    ]
  };
}

function createPortProps(features: PortFeature[]): { graphics: Graphic[]; features: PortFeature[]; oids: number[] } {
  const graphics: Graphic[] = [];
  const synthFeatures: PortFeature[] = [];
  const oids: number[] = [];
  const lampSym = streetLampSymbol();
  const cabColors: Array<[number, number, number, number]> = [
    [240, 244, 248, 1],
    [38, 102, 168, 1],
    [206, 76, 52, 1],
    [224, 158, 48, 1]
  ];
  let truckIdx = 0;
  let lampIdx = 0;

  for (const feature of features) {
    if (truckIdx >= 35 && lampIdx >= 40) break;
    if (feature.properties.layer !== 'Roads') continue;
    const cls = propText(feature, 'road_class') || (Number(feature.properties.subtype_code)===1?'main':Number(feature.properties.subtype_code)===2?'secondary':'internal');
    if (cls !== 'main' && cls !== 'secondary') continue;
    const pts = coordinatesOf(feature);
    if (pts.length < 2) continue;

    const mid = Math.floor(pts.length / 2);
    const pA = pts[Math.max(0, mid - 1)];
    const pB = pts[Math.min(pts.length - 1, mid)];
    const heading = headingBetween(pA, pB);

    if (truckIdx < 45) {
      const oid = 930_000 + truckIdx;
      const cab = cabColors[truckIdx % cabColors.length];
      const trailer = CONTAINER_COLORS[(truckIdx + 1) % CONTAINER_COLORS.length];
      const synth: PortFeature = {
        id: `port-truck-${truckIdx}`,
        type: 'Feature',
        geometry: { type: 'Point', coordinates: pB },
        properties: {
          asset_id: `TRK_${String(truckIdx + 1).padStart(3, '0')}`,
          layer: 'PortVehicles',
          layerAliasAr: 'شاحنات النقل واللوجستيات',
          name_ar: 'شاحنة نقل حاويات وبضائع',
          name_en: 'Port Container Haulage Truck',
          year: '2026',
          changeClass: 'existing',
          changeLabelAr: 'قائم',
          status: 'active',
          parent_id: feature.properties.asset_id
        }
      };
      synthFeatures.push(feature);
      oids.push(oid);
      graphics.push(new Graphic({
        geometry: new Point({ longitude: pB[0], latitude: pB[1], spatialReference: { wkid: 4326 } }),
        attributes: { OBJECTID: oid, featureId: feature.id, asset_id: feature.properties.asset_id, layer: feature.properties.layer, layerLabel: 'شاحنات النقل واللوجستيات', year: feature.properties.year },
        symbol: truckSymbol(heading, cab, trailer)
      }));
      truckIdx++;
    }

    if (lampIdx < 60) {
      const pLamp = pts[0];
      const offsetLat = 6 / 110_540;
      const lon = pLamp[0];
      const lat = pLamp[1] - offsetLat;
      const oid = 940_000 + lampIdx;
      const synth: PortFeature = {
        id: `street-lamp-${lampIdx}`,
        type: 'Feature',
        geometry: { type: 'Point', coordinates: [lon, lat] },
        properties: {
          asset_id: `LMP_${String(lampIdx + 1).padStart(3, '0')}`,
          layer: 'LightingPoles',
          layerAliasAr: 'أعمدة الإنارة والخدمات',
          name_ar: 'عمود إنارة مزدوج للطريق',
          name_en: 'Roadway Lighting Pole',
          year: '2026',
          changeClass: 'existing',
          changeLabelAr: 'قائم',
          status: 'active',
          parent_id: feature.properties.asset_id
        }
      };
      synthFeatures.push(feature);
      oids.push(oid);
      graphics.push(new Graphic({
        geometry: new Point({ longitude: lon, latitude: lat, spatialReference: { wkid: 4326 } }),
        attributes: { OBJECTID: oid, featureId: feature.id, asset_id: feature.properties.asset_id, layer: feature.properties.layer, layerLabel: 'أعمدة الإنارة والخدمات', year: feature.properties.year },
        symbol: lampSym
      }));
      lampIdx++;
    }
  }
  return { graphics, features: synthFeatures, oids };
}

function createRoadsideTrees(features: PortFeature[]): { graphics: Graphic[]; features: PortFeature[] } {
  const graphics: Graphic[] = [];
  const synthFeatures: PortFeature[] = [];
  const symA = treeSymbol(1.05);
  const symB = treeSymbol(1.25);
  let idx = 0;
  for (const feature of features) {
    if (graphics.length >= 70) break;
    if (feature.properties.layer !== 'Roads') continue;
    const cls = propText(feature, 'road_class') || (Number(feature.properties.subtype_code)===1?'main':Number(feature.properties.subtype_code)===2?'secondary':'internal');
    if (cls !== 'main' && cls !== 'secondary') continue;
    const pts = coordinatesOf(feature);
    if (pts.length < 2) continue;
    const mid = Math.floor(pts.length / 2);
    const pA = pts[Math.max(0, mid - 1)];
    const pB = pts[Math.min(pts.length - 1, mid)];
    const perpRad = (headingBetween(pA, pB) + 90) * Math.PI / 180;
    const side = idx % 2 === 0 ? 1 : -1;
    const offsetM = 10.5 * side;
    const lon = pB[0] + Math.sin(perpRad) * offsetM / Math.max(1, 111_320 * Math.cos(pB[1] * Math.PI / 180));
    const lat = pB[1] + Math.cos(perpRad) * offsetM / 110_540;
    const oid = 900_000 + idx;
    const synth: PortFeature = {
      id: `tree-${idx}`,
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [lon, lat] },
      properties: {
        asset_id: `TREE_${String(idx + 1).padStart(3, '0')}`,
        layer: 'Landscaping',
        layerAliasAr: 'التشجير والأحزمة الخضراء',
        name_ar: 'شجرة تجميل وحزام أخضر للطريق',
        name_en: 'Roadside Landscaping Tree',
        year: '2026',
        changeClass: 'existing',
        changeLabelAr: 'قائم',
        status: 'active',
        parent_id: feature.properties.asset_id
      }
    };
    synthFeatures.push(feature);
    graphics.push(new Graphic({
      geometry: new Point({ longitude: lon, latitude: lat, spatialReference: { wkid: 4326 } }),
      attributes: { OBJECTID: oid, featureId: feature.id, asset_id: feature.properties.asset_id, layer: feature.properties.layer, layerLabel: 'التشجير والأحزمة الخضراء', year: feature.properties.year },
      symbol: idx++ % 2 === 0 ? symA : symB
    }));
  }
  return { graphics, features: synthFeatures };
}

// Cached metre-based models, with bounded hull/fittings instead of normalized symbol offsets.
const vesselModels=new Map<string,{positions:number[];components:any[]}>();
function shipMesh(center:XY,heading:number,L:number,hull:number[],cargo:number[]):Mesh {
 const key=JSON.stringify([L,hull,cargo]);let model=vesselModels.get(key);
 if(!model){
 const pos:number[]=[],components:any[]=[];const B=L*.175,H=L*.032;
 const prism=(ring:number[][],z:number,h:number,color:number[])=>{const off=pos.length/3,n=ring.length,v=ring.map(([x,y])=>[x,y,z]).concat(ring.map(([x,y])=>[x,y,z+h])),f:number[]=[];v.forEach(x=>pos.push(...x));for(let i=1;i<n-1;i++)f.push(n,n+i,n+i+1);for(let i=0;i<n;i++){let j=(i+1)%n;f.push(i,j,n+j,i,n+j,n+i)}components.push({faces:new Uint32Array(f.map(i=>i+off)),material:{color,doubleSided:true}})};
 const box=(x:number,y:number,z:number,w:number,d:number,h:number,c:number[])=>prism([[x-w/2,y-d/2],[x+w/2,y-d/2],[x+w/2,y+d/2],[x-w/2,y+d/2]],z,h,c);
 const ring=[[-B*.34,-L*.5],[B*.34,-L*.5],[B*.5,-L*.4],[B*.5,L*.26],[B*.32,L*.43],[0,L*.5],[-B*.32,L*.43],[-B*.5,L*.26],[-B*.5,-L*.4]];
 prism(ring,0,H*.28,[125,48,40,1]);prism(ring,H*.28,H,hull);prism(ring.map(([x,y])=>[x*.92,y*.97]),H*1.28,.45,[174,179,170,1]);
 for(let r=0;r<5;r++)for(let c=0;c<3;c++)for(let t=0;t<2;t++)box((c-1)*B*.24,-L*.16+r*L*.09,H*1.28+t*2.6,B*.22,L*.083,2.5,(r+c)%3===0?cargo:(r+c)%3===1?[62,105,126,1]:[161,164,142,1]);
 box(0,-L*.34,H*1.28,B*.75,L*.13,H*1.8,[235,239,232,1]);box(0,-L*.34,H*3.08,B*.87,L*.1,2,[36,58,67,1]);box(0,-L*.34,H*3.08+2,B*.9,L*.11,.7,[231,234,223,1]);box(B*.18,-L*.4,H*2.5,B*.15,L*.035,H*1.4,[164,72,48,1]);box(0,-L*.34,H*3.08+2.7,.65,.65,6,[208,212,204,1]);
 // Merge identical paint materials: one draw component per paint, not per cargo box.
 const batches=new Map<string,{faces:number[];material:any}>();for(const c of components){const k=JSON.stringify(c.material);let b=batches.get(k);if(!b){b={faces:[],material:c.material};batches.set(k,b)}b.faces.push(...c.faces)}
 model={positions:pos,components:[...batches.values()].map(b=>({faces:new Uint32Array(b.faces),material:b.material}))};vesselModels.set(key,model);
 }
 const rad=heading*Math.PI/180,si=Math.sin(rad),co=Math.cos(rad),scale=111320*Math.cos(center[1]*Math.PI/180),out:number[]=[];
 for(let i=0;i<model.positions.length;i+=3){const x=model.positions[i],y=model.positions[i+1];out.push(center[0]+(x*co+y*si)/scale,center[1]+(-x*si+y*co)/110540,model.positions[i+2]);}
 return new Mesh({spatialReference:{wkid:4326},vertexAttributes:{position:new Float64Array(out)},components:model.components});
}

function cameraFor(mode: 'iso' | 'top' | 'low' | 'walk', bounds: Bounds): Camera {
  const maxDim = Math.max(bounds.widthMeters, bounds.depthMeters);
  const width = Math.max(0.001, bounds.maxLon - bounds.minLon);
  const depth = Math.max(0.001, bounds.maxLat - bounds.minLat);
  if (mode === 'top') {
    return new Camera({
      position: new Point({ longitude: bounds.centerLon, latitude: bounds.centerLat, z: maxDim * 1.18, spatialReference: { wkid: 4326 } }),
      tilt: 0,
      heading: 0
    });
  }
  if (mode === 'low' || mode === 'walk') {
    const position: XY = [bounds.centerLon - width * 0.28, bounds.centerLat - depth * 0.32];
    return new Camera({
      position: new Point({ longitude: position[0], latitude: position[1], z: mode === 'walk' ? 90 : 310, spatialReference: { wkid: 4326 } }),
      tilt: mode === 'walk' ? 82 : 70,
      heading: headingBetween(position, [bounds.centerLon, bounds.centerLat])
    });
  }
  const heading = 38;
  const z = maxDim * 0.44;
  const headingRad = heading * Math.PI / 180;
  const lonMeter = Math.max(1, 111_320 * Math.cos(bounds.centerLat * Math.PI / 180));
  const position: XY = [
    bounds.centerLon - Math.sin(headingRad) * z / lonMeter,
    bounds.centerLat - Math.cos(headingRad) * z / 110_540
  ];
  return new Camera({
    position: new Point({ longitude: position[0], latitude: position[1], z, spatialReference: { wkid: 4326 } }),
    tilt: 58,
    heading
  });
}

function headingBetween(from: XY, to: XY) {
  const lat1 = from[1] * Math.PI / 180;
  const lat2 = to[1] * Math.PI / 180;
  const dLon = (to[0] - from[0]) * Math.PI / 180;
  const y = Math.sin(dLon) * Math.cos(lat2);
  const x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLon);
  return (Math.atan2(y, x) * 180 / Math.PI + 360) % 360;
}

function walkStartFor(features: PortFeature[], bounds: Bounds, targetLayer?: string) {
  const focusLayer = targetLayer ?? 'AdministrativeBuildings';
  const candidates = features.filter((item) => item.properties.layer === focusLayer);
  const anchorFeature = candidates.find((item) => areaValue(item) >= 350)
    ?? candidates[0]
    ?? features.find((item) => item.properties.layer === 'Warehouses')
    ?? features[0];
  const anchor = (anchorFeature ? centerOfFeature(anchorFeature) : null) ?? [bounds.centerLon, bounds.centerLat] as XY;

  // Use real footprint dimensions here (camera-fit bounds have a100m floor).
  // Mid-segment street positions avoid junction vertices and roadside clutter.
  const pts=anchorFeature?coordinatesOf(anchorFeature):[];
  const width=pts.length?(Math.max(...pts.map(p=>p[0]))-Math.min(...pts.map(p=>p[0])))*94900:50;
  const depth=pts.length?(Math.max(...pts.map(p=>p[1]))-Math.min(...pts.map(p=>p[1])))*110540:50;
  const clearance=Math.max(35,Math.hypot(width,depth)/2+25);
  const obstacles=features.filter(f=>['AdministrativeBuildings','Warehouses','Tanks'].includes(f.properties.layer)).flatMap(f=>{
    const parts=f.geometry.type==='MultiPolygon'?f.geometry.coordinates as number[][][][]:f.geometry.type==='Polygon'?[f.geometry.coordinates as number[][][]]:[];
    return parts.filter(p=>p[0]?.length).map(rings=>({rings,minX:Math.min(...rings[0].map(p=>p[0])),maxX:Math.max(...rings[0].map(p=>p[0])),minY:Math.min(...rings[0].map(p=>p[1])),maxY:Math.max(...rings[0].map(p=>p[1]))}));
  });
  let bestRoadPt:XY|null=null,bestDist=Infinity;
  for(const f of features){
    if(f.properties.layer!=='Roads')continue;
    for(const path of lineParts(f))for(let i=1;i<path.length;i++){
      const a=path[i-1],b=path[i];if(Math.hypot((b[0]-a[0])*94900,(b[1]-a[1])*110540)<22)continue;
      const p:XY=[(a[0]+b[0])/2,(a[1]+b[1])/2],d=Math.hypot((p[0]-anchor[0])*94900,(p[1]-anchor[1])*110540);
      if(d<=clearance||d>=bestDist)continue;
      if(obstacles.some(o=>p[0]>=o.minX&&p[0]<=o.maxX&&p[1]>=o.minY&&p[1]<=o.maxY&&pointInRing(p[0],p[1],o.rings[0])&&!o.rings.slice(1).some(r=>pointInRing(p[0],p[1],r))))continue;
      bestDist=d;bestRoadPt=p;
    }
  }

  const start: XY = bestRoadPt && bestDist < clearance + 180
    ? bestRoadPt
    : [
        anchor[0] - clearance * 0.71 / Math.max(1, 111_320 * Math.cos(anchor[1] * Math.PI / 180)),
        anchor[1] - clearance * 0.71 / 110_540
      ];
  const heading = headingBetween(start, anchor);
  return new Camera({
    position: new Point({ longitude: start[0], latitude: start[1], z: 2.4, spatialReference: { wkid: 4326 } }),
    tilt: 86,
    heading,
    fov: 78
  });
}

function tourKindForLayer(layer: string): TourKind {
  if (layer === 'PortBoundary') return 'overview';
  if (contextLayers.has(layer)) return 'context';
  if (layer === 'Terminals') return 'terminals';
  if (layer === 'Berths' || layer === 'QuayWalls') return 'berths';
  if (layer === 'Roads' || layer === 'Railways') return 'transport';
  if (layer === 'StorageYards' || layer === 'ParkingAreas') return 'yards';
  if (layer === 'Warehouses' || layer === 'AdministrativeBuildings') return 'warehouses';
  if (layer === 'Tanks') return 'tanks';
  if (layer === 'Gates') return 'gates';
  if (layer === 'TerminalEquipment') return 'cranes';
  return 'default';
}

function tourBodyKey(kind: TourKind): MessageKey {
  return `scene.tour.body.${kind}` as MessageKey;
}

function tourGroupKey(feature: PortFeature) {
  const layer = feature.properties.layer;
  const kind = tourKindForLayer(layer);
  const subtypeFields = kind === 'terminals' ? ['terminal_type', 'cargo_type']
    : kind === 'berths' ? ['berth_type', 'depth_class', 'cargo_type']
    : kind === 'transport' ? ['road_class']
    : kind === 'yards' ? ['storage_type', 'zone_type']
    : kind === 'gates' ? ['gate_type']
    : kind === 'cranes' ? ['equipment_type']
    : kind === 'context' ? ['zone_type']
    : [];
  const subtype = subtypeFields.map((field) => asText(feature.properties[field])).find(Boolean);
  return `${kind}:${layer}:${subtype || 'all'}`;
}

function tourDetailRows(features: PortFeature[], td: (value: unknown, fallback?: unknown) => string) {
  const rows: Array<{ label: string; value: string }> = [];
  const fieldsToShow = ['terminal_type', 'cargo_type', 'storage_type', 'berth_type', 'depth_class', 'road_class', 'gate_type', 'equipment_type', 'zone_type', 'status'];
  for (const field of fieldsToShow) {
    const values = Array.from(new Set(features.map((feature) => td(feature.properties[field], feature.properties[field])).filter(Boolean)));
    if (!values.length) continue;
    rows.push({ label: field.replaceAll('_', ' '), value: values.slice(0, 3).join(' / ') });
    if (rows.length >= 4) break;
  }
  return rows;
}

const TOUR_FIELD_LABELS_AR: Record<string, string> = {
  terminal_type: 'نوع المحطة',
  cargo_type: 'نوع البضاعة',
  berth_type: 'نوع الرصيف',
  depth_class: 'تصنيف الغاطس',
  equipment_type: 'نوع المعدة',
  storage_type: 'نمط التخزين',
  road_class: 'فئة الطريق',
  gate_type: 'نوع البوابة',
  status: 'حالة التشغيل'
};

const TOUR_VALUE_AR: Record<string, string> = {
  container: 'حاويات',
  containerized: 'حاويات',
  dry_bulk: 'صب جاف',
  grain: 'حبوب',
  general_cargo: 'بضائع عامة',
  liquid_bulk: 'صب سائل',
  multipurpose: 'متعدد الأغراض',
  ro_ro: 'رورو',
  '14_16m': 'غاطس 14–16 م',
  '12_14m': 'غاطس 12–14 م',
  '10_12m': 'غاطس 10–12 م',
  main_gate: 'بوابة رئيسية',
  truck_gate: 'بوابة شاحنات',
  staff_gate: 'بوابة أفراد',
  customs_gate: 'بوابة جمركية',
  active: 'نشط',
  under_construction: 'تحت الإنشاء',
  container_yard: 'ساحة حاويات',
  open_storage: 'تخزين مكشوف',
  warehouse: 'مخزن مغطى',
  silo: 'صوامع حبوب',
  tank: 'خزانات سوائل'
};

function tourDetailRowsForGroup(group: PortFeature[], td: (value: unknown, fallback?: unknown) => string, isRtl: boolean) {
  const rows: Array<{ label: string; value: string }> = [];
  const addedCount = group.filter((f) => f.properties.changeClass === 'added' || f.properties.changeLabelAr === 'مضاف').length;
  const updatedCount = group.filter((f) => f.properties.changeClass === 'updated' || f.properties.changeLabelAr === 'محدث').length;
  if (addedCount > 0) {
    rows.push({ label: isRtl ? 'إضافات 2026' : '2026 Additions', value: `+${addedCount}` });
  }
  if (updatedCount > 0) {
    rows.push({ label: isRtl ? 'تطويرات قائمة' : 'Upgrades', value: `${updatedCount}` });
  }
  const fields = ['equipment_type', 'terminal_type', 'cargo_type', 'berth_type', 'storage_type', 'road_class', 'gate_type', 'depth_class', 'status'];
  for (const field of fields) {
    const values = Array.from(new Set(group
      .map((f) => {
        const raw = String(f.properties[field] ?? '').trim();
        if (!raw) return '';
        return isRtl ? (TOUR_VALUE_AR[raw] ?? td(raw, raw)) : td(raw, raw);
      })
      .filter((v) => Boolean(v && v !== '-'))));
    if (!values.length) continue;
    rows.push({
      label: isRtl ? (TOUR_FIELD_LABELS_AR[field] ?? field.replaceAll('_', ' ')) : field.replaceAll('_', ' '),
      value: values.slice(0, 3).join(' · ')
    });
    if (rows.length >= 4) break;
  }
  return rows;
}

const TOUR_CATEGORY_ORDER = [
  'Gates',
  'TerminalEquipment',
  'Terminals',
  'Berths',
  'StorageYards',
  'Warehouses',
  'Tanks',
  'AdministrativeBuildings'
];

const TOUR_BUSINESS_DESC_AR: Record<string, string> = {
  Gates: 'بوابة دخول وخروج وتفتيش جمركي تنظّم حركة الشاحنات وتدفق البضائع داخل الميناء.',
  TerminalEquipment: 'منظومة أوناش الرصيف ومعدات المناولة الثقيلة المسؤولة عن تسريع الشحن والتفريغ ورفع كفاءة الأرصفة.',
  Terminals: 'محطات التداول المتخصصة (الحاويات، البضائع العامة، والصب) وتمثل الركيزة الأساسية لطاقة الميناء التشغيلية.',
  Berths: 'الأرصفة البحرية المجهزة لاستقبال السفن بمختلف الغواطس والأطوال وتنفيذ عمليات التراكى والتفريغ.',
  StorageYards: 'ساحات تداول الحاويات وتخزين البضائع المكشوفة والمجهزة لاستيعاب الزيادة في حركة التجارة.',
  Warehouses: 'المستودعات والمخازن المغطاة لحفظ البضائع الحساسة وتأمين سلاسل الإمداد والخدمات اللوجستية.',
  Tanks: 'محطات الخزانات ومرافق الصب السائل والبتروكيماويات المجهزة بأنظمة السلامة والتشغيل القياسية.',
  AdministrativeBuildings: 'المباني الإدارية ومقرات التشغيل والتحكم والخدمات الجمركية الداعمة لإدارة أعمال الميناء.'
};

function buildTourStops(features: PortFeature[], td: (value: unknown, fallback?: unknown) => string, isRtl = true, source:PortFeature[]=features,metricFormat:Formatters=DEFAULT_FORMAT): TourStop[] {
  const visibleLayers=new Set(features.map(f=>f.properties.layer));
  const groups:Array<{id:string;layers:string[];title:string;metric:"area"|"length"|null}>=[
    ...(visibleLayers.has('PortBoundary')?[{id:'overview',layers:[...visibleLayers],title:isRtl?'الميناء · مقارنة المساحة':'Port · footprint comparison',metric:null}]:[]),
    {id:'berths',layers:['Berths','QuayWalls'],title:td('Berths'),metric:'length'},
    {id:'terminals',layers:['Terminals'],title:td('Terminals'),metric:'area'},
    {id:'yards',layers:['StorageYards'],title:td('StorageYards'),metric:'area'},
    {id:'warehouses',layers:['Warehouses'],title:td('Warehouses'),metric:'area'},
    {id:'tanks',layers:['Tanks'],title:td('Tanks'),metric:'area'},
    {id:'cranes',layers:['TerminalEquipment'],title:td('TerminalEquipment'),metric:null},
    {id:'transport',layers:['Roads','Railways'],title:isRtl?'شبكات الطرق والسكك الحديدية':'Road and rail networks',metric:'length'},
    {id:'services',layers:['Gates','AdministrativeBuildings'],title:isRtl?'البوابات والمباني الإدارية':'Gates and administration',metric:null}
  ];
  return groups.flatMap(g=>{
    const activeLayers=g.layers.filter(l=>visibleLayers.has(l));
    const focus=features.filter(f=>activeLayers.includes(f.properties.layer)&&coordinatesOf(f).length);
    if(!focus.length)return [];
    const paired=source.filter(f=>activeLayers.includes(f.properties.layer)),before=paired.filter(f=>f.properties.year==='2016'),after=paired.filter(f=>f.properties.year==='2026');
    const domainLayer=g.id==='overview'?'PortBoundary':g.id==='services'?'Gates':g.id==='transport'?'Roads':activeLayers[0];
    const baseline=domainQuantity(source,domainLayer,'2016'),current=domainQuantity(source,domainLayer,'2026');
    const bounds=computeBounds(focus),measure=(fs:PortFeature[])=>domainQuantity(fs,domainLayer)?.value??0;
    return [{id:g.id,title:g.id==='transport'||g.id==='services'?g.title:domainMetricLabel(domainLayer,isRtl),kind:g.id==='overview'?'overview' as TourKind:tourKindForLayer(activeLayers[0]),features:focus,bounds,center:[bounds.centerLon,bounds.centerLat] as XY,count:focus.length,area:g.metric==='area'?measure(after):0,length:g.metric==='length'?measure(after):0,detailRows:activeLayers.map(l=>({label:td(l),value:formatDomain(domainQuantity(source,l,'2016'),metricFormat,isRtl)+' → '+formatDomain(domainQuantity(source,l,'2026'),metricFormat,isRtl)})),comparison:{baseline:baseline?.value??0,current:current?.value??0,added:0,baselineMetric:baseline?.value??0,currentMetric:current?.value??0,metric:current?.kind??'area',domainLayer}}];
  });
}

function splitTourGroup(id: string, group: PortFeature[]): Array<[string, PortFeature[]]> {
  const bounds = computeBounds(group);
  const maxDim = Math.max(bounds.widthMeters, bounds.depthMeters);
  if (group.length <= 28 || maxDim < 650) return [[id, group]];

  const cols = maxDim > 1800 || group.length > 120 ? 4 : 3;
  const rows = maxDim > 1800 || group.length > 120 ? 3 : 2;
  const cells = new Map<string, PortFeature[]>();
  for (const feature of group) {
    const center = centerOfFeature(feature);
    if (!center) continue;
    const col = clamp(Math.floor(((center[0] - bounds.minLon) / Math.max(0.000001, bounds.maxLon - bounds.minLon)) * cols), 0, cols - 1);
    const row = clamp(Math.floor(((center[1] - bounds.minLat) / Math.max(0.000001, bounds.maxLat - bounds.minLat)) * rows), 0, rows - 1);
    const key = `${row}:${col}`;
    const cell = cells.get(key) ?? [];
    cell.push(feature);
    cells.set(key, cell);
  }
  return Array.from(cells.entries())
    .filter(([, cell]) => cell.length)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([cellId, cell], index) => [`${id}:${cellId}:${index + 1}`, cell]);
}

function titleForTourStop(features: PortFeature[], td: (value: unknown, fallback?: unknown) => string, id = '') {
  const first = features[0];
  const layer = first?.properties.layer ?? 'Asset';
  const base = td(layer, first?.properties.layerAliasAr ?? layer);
  const subtypeFields = ['terminal_type', 'cargo_type', 'storage_type', 'berth_type', 'depth_class', 'road_class', 'gate_type', 'equipment_type', 'zone_type'];
  const subtype = subtypeFields.map((field) => td(first?.properties[field], first?.properties[field])).find(Boolean);
  const parts = id.split(':');
  const sector = parts.length > 4 ? parts[parts.length - 1] : '';
  const title = subtype ? `${base} - ${subtype}` : base;
  return sector ? `${title} (${sector})` : title;
}

function extentForBounds(bounds: Bounds, padding = 0.24, minPadMeters = 180) {
  const lonMeter = Math.max(1, 111_320 * Math.cos(bounds.centerLat * Math.PI / 180));
  const latMeter = 110_540;
  const minLonPad = minPadMeters / lonMeter;
  const minLatPad = minPadMeters / latMeter;
  const lonPad = Math.max((bounds.maxLon - bounds.minLon) * padding, minLonPad);
  const latPad = Math.max((bounds.maxLat - bounds.minLat) * padding, minLatPad);
  return new Extent({
    xmin: bounds.minLon - lonPad,
    xmax: bounds.maxLon + lonPad,
    ymin: bounds.minLat - latPad,
    ymax: bounds.maxLat + latPad,
    spatialReference: { wkid: 4326 }
  });
}

function viewpointForBounds(bounds: Bounds, mode: 'iso' | 'top' | 'low' | 'walk' = 'iso') {
  if (mode === 'top') return { target: extentForBounds(bounds, 0.18, 260), tilt: 0, heading: 0 };
  if (mode === 'low' || mode === 'walk') return { target: extentForBounds(bounds, 0.18, 220), tilt: mode === 'walk' ? 73 : 65, heading: 42 };
  return { target: extentForBounds(bounds, 0.22, 320), tilt: 56, heading: 36 };
}

function tourLineAnchor(feature:PortFeature):XY|null{
 const paths=lineParts(feature);let longest:number[][]|null=null,best=0;
 for(const path of paths){let n=0;for(let i=1;i<path.length;i++)n+=Math.hypot((path[i][0]-path[i-1][0])*94900,(path[i][1]-path[i-1][1])*110540);if(n>best){best=n;longest=path}}
 if(!longest)return centerOfFeature(feature);
 let left=best/2;for(let i=1;i<longest.length;i++){const a=longest[i-1],b=longest[i],n=Math.hypot((b[0]-a[0])*94900,(b[1]-a[1])*110540);if(n>=left){const t=n?left/n:0;return [a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t]}left-=n}return longest[0] as XY;
}
const tourFocusCache=new WeakMap<TourStop,{features:PortFeature[];bounds:Bounds}>();
function tourFocusFor(stop:TourStop){
 let focus=tourFocusCache.get(stop);if(focus)return focus;
 if(stop.id==='overview'){focus={features:stop.features.filter(f=>f.properties.layer==='PortBoundary'),bounds:stop.bounds};tourFocusCache.set(stop,focus);return focus}
 const centers=stop.features.map(feature=>({feature,center:centerOfFeature(feature)})).filter((x):x is {feature:PortFeature;center:XY}=>!!x.center);
 const cells=new Map<string,{feature:PortFeature;center:XY;score:number}>();
 for(const item of centers){const key=`${Math.floor(item.center[0]*94900/250)}:${Math.floor(item.center[1]*110540/250)}`,cell=cells.get(key);if(cell)cell.score++;else cells.set(key,{...item,score:1})}
 const anchor=[...cells.values()].sort((a,b)=>b.score-a.score||a.feature.id.localeCompare(b.feature.id))[0];
 if(!anchor)return {features:stop.features,bounds:stop.bounds};
 if(stop.id==='berths'){const actual=tourLineAnchor(anchor.feature);if(actual)anchor.center=actual;}
 const radius=stop.id==='berths'||stop.id==='transport'?260:190;
 const cluster=[anchor.feature,...centers.filter(x=>x.feature!==anchor.feature&&Math.hypot((x.center[0]-anchor.center[0])*94900,(x.center[1]-anchor.center[1])*110540)<=radius).map(x=>x.feature)];
 const raw=computeBounds(cluster),span=stop.id==='berths'||stop.id==='transport'?550:stop.id==='terminals'?500:380;
 const cx=stop.id==='berths'||raw.widthMeters>600?anchor.center[0]:raw.centerLon,cy=stop.id==='berths'||raw.depthMeters>600?anchor.center[1]:raw.centerLat;
 focus={features:cluster,bounds:{...raw,centerLon:cx,centerLat:cy,widthMeters:span,depthMeters:span,minLon:cx-span/2/94900,maxLon:cx+span/2/94900,minLat:cy-span/2/110540,maxLat:cy+span/2/110540}};
 tourFocusCache.set(stop,focus);return focus;
}
function viewpointForTourStop(stop:TourStop,view:SceneView,card:DOMRect|undefined):any{
 if(stop.id==='overview')return {target:extentForBounds(stop.bounds,.10,140),tilt:54,heading:38};
 const b=tourFocusFor(stop).bounds,mobile=view.width<700,heading=38,tilt=48,rad=heading*Math.PI/180,tr=tilt*Math.PI/180;
 const w=Math.max(1,view.width),h=Math.max(1,view.height),canvas= view.container?.getBoundingClientRect();
 let x=w/2,y=h/2;
 if(card&&canvas){if(mobile)y=Math.max(65,(card.top-canvas.top)/2);else if(card.left+card.width/2<canvas.left+w/2)x=(card.right-canvas.left+w)/2;else x=(card.left-canvas.left)/2;}
 const nx=clamp((x-w/2)/(w/2),-.65,.65),ny=clamp((h/2-y)/(h/2),-.6,.6),z=Math.max(190,Math.max(b.widthMeters,b.depthMeters)*(mobile?.65:.85)),tan=Math.tan(55*Math.PI/360);
 const d=z/Math.cos(tr),forward=ny*d*tan/Math.max(.25,Math.cos(tr)-ny*Math.sin(tr)*tan),right=nx*(d+Math.sin(tr)*forward)*tan;
 const east=Math.cos(rad)*right+Math.sin(rad)*(forward+z*Math.tan(tr)),north=-Math.sin(rad)*right+Math.cos(rad)*(forward+z*Math.tan(tr));
 return new Camera({position:new Point({longitude:b.centerLon-east/(111320*Math.cos(b.centerLat*Math.PI/180)),latitude:b.centerLat-north/110540,z:z+12,spatialReference:{wkid:4326}}),heading,tilt,fov:55});
}
function tourMapAnchor(stop:TourStop,mode:YearMode,quality:QualityMode){
 const focus=tourFocusFor(stop),b=focus.bounds;
 const picked=[...focus.features].sort((a,c)=>{const ac=centerOfFeature(a)!,cc=centerOfFeature(c)!;return Math.hypot((ac[0]-b.centerLon)*94900,(ac[1]-b.centerLat)*110540)-Math.hypot((cc[0]-b.centerLon)*94900,(cc[1]-b.centerLat)*110540)})[0];
 const c=stop.id==='berths'?tourLineAnchor(picked):centerOfFeature(picked);
 return new Point({longitude:c?.[0]??b.centerLon,latitude:c?.[1]??b.centerLat,z:['Warehouses','Tanks','AdministrativeBuildings'].includes(picked.properties.layer)?profileForFeature(picked,mode,quality).height+5:8,spatialReference:{wkid:4326}});
}
async function alignMobileTour(view:SceneView,anchor:Point,container:HTMLElement,cancelled:()=>boolean){
 const frame=()=>new Promise<void>(resolve=>window.requestAnimationFrame(()=>resolve()));
 await frame();
 for(let i=0;i<3&&!cancelled();i++){
  const canvas=container.getBoundingClientRect(),toolbar=container.parentElement?.querySelector('.sceneToolbar')?.getBoundingClientRect(),card=container.parentElement?.querySelector('.tourComparison')?.getBoundingClientRect();
  const top=toolbar?toolbar.bottom-canvas.top+12:55,bottom=card?card.top-canvas.top-12:view.height-35;
  const desired={x:view.width/2,y:(top+Math.max(top+65,bottom))/2},screen=view.toScreen(anchor);if(!screen)return;
  if(Math.hypot(screen.x-desired.x,screen.y-desired.y)<12)return;
  const a=view.toMap({x:screen.x,y:screen.y}),b=view.toMap(desired);if(!a||!b)return;
  const camera=view.camera.clone(),dx=clamp((a.longitude??0)-(b.longitude??0),-.0015,.0015),dy=clamp((a.latitude??0)-(b.latitude??0),-.0015,.0015);
  camera.position.longitude=(camera.position.longitude??anchor.longitude??0)+dx;camera.position.latitude=(camera.position.latitude??anchor.latitude??0)+dy;
  await view.goTo(camera,{duration:0}).catch(()=>undefined);await frame();
 }
}
function clipFocusPaths(paths:number[][][],b:Bounds){
 const out:number[][][]=[];
 for(const path of paths)for(let i=1;i<path.length;i++){
  const a=path[i-1],c=path[i],dx=c[0]-a[0],dy=c[1]-a[1];let lo=0,hi=1,valid=true;
  for(const [p,q] of [[-dx,a[0]-b.minLon],[dx,b.maxLon-a[0]],[-dy,a[1]-b.minLat],[dy,b.maxLat-a[1]]]){if(Math.abs(p)<1e-16){if(q<0)valid=false}else{const r=q/p;if(p<0)lo=Math.max(lo,r);else hi=Math.min(hi,r)}}
  if(valid&&hi>=lo)out.push([[a[0]+dx*lo,a[1]+dy*lo,a[2]+(c[2]-a[2])*lo],[a[0]+dx*hi,a[1]+dy*hi,a[2]+(c[2]-a[2])*hi]]);
 }
 return out;
}
function tourLine(color:number[],size:number):any{return {type:'line-3d',symbolLayers:[{type:'line',material:{color},size}]};}

function labelForQuality(q: QualityMode, t: NonNullable<Scene3DMapProps['t']>) {
  if (q === 'fast') return t('scene.quality.fast');
  if (q === 'balanced') return t('scene.quality.balanced');
  return t('scene.quality.full');
}

const legendPaths: Record<string, string> = {
  PortBoundary: 'M3 8V3h5m8 0h5v5m0 8v5h-5M8 21H3v-5',
  FunctionalZones: 'M3 3h8v8H3zM14 3h7v8h-7zM3 14h8v7H3zM14 14h7v7h-7z',
  LandParcels: 'M3 5l7-2 11 4-2 13-10 1-6-7zM10 3l-1 18M3 14l17-3',
  DepthAreas: 'M3 7q4-4 9 0t9 0M3 12q4-4 9 0t9 0M3 17q4-4 9 0t9 0',
  WaterBasins: 'M3 10q4-4 9 0t9 0M3 16q4-4 9 0t9 0M5 3h14',
  NavigationChannel: 'M4 21L9 3m11 18L15 3M12 5v3m0 4v3m0 4v2',
  TurningBasin: 'M20 12a8 8 0 1 1-3-6M16 3l1 4 4-1',
  StorageYards: 'M3 4h18v16H3zM8 4v16m8-16v16M3 12h18',
  ParkingAreas: 'M5 21V3h8a5 5 0 0 1 0 10H5',
  Warehouses: 'M3 21V9l9-6 9 6v12zM8 21v-8h8v8M3 9h18',
  AdministrativeBuildings: 'M5 21V3h14v18M9 7h1m4 0h1M9 11h1m4 0h1M9 15h1m4 0h1M10 21v-3h4v3',
  Tanks: 'M4 6a8 3 0 0 0 16 0a8 3 0 0 0-16 0v12a8 3 0 0 0 16 0V6M4 12a8 3 0 0 0 16 0',
  Terminals: 'M3 21V8h18v13M7 8V3h10v5M7 13h3v4H7zm7 0h3v4h-3z',
  Berths: 'M12 3v15M8 7h8M4 13a8 8 0 0 0 16 0M9 3h6',
  QuayWalls: 'M3 5h18v5H3zM5 10v10m7-10v10m7-10v10M3 20h18',
  Roads: 'M4 21L8 3m12 18L16 3M12 3v4m0 3v4m0 3v4',
  Railways: 'M8 3v18m8-18v18M5 6h14M5 10h14M5 14h14M5 18h14',
  UtilityLines: 'M14 2L5 14h7l-2 8 9-12h-7z',
  FencesWalls: 'M4 21V3m5 18V3m6 18V3m5 18V3M3 8h18M3 16h18',
  TerminalEquipment: 'M3 21h12M7 21V5l5-2 9 4H7m5-4v18M20 7v7m-2 0h4',
  Gates: 'M3 21V6h18v15M3 11h18M8 6V3h8v3M7 21v-7m10 7v-7',
  UtilityPoints: 'M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18M13 6l-5 7h5l-2 5 5-8h-5z',
  Bollards: 'M7 21h10M9 21V9H5V5h14v4h-4v12',
  Fenders: 'M5 3h14v18H5zM8 6l8 12M8 12l4 6m0-12 4 6',
  TrafficControlPoints: 'M8 3h8v14H8zM12 17v4M10 21h4M11 6h2m-2 4h2m-2 4h2',
  Breakwaters: 'M2 18l4-9 5 4 4-8 7 13zM2 21h20'
};
function LayerGlyph({ layer }: { layer: string }) {
  const spec = symbolSpecForLayer(layer);
  return <svg className="layerGlyph" viewBox="0 0 24 24" fill="none" stroke={`rgb(${spec.outline.slice(0,3).join(',')})`} strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={legendPaths[layer] ?? legendPaths.LandParcels}/></svg>;
}

function symbolSpecForLayer(layer: string) {
  return layerSpecById.get(layer) ?? layerSpecs[0];
}

export default function Scene3DMap({
  features,
  filterFocusKey,
  allFeaturesForBounds,
  selectedId,
  onSelect,
  quality,
  yearMode,
  localeDir = 'rtl',
  translateData,
  t: translate,
  format,
  legendLayers = [],
  legendYear,
  onToggleLayer,
  onShowAllLayers,
  onHideAllLayers
}: Scene3DMapProps) {
  const t = translate ?? DEFAULT_T;
  const td = translateData ?? ((value: unknown, fallback?: unknown) => asText(fallback ?? value));
  const fmt = format ?? DEFAULT_FORMAT;
  const mountRef = useRef<HTMLDivElement | null>(null);
  const viewRef = useRef<SceneView | null>(null);
  const mapRef = useRef<ArcGISMap | null>(null);
  const layersRef = useRef<GraphicsLayer[]>([]);
  const highlightLayerRef = useRef<GraphicsLayer | null>(null);
  const tourHighlightLayerRef=useRef<GraphicsLayer|null>(null);
  const tourHighlightCacheRef=useRef(new WeakMap<PortFeature[],Map<string,{geometry:Polyline;ids:string[];focused?:Polyline;focusedIds?:string[]}>>());
  const lookupRef = useRef(new Map<number, PortFeature>());
  const graphicLookupRef = useRef(new Map<string, Graphic>());
  const synthLookupRef = useRef(new Map<number, PortFeature>());
  const highlightRef = useRef<{ remove: () => void } | null>(null);
  const qualityRef = useRef(quality);
  const movingRef = useRef(false);
  const cameraRequestRef=useRef(0);
  const lastFilterFocusKeyRef=useRef(filterFocusKey);
  const defaultFilterFocusKeyRef=useRef(filterFocusKey);
  const tourRunningRef = useRef(false);
  const turnGestureRef=useRef<{heading:number;direction:number;travelled:number}|null>(null);
  const tourPausedRef = useRef(false);
  const tourIndexRef = useRef(0);
  const tourStopsRef = useRef<TourStop[]>([]);
  const tourTimerRef = useRef<number | null>(null);
  const walkModeRef = useRef(false);
  const selectedIdRef = useRef<string | null>(selectedId);
  const onSelectRef = useRef(onSelect);
  const bounds = useMemo(() => computeSceneBounds(allFeaturesForBounds), [allFeaturesForBounds]);
  const tourStops = useMemo(() => buildTourStops(features, td, localeDir === 'rtl', allFeaturesForBounds,fmt), [features, td, localeDir, allFeaturesForBounds]);
  const [sceneStats, setSceneStats] = useState({ layers: 0, graphics: 0 });
  const [tourRunning, setTourRunning] = useState(false);
  const [tourViewportRevision,setTourViewportRevision]=useState(0);
  const [tourPaused, setTourPaused] = useState(false);
  const [tourIndex, setTourIndex] = useState(0);
  const [walkMode, setWalkMode] = useState(false);
  const [walkHeight, setWalkHeight] = useState<2.4 | 12>(2.4);
  const walkHeightRef = useRef<number>(2.4);
  const walkInputRef = useRef({ forward: 0, turn: 0 });
  const autoWalkingRef=useRef(false);
  const [autoWalking,setAutoWalking]=useState(false);
  const clearWalkInputRef=useRef<()=>void>(()=>{});
  const legendBeforeWalkRef=useRef<boolean|null>(null);
  const wakeWalkRef = useRef<() => void>(() => undefined);
  const [immersive, setImmersive] = useState(false);
  const [viewMode, setViewMode] = useState('iso');
  const [legendCollapsed, setLegendCollapsed] = useState(()=>window.innerWidth < 700);
  const legendBeforeTourRef=useRef<boolean|null>(null);
  const [showLabels, setShowLabels] = useState(true);
  const showLabelsRef = useRef(true);
  const activeTourStop = tourRunning && tourStops.length ? tourStops[tourIndex % tourStops.length] : null;

  useEffect(()=>{if(!walkMode&&legendBeforeWalkRef.current!==null){setLegendCollapsed(legendBeforeWalkRef.current);legendBeforeWalkRef.current=null;}},[walkMode]);

  useEffect(() => {
    const key = import.meta.env.VITE_ARCGIS_API_KEY as string | undefined;
    if (key) esriConfig.apiKey = key;
  }, []);

  useEffect(() => {
    onSelectRef.current = onSelect;
  }, [onSelect]);

  useEffect(() => {
    const exit = (event: KeyboardEvent) => { if (event.key === 'Escape') setImmersive(false); };
    window.addEventListener('keydown', exit);
    return () => window.removeEventListener('keydown', exit);
  }, []);

  useEffect(() => {
    selectedIdRef.current = selectedId;
  }, [selectedId]);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;

    const map = new ArcGISMap({ basemap: 'osm' });
    const basemap = map.basemap;
    basemap?.load().then(() => {
      basemap.baseLayers.forEach((layer) => { layer.opacity = 1; });
      basemap.referenceLayers.forEach((layer) => { layer.opacity = 1; });
    }).catch(() => undefined);
    const highlightLayer = new GraphicsLayer({ title: 'Selection highlight', listMode: 'hide', elevationInfo: { mode: 'relative-to-ground', offset: 1 } });
    const tourHighlightLayer=new GraphicsLayer({title:'Guided tour focus',listMode:'hide',elevationInfo:{mode:'relative-to-ground',offset:1}});
    const shipsLayer = new GraphicsLayer({ title: 'Vessels', listMode: 'hide', elevationInfo: { mode: 'relative-to-ground', offset: 0.4 } });
    const treesLayer = new GraphicsLayer({ title: 'Trees', listMode: 'hide', elevationInfo: { mode: 'on-the-ground' } });
    const propsLayer = new GraphicsLayer({ title: 'Port Props', listMode: 'hide', elevationInfo: { mode: 'on-the-ground' } });
    const synthMap=new Map<number,PortFeature>();
    synthLookupRef.current = synthMap;
    map.addMany([highlightLayer, shipsLayer, treesLayer, propsLayer,tourHighlightLayer]);
    const view = new SceneView({
      container: mount,
      map,
      // A local scene is easier and lighter to navigate for a compact site like the port.
      viewingMode: 'local',
      camera: cameraFor('iso', bounds),
      qualityProfile: qualityProfileFor(quality),
      navigation: {
        momentumEnabled: true
      },
      constraints: {
        altitude: { min: 1.5, max: 60000 },
        tilt: { max: 98 },

      },
      environment: {
        background: { type: 'color', color: [188, 218, 240, 1] },
        lighting: {
          type: 'sun',
          date: new Date('2026-06-21T08:30:00Z'),
          directShadowsEnabled: false
        },
        atmosphereEnabled: false,
        starsEnabled: false
      },
      popup: { defaultPopupTemplateEnabled: false },
      ui: { components: ['zoom'] }
    });
    mapRef.current = map;
    viewRef.current = view;
    highlightLayerRef.current = highlightLayer;
    tourHighlightLayerRef.current=tourHighlightLayer;

    const home = new Home({ view });
    const compass = new Compass({ view });
    view.ui.add(home, 'top-left');
    view.ui.add(compass, 'top-left');
    view.when(() => {if(cameraRequestRef.current===0&&!tourRunningRef.current&&!walkModeRef.current)view.goTo(cameraFor('iso', bounds), { duration: 0 }).catch(() => undefined)}).catch(() => undefined);

    let idleQualityTimer: number | undefined;
    const stationaryHandle = view.watch('stationary', (stationary) => {
      const moving = !stationary;
      movingRef.current = moving;
      if(idleQualityTimer)window.clearTimeout(idleQualityTimer);
      if(moving)applyScenePerformance(view,qualityRef.current,true);
      else idleQualityTimer=window.setTimeout(()=>{if(view.stationary)applyScenePerformance(view,qualityRef.current,false)},300);
      if (tourRunningRef.current) {
        const stops = tourStopsRef.current;
        applyTourLayerVisibility(layersRef.current, stops[tourIndexRef.current % Math.max(1, stops.length)] ?? null);
      }
    });

    const clickHandle = view.on('click', async (event) => {
      if (tourRunningRef.current) return;
      if (walkModeRef.current) {
        const hit = await view.hitTest(event);
        const result = hit.results.find((item: any) => item.graphic?.attributes?.OBJECTID && item.graphic?.layer !== highlightLayerRef.current) as any;
        const objectId = Number(result?.graphic?.attributes?.OBJECTID);
        const feature = featureForHit(result,event.mapPoint);
        if (feature && !contextLayers.has(feature.properties.layer)) {
          highlightRef.current?.remove();
          highlightRef.current = null;
          highlightLayerRef.current?.removeAll();
          if (result?.graphic?.geometry) addHighlight(feature, result.graphic.geometry);
          onSelectRef.current(feature);
          return;
        }
        const pt = event.mapPoint;
        if (pt && pt.longitude != null && pt.latitude != null) {
          const cur = view.camera.position;
          const from: XY = [cur.longitude ?? bounds.centerLon, cur.latitude ?? bounds.centerLat];
          const to: XY = [pt.longitude, pt.latitude];
          const heading = headingBetween(from, to);
          const distM = Math.hypot((to[0] - from[0]) * 111_320 * Math.cos(from[1] * Math.PI / 180), (to[1] - from[1]) * 110_540);
          const moveM = Math.min(distM * 0.9, 20);
          const rad = heading * Math.PI / 180;
          const nextLon = from[0] + Math.sin(rad) * moveM / Math.max(1, 111_320 * Math.cos(from[1] * Math.PI / 180));
          const nextLat = from[1] + Math.cos(rad) * moveM / 110_540;
          view.goTo(new Camera({
            position: new Point({ longitude: nextLon, latitude: nextLat, z: walkHeightRef.current, spatialReference: { wkid: 4326 } }),
            tilt: 89,
            heading,
            fov: 76
          }), { duration: Math.min(360, Math.max(140, moveM * 1.5)), easing: 'ease-out' }).catch(() => undefined);
        }
        return;
      }
      const hit = await view.hitTest(event);
      const result = hit.results.find((item: any) => item.graphic?.attributes?.OBJECTID && item.graphic?.layer !== highlightLayerRef.current) as any;
      const objectId = Number(result?.graphic?.attributes?.OBJECTID);
      const feature = featureForHit(result,event.mapPoint);
      highlightRef.current?.remove();
      highlightRef.current = null;
      highlightLayerRef.current?.removeAll();
      if (result?.graphic?.geometry && feature) addHighlight(feature, result.graphic.geometry);
      onSelectRef.current(feature);
    });

    const pressedKeys = new Set<string>();
    let walkRaf = 0;
    let lastWalkTime = 0;
    let dragLastX = 0;
    let dragLastY = 0;

    const stepWalk = (now: number) => {
      if (!walkModeRef.current || document.hidden) {
        clearWalkInputRef.current();
        walkRaf = 0;
        return;
      }
      const dt = lastWalkTime ? Math.min(0.06, (now - lastWalkTime) / 1000) : 0.016;
      lastWalkTime = now;

      let forward = walkInputRef.current.forward+(autoWalkingRef.current?1:0);
      let strafe = 0;
      let turn = walkInputRef.current.turn;
      if (pressedKeys.has('w') || pressedKeys.has('arrowup')) forward += 1;
      if (pressedKeys.has('s') || pressedKeys.has('arrowdown')) forward -= 1;
      if (pressedKeys.has('d')) strafe += 1;
      if (pressedKeys.has('a')) strafe -= 1;
      if (pressedKeys.has('arrowleft') || pressedKeys.has('q')) turn -= 1;
      if (pressedKeys.has('arrowright') || pressedKeys.has('e')) turn += 1;

      if (forward !== 0 || strafe !== 0 || turn !== 0) {
        const camera = view.camera.clone();
        if (turn !== 0) {
          camera.heading = (camera.heading + turn * 78 * dt + 360) % 360;
          if(turnGestureRef.current)turnGestureRef.current.travelled+=Math.abs(turn*78*dt);
        }
        if (forward !== 0 || strafe !== 0) {
          const speed = pressedKeys.has('shift') ? 24 : walkHeightRef.current > 3 ? 14 : 3.2;
          const moveAngle = Math.atan2(strafe, forward);
          const bearing = camera.heading * Math.PI / 180 + moveAngle;
          const dist = speed * dt;
          const pos = camera.position;
          const lat = pos.latitude ?? bounds.centerLat;
          const lon = pos.longitude ?? bounds.centerLon;
          const latStep = Math.cos(bearing) * dist / 110_540;
          const lonStep = Math.sin(bearing) * dist / Math.max(1, 111_320 * Math.cos(lat * Math.PI / 180));
          const bob = walkHeightRef.current <= 3 ? Math.sin(now * 0.009) * 0.025 : 0;
          const nextLon=clamp(lon+lonStep,bounds.minLon-.0003,bounds.maxLon+.0003),nextLat=clamp(lat+latStep,bounds.minLat-.0003,bounds.maxLat+.0003);
          if(nextLon!==lon+lonStep||nextLat!==lat+latStep)clearWalkInputRef.current();
          camera.position = new Point({
            longitude: nextLon,
            latitude: nextLat,
            z: walkHeightRef.current + bob,
            spatialReference: { wkid: 4326 }
          });
        }
        camera.fov = 72;
        camera.tilt = clamp(camera.tilt ?? 88, 68, 102);
        view.camera = camera;
      }
      if (pressedKeys.size > 0 || autoWalkingRef.current || walkInputRef.current.forward || walkInputRef.current.turn) {
        walkRaf = window.requestAnimationFrame(stepWalk);
      } else {
        walkRaf = 0;
        lastWalkTime = 0;
      }
    };

    wakeWalkRef.current = () => { if (!walkRaf) { lastWalkTime = 0; walkRaf = window.requestAnimationFrame(stepWalk); } };
    const clearWalkInput = () => { pressedKeys.clear();walkInputRef.current={forward:0,turn:0};autoWalkingRef.current=false;setAutoWalking(false);turnGestureRef.current=null;if(walkRaf)window.cancelAnimationFrame(walkRaf);walkRaf=0;lastWalkTime=0; };
    clearWalkInputRef.current=clearWalkInput;
    const onWindowKeyDown = (event: KeyboardEvent) => {
      if ((event.target as HTMLElement)?.closest('input, textarea, select, [contenteditable=true]')) return;
      if (!walkModeRef.current) return;
      const key = event.key.toLowerCase();
      if (key === 'escape') {
        clearWalkInput();
        walkModeRef.current = false;
        setWalkMode(false);
        return;
      }
      if (['w', 'a', 's', 'd', 'q', 'e', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'shift'].includes(key)) {
        if (key.startsWith('arrow')) event.preventDefault();
        if(['a','s','d','q','e','arrowleft','arrowright','arrowdown'].includes(key))clearWalkInput();
        pressedKeys.add(key);
        if (!walkRaf) {
          lastWalkTime = 0;
          walkRaf = window.requestAnimationFrame(stepWalk);
        }
      }
    };

    const onWindowKeyUp = (event: KeyboardEvent) => {
      pressedKeys.delete(event.key.toLowerCase());
    };

    window.addEventListener('blur', clearWalkInput);
    document.addEventListener('visibilitychange', clearWalkInput);
    window.addEventListener('pointerup', stopWalkHold);
    window.addEventListener('pointercancel', stopWalkHold);
    window.addEventListener('keydown', onWindowKeyDown);
    window.addEventListener('keyup', onWindowKeyUp);

    const dragHandle = view.on('drag', (event) => {
      if(event.action==='start')cameraRequestRef.current++;
      if(tourRunningRef.current && event.action==='start')setTourPaused(true);
      if (!walkModeRef.current) return;
      event.stopPropagation();
      if (event.action === 'start') {
        dragLastX = event.x;
        dragLastY = event.y;
        return;
      }
      const dx = event.x - dragLastX;
      const dy = event.y - dragLastY;
      dragLastX = event.x;
      dragLastY = event.y;
      const camera = view.camera.clone();
      camera.heading = (camera.heading - dx * 0.22 + 360) % 360;
      camera.tilt = clamp((camera.tilt ?? 88) + dy * 0.16, 65, 105);
      view.camera = camera;
    });

    const wheelHandle = view.on('mouse-wheel', (event) => {
      cameraRequestRef.current++;
      if(tourRunningRef.current)setTourPaused(true);
      if (!walkModeRef.current) {
        event.stopPropagation();
        const camera=view.camera.clone(), pos=camera.position;
        const altitude=Math.max(8,pos.z??1000), factor=event.deltaY<0?.72:1.38;
        const nextAltitude=clamp(altitude*factor,8,60000);
        const travel=(altitude-nextAltitude)*Math.tan(Math.min(camera.tilt,80)*Math.PI/180);
        const bearing=camera.heading*Math.PI/180,lat=pos.latitude??bounds.centerLat,lon=pos.longitude??bounds.centerLon;
        camera.position=new Point({longitude:lon+Math.sin(bearing)*travel/(111320*Math.cos(lat*Math.PI/180)),latitude:lat+Math.cos(bearing)*travel/110540,z:nextAltitude,spatialReference:{wkid:4326}});
        view.camera=camera;
        return;
      }
      event.stopPropagation();
      const camera = view.camera.clone();
      const pos = camera.position;
      const lat = pos.latitude ?? bounds.centerLat;
      const lon = pos.longitude ?? bounds.centerLon;
      const step = event.deltaY < 0 ? 6 : -6;
      const bearing = camera.heading * Math.PI / 180;
      camera.position = new Point({
        longitude: lon + Math.sin(bearing) * step / Math.max(1, 111_320 * Math.cos(lat * Math.PI / 180)),
        latitude: lat + Math.cos(bearing) * step / 110_540,
        z: walkHeightRef.current,
        spatialReference: { wkid: 4326 }
      });
      camera.tilt = clamp(camera.tilt ?? 88, 65, 105);
      view.camera = camera;
    });

    const keyHandle = view.on('key-down', (event) => {
      if (!walkModeRef.current) return;
      const key = event.key.toLowerCase();
      if (['w', 'a', 's', 'd', 'q', 'e', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(key)) {
        event.stopPropagation();
      }
    });

    const shipDefs: Array<{ id: string; oid: number; nameAr: string; lengthM: number; coords: XY; heading: number; hull: [number, number, number, number]; cargo: [number, number, number, number]; moving?: { route:number } }> = [
      // Berthed ships right in the water alongside the quay cranes (BRTH_000001 / BRTH_000003)
      { id: 'VESSEL_01', oid: 910_001, nameAr: 'سفينة حاويات راسية للتفريغ - رصيف 1', lengthM: 195, coords: [31.7588976176, 31.4608589095], heading: 132, hull: [34, 58, 86, 1], cargo: [198, 92, 48, 1] },
      { id: 'VESSEL_02', oid: 910_002, nameAr: 'سفينة حاويات راسية للتفريغ - رصيف 1', lengthM: 185, coords: [31.76280064, 31.45740099], heading: 132, hull: [44, 72, 96, 1], cargo: [38, 128, 86, 1] },
      { id: 'VESSEL_03', oid: 910_003, nameAr: 'سفينة بضائع عامة راسية - رصيف 3', lengthM: 165, coords: [31.7700144744, 31.4648960244], heading: 132, hull: [58, 78, 94, 1], cargo: [198, 138, 42, 1] },
      // Illustrative arrivals/departures through source marine channel to dedicated quays.
      { id: 'VESSEL_04', oid: 910_004, nameAr: 'سفينة حاويات متحركة - الحوض الرئيسي', lengthM: 180, coords: [31.7575, 31.4648], heading: 128, hull: [30, 54, 82, 1], cargo: [204, 88, 44, 1], moving: { route:0 } },
      { id: 'VESSEL_05', oid: 910_005, nameAr: 'سفينة بضائع متحركة - الحوض الملاحي', lengthM: 165, coords: [31.7615, 31.4642], heading: 38, hull: [68, 56, 54, 1], cargo: [194, 146, 62, 1], moving: { route:1 } }
    ];
    const movingShips: Array<{ route:number; seconds:number; feature:PortFeature; lengthM: number; hull: [number, number, number, number]; cargo: [number, number, number, number]; lastReverse: boolean; graphic: Graphic }> = [];
    const shipGraphics: Graphic[] = [];
    for (const def of shipDefs) {
      const sf: PortFeature = {
        id: def.id,
        type: 'Feature',
        geometry: { type: 'Point', coordinates: def.coords },
        properties: {
          asset_id: def.id,
          layer: 'MarineTraffic',
          layerAliasAr: 'السفن والحركة الملاحية',
          name_ar: def.nameAr,
          year: '2026',
          changeClass: 'existing',
          changeLabelAr: 'نشط',
          length_m: def.lengthM,
          status: def.moving ? 'underway' : 'moored'
        }
      };
      synthMap.set(def.oid, sf);
      const initial=def.moving?sampleShipVoyage(initialVoyageSeconds(def.moving.route),def.moving.route):{coords:def.coords,heading:def.heading};
      sf.geometry.coordinates=initial.coords;
      if(def.moving)sf.properties.status=sampleShipVoyage(initialVoyageSeconds(def.moving.route),def.moving.route).state;
      const g = new Graphic({
        geometry: shipMesh(initial.coords,initial.heading,def.lengthM,def.hull,def.cargo),
        attributes: { OBJECTID: def.oid, featureId: def.id, asset_id: def.id, layer: 'MarineTraffic', layerLabel: 'السفن والحركة الملاحية', year: '2026' },
        symbol: {type:"mesh-3d",symbolLayers:[{type:"fill"}]} as any
      });
      shipGraphics.push(g);
      if (def.moving) movingShips.push({ ...def.moving, seconds:initialVoyageSeconds(def.moving.route),feature:sf, lengthM: def.lengthM, hull: def.hull, cargo: def.cargo, lastReverse: false, graphic: g });
    }
    shipsLayer.addMany(shipGraphics);
    let lastShipTime=performance.now();
    const shipTimer = window.setInterval(() => {
      const now=performance.now(),dt=Math.min(1,(now-lastShipTime)/1000);lastShipTime=now;
      if(document.hidden || movingRef.current || !shipsLayer.visible)return;
      for (const ship of movingShips) {
        // Cached arrival, approach, dock dwell and departure: no source scans per tick.
        ship.seconds+=dt;
        const pose=sampleShipVoyage(ship.seconds,ship.route);
        const previousStatus=ship.feature.properties.status;
        ship.feature.geometry.coordinates=pose.coords;
        ship.feature.properties.status=pose.state;
        ship.graphic.attributes.status=pose.state;
        if(pose.state!=='moored'||previousStatus!=='moored')ship.graphic.geometry=shipMesh(pose.coords,pose.heading,ship.lengthM,ship.hull,ship.cargo);
      }
    }, 200);

    return () => {
      cameraRequestRef.current++;
      clearWalkInput();
      clearWalkInputRef.current=()=>{};
      wakeWalkRef.current = () => undefined;
      window.removeEventListener('blur', clearWalkInput);
      document.removeEventListener('visibilitychange', clearWalkInput);
      window.removeEventListener('pointerup', stopWalkHold);
      window.removeEventListener('pointercancel', stopWalkHold);
      window.removeEventListener('keydown', onWindowKeyDown);
      window.removeEventListener('keyup', onWindowKeyUp);
      window.clearInterval(shipTimer);
      if(idleQualityTimer)window.clearTimeout(idleQualityTimer);
      stationaryHandle.remove();
      clickHandle.remove();
      dragHandle.remove();
      wheelHandle.remove();
      keyHandle.remove();
      highlightRef.current?.remove();
      view.destroy();
      viewRef.current = null;
      mapRef.current = null;
      layersRef.current = [];
      highlightLayerRef.current = null;
      tourHighlightLayerRef.current=null;
      tourHighlightCacheRef.current=new WeakMap();
      graphicLookupRef.current = new Map();
      if (tourTimerRef.current) window.clearTimeout(tourTimerRef.current);
    };
  }, []);

  useEffect(() => {
    const view = viewRef.current;
    qualityRef.current = quality;
    if (!view) return;
    applyScenePerformance(view, quality);
    if (tourRunningRef.current) applyTourLayerVisibility(layersRef.current, activeTourStop);
    else applyNavigationLayerVisibility(layersRef.current, !view.stationary);
  }, [quality]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const visibleProps = map.layers.find(layer => layer.title === 'Port Props') as GraphicsLayer | undefined;
    const visibleTrees = map.layers.find(layer => layer.title === 'Trees') as GraphicsLayer | undefined;
    const stacks = createContainerStacks(features);
    const props = createPortProps(features);
    const trees = createRoadsideTrees(features);
    visibleProps?.removeAll(); visibleProps?.addMany(batchStaticMeshes([...stacks.graphics, ...props.graphics]));
    visibleTrees?.removeAll(); visibleTrees?.addMany(batchStaticMeshes(trees.graphics));
    const synth = new Map<number, PortFeature>([...synthLookupRef.current].filter(([, feature]) => feature.properties.layer === 'MarineTraffic'));
    stacks.features.forEach((f, i) => synth.set(stacks.oids[i], f));
    props.features.forEach((f, i) => synth.set(props.oids[i], f));
    trees.features.forEach((f, i) => synth.set(900_000 + i, f));
    synthLookupRef.current = synth;
    const ships = map.layers.find(layer => layer.title === 'Vessels');
    if (ships) ships.visible = features.some(f => f.properties.year === '2026' && ['Berths', 'WaterBasins', 'NavigationChannel'].includes(f.properties.layer));
    const generated = createGraphics(features, td, yearMode, quality);
    const layers = createLayers(generated, td);
    map.removeMany(layersRef.current);
    map.addMany(layers);
    layersRef.current = layers;
    applyNavigationLayerVisibility(layersRef.current, movingRef.current);
    const lbl = layersRef.current.find((l) => l.id === 'landmark-labels');
    if (lbl) lbl.visible = showLabelsRef.current;
    lookupRef.current = generated.lookup;
    const graphicLookup = new Map<string, Graphic>();
    for (const graphic of [...generated.polygons, ...generated.lines, ...generated.points]) {
      const featureId = String(graphic.attributes?.featureId ?? '');
      if (featureId && !graphicLookup.has(featureId)) graphicLookup.set(featureId, graphic);
    }
    graphicLookupRef.current = graphicLookup;
    highlightRef.current?.remove();
    highlightRef.current = null;
    highlightLayerRef.current?.removeAll();
    setSceneStats({ layers: layers.length, graphics: generated.lookup.size });
    if (tourRunningRef.current) {
      const stops = tourStopsRef.current;
      applyTourLayerVisibility(layersRef.current, stops[tourIndexRef.current % Math.max(1, stops.length)] ?? null);
    }
  }, [features, td, yearMode, quality]);

  // Filter application is an explicit camera event, unlike year-only redraws.
  // Debounce searches and never compete with a tour, walker or direct drag.
  useEffect(()=>{
    if(filterFocusKey===undefined||filterFocusKey===lastFilterFocusKeyRef.current)return;
    cameraRequestRef.current++;
    let cancelled=false;
    const timer=window.setTimeout(()=>{
      const view=viewRef.current;
      if(!view||!features.length||walkModeRef.current||tourRunningRef.current||view.interacting||movingRef.current)return;
      const reset=filterFocusKey===defaultFilterFocusKeyRef.current;
      const operational=features.filter(f=>!contextLayers.has(f.properties.layer));
      const targets=operational.length?operational:features;
      const targetBounds=reset?bounds:computeBounds(targets);
      let tallest=0;
      if(!reset)for(const feature of targets)tallest=Math.max(tallest,profileForFeature(feature,yearMode,quality).height);
      const aspect=Math.max(.45,view.width/Math.max(1,view.height));
      const minimumSpan=Math.max(410,tallest*5);
      const safeBounds={...targetBounds,widthMeters:Math.max(targetBounds.widthMeters,minimumSpan),depthMeters:Math.max(targetBounds.depthMeters,minimumSpan)};
      if(aspect<.8){safeBounds.widthMeters*=1.25;safeBounds.depthMeters*=1.25;}
      const camera=cameraFor('iso',safeBounds);
      const duration=window.matchMedia('(prefers-reduced-motion: reduce)').matches?0:400;
      view.goTo(camera,{duration,easing:'ease-in-out'}).then(()=>{
        if(!cancelled){lastFilterFocusKeyRef.current=filterFocusKey;setViewMode('iso');}
      }).catch(()=>undefined);
    },350);
    return ()=>{cancelled=true;window.clearTimeout(timer)};
  },[filterFocusKey,features,bounds,yearMode,quality]);

  useEffect(() => {
    const view = viewRef.current;
    if (!view || !selectedId) {
      highlightRef.current?.remove();
      highlightRef.current = null;
      highlightLayerRef.current?.removeAll();
      return;
    }
    const graphic = graphicLookupRef.current.get(selectedId);
    const objectId = Number(graphic?.attributes?.OBJECTID);
    const feature = lookupRef.current.get(objectId);
    highlightRef.current?.remove();
    highlightRef.current = null;
    highlightLayerRef.current?.removeAll();
    if (graphic?.geometry && feature) addHighlight(feature, graphic.geometry);
  }, [selectedId, sceneStats.layers]);

  useEffect(() => {
    tourRunningRef.current = tourRunning;
    if (!tourRunning) {
      if (tourTimerRef.current) window.clearTimeout(tourTimerRef.current);
      tourTimerRef.current = null;
      applyTourLayerVisibility(layersRef.current, null);
      if (viewRef.current) applyScenePerformance(viewRef.current, qualityRef.current);
    }
  }, [tourRunning]);

  useEffect(() => {
    tourPausedRef.current = tourPaused;
  }, [tourPaused]);

  useEffect(() => {
    tourIndexRef.current = tourIndex;
  }, [tourIndex]);

  useEffect(() => {
    tourStopsRef.current = tourStops;
  }, [tourStops]);

  useEffect(() => {
    if (tourIndex >= tourStops.length && tourStops.length) setTourIndex(0);
    if (tourRunning && !tourStops.length) stopTour();
  }, [tourStops.length, tourIndex, tourRunning]);

  useEffect(()=>{
    if(!tourRunning)return;
    let timer=0;const resized=()=>{window.clearTimeout(timer);timer=window.setTimeout(()=>setTourViewportRevision(n=>n+1),180)};
    window.addEventListener('resize',resized);return ()=>{window.removeEventListener('resize',resized);window.clearTimeout(timer)};
  },[tourRunning]);

  useEffect(() => {
    const stop=activeTourStop,view=viewRef.current;if(!tourRunning||!stop||!view)return;
    let cancelled=false,ownedAnimation:{stop:()=>void}|null=null;
    view.when().then(()=>{
      if(cancelled||view.destroyed||!tourRunningRef.current)return;
      applyTourLayerVisibility(layersRef.current,stop);
      const card=mountRef.current?.parentElement?.querySelector('.tourComparison')?.getBoundingClientRect();
      const camera=view.camera.clone();camera.fov=55;view.camera=camera;
      const mobile=view.width<700&&stop.id!=='overview',anchor=mobile?tourMapAnchor(stop,yearMode,quality):null;
      const target=mobile?{target:anchor!,scale:stop.id==='berths'?1900:1700,tilt:55,heading:38}:viewpointForTourStop(stop,view,card);
      const request=view.goTo(target,{duration:window.matchMedia('(prefers-reduced-motion: reduce)').matches?0:450,easing:'ease-in-out'});ownedAnimation=view.animation??null;
      return request.then(async()=>{if(mobile&&anchor&&!cancelled&&mountRef.current)await alignMobileTour(view,anchor,mountRef.current,()=>cancelled||view.destroyed||!tourRunningRef.current)});
    }).catch(()=>undefined);
    return ()=>{cancelled=true;if(!view.destroyed&&ownedAnimation&&view.animation===ownedAnimation)ownedAnimation.stop();};
  }, [activeTourStop, tourRunning, tourIndex, tourStops.length,tourViewportRevision,yearMode,quality]);

  useEffect(()=>{
    const layer=tourHighlightLayerRef.current;
    if(!tourRunning||!activeTourStop){layer?.removeAll();return;}
    addTourHighlight(activeTourStop);
  },[activeTourStop,tourRunning,features,yearMode,quality]);

  useEffect(() => {
    if (tourTimerRef.current) window.clearTimeout(tourTimerRef.current);
    tourTimerRef.current = null;
    if (!tourRunning || tourPaused || !tourStops.length) return;
    tourTimerRef.current = window.setTimeout(() => {
      setTourIndex((current) => (current + 1) % tourStops.length);
    }, 9500);
    return () => {
      if (tourTimerRef.current) window.clearTimeout(tourTimerRef.current);
      tourTimerRef.current = null;
    };
  }, [tourRunning, tourPaused, tourIndex, tourStops.length]);

  function featureForHit(result:any,eventPoint:Point|null|undefined):PortFeature|null {
    const ids:number[]=result?.graphic?.attributes?.batchMembers??[Number(result?.graphic?.attributes?.OBJECTID)];
    const candidates=ids.map(id=>lookupRef.current.get(id)??synthLookupRef.current.get(id)).filter((f):f is PortFeature=>!!f);
    const pt=result?.mapPoint??eventPoint;if(!pt)return candidates[0]??null;
    const x=pt.longitude??pt.x,y=pt.latitude??pt.y;
    let nearest:PortFeature|null=null,best=Infinity;
    for(const feature of candidates){
      const rings=ringParts(feature);
      if(rings.length){
        const parts=feature.geometry.type==='MultiPolygon'?feature.geometry.coordinates as number[][][][]:[feature.geometry.coordinates as number[][][]];
        if(parts.some(part=>part[0]&&pointInRing(x,y,part[0])&&!part.slice(1).some(hole=>pointInRing(x,y,hole))))return feature;
      }
      const center=centerOfFeature(feature);if(!center)continue;
      let distance=Math.hypot((center[0]-x)*111320*Math.cos(y*Math.PI/180),(center[1]-y)*110540);
      for(const path of lineParts(feature))for(let i=1;i<path.length;i++){
        const ax=(path[i-1][0]-x)*111320*Math.cos(y*Math.PI/180),ay=(path[i-1][1]-y)*110540,bx=(path[i][0]-x)*111320*Math.cos(y*Math.PI/180),by=(path[i][1]-y)*110540;
        const dx=bx-ax,dy=by-ay,t=clamp(-(ax*dx+ay*dy)/(dx*dx+dy*dy||1),0,1);distance=Math.min(distance,Math.hypot(ax+t*dx,ay+t*dy));
      }
      if(distance<best){best=distance;nearest=feature;}
    }
    return nearest;
  }

  function addHighlight(feature: PortFeature, geometry: Graphic['geometry']) {
    const layer = highlightLayerRef.current;
    if (!layer || !geometry) return;
    const sourceGraphic=graphicLookupRef.current.get(feature.id);
    const sourceGeometry=sourceGraphic?.geometry??geometry;
    layer.add(new Graphic({geometry:sourceGeometry,symbol:highlightSymbol(feature,sourceGeometry.type),attributes:{featureId:feature.id}}));
  }

  function addTourHighlight(stop: TourStop) {
    const layer=tourHighlightLayerRef.current;
    if(!layer)return;
    layer.removeAll();
    // All actual visible targets, both snapshots and every change class. The
    // overview traces only the port boundary, not every nested land parcel.
    let variants=tourHighlightCacheRef.current.get(stop.features);
    if(!variants){variants=new Map();tourHighlightCacheRef.current.set(stop.features,variants)}
    const key=`${stop.id}:${yearMode}:${quality}`;
    let cached=variants.get(key);
    if(!cached){
      const selected=stop.id==='overview'?stop.features.filter(f=>f.properties.layer==='PortBoundary'):stop.features;
      const paths:number[][][]=[],ids:string[]=[];
      for(const feature of selected){
        const profile=profileForFeature(feature,yearMode,quality);
        const roof=['Warehouses','AdministrativeBuildings','Tanks'].includes(feature.properties.layer)?profile.height+5:3;
        const start=paths.length;
        for(const ring of ringParts(feature))if(ring.length>1)paths.push(ring.map(p=>[p[0],p[1],roof]));
        for(const line of lineParts(feature))if(line.length>1)paths.push(line.map(p=>[p[0],p[1],['Berths','QuayWalls'].includes(feature.properties.layer)?12:3]));
        for(const center of pointParts(feature)){
          const radius=Math.max(12,Math.min(35,profile.radius+7)),scale=111320*Math.cos(center[1]*Math.PI/180);
          const ring:number[][]=[];for(let i=0;i<=24;i++){const a=i*Math.PI/12;ring.push([center[0]+Math.cos(a)*radius/scale,center[1]+Math.sin(a)*radius/110540,1.1])}paths.push(ring);
        }
        if(paths.length>start)ids.push(feature.id);
      }
      if(!paths.length)return;
      const focusIds=new Set(tourFocusFor(stop).features.map(f=>f.id)),focusPaths:number[][][]=[];
      // Reuse aggregate paths by matching each feature's ring/line/point path count.
      let at=0;for(const feature of selected){const n=ringParts(feature).filter(r=>r.length>1).length+lineParts(feature).filter(r=>r.length>1).length+pointParts(feature).length;if(focusIds.has(feature.id))focusPaths.push(...paths.slice(at,at+n));at+=n;}
      const clipped=stop.id==='overview'?focusPaths:clipFocusPaths(focusPaths,tourFocusFor(stop).bounds);
      // Slim source-anchored callouts keep point machinery legible above cargo.
      for(const feature of tourFocusFor(stop).features){
        const centers=pointParts(feature);if(!centers.length)continue;
        const h=profileForFeature(feature,yearMode,quality).height+6;
        for(const c of centers){const scale=111320*Math.cos(c[1]*Math.PI/180),ring:number[][]=[];for(let i=0;i<=20;i++){const a=i*Math.PI/10;ring.push([c[0]+Math.cos(a)*7/scale,c[1]+Math.sin(a)*7/110540,h])}clipped.push([[c[0],c[1],2],[c[0],c[1],h]],ring);}
      }
      // A very large source parcel can cover the close-up with every edge
      // outside it. Mark its actual source centroid rather than a fake border.
      if(!clipped.length&&stop.id!=='overview')for(const feature of tourFocusFor(stop).features){const c=centerOfFeature(feature);if(!c)continue;const scale=111320*Math.cos(c[1]*Math.PI/180),ring:number[][]=[];for(let i=0;i<=24;i++){const a=i*Math.PI/12;ring.push([c[0]+Math.cos(a)*16/scale,c[1]+Math.sin(a)*16/110540,5])}clipped.push(ring);}
      
      cached={geometry:new Polyline({paths,hasZ:true,spatialReference:{wkid:4326}}),ids,focused:clipped.length?new Polyline({paths:clipped,hasZ:true,spatialReference:{wkid:4326}}):undefined,focusedIds:[...focusIds]};variants.set(key,cached);
    }
    // Two aggregate paths, no duplicate asset meshes and no animation loop.
    const attributes={tourStopId:stop.id,focusFeatureIds:cached.ids};
    layer.addMany([
      new Graphic({geometry:cached.geometry,attributes,symbol:tourLine([19,43,59,.75],5)}),
      new Graphic({geometry:new Polyline({paths:cached.geometry.paths.map(path=>path.map(p=>[p[0],p[1],p[2]+1.5])),hasZ:true,spatialReference:{wkid:4326}}),attributes,symbol:tourLine([245,180,62,.85],2.8)})
    ]);
    if(cached.focused)layer.addMany([
      new Graphic({geometry:cached.focused,attributes:{tourStopId:stop.id,focusFeatureIds:cached.focusedIds,focusCluster:true},symbol:tourLine([7,31,48,1],11)}),
      new Graphic({geometry:new Polyline({paths:cached.focused.paths.map(path=>path.map(p=>[p[0],p[1],p[2]+3])),hasZ:true,spatialReference:{wkid:4326}}),attributes:{tourStopId:stop.id,focusFeatureIds:cached.focusedIds,focusCluster:true},symbol:tourLine([66,229,239,1],6)})
    ]);
  }

  function stopTour() {
    if(legendBeforeTourRef.current!==null){setLegendCollapsed(legendBeforeTourRef.current);legendBeforeTourRef.current=null;}
    tourRunningRef.current=false;
    setTourRunning(false);
    setTourPaused(false);
    if (tourTimerRef.current) window.clearTimeout(tourTimerRef.current);
    tourTimerRef.current = null;
    applyTourLayerVisibility(layersRef.current, null);
    tourHighlightLayerRef.current?.removeAll();
  }

  function startTour() {
    cameraRequestRef.current++;
    if (!tourStops.length) return;
    clearWalkInputRef.current();
    tourRunningRef.current=true;
    legendBeforeTourRef.current=legendBeforeWalkRef.current??legendCollapsed;
    legendBeforeWalkRef.current=null;
    setLegendCollapsed(true);
    walkModeRef.current = false;
    setWalkMode(false);
    onSelectRef.current(null);
    setTourIndex((current) => current % tourStops.length);
    setTourPaused(false);
    setTourRunning(true);
  }

  function nextTourStop() {
    if (!tourStops.length) return;
    setTourIndex((current) => (current + 1) % tourStops.length);
  }

  function previousTourStop() {
    if (!tourStops.length) return;
    setTourIndex((current) => (current - 1 + tourStops.length) % tourStops.length);
  }

  function resetCamera(mode: 'iso' | 'top' | 'low' | 'walk') {
    cameraRequestRef.current++;
    stopTour();
    clearWalkInputRef.current();
    setViewMode(mode);
    walkModeRef.current = false;
    setWalkMode(false);
    viewRef.current?.goTo(cameraFor(mode, bounds), { duration: 360, easing: 'ease-out' }).catch(() => undefined);
  }

  function toggleWalkMode() {
    cameraRequestRef.current++;
    const view = viewRef.current;
    if (!view) return;
    clearWalkInputRef.current();
    if (walkMode) {
      walkModeRef.current = false;
      setWalkMode(false);
      view.goTo(cameraFor('iso', bounds), { duration: 240, easing: 'ease-out' }).catch(() => undefined);
      return;
    }
    stopTour();
    onSelectRef.current(null);
    legendBeforeWalkRef.current=legendCollapsed;setLegendCollapsed(true);
    walkModeRef.current = true;
    setWalkMode(true);
    walkHeightRef.current = walkHeight;
    const cam = walkStartFor(allFeaturesForBounds, bounds);
    cam.position.z = walkHeight;
    view.goTo(cam, { duration: 320, easing: 'ease-out' })
      .then(() => view.focus())
      .catch(() => undefined);
  }

  function walkToZone(layer: string) {
    cameraRequestRef.current++;
    clearWalkInputRef.current();
    const view = viewRef.current;
    if (!view) return;
    const cam = walkStartFor(allFeaturesForBounds, bounds, layer);
    cam.position.z = walkHeightRef.current;
    view.goTo(cam, { duration: 280, easing: 'ease-out' })
      .then(() => view.focus())
      .catch(() => undefined);
  }

  async function inspectAssetLayer(layer: string) {
    const view=viewRef.current;if(!view)return;
    const request=++cameraRequestRef.current;
    const candidates=features.filter(f=>f.properties.layer===layer);
    const containerCandidates=layer==='StorageYards' ? candidates.filter(f=>propText(f,'storage_type')==='container_yard') : [];
    if(containerCandidates.length)candidates.splice(0,candidates.length,...containerCandidates);
    const roadCandidates = layer==='Roads' ? candidates.filter(f=>lengthValue(f)>=100 && lengthValue(f)<=250) : [];
    const pool=roadCandidates.length ? roadCandidates : candidates;
    if(!pool.length)return;
    stopTour();clearWalkInputRef.current();walkModeRef.current=false;setWalkMode(false);
    await view.when().catch(()=>undefined);
    if(view.destroyed||viewRef.current!==view||request!==cameraRequestRef.current)return;
    if(layer==='Railways'&&pool.length){
      const years=new Set(pool.map(f=>f.properties.year));
      const obstacles=allFeaturesForBounds.filter(f=>years.has(f.properties.year)&&['Warehouses','AdministrativeBuildings','Tanks'].includes(f.properties.layer)).flatMap(f=>ringParts(f).map(ring=>({ring,minX:Math.min(...ring.map(p=>p[0])),maxX:Math.max(...ring.map(p=>p[0])),minY:Math.min(...ring.map(p=>p[1])),maxY:Math.max(...ring.map(p=>p[1]))})));
      let chosen:{center:XY;heading:number;score:number}|null=null;
      for(const rail of pool)for(const path of lineParts(rail))for(let i=1;i<path.length;i++){
        const a=path[i-1],b=path[i],len=Math.hypot((b[0]-a[0])*94900,(b[1]-a[1])*110540);if(len<35)continue;
        const probes=[.25,.5,.75].map(t=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t] as XY);
        if(probes.some(p=>obstacles.some(o=>p[0]>=o.minX&&p[0]<=o.maxX&&p[1]>=o.minY&&p[1]<=o.maxY&&pointInRing(p[0],p[1],o.ring))))continue;
        const score=Math.min(len,230);if(!chosen||score>chosen.score)chosen={center:probes[1],heading:(headingBetween(a as XY,b as XY)+40)%360,score};
      }
      if(chosen){
        stopTour();clearWalkInputRef.current();walkModeRef.current=false;setWalkMode(false);setViewMode('low');
        const camera=view.camera.clone();camera.fov=55;view.camera=camera;
        view.goTo({target:new Point({longitude:chosen.center[0],latitude:chosen.center[1],z:3,spatialReference:{wkid:4326}}),scale:700,tilt:60,heading:chosen.heading},{duration:window.matchMedia('(prefers-reduced-motion: reduce)').matches?0:400,easing:'ease-in-out'}).catch(()=>undefined);
        return;
      }
    }
    const feature=pool[Math.floor(pool.length/2)];
    if(!feature) return;
    stopTour(); clearWalkInputRef.current(); walkModeRef.current=false; setWalkMode(false);
    const profile=profileForFeature(feature,yearMode,quality),center=centerOfFeature(feature);
    if(!center) return;
    const footprint=computeBounds([feature]);
    const aspect=(viewRef.current?.width??1280)/Math.max(1,viewRef.current?.height??720);
    const fit=aspect>1.8?1.35:aspect<.8?1.5:1;
    const size=Math.max(profile.radius*7,profile.height*4,Math.max(footprint.widthMeters,footprint.depthMeters)*1.5,110)*fit;
    const targetHeight=profile.height*.48;
    const cameraTilt=62;
    const angle=225*Math.PI/180;
    viewRef.current?.goTo(new Camera({position:new Point({longitude:center[0]+Math.sin(angle)*size/(111320*Math.cos(center[1]*Math.PI/180)),latitude:center[1]+Math.cos(angle)*size/110540,z:targetHeight+size/Math.tan(cameraTilt*Math.PI/180),spatialReference:{wkid:4326}}),heading:45,tilt:cameraTilt,fov:55}),{duration:400,easing:'ease-in-out'}).catch(()=>undefined);
  }

  function toggleWalkHeight() {
    const next: 2.4 | 12 = walkHeight === 2.4 ? 12 : 2.4;
    walkHeightRef.current = next;
    setWalkHeight(next);
    const view = viewRef.current;
    if (!view || !walkModeRef.current) return;
    const cam = view.camera.clone();
    cam.position.z = next;
    cam.tilt = next === 2.4 ? 88 : 82;
    view.camera = cam;
  }

  function stopWalkHold() {
    const gesture=turnGestureRef.current;turnGestureRef.current=null;
    if(gesture&&walkModeRef.current&&viewRef.current&&gesture.travelled<10){const c=viewRef.current.camera.clone();c.heading=(c.heading+gesture.direction*(10-gesture.travelled)+360)%360;viewRef.current.camera=c;}
    walkInputRef.current = { forward: 0, turn: 0 };
  }

  function startWalkHold(forwardMeters: number, turnDeg = 0) {
    clearWalkInputRef.current();
    turnGestureRef.current=turnDeg&&viewRef.current?{heading:viewRef.current.camera.heading,direction:Math.sign(turnDeg),travelled:0}:null;
    walkInputRef.current = { forward: Math.sign(forwardMeters), turn: Math.sign(turnDeg) };
    wakeWalkRef.current();
  }

  function startAutoWalk(){
    if(!walkModeRef.current)return;
    clearWalkInputRef.current();autoWalkingRef.current=true;setAutoWalking(true);wakeWalkRef.current();
  }

  function pickBlank(event: MouseEvent<HTMLDivElement>) {
    if (event.target === mountRef.current) onSelect(null);
  }

  return <div className={`sceneWrap arcgisSceneWrap ${tourRunning ? 'tourRunning' : ''} ${walkMode ? 'walkMode' : ''} ${immersive ? 'sceneImmersive' : ''}`}>
    <div className="sceneToolbar" dir={localeDir}>
      <button aria-pressed={!walkMode && viewMode === 'iso'} className={!walkMode && viewMode === 'iso' ? 'active' : ''} onClick={() => resetCamera('iso')}>{t('scene.iso')}</button>
      <button aria-pressed={!walkMode && viewMode === 'top'} className={!walkMode && viewMode === 'top' ? 'active' : ''} onClick={() => resetCamera('top')}>{t('scene.top')}</button>
      <button aria-pressed={!walkMode && viewMode === 'low'} className={!walkMode && viewMode === 'low' ? 'active' : ''} onClick={() => resetCamera('low')}>{t('scene.low')}</button>
      <button className={walkMode ? 'active walkButton' : 'walkButton'} onClick={toggleWalkMode}>{walkMode ? t('scene.exitWalk') : t('scene.walk')}</button>
      <button className={tourRunning ? 'active' : ''} onClick={() => tourRunning ? stopTour() : startTour()}>{tourRunning ? t('scene.tour.stop') : t('scene.walkFree')}</button>
      <button className={showLabels ? 'active' : ''} onClick={() => {
        const next = !showLabels;
        showLabelsRef.current = next;
        setShowLabels(next);
        const lbl = layersRef.current.find((l) => l.id === 'landmark-labels');
        if (lbl) lbl.visible = next;
      }}>{localeDir === 'rtl' ? 'التسميات' : 'Labels'}</button>
      <button aria-pressed={immersive} className={immersive ? 'active' : ''} onClick={() => setImmersive(v => !v)}>{localeDir === 'rtl' ? (immersive ? 'تصغير العرض' : 'توسيع المشهد') : (immersive ? 'Exit focus' : 'Focus scene')}</button>
    </div>
    <label className="assetViewStrip" dir={localeDir}>
      <select aria-label={localeDir==='rtl'?'اقترب من التفاصيل':'Explore details'} value="" onChange={event=>inspectAssetLayer(event.target.value)}>
        <option value="" disabled>{localeDir==='rtl'?'اقترب من التفاصيل':'Explore details'}</option>
        {['AdministrativeBuildings','Warehouses','TerminalEquipment','Tanks','Berths','Terminals','StorageYards','Roads','Railways','Gates','ParkingAreas','FunctionalZones','LandParcels'].map(layer=><option key={layer} value={layer} disabled={!features.some(f=>f.properties.layer===layer)}>{td(layer)}</option>)}
      </select>
    </label>
    <div key="arcgis-mount" ref={mountRef} className="sceneCanvas arcgisSceneCanvas" onClick={pickBlank} />
    {activeTourStop && activeTourStop.comparison ? (()=>{
      const stop=activeTourStop,c=stop.comparison!,delta=c.current-c.baseline;
      const percentage=c.baseline ? `${delta>=0?'+':''}${fmt.number(delta/c.baseline*100)}%` : (localeDir==='rtl'?'جديد':'New');
      const metric=(n:number)=>formatDomain({kind:c.metric,value:n,layer:c.domainLayer},fmt,localeDir==='rtl');
      return <section className="tourPopup tourComparison" dir={localeDir} aria-label={localeDir==='rtl'?'مقارنة 2016 و2026':'2016 and2026 comparison'}>
        <header className="tourComparisonHead"><span>{localeDir==='rtl'?'جولة المقارنة':'Comparison tour'} · {tourIndex+1}/{tourStops.length}</span><button onClick={stopTour} aria-label={localeDir==='rtl'?'إغلاق الجولة':'Close tour'}>×</button></header>
        <h3>{stop.title}</h3>{stop.id!=='overview'&&<p className="tourFocusCaption">{localeDir==='rtl'?'لقطة مقربة من القطاع · المقارنة تشمل القطاع كاملًا':'Sector close-up · comparison covers the whole sector'}</p>}
        <p className="tourComparisonCaption">{localeDir==='rtl'?(c.metric==='area'?'مساحة البصمة المصدرية':c.metric==='length'?(c.domainLayer==='Roads'?'طول شبكة الطرق':'الطول المقاس في المصدر'):'الأوناش والمعدات أو البوابات'):(c.metric==='area'?'Source footprint area':c.metric==='length'?(c.domainLayer==='Roads'?'Road network length':'Source measured length'):'Cranes, equipment or gates')}</p>
        <div className="tourYearColumns"><div><small>2016</small><strong>{metric(c.baseline)}</strong></div><div><small>2026</small><strong>{metric(c.current)}</strong></div></div>
        <div className="tourNetChange"><b>{localeDir==='rtl'?'التغير الفعلي':'Measured change'}: {delta>=0?'+':''}{metric(delta)}</b><span>{percentage}</span></div>
        <details><summary>{localeDir==='rtl'?'تفاصيل القطاعات ومنهج المقارنة':'Sector details and comparison basis'}</summary><p>{localeDir==='rtl'?'المقارنة تستخدم المساحة أو الطول المقاس، والأعداد للأوناش والبوابات فقط. مساحات القطاعات منفصلة ولا تمثل طاقة تشغيلية.':'Comparison uses measured area or length; only equipment and gates use counts. Sector footprints remain separate and do not measure operating capacity.'}</p>{stop.detailRows.map(row=><div className="tourSectorRow" key={row.label}><span>{row.label}</span><b dir="ltr">{row.value}</b></div>)}</details>
        <div className="tourActions"><button onClick={previousTourStop}>{t('scene.tour.previous')}</button><button onClick={()=>setTourPaused(v=>!v)}>{tourPaused?t('scene.tour.resume'):t('scene.tour.pause')}</button><button onClick={nextTourStop}>{t('scene.tour.next')}</button><button onClick={()=>{setTourIndex(0);setTourPaused(false)}}>{localeDir==='rtl'?'إعادة':'Restart'}</button></div>
      </section>;
    })():null}
    <div className={`mapLegend ${legendCollapsed ? 'collapsed' : ''}`} dir={localeDir}>
      <div className="legendHeader">
        <div className="legendTitleRow">
          <b>{t('scene.legendTitle')}{legendYear&&<small className="legendMetricCaption">{localeDir==='rtl'?'المساحات والأطوال والأعداد — ':'Area, length and counts — '}{legendYear}</small>}</b>
          <button
            type="button"
            className="legendToggleBtn"
            onClick={() => { if(tourRunning)stopTour(); setLegendCollapsed(!legendCollapsed); }}
            aria-expanded={!legendCollapsed}
            title={t('scene.legendTitle')}
          >
            {legendCollapsed ? '+' : '−'}
          </button>
        </div>
        {!legendCollapsed && (
          <div>
            <button type="button" onClick={onShowAllLayers}>{t('filter.showAll')}</button>
            <button type="button" onClick={onHideAllLayers}>{t('filter.hideAll')}</button>
          </div>
        )}
      </div>
      {!legendCollapsed && (legendLayers.length ? legendLayers : layerSpecs.map((spec) => ({
        id: spec.layerIds[0],
        visible: true,
        count: 0,
        label: layerTitle(spec, td)
      }))).map((layer) => {
        const spec = symbolSpecForLayer(layer.id);
        
        return <button
          type="button"
          key={layer.id}
          className={`legendLayer ${layer.visible ? 'visible' : 'hidden'}`}
          onClick={() => onToggleLayer?.(layer.id)}
          title={layer.label ?? td(layer.id)}
          aria-pressed={layer.visible}
        >
          <span className="legendSymbol" style={{background:`rgb(${spec.color.slice(0,3).join(',')})`}}><LayerGlyph layer={layer.id} /></span>
          <span className="legendLabel">{layer.label ?? td(layer.id)}</span>
          <em title={'metricTitle' in layer ? String(layer.metricTitle??'') : undefined}>{('metricDisplay' in layer && layer.metricDisplay) || formatDomain(domainQuantity(features,layer.id,legendYear),fmt,localeDir==='rtl')}</em>
        </button>;
      })}
    </div>
    <div className="sceneIllustrationNote" dir={localeDir}>{localeDir === 'rtl' ? 'مجسمات توضيحية • الارتفاعات تقديرية' : 'Illustrative models • estimated heights'}</div>
    <div className={`sceneHint ${walkMode ? 'walkHint' : ''}`} dir={localeDir}>{walkMode ? t('scene.walkHint') : t('scene.hint')}</div>
    {walkMode && (
      <div className="walkHud" dir={localeDir}>
        <div className="walkHudHead"><strong>{localeDir==='rtl'?'التجول الميداني':'Field walk'}</strong><span role="status">{autoWalking?(localeDir==='rtl'?'مشي تلقائي':'Auto walking'):(localeDir==='rtl'?'متوقف':'Stopped')}</span><button type="button" className="walkExitBtn" onClick={toggleWalkMode}>{localeDir==='rtl'?'خروج ✕':'Exit ✕'}</button></div>
        <div className="walkDirectionPad" dir="ltr">
          <button type="button" aria-label={localeDir==='rtl'?'يسار':'Left'} onPointerDown={()=>startWalkHold(0,-1)} onPointerUp={stopWalkHold} onPointerLeave={stopWalkHold} onPointerCancel={stopWalkHold} onKeyDown={e=>{if(['Enter',' '].includes(e.key)){e.preventDefault();startWalkHold(0,-1)}}} onKeyUp={stopWalkHold}>↶ <span>{localeDir==='rtl'?'يسار':'Left'}</span></button>
          <button type="button" className="walkPrimaryBtn" aria-pressed={autoWalking} onClick={startAutoWalk}>▲ <span>{localeDir==='rtl'?'للأمام':'Forward'}</span></button>
          <button type="button" aria-label={localeDir==='rtl'?'يمين':'Right'} onPointerDown={()=>startWalkHold(0,1)} onPointerUp={stopWalkHold} onPointerLeave={stopWalkHold} onPointerCancel={stopWalkHold} onKeyDown={e=>{if(['Enter',' '].includes(e.key)){e.preventDefault();startWalkHold(0,1)}}} onKeyUp={stopWalkHold}>↷ <span>{localeDir==='rtl'?'يمين':'Right'}</span></button>
          <button type="button" onPointerDown={()=>startWalkHold(-1)} onPointerUp={stopWalkHold} onPointerLeave={stopWalkHold} onPointerCancel={stopWalkHold} onKeyDown={e=>{if(['Enter',' '].includes(e.key)){e.preventDefault();startWalkHold(-1)}}} onKeyUp={stopWalkHold}>▼ <span>{localeDir==='rtl'?'للخلف':'Back'}</span></button>
          <button type="button" className="walkStopBtn" onClick={()=>clearWalkInputRef.current()}>■ <span>{localeDir==='rtl'?'توقف':'Stop'}</span></button>
        </div>
        <div className="walkHudTools"><select aria-label={localeDir==='rtl'?'وجهة التجول':'Walking destination'} defaultValue="" onChange={e=>{walkToZone(e.target.value);e.target.value=''}}><option disabled value="">{localeDir==='rtl'?'انتقل إلى…':'Jump to…'}</option>{['AdministrativeBuildings','Warehouses','Terminals','Berths','Gates'].map(layer=><option key={layer} value={layer}>{td(layer)}</option>)}</select><button type="button" className="walkHeightBtn" onClick={toggleWalkHeight}>{walkHeight===2.4?(localeDir==='rtl'?'مستوى العين':'Eye level'):(localeDir==='rtl'?'إطلالة 12م':'12m view')}</button></div>
      </div>
    )}
  </div>;
}

