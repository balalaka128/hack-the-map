import 'leaflet';

declare module 'leaflet' {
 interface MarkerCluster extends Marker { getChildCount():number; getAllChildMarkers():Marker[] }
 interface MarkerClusterGroupOptions {
  disableClusteringAtZoom?:number;
  maxClusterRadius?:number;
  removeOutsideVisibleBounds?:boolean;
  showCoverageOnHover?:boolean;
  animate?:boolean;
  iconCreateFunction?:(cluster:MarkerCluster)=>DivIcon;
 }
 interface MarkerClusterGroup extends FeatureGroup { addLayers(layers:Layer[]):this; refreshClusters():this }
 function markerClusterGroup(options?:MarkerClusterGroupOptions):MarkerClusterGroup;
}
