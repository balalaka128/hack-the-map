export type Coordinate=[number,number];
export interface Properties {
 id:string; name:string; category:string; subcategory:string; address:string; district:string; neighbourhood:string;
 hours_text:string; opening_hours:string; direct_access:boolean|null; phone:string; notes:string;
 source:string; source_url:string; updated_at:string; geo_quality:string;
 categories?:string[]; aliases?:string[]; sources?:string[];
}
export interface Place { type:'Feature'; geometry:{type:'Point';coordinates:Coordinate}|null; properties:Properties }
