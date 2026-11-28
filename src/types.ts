export type Coordinate=[number,number];
export type Need='food'|'rest'|'hygiene'|'charge'|'storage'|'women'|'dog'|'papers'|'health';
export type Audience='drug_use'|'women'|'men';
export type ReferralLimit=''|'3_days_year';
export interface ServiceAccess { audiences:Audience[]; referral_limit:ReferralLimit }
export interface Properties {
 id:string; name:string; category:string; subcategory:string; address:string; district:string; neighbourhood:string;
 hours_text:string; opening_hours:string; direct_access:boolean|null; phone:string; notes:string;
 source:string; source_url:string; updated_at:string; geo_quality:string;
 hours_status:'parsed'|'manual'|'unknown'; needs_appointment:boolean; needs:Need[];
 audience:Audience|''; referral_limit:ReferralLimit;
 service_access?:Partial<Record<Need,Record<string,ServiceAccess>>>;
 need_hours?:Partial<Record<Need,string|string[]>>;
 appointment_hours?:Partial<Record<Need,string[]>>;
 categories?:string[]; aliases?:string[]; sources?:string[];
 google_maps_url?:string;
}
export interface Place { type:'Feature'; geometry:{type:'Point';coordinates:Coordinate}|null; properties:Properties }
