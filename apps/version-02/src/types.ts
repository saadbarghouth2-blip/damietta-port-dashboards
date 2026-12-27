export type YearMode = '2016' | '2026' | 'compare' | 'changes';
export type QualityMode = 'fast' | 'balanced' | 'full';
export type GeometryType = 'Point' | 'MultiPoint' | 'LineString' | 'MultiLineString' | 'Polygon' | 'MultiPolygon';

export interface Geometry {
  type: GeometryType;
  coordinates: unknown;
}

export interface PortFeatureProperties {
  asset_id?: string;
  parent_id?: string;
  layer: string;
  layerAliasAr: string;
  datasetAr?: string;
  year: '2016' | '2026';
  featureKey?: string;
  changeClass?: 'baseline' | 'added' | 'existing' | 'updated' | string;
  changeLabelAr?: string;
  Shape_Area?: number;
  Shape_Length?: number;
  area_sqm?: number;
  length_m?: number;
  name_ar?: string;
  name_en?: string;
  status?: string;
  [key: string]: string | number | boolean | null | undefined;
}

export interface PortFeature {
  type: 'Feature';
  id: string;
  geometry: Geometry;
  properties: PortFeatureProperties;
}

export interface LayerMetric {
  id: string;
  aliasAr: string;
  datasetAr: string;
  geometry: GeometryType | string;
  count2016: number;
  count2026: number;
  deltaCount: number;
  area2016: number;
  area2026: number;
  length2016: number;
  length2026: number;
  addedAssetIds: number;
  removedAssetIds: number;
  statusAdded2026: number;
  hasData: boolean;
  fields2016?: string[];
  fields2026?: string[];
}

export interface StyleDef { fill: string; stroke: string }

export interface DevelopmentCard {
  titleAr: string;
  baseline2016: string;
  value2026: string;
  delta: string;
  source: string;
  confidence: string;
}

export interface ReferenceTable {
  recordsByYear?: Record<string, Array<Record<string, unknown>>>;
  [key: string]: unknown;
}

export interface PortData {
  type: 'FeatureCollection';
  generatedAt: string;
  titleAr: string;
  crs: string;
  features: PortFeature[];
  metadata: {
    totals: Record<'2016' | '2026', {
      mappedFeatures: number;
      populatedLayers: number;
      areaSqm: number;
      lineLengthM: number;
      portAreaSqm: number;
      berthLengthM: number;
      roadLengthM: number;
    }>;
    deltaTotals: Record<string, number>;
    layerMetrics: LayerMetric[];
    styles: Record<string, StyleDef>;
    schemaSummary: Record<string, number>;
    developmentCards: DevelopmentCard[];
    referenceTables?: Record<string, ReferenceTable>;
    fieldPriority?: string[];
    notesAr?: string[];
    [key: string]: unknown;
  };
}

export interface PickInfo {
  feature: PortFeature;
  screenX: number;
  screenY: number;
}
