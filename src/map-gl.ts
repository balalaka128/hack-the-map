export type Bounds = [[number,number],[number,number]];
type Pointed = {geometry?:{coordinates:[number,number]}|null};

/** MapLibre-ordered bounds ([[minLng,minLat],[maxLng,maxLat]]) over the places that have coordinates. */
export function boundsOf(places:(Pointed|null|undefined)[]):Bounds|null{
 let minLon=Infinity,minLat=Infinity,maxLon=-Infinity,maxLat=-Infinity;
 for(const place of places){
  const coordinates=place?.geometry?.coordinates;
  if(!coordinates)continue;
  const [lon,lat]=coordinates;
  if(lon<minLon)minLon=lon;
  if(lon>maxLon)maxLon=lon;
  if(lat<minLat)minLat=lat;
  if(lat>maxLat)maxLat=lat;
 }
 return Number.isFinite(minLon)?[[minLon,minLat],[maxLon,maxLat]]:null;
}

/** The hsl ramp behind the boundaries choropleth: min/mid/max anchors and the matching color. */
export function districtScale(values:Map<string,{value:number}>){
 let min=Infinity,max=-Infinity;
 for(const entry of values.values()){
  if(entry.value<min)min=entry.value;
  if(entry.value>max)max=entry.value;
 }
 const mid=(min+max)/2;
 const color=(value:number)=>{
  const ratio=max===min?.5:(value-min)/(max-min);
  return `hsl(161, 35%, ${90-ratio*60}%)`;
 };
 return {min,mid,max,color};
}

/** WebGL feature detection with an injectable context factory, so devices without a GPU take the plain-list path. */
export function webglAvailable(create:()=>unknown):boolean{
 try{return Boolean(create());}catch{return false;}
}
