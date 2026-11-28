import type {GeoJSONSource, Map as MlMap} from 'maplibre-gl';
import {config, categoryForPlace} from './config';
import {boundsOf, type Bounds} from './map-gl';
import type {Place} from './types';

const EMPTY:GeoJSON.FeatureCollection={type:'FeatureCollection',features:[]};
const OPEN_LAYER='pins-week-icon';

/** Category pin: a colored disc with a white glyph, drawn as a 2x sprite to match the old CSS pin. */
function pinSprite(icon:string,color:string,size:number):ImageData{
 const scale=2;
 const canvas=document.createElement('canvas');
 canvas.width=size*scale;canvas.height=size*scale;
 const ctx=canvas.getContext('2d')!;
 ctx.scale(scale,scale);
 ctx.beginPath();
 ctx.arc(size/2,size/2,(size-2)/2,0,Math.PI*2);
 ctx.fillStyle=color;ctx.fill();
 ctx.lineWidth=2;ctx.strokeStyle='#fff';ctx.stroke();
 ctx.fillStyle='#fff';ctx.textAlign='center';ctx.textBaseline='middle';
 ctx.font=`${Math.round(size*0.6)}px system-ui`;
 ctx.fillText(icon,size/2,size/2+size*0.03);
 return ctx.getImageData(0,0,size*scale,size*scale);
}

export function mapPins(map:MlMap|null,openPlace:(place:Place)=>void){
 if(!map)return()=>{};
 let ready=false;
 let pending:{points:Place[];isOpen?:((p:Place)=>boolean)}|undefined;
 let displayed:Place[]|undefined;
 let previousView:{center:[number,number];zoom:number}|undefined;
 let needsFit=false;
 const ids=new WeakMap<Place,number>();
 const byId=new Map<number,Place>();
 const weekApplied=new Map<number,boolean>();
 let nextId=1;
 const featureId=(place:Place)=>{
  let id=ids.get(place);
  if(id===undefined){id=nextId++;ids.set(place,id);byId.set(id,place);}
  return id;
 };
 const iconKey=(place:Place)=>categoryForPlace(place)?.key||'default';
 const setViz=(id:string,visible:boolean)=>map.setLayoutProperty(id,'visibility',visible?'visible':'none');
 const setMode=(week:boolean)=>{
  for(const id of ['clusters-bg','clusters-count','pins-icon'])setViz(id,!week);
  setViz(OPEN_LAYER,week);
  setViz('week-veil',week);
 };
 const apply=(points:Place[],isOpen?:((p:Place)=>boolean))=>{
  const week=Boolean(isOpen);
  if(week&&!previousView){
   const center=map.getCenter();
   previousView={center:[center.lng,center.lat],zoom:map.getZoom()};
   setMode(true);needsFit=true;displayed=undefined;weekApplied.clear();
  }else if(!week&&previousView){
   setMode(false);
   map.jumpTo({center:previousView.center,zoom:previousView.zoom});
   previousView=undefined;displayed=undefined;
  }
  if(points!==displayed){
   const mapped=points.filter(p=>p.geometry);
   const features:GeoJSON.Feature[]=mapped.map(p=>({
    type:'Feature',
    id:featureId(p),
    geometry:p.geometry!,
    properties:{icon:`${week?'pin-s':'pin'}-${iconKey(p)}`,sort:week&&!isOpen!(p)?1:0}
   }));
   (map.getSource(week?'pins-week':'pins') as GeoJSONSource).setData({type:'FeatureCollection',features});
   if(week&&needsFit&&mapped.length){
    map.fitBounds(boundsOf(mapped) as Bounds,{padding:{top:68,right:18,bottom:72,left:18},maxZoom:16,duration:0});
    needsFit=false;
   }
   displayed=points;
  }
  if(isOpen){
   let faded=0;
   for(const place of points){
    if(!place.geometry)continue;
    const id=featureId(place);
    const open=isOpen(place);
    if(!open)faded++;
    if(weekApplied.get(id)!==open){
     map.setFeatureState({source:'pins-week',id},{open});
     weekApplied.set(id,open);
    }
   }
   document.body.dataset.weekFaded=String(faded);
  }else{
   document.body.dataset.weekFaded='0';
  }
  if(points.some(p=>p.geometry))document.body.dataset.pinsReady='1';
 };
 const setup=()=>{
  if(ready)return;
  ready=true;
  for(const category of config.categories){
   map.addImage(`pin-${category.key}`,pinSprite(category.icon,category.color,28),{pixelRatio:2});
   map.addImage(`pin-s-${category.key}`,pinSprite(category.icon,category.color,21),{pixelRatio:2});
  }
  map.addImage('pin-default',pinSprite('●','#425964',28),{pixelRatio:2});
  map.addImage('pin-s-default',pinSprite('●','#425964',21),{pixelRatio:2});
  // The veil dims only the basemap during the week view; symbols stay on top and keep full contrast.
  // Added first, so every overlay appended later renders above it.
  map.addLayer({id:'week-veil',type:'background',layout:{visibility:'none'},paint:{'background-color':'#fff','background-opacity':.55}});
  map.addSource('pins',{type:'geojson',data:EMPTY,cluster:true,clusterRadius:55,clusterMaxZoom:16});
  map.addSource('pins-week',{type:'geojson',data:EMPTY});
  map.addLayer({id:'clusters-bg',type:'circle',source:'pins',filter:['has','point_count'],
   paint:{'circle-radius':22,'circle-color':'#e6ebe7','circle-stroke-width':2,'circle-stroke-color':'#fff'}});
  map.addLayer({id:'clusters-count',type:'symbol',source:'pins',filter:['has','point_count'],
   layout:{'text-field':['get','point_count_abbreviated'],'text-font':['Noto Sans Bold'],'text-size':17},
   paint:{'text-color':'#253e34'}});
  const pinPaint={'icon-opacity':['case',['boolean',['feature-state','open'],true],1,0.15] as unknown as import('maplibre-gl').DataDrivenPropertyValueSpecification<number>};
  map.addLayer({id:'pins-icon',type:'symbol',source:'pins',filter:['all',['!',['has','point_count']]],
   layout:{'icon-image':['get','icon'],'icon-allow-overlap':true,'icon-ignore-placement':true,'symbol-sort-key':['get','sort']},
   paint:pinPaint});
  map.addLayer({id:OPEN_LAYER,type:'symbol',source:'pins-week',
   layout:{'icon-image':['get','icon'],'icon-allow-overlap':true,'icon-ignore-placement':true,'symbol-sort-key':['get','sort']},
   paint:pinPaint});
  const openFrom=(layer:string)=>map.on('click',layer,event=>{
   const place=byId.get(Number(event.features?.[0]?.id));
   if(place)openPlace(place);
  });
  openFrom('pins-icon');openFrom(OPEN_LAYER);
  map.on('click','clusters-bg',event=>{
   const feature=event.features?.[0];
   const clusterId=feature?.properties?.cluster_id as number|undefined;
   if(!feature||clusterId===undefined)return;
   void (map.getSource('pins') as GeoJSONSource).getClusterExpansionZoom(clusterId).then(zoom=>{
    map.easeTo({center:(feature.geometry as GeoJSON.Point).coordinates as [number,number],zoom:zoom+0.1});
   }).catch(()=>{});
  });
  const tip=document.createElement('div');
  tip.className='map-tip';tip.hidden=true;
  map.getContainer().append(tip);
  const hover=(layer:string)=>{
   map.on('mousemove',layer,event=>{
    const place=byId.get(Number(event.features?.[0]?.id));
    if(!place){tip.hidden=true;return;}
    tip.textContent=place.properties.name;
    tip.hidden=false;
    tip.style.left=`${event.point.x+12}px`;
    tip.style.top=`${event.point.y-34}px`;
   });
   map.on('mouseleave',layer,()=>{tip.hidden=true;});
  };
  hover('pins-icon');hover(OPEN_LAYER);
  if(pending){
   const next=pending;pending=undefined;
   apply(next.points,next.isOpen);
  }
 };
 if(map.isStyleLoaded())setup();else map.once('load',setup);
 return (points:Place[],isOpen?:((p:Place)=>boolean))=>{
  if(!ready){pending={points,isOpen};return;}
  apply(points,isOpen);
 };
}
