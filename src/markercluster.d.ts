import 'leaflet';

declare module 'leaflet' {
 interface MarkerCluster extends Marker { getChildCount():number }
 interface MarkerClusterGroupOptions {
  disableClusteringAtZoom?:number;
  maxClusterRadius?:number;
  removeOutsideVisibleBounds?:boolean;
  showCoverageOnHover?:boolean;
  animate?:boolean;
  iconCreateFunction?:(cluster:MarkerCluster)=>DivIcon;
 }
 interface MarkerClusterGroup extends FeatureGroup { addLayers(layers:Layer[]):this }
 function markerClusterGroup(options?:MarkerClusterGroupOptions):MarkerClusterGroup;
}
