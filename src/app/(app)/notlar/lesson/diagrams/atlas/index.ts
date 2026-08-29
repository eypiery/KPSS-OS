/**
 * Atlas Teaching System — tek import noktası.
 * Tasarım: docs/architecture/atlas-teaching-system.md
 */
export { BASE_MAPS, TURKIYE_FIZIKI_ATLAS, type BaseMapSource, type MapRegionId, type MapLicense, type BaseMapBounds } from "./base-maps";
export { KUZEY_ANADOLU_BAND, TOROS_BAND, IC_ANADOLU_PLATO, DOGU_ANADOLU_PLATO, type LatLon } from "./turkey-mountain-bands";
export { KAF_LINE, DAF_LINE } from "./turkey-fault-lines";
export { createProjector, type Projector } from "./projection";
export { getDiagramMaxWidth, CONCEPT_DIAGRAM_MAX_WIDTH, type DiagramKind } from "./diagram-kind";
export {
  AtlasCanvas,
  type ViewWindow,
  type AtlasLegendItem,
  type AtlasPinSpec,
  MapSpotlight,
  GeoNumberBadge,
  LeaderLine,
  InfoCard,
  GeoArrow,
  GeoFlowArrow,
  GeoRegionHighlight,
  GeoSpreadZone,
  MapLayerLegend,
} from "./overlays";
export { AtlasTimeline, type AtlasTimelineItem } from "./timeline";
