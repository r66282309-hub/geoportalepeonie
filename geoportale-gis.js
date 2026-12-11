
(function(){
"use strict";
const $=id=>document.getElementById(id);
const panel=$("gisPro"), work=L.featureGroup(), selection=L.featureGroup();
layerControl.addOverlay(work,"Geometrie di lavoro");
layerControl.addOverlay(selection,"Selezione spaziale");
const say=(t)=>{$("gisStatus").textContent=t;setStatus(t);};
const protectedLayers=new Set([layer,historicLayer,rilieviLayer,heatLayer,selection]);
const names=()=>layerControl._layers.map(x=>({layer:x.layer,name:(()=>{const d=document.createElement("span");d.innerHTML=x.name;return d.textContent;})(),overlay:x.overlay}));
let analysisDrawing=false;let drawer=null,editHandler=null,mode=null,selected=[],infoActive=false,infoSerial=0,printing=false;
const originalGis=$("gpGisTool").onclick;
function showTab(tab){panel.querySelectorAll("[data-gis-tab]").forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.gisTab===tab)));panel.querySelectorAll("[data-gis-page]").forEach(p=>p.hidden=p.dataset.gisPage!==tab);if(tab==="layers")refreshLayers();if(tab==="analysis")refreshAnalysis();}
function showGis(){if(!currentSession){showLogin();return;}refreshAnalysis();gpClose();$("gpLayerPanel").hidden=true;$("gpLayersTool").setAttribute("aria-expanded","false");panel.hidden=false;}
$("gpGisTool").onclick=()=>{if(panel.hidden){showGis();showTab("analysis");}else panel.hidden=true;};
$("gisClose").onclick=()=>{panel.hidden=true;};
panel.querySelectorAll("[data-gis-tab]").forEach(b=>b.onclick=()=>showTab(b.dataset.gisTab));
$("gpLayersTool").addEventListener("click",()=>{panel.hidden=true;});
$("gisAddLayer").onclick=()=>{panel.hidden=true;originalGis();document.querySelector(".gis-extra").open=true;document.querySelector(".gis-extra").scrollIntoView({block:"start"});};
function download(name,data,type){const u=URL.createObjectURL(new Blob([data],{type}));const a=document.createElement("a");a.href=u;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(u),1000);}
function geometryFeature(l){
 const f=l.toGeoJSON();if(!(l instanceof L.Circle))return f;
 const c=l.getLatLng(),rad=l.getRadius()/6371000,lat=c.lat*Math.PI/180,lon=c.lng*Math.PI/180,ring=[];
 for(let i=0;i<96;i++){const a=i*2*Math.PI/96,p=Math.asin(Math.sin(lat)*Math.cos(rad)+Math.cos(lat)*Math.sin(rad)*Math.cos(a)),q=lon+Math.atan2(Math.sin(a)*Math.sin(rad)*Math.cos(lat),Math.cos(rad)-Math.sin(lat)*Math.sin(p));ring.push([((q*180/Math.PI+540)%360)-180,p*180/Math.PI]);}
 ring.push([...ring[0]]);return {type:"Feature",geometry:{type:"Polygon",coordinates:[ring]},properties:{...f.properties,radius_m:l.getRadius(),center_lat:c.lat,center_lon:c.lng}};
}
function updateShapes(){const old=$("gisShape").value;$("gisShape").replaceChildren(new Option("Seleziona geometria",""));work.eachLayer(l=>{$("gisShape").add(new Option(l._gisName||"Geometria "+L.stamp(l),String(L.stamp(l))));});if(old&&[...$("gisShape").options].some(o=>o.value===old))$("gisShape").value=old;else if($("gisShape").options.length>1)$("gisShape").selectedIndex=$("gisShape").options.length-1;refreshAnalysis();}
const shape=()=>work.getLayers().find(l=>String(L.stamp(l))===$("gisShape").value);
function measure(l){if(l instanceof L.Circle)return "Raggio "+l.getRadius().toFixed(0)+" m · area "+(Math.PI*l.getRadius()**2/10000).toFixed(2)+" ha";if(l instanceof L.Polygon){const ring=l.getLatLngs()[0];const area=L.GeometryUtil.geodesicArea(ring);return "Area "+(area/10000).toFixed(3)+" ha · "+area.toFixed(0)+" m²";}if(l instanceof L.Polyline){const pts=l.getLatLngs();return "Lunghezza "+formatDistance(pts.slice(1).reduce((a,p,i)=>a+p.distanceTo(pts[i]),0));}return "Coordinate "+l.getLatLng().lat.toFixed(6)+", "+l.getLatLng().lng.toFixed(6);}
function updateMeasureTip(l){l.unbindTooltip();l.bindTooltip(measure(l),{sticky:true});}
function cancel(){analysisDrawing=false;if(drawer){const d=drawer;drawer=null;d.disable();}if(editHandler){editHandler.revertLayers();editHandler.disable();editHandler=null;$("gisEdit").textContent="Modifica geometrie";}mode=null;}
function prepare(){cancel();if(printSelectionActive)stopPrintSelection("");if(measureActive){resetMeasure();if(measureActive)toggleMeasure();}infoActive=false;$("gisInfo").setAttribute("aria-pressed","false");}
function start(kind){if(!currentSession)return;prepare();mode=kind;const o={shapeOptions:{color:"#b97755",weight:3,fillOpacity:.18},allowIntersection:false,showLength:true,showArea:true,metric:true};const cls={marker:L.Draw.Marker,polyline:L.Draw.Polyline,polygon:L.Draw.Polygon,rectangle:L.Draw.Rectangle,circle:L.Draw.Circle,buffer:L.Draw.Marker}[kind];drawer=new cls(map,o);drawer.enable();say(kind==="buffer"?"Clicca il centro del buffer.":"Disegna sulla mappa; doppio clic o ultimo vertice per concludere.");panel.hidden=true;}
panel.querySelectorAll("[data-draw]").forEach(b=>b.onclick=()=>start(b.dataset.draw));$("gisBuffer").onclick=()=>{const r=Number($("gisRadius").value);if(!Number.isFinite(r)||r<1||r>100000)return say("Raggio ammesso: 1–100000 m.");start("buffer");};$("gisCancelDraw").onclick=()=>{cancel();say("Disegno annullato.");};
map.on(L.Draw.Event.CREATED,e=>{if(!mode||!drawer)return;let l=e.layer;const kind=mode;drawer=null;mode=null;if(kind==="buffer")l=L.circle(l.getLatLng(),{radius:Number($("gisRadius").value),color:"#b97755",fillOpacity:.18});l._gisName=({marker:"Punto",polyline:"Linea",polygon:"Poligono",rectangle:"Rettangolo",circle:"Cerchio",buffer:"Buffer"}[kind])+" "+(L.stamp(l));work.addLayer(l);if(!map.hasLayer(work))work.addTo(map);updateMeasureTip(l);updateShapes();$("gisShape").value=String(L.stamp(l));say(measure(l));showGis();if(analysisDrawing){$("ecoExtent").value="drawn";syncEco();$("gaA").value=String(L.stamp(l));showTab("analysis");analysisDrawing=false;}});
map.on("draw:drawstop",()=>{drawer=null;mode=null;});
$("gisEdit").onclick=()=>{if(editHandler){editHandler.save();editHandler.disable();editHandler=null;$("gisEdit").textContent="Modifica geometrie";work.eachLayer(updateMeasureTip);say("Geometrie aggiornate.");return;}if(!work.getLayers().length)return say("Disegna prima una geometria.");prepare();editHandler=new L.EditToolbar.Edit(map,{featureGroup:work});editHandler.enable();$("gisEdit").textContent="Salva modifiche";say("Sposta i vertici; poi premi Salva modifiche.");};
$("gisDelete").onclick=()=>{const l=shape();if(!l)return say("Seleziona una geometria.");cancel();work.removeLayer(l);updateShapes();say("Geometria rimossa.");};
$("gisClearDraw").onclick=()=>{cancel();work.clearLayers();updateShapes();say("Disegni rimossi.");};
$("gisExportDraw").onclick=()=>download("geometrie_peonie.geojson",JSON.stringify({type:"FeatureCollection",features:work.getLayers().map(geometryFeature)},null,2),"application/geo+json");
function inside(p,ring){let hit=false;for(let i=0,j=ring.length-1;i<ring.length;j=i++){const a=ring[i],b=ring[j];if((a.lat>p.lat)!==(b.lat>p.lat)&&p.lng<(b.lng-a.lng)*(p.lat-a.lat)/(b.lat-a.lat)+a.lng)hit=!hit;}return hit;}
function records(){return currentSession?allSegnalazioni.map(gpRow):[];}
map.on("segnalazioni:loaded",()=>{clearSelection();});
function clearSelection(){selected=[];selection.clearLayers();$("gisSelectionCount").textContent="0 osservazioni selezionate";}
$("gisSelect").onclick=async()=>{const l=shape();if(!(l instanceof L.Polygon||l instanceof L.Circle))return say("Seleziona un poligono, rettangolo o cerchio.");const owner=currentSession?.user?.id;if(!owner)return;clearSelection();$("gisSelect").disabled=true;try{const {data,error}=await sb.rpc("peonie_gis_clip",{p_area:geometryFeature(l).geometry,p_source:"all"});if(error)throw error;if(currentSession?.user?.id!==owner)return;selected=(data?.features||[]).map(f=>gpRow(f.properties));}catch(e){say("Errore selezione: "+(e.message||e));return;}finally{$("gisSelect").disabled=false;}selected.forEach(r=>L.circleMarker([Number(r.p.lat),Number(r.lon)],{radius:12,color:"#f59e0b",weight:3,fillOpacity:0,interactive:false}).addTo(selection));if(!map.hasLayer(selection))selection.addTo(map);$("gisSelectionCount").textContent=selected.length+" osservazioni selezionate";say(selected.length+" osservazioni nella geometria.");};
$("gisClearSelection").onclick=()=>{clearSelection();say("Selezione cancellata.");};
function recordFeature(r){return unifiedFeature(r.p);}
$("gisExportSelection").onclick=()=>{if(!selected.length)return say("Nessuna osservazione selezionata.");download("selezione_peonie.geojson",JSON.stringify({type:"FeatureCollection",features:selected.map(recordFeature)},null,2),"application/geo+json");};
function chosen(){return names().find(e=>String(L.stamp(e.layer))===$("gisLayer").value);}
function refreshLayers(){const old=$("gisLayer").value;$("gisLayer").replaceChildren(...names().map(e=>new Option(e.name,String(L.stamp(e.layer)))));if([...$("gisLayer").options].some(o=>o.value===old))$("gisLayer").value=old;syncStyle();}
function syncStyle(){const l=chosen()?.layer;const n=opacityCache.get(l)??l?.options?.opacity??1;$("gisOpacity").value=Math.round(n*100);$("gisOpacityValue").textContent=$("gisOpacity").value+"%";$("gisColor").disabled=!l||protectedLayers.has(l)||typeof l.setStyle!=="function";$("gisStyle").disabled=$("gisColor").disabled;}
$("gisLayer").onchange=syncStyle;
function walk(l,fn){if(l.eachLayer)l.eachLayer(x=>walk(x,fn));else fn(l);}
const styleCache=new WeakMap(),opacityCache=new WeakMap();
$("gisOpacity").oninput=()=>{const l=chosen()?.layer,v=Number($("gisOpacity").value)/100;$("gisOpacityValue").textContent=Math.round(v*100)+"%";if(!l)return;if(l!==heatLayer)opacityCache.set(l,v);if(l.setOpacity)l.setOpacity(v);else if(l===heatLayer){say("L'opacità della heatmap non è modificabile in questo pannello.");}else walk(l,x=>{if(x.setOpacity)x.setOpacity(v);else if(x.setStyle){if(!styleCache.has(x))styleCache.set(x,{opacity:x.options.opacity??1,fillOpacity:x.options.fillOpacity??.2});const o=styleCache.get(x);x.setStyle({opacity:o.opacity*v,fillOpacity:o.fillOpacity*v});}});};
$("gisStyle").onclick=()=>{const l=chosen()?.layer;if(!l||protectedLayers.has(l))return;walk(l,x=>{if(x.setStyle)x.setStyle({color:$("gisColor").value,fillColor:$("gisColor").value});});say("Simbologia aggiornata.");};
$("gisFitLayer").onclick=()=>{const l=chosen()?.layer;if(!l)return;if(l.getBounds&&l.getBounds().isValid()){if(!map.hasLayer(l))l.addTo(map);map.fitBounds(l.getBounds(),{padding:[35,35],maxZoom:17});}else say("Estensione non disponibile per questo layer.");};
$("gisFront").onclick=()=>{const l=chosen()?.layer;if(!l)return;if(l.bringToFront)l.bringToFront();else walk(l,x=>x.bringToFront?.());say("Ordine modificato all'interno del relativo pane cartografico.");};
map.on("layeradd layerremove",()=>{if(!panel.hidden&&!panel.querySelector('[data-gis-page="layers"]').hidden)refreshLayers();});
let attrs=[],filtered=[],attrPage=0;
function layerFeatures(l){if(l===layer)return records().map(recordFeature);if(l===work)return work.getLayers().map(geometryFeature);if(l===selection)return selected.map(recordFeature);if(l.toGeoJSON){const f=l.toGeoJSON();return f.type==="FeatureCollection"?f.features:[f];}return [];}
function attrValue(v){return v==null?"":typeof v==="object"?JSON.stringify(v):String(v);}
function renderAttrs(){const q=$("gisAttrSearch").value.toLowerCase();filtered=attrs.filter(f=>!q||Object.values(f.properties||{}).some(v=>attrValue(v).toLowerCase().includes(q)));const cols=[...new Set(attrs.flatMap(f=>Object.keys(f.properties||{})))];const pages=Math.max(1,Math.ceil(filtered.length/50));attrPage=Math.min(attrPage,pages-1);const table=document.createElement("table"),head=table.createTHead().insertRow();for(const k of ["Mappa",...cols]){const th=document.createElement("th");th.textContent=k;head.append(th);}const body=table.createTBody();filtered.slice(attrPage*50,attrPage*50+50).forEach(f=>{const row=body.insertRow(),cell=row.insertCell(),b=document.createElement("button");b.textContent="Vai";b.onclick=()=>{try{const bounds=L.geoJSON(f).getBounds();if(bounds.isValid()){map.fitBounds(bounds,{maxZoom:17,padding:[25,25]});$("gisAttrModal").hidden=true;}}catch(e){say("Geometria non valida.");}};cell.append(b);cols.forEach(k=>row.insertCell().textContent=attrValue(f.properties?.[k]));});$("gisAttrTable").replaceChildren(table);$("gisAttrCount").textContent=filtered.length+" record · pagina "+(attrPage+1)+"/"+pages;$("gisAttrPrev").disabled=attrPage===0;$("gisAttrNext").disabled=attrPage>=pages-1;}
$("gisAttributes").onclick=()=>{const e=chosen();if(!e)return;attrs=layerFeatures(e.layer);if(!attrs.length)return say("Nessuna geometria o attributo disponibile.");attrPage=0;$("gisAttrSearch").value="";$("gisAttrTitle").textContent=e.name+" · attributi";$("gisAttrModal").hidden=false;renderAttrs();};
$("gisAttrSearch").oninput=()=>{attrPage=0;renderAttrs();};$("gisAttrPrev").onclick=()=>{attrPage--;renderAttrs();};$("gisAttrNext").onclick=()=>{attrPage++;renderAttrs();};$("gisAttrClose").onclick=()=>{$("gisAttrModal").hidden=true;};
$("gisAttrCsv").onclick=()=>{const cols=[...new Set(filtered.flatMap(f=>Object.keys(f.properties||{})))];const csv=v=>{let t=attrValue(v);if(/^[=+\-@\t\r]/.test(t))t="'"+t;return '"'+t.replace(/"/g,'""')+'"';};download("attributi.csv","\ufeff"+[cols.map(csv).join(";"),...filtered.map(f=>cols.map(k=>csv(f.properties?.[k])).join(";"))].join("\r\n"),"text/csv;charset=utf-8");};
$("gisInfo").onclick=()=>{const l=chosen()?.layer;if(!(l instanceof L.TileLayer.WMS))return say("Seleziona un layer WMS.");prepare();infoActive=true;$("gisInfo").setAttribute("aria-pressed","true");say("Clicca un punto della mappa per interrogare il WMS.");};
map.on("click",async e=>{if(!infoActive||!currentSession)return;const l=chosen()?.layer;if(!(l instanceof L.TileLayer.WMS))return;const serial=++infoSerial;const crs=l.options.crs||map.options.crs,sw=crs.project(map.getBounds().getSouthWest()),ne=crs.project(map.getBounds().getNorthEast()),sz=map.getSize(),p=map.latLngToContainerPoint(e.latlng);const u=new URL(l._url,location.href);const params={service:"WMS",version:"1.1.1",request:"GetFeatureInfo",layers:l.wmsParams.layers,query_layers:l.wmsParams.layers,styles:l.wmsParams.styles||"",srs:crs.code||"EPSG:3857",bbox:[sw.x,sw.y,ne.x,ne.y].join(","),width:sz.x,height:sz.y,x:Math.round(p.x),y:Math.round(p.y),format:l.wmsParams.format||"image/png",info_format:"text/plain",feature_count:10};for(const [k,v] of Object.entries(params)){for(const old of [...u.searchParams.keys()])if(old.toLowerCase()===k)u.searchParams.delete(old);u.searchParams.set(k,v);}const out=$("gisInfoResult");out.hidden=false;out.textContent="Interrogazione…";try{const res=await fetch(u,{signal:AbortSignal.timeout(12000)});if(!res.ok)throw Error("HTTP "+res.status);const t=await res.text();if(serial===infoSerial&&currentSession)out.textContent=t.slice(0,12000)||"Nessuna informazione.";}catch(err){if(serial===infoSerial)out.textContent="Risposta non disponibile: verifica CORS, supporto GetFeatureInfo e formato text/plain.";}});
const coord=document.createElement("div");coord.className="gis-coordinate";coord.textContent="WGS 84 · EPSG:4326";document.querySelector(".map-shell").append(coord);map.on("mousemove",e=>coord.textContent="WGS 84 · "+e.latlng.lat.toFixed(5)+"°, "+e.latlng.lng.toFixed(5)+"°");
$("gisExportAll").onclick=()=>btnGeojson.click();$("gisKml").onclick=()=>btnKml.click();$("gisImportKml").onclick=()=>btnImportKml.click();$("gisTerrain").onclick=()=>{panel.hidden=true;btnTerrain3d.click();};
let pdfURL=null,pdfDoc=null,layoutBounds=null,printSerial=0;
function invalidatePreview(){pdfDoc=null;$("gisSave").disabled=true;if(pdfURL){URL.revokeObjectURL(pdfURL);pdfURL=null;}$("gisPdfFrame").src="about:blank";$("gisPdfFrame").hidden=true;$("gisPreviewEmpty").hidden=false;}
function openPrint(bounds){if(!currentSession)return;prepare();panel.hidden=true;layoutBounds=bounds||null;invalidatePreview();$("gisExtent").options[1].disabled=!(layoutBounds||printSelectionLayer);$("gisExtent").value=layoutBounds?"selected":"current";$("gisPrintModal").hidden=false;$("gisPrintStatus").textContent="Configura il foglio e genera l'anteprima.";}
window.peoniePrintComposer=openPrint;
$("gisPrint").onclick=()=>openPrint();$("gisPrintArea").onclick=()=>{prepare();panel.hidden=true;exportSelectedAreaPdf();};
$("gisPrintClose").onclick=()=>{if(printing)return;$("gisPrintModal").hidden=true;invalidatePreview();};
$("gisPrintModal").querySelectorAll("input,textarea,select").forEach(e=>e.addEventListener("input",()=>{if(!printing)invalidatePreview();}));
function legendEntries(){const result=[];for(const e of names().filter(x=>x.overlay&&map.hasLayer(x.layer))){if(e.layer===layer){unifiedLegend().forEach(({name,color})=>result.push({name,color}));}else if(e.layer===historicLayer)result.push({name:e.name,color:"#2563eb",square:true});else if(e.layer===rilieviLayer)result.push({name:e.name,color:"#dc2626"});else if(e.layer===heatLayer){if(map.getZoom()<=HEATMAP_MAX_ACTIVE_ZOOM)result.push({name:"Densità · bassa / media / alta",color:"#facc15",heat:true});}else if(analysisGroups.has(e.name)&&analysisResults.get(e.name)?.analysis?.legend){for(const [label,color] of analysisResults.get(e.name).analysis.legend)result.push({name:e.name+" · "+label,color,square:true});}else if(analysisGroups.has(e.name)&&e.name.startsWith("Griglia densità")){const groups=new Map();for(const f of analysisResults.get(e.name).features){const c=f.properties.classe_colore;if(!c)continue;const n=f.properties.osservazioni,a=groups.get(c)||[n,n];groups.set(c,[Math.min(a[0],n),Math.max(a[1],n)]);}for(const [color,[lo,hi]] of [...groups].sort((a,b)=>a[1][0]-b[1][0]))result.push({name:"Griglia · "+(lo===hi?lo:lo+"–"+hi)+" oss./cella",color,square:true});}else {let color="#8c9b8b";walk(e.layer,x=>{if(x.options?.fillColor||x.options?.color)color=x.options.fillColor||x.options.color;});result.push({name:e.name,color,square:true});}}return result;}
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function capture(bounds,ratio){
 const el=map.getContainer(),originalStyle=el.getAttribute("style"),center=map.getCenter(),zoom=map.getZoom(),oldSelection=printSelectionLayer,oldVisible=oldSelection&&map.hasLayer(oldSelection);
 let width=Math.min(1100,Math.max(420,el.clientWidth)),height=Math.round(width/ratio);if(height>1050){height=1050;width=Math.round(height*ratio);}
 map.closePopup();gpClose();if(oldVisible)map.removeLayer(oldSelection);
 try{el.classList.add("gis-printing");el.style.width=width+"px";el.style.height=height+"px";el.style.minHeight="0";el.style.maxWidth="none";map.invalidateSize({animate:false});map.fitBounds(bounds,{padding:[0,0],animate:false});await sleep(450);
 for(let i=0;i<20;i++){const loading=[...el.querySelectorAll(".leaflet-tile")].some(im=>!im.complete);if(!loading&&i>1)break;await sleep(150);}
 const missing=[...el.querySelectorAll("img.leaflet-tile")].some(im=>!im.complete||!im.naturalWidth);
 if(missing)throw Error("Alcune tessere cartografiche non sono disponibili. Cambia sfondo o disattiva il layer WMS problematico.");
 const p0=map.containerPointToLatLng([0,height/2]),p1=map.containerPointToLatLng([width,height/2]),meters=map.distance(p0,p1);
 const legend=legendEntries(),base=names().filter(e=>!e.overlay&&map.hasLayer(e.layer)).map(e=>e.name).join(", ");
 const attribution=[...new Set(names().filter(e=>map.hasLayer(e.layer)).map(e=>e.layer.getAttribution?.()).filter(Boolean))].map(x=>{const d=document.createElement("span");d.innerHTML=x;return d.textContent;}).join(" | ");
 const remoteWms=names().some(e=>map.hasLayer(e.layer)&&e.layer instanceof L.TileLayer.WMS);
 const canvas=await html2canvas(el,{useCORS:true,allowTaint:false,backgroundColor:"#e5e9e1",logging:false,scale:2,ignoreElements:x=>x.classList?.contains("leaflet-control-container")});
 return {image:canvas.toDataURL("image/png"),meters,legend,base,attribution,remoteWms};
 }finally{if(originalStyle===null)el.removeAttribute("style");else el.setAttribute("style",originalStyle);el.classList.remove("gis-printing");map.invalidateSize({animate:false});map.setView(center,zoom,{animate:false});if(oldVisible&&currentSession)oldSelection.addTo(map);}
}
async function compose(){
 if(printing||!currentSession)return;
 if(!window.jspdf||!window.html2canvas)return $("gisPrintStatus").textContent="Librerie PDF non disponibili.";
 printing=true;const serial=++printSerial;invalidatePreview();$("gisPreview").disabled=true;$("gisPrintClose").disabled=true;$("gisPrintStatus").textContent="Composizione della carta e caricamento delle tessere…";
 const fields=[...$("gisPrintModal").querySelectorAll("input,textarea,select")],previousDisabled=fields.map(e=>e.disabled);fields.forEach(e=>e.disabled=true);
 const settings={title:$("gisTitle").value.trim()||"Carta delle osservazioni",subtitle:$("gisSubtitle").value,author:$("gisAuthor").value,notes:$("gisNotes").value,paper:$("gisPaper").value.toLowerCase(),orientation:$("gisOrientation").value,theme:$("gisTheme").value,legend:$("gisLegend").checked,north:$("gisNorth").checked,scale:$("gisScale").checked};
 try{const bounds=$("gisExtent").value==="selected"?(layoutBounds||printSelectionLayer?.getBounds()):map.getBounds();if(!bounds)throw Error("Seleziona prima un rettangolo.");
 const pdf=new window.jspdf.jsPDF({orientation:settings.orientation,unit:"mm",format:settings.paper});const w=pdf.internal.pageSize.getWidth(),h=pdf.internal.pageSize.getHeight(),margin=10,header=30,footer=25,legendW=settings.legend?Math.min(57,w*.25):0,mapW=w-2*margin-legendW-(legendW?4:0),mapH=h-header-footer;
 const data=await capture(bounds,mapW/mapH);if(serial!==printSerial||!currentSession)return;
 const forest=settings.theme==="atlas"?[25,52,51]:[30,30,30],muted=[100,110,104],accent=settings.theme==="atlas"?[185,119,85]:[100,100,100];
 const [titleX,titleY]=layoutPos("title",margin,4,w-20,20,w,h),[mapX,mapY]=layoutPos("map",margin,header,mapW,mapH,w,h);pdf.setFillColor(...forest);pdf.rect(titleX-4,Math.max(0,titleY-4),Math.min(w-titleX+4,w-12),26,"F");pdf.setTextColor(255);pdf.setFont("times","bold");pdf.setFontSize(18);const title=pdf.splitTextToSize(settings.title,w-2*margin);pdf.text(title.slice(0,2),titleX,titleY+6);pdf.setFont("helvetica","normal");pdf.setFontSize(9);pdf.text(pdf.splitTextToSize(settings.subtitle,w-2*margin).slice(0,1),titleX,titleY+19);
 pdf.addImage(data.image,"PNG",mapX,mapY,mapW,mapH);pdf.setDrawColor(...forest);pdf.setLineWidth(.3);pdf.rect(mapX,mapY,mapW,mapH);
 if(settings.north){const np=layoutPos("north",mapX+mapW-14,mapY+4,10,19,w,h),x=np[0]+5,y=np[1]+8;pdf.setFillColor(255);pdf.roundedRect(x-5,y-8,10,19,1,1,"F");pdf.setFillColor(...forest);pdf.triangle(x,y-2,x-3,y+6,x+3,y+6,"F");pdf.setTextColor(...forest);pdf.setFontSize(9);pdf.text("N",x,y-4,{align:"center"});}
 if(settings.legend){const lp=layoutPos("legend",margin+mapW+4,header,legendW,mapH,w,h),x=lp[0],legendY=lp[1];pdf.setFillColor(248,247,241);pdf.rect(x,legendY,legendW,mapH,"F");pdf.setTextColor(...forest);pdf.setFont("times","bold");pdf.setFontSize(13);pdf.text("Legenda",x+4,legendY+8);pdf.setFont("helvetica","normal");pdf.setFontSize(8);let y=legendY+16;for(const item of data.legend){const lines=pdf.splitTextToSize(item.name,legendW-13);if(y+lines.length*3>legendY+mapH-4){pdf.text("… altri layer",x+4,y);break;}try{pdf.setFillColor(item.color);}catch(e){pdf.setFillColor(140,155,139);}if(item.heat){["#22c55e","#facc15","#dc2626"].forEach((c,i)=>{pdf.setFillColor(c);pdf.rect(x+4+i*1.6,y-2,1.6,3,"F");});}else if(item.square)pdf.rect(x+4,y-2,3.5,3.5,"F");else pdf.circle(x+6,y-0.4,1.8,"F");pdf.setTextColor(...forest);pdf.text(lines,x+10,y);y+=Math.max(6,lines.length*3.3+2);}if(!data.legend.length)pdf.text("Nessun layer tematico visibile.",x+4,y,{maxWidth:legendW-8});}
 const y=header+mapH;pdf.setTextColor(...forest);pdf.setFont("helvetica","normal");pdf.setFontSize(8);
 if(settings.scale&&data.meters>0){const scale=Math.round(data.meters*1000/mapW),length=niceScaleBarLength(data.meters*.24),bar=length/data.meters*mapW;const sp=layoutPos("scale",margin,y+2,Math.min(100,mapW),9,w,h),sx=sp[0],sy=sp[1];pdf.setFillColor(255);pdf.rect(sx-1,sy,Math.min(100,w-sx),9,"F");pdf.setFillColor(...forest);pdf.rect(sx,sy+1,bar/2,1.8,"F");pdf.setDrawColor(...forest);pdf.rect(sx+bar/2,sy+1,bar/2,1.8);pdf.text(formatScaleBarLabel(length)+" · 1:"+scale.toLocaleString("it-IT")+" (circa, stampa al 100%)",sx,sy+6);}
 pdf.setTextColor(...muted);pdf.setFontSize(7);pdf.text(pdf.splitTextToSize("Dati: Geoportale Peonie · Sfondo: "+data.base+" · "+data.attribution,w-2*margin).slice(0,2),margin,y+12);const note=[settings.author,settings.notes,new Date().toLocaleDateString("it-IT")].filter(Boolean).join(" · ");pdf.text(pdf.splitTextToSize(note,w-2*margin).slice(0,2),margin,h-5);
 pdfDoc=pdf;pdfURL=URL.createObjectURL(pdf.output("blob"));$("gisPdfFrame").src=pdfURL;$("gisPdfFrame").hidden=false;$("gisPreviewEmpty").hidden=true;$("gisSave").disabled=false;$("gisPrintStatus").textContent="Anteprima pronta. Verifica mappa e legenda prima di scaricare."+(data.remoteWms?" I WMS senza autorizzazione CORS potrebbero non comparire nella stampa.":"");
 }catch(err){$("gisPrintStatus").textContent="Impossibile generare il PDF: "+(err.message||"errore di rendering");}finally{printing=false;fields.forEach((e,i)=>e.disabled=previousDisabled[i]);$("gisPreview").disabled=false;$("gisPrintClose").disabled=false;}
}
$("gisPreview").onclick=compose;$("gisSave").onclick=()=>{if(pdfDoc&&currentSession)pdfDoc.save("layout_peonie_"+new Date().toISOString().slice(0,10)+".pdf");};
document.addEventListener("keydown",e=>{if(e.key==="Escape"){if(!printing&&!$("gisPrintModal").hidden)$("gisPrintClose").click();if(!$("gisAttrModal").hidden)$("gisAttrClose").click();if(drawer||editHandler)cancel();}});
$("btnLogout").addEventListener("click",()=>{cancel();work.clearLayers();updateShapes();clearSelection();infoActive=false;infoSerial++;printSerial++;panel.hidden=true;$("gisPrintModal").hidden=true;$("gisAttrModal").hidden=true;attrs=[];filtered=[];$("gisAttrTable").replaceChildren();$("gisInfoResult").textContent="";invalidatePreview();});
sb.auth.onAuthStateChange((_e,s)=>{if(!s){printSerial++;infoSerial++;invalidatePreview();attrs=[];filtered=[];$("gisAttrTable").replaceChildren();$("gisAttrModal").hidden=true;$("gisPrintModal").hidden=true;clearSelection();work.clearLayers();panel.hidden=true;}});


/* Analisi botaniche: sorgente unica public.segnalazioni, elaborazione PostGIS. */
const analysisGroups=new Map(),analysisResults=new Map();
let lastResult=null,analysisBusy=false,analysisEpoch=0,profileSerial=0;
const ecoMeta={
 grid:["Griglia di distribuzione","Conta le osservazioni per cella metrica. Non misura l’abbondanza delle piante.","Lato cella (m)"],
 clusters:["Concentrazioni DBSCAN","Identifica gruppi di punti vicini; i punti non assegnati sono mostrati in grigio. Non identifica popolazioni biologiche.","Distanza DBSCAN (m)"],
 buffer:["Prossimità alle segnalazioni","Unione dei buffer attorno alle osservazioni. Utile per pianificare sopralluoghi, non rappresenta habitat idoneo.","Raggio buffer (m)"],
 nearest:["Vicino più prossimo","Distanza di ogni osservazione dalla più vicina fra quelle filtrate. Coincidenze producono distanza zero.",null],
 hull:["Inviluppo delle osservazioni","Inviluppo convesso dei punti filtrati. Non è un areale biologico né una stima IUCN formale.",null],
 compare:["Confronto delle fonti","Celle con osservazioni della fonte di riferimento, delle altre o di entrambe. Una cella senza osservazioni non implica assenza.","Lato cella (m)"],
 extract:["Estrazione segnalazioni","Restituisce tutti i punti della vista che rispettano i filtri.",null],
 zonal:["Statistiche di zona","Conta le segnalazioni nell’area, con densità per km² e ripartizione delle fonti.",null],
 environment:["Caratteristiche ambientali","Campiona quota, pendenza, esposizione e, se disponibile, substrato geologico nei punti della vista.",null],
 suitability:["Vocazione ambientale sperimentale","Confronta le condizioni dei siti osservati con il background terrestre e produce un indice relativo sulla griglia.",null]
};
function gaText(t){$("gaResults").textContent=t;}
function refreshAnalysis(){
 const el=$("gaA"),old=el.value;el.replaceChildren(new Option("Seleziona area",""));work.eachLayer(l=>{if(l instanceof L.Polygon||l instanceof L.Circle)el.add(new Option(l._gisName||"Area di studio",String(L.stamp(l))));});if(old&&[...el.options].some(o=>o.value===old))el.value=old;else if(el.options.length>1)el.selectedIndex=el.options.length-1;
 const sp=$("ecoSpecies"),before=sp.value,values=[...new Set(allSegnalazioni.map(p=>p.specie).filter(Boolean))].sort((a,b)=>a.localeCompare(b,"it"));sp.replaceChildren(new Option("Tutte le specie","all"),new Option("Non determinata","unknown"),...values.map(v=>new Option(v,v)));if([...sp.options].some(o=>o.value===before))sp.value=before;
 $("ecoTotal").textContent=String(allSegnalazioni.length);
}
map.on("segnalazioni:loaded",refreshAnalysis);
function syncEco(){const op=$("ecoOp").value,m=ecoMeta[op];$("ecoExplain").textContent=m[1];$("ecoDistance").hidden=!m[2];if(m[2])$("ecoDistanceLabel").textContent=m[2];$("ecoCluster").hidden=op!=="clusters";$("ecoReference").hidden=op!=="compare";$("ecoArea").hidden=$("ecoExtent").value!=="drawn";$("ecoEnvironment").hidden=op!=="environment"&&op!=="suitability";$("ecoModel").hidden=op!=="suitability";}
$("ecoOp").onchange=syncEco;$("ecoExtent").onchange=syncEco;
for(const [id,kind] of [["gaDrawArea","polygon"],["gaDrawRect","rectangle"]])$(id).onclick=()=>{start(kind);analysisDrawing=true;};
function ecoArea(){const scope=$("ecoExtent").value;if(scope==="all")return null;if(scope==="drawn"){const l=work.getLayers().find(l=>String(L.stamp(l))===$("gaA").value);if(!l)throw Error("Disegna o scegli un’area di studio.");return geometryFeature(l).geometry;}const b=map.getBounds();return {type:"Polygon",coordinates:[[[b.getWest(),b.getSouth()],[b.getEast(),b.getSouth()],[b.getEast(),b.getNorth()],[b.getWest(),b.getNorth()],[b.getWest(),b.getSouth()]]]};}
function removeAnalysis(name){const old=analysisGroups.get(name);if(old){map.removeLayer(old);layerControl.removeLayer(old);}analysisGroups.delete(name);analysisResults.delete(name);}
function addAnalysis(name,data,style){
 removeAnalysis(name);
 const color=f=>f.properties?.classe_colore||"#b97755";
 const g=L.geoJSON(data,{style:style||(f=>({color:f.geometry.type.includes("Polygon")?"#6e786e":color(f),fillColor:color(f),weight:f.geometry.type.includes("Line")?2:1,fillOpacity:f.properties?.classe_colore ? .55 : .20})),pointToLayer:(f,p)=>L.circleMarker(p,{radius:6,color:"#fff",weight:1,fillColor:color(f),fillOpacity:.9}),onEachFeature:(f,l)=>{const box=document.createElement("div");Object.entries(f.properties||{}).filter(([k])=>k!=="classe_colore").forEach(([k,v])=>{if(v==null)return;const p=document.createElement("div");p.textContent=k+": "+attrValue(v);box.append(p);});if(box.childNodes.length)l.bindPopup(box);}});
 analysisGroups.set(name,g);analysisResults.set(name,data);layerControl.addOverlay(g,escapeHtml(name));g.addTo(map);lastResult=name;$("gaFitResult").disabled=false;$("gaViewResult").disabled=false;return g;
}
function gaGuard(fn){return async()=>{if(!currentSession||analysisBusy)return;analysisBusy=true;const owner=currentSession.user?.id,epoch=analysisEpoch;const controls=[...panel.querySelectorAll('[data-gis-page="analysis"] button,[data-gis-page="analysis"] select,[data-gis-page="analysis"] input')],previous=controls.map(b=>b.disabled);controls.forEach(b=>b.disabled=true);try{await fn(owner,epoch);}catch(e){if(epoch===analysisEpoch){gaText(e.message||"Errore di analisi");say(e.message||"Errore di analisi");}}finally{analysisBusy=false;controls.forEach((b,i)=>b.disabled=previous[i]);$("gaFitResult").disabled=!lastResult;$("gaViewResult").disabled=!lastResult;}};}
function fitAnalysis(g){if(g?.getBounds().isValid())map.fitBounds(g.getBounds(),{padding:[35,35],maxZoom:17});}
$("gaFitResult").onclick=()=>{const g=analysisGroups.get(lastResult);if(g){if(!map.hasLayer(g))g.addTo(map);fitAnalysis(g);}};
$("gaViewResult").onclick=()=>{const data=analysisResults.get(lastResult);if(!data)return;attrs=data.features;attrPage=0;$("gisAttrSearch").value="";$("gisAttrTitle").textContent=lastResult+" · attributi";$("gisAttrModal").hidden=false;renderAttrs();};
function setEcoLegend(entries){const el=$("ecoLegend");el.replaceChildren();for(const [name,color] of entries){const row=document.createElement("div"),sw=document.createElement("span");row.className="eco-legend-row";sw.style.background=color;row.append(sw,document.createTextNode(name));el.append(row);}}
$("gaRun").onclick=gaGuard(async(owner,epoch)=>{
 const op=$("ecoOp").value,area=ecoArea(),source=$("gaSource").value,reference=$("ecoRef").value;
 if(op==="zonal"&&!area)throw Error("Scegli la vista corrente o un poligono di lavoro.");
 if(op==="compare"&&source===reference)throw Error("Scegli due fonti differenti oppure tutte le fonti.");
 const year=id=>$(id).value===""?null:Number($(id).value),distance=ecoMeta[op][2]?Number($("gaGridSize").value):1000,minpts=op==="clusters"?Number($("ecoMin").value):3,from=year("ecoFrom"),to=year("ecoTo");
 if([from,to].some(v=>v!==null&&(!Number.isInteger(v)||v<1800||v>2100)))throw Error("Anno non valido.");
 if(from!==null&&to!==null&&from>to)throw Error("Intervallo temporale non valido.");
 if(!Number.isInteger(distance)||distance<100||distance>50000)throw Error("Distanza da 100 a 50000 metri.");
 if(!Number.isInteger(minpts)||minpts<2||minpts>100)throw Error("Minimo punti da 2 a 100.");
 gaText("Elaborazione PostGIS in corso…");setEcoLegend([]);
 const {data:fc,error}=await sb.rpc("peonie_gis_ecology",{p_operation:["environment","suitability"].includes(op)?"extract":op,p_source:source,p_species:$("ecoSpecies").value,p_certain:$("ecoCertain").checked,p_year_min:from,p_year_max:to,p_area:area,p_distance:distance,p_minpts:minpts,p_reference:reference});
 if(epoch!==analysisEpoch||currentSession?.user?.id!==owner)return;
 if(error)throw Error(error.message||"Errore PostGIS");if(!fc||!Array.isArray(fc.features))throw Error("Risposta PostGIS non valida.");
 if(!fc.features.length){gaText("Nessun risultato per questi filtri.");return;}
 if(op==="environment"){await environmentAnalysis(fc,{source,species:$("ecoSpecies").value,from,to,area,certain:$("ecoCertain").checked},owner,epoch);return;}
 if(op==="suitability"){await suitabilityAnalysis(fc,{source,species:$("ecoSpecies").value,from,to,area,certain:$("ecoCertain").checked},owner,epoch);return;}
 let summary=fc.totale+" osservazioni filtrate",legend=new Map();
 const palette=["#f1e4c4","#e9ac78","#c97955","#9f4160","#652747"],clusterColors=["#287271","#d58f42","#6b5ca5","#bd5570","#4778a6","#b57343","#6e923a","#ad658c","#477e7c","#6b81b2","#bb7e9f","#8d7740","#914c47"];
 for(const f of fc.features){const p=f.properties;let color="#b97755",label=ecoMeta[op][0];
 if(op==="grid"){const n=Number(p.osservazioni);color=palette[Math.min(4,Math.floor((n-1)/Math.max(1,Number(fc.max_cella))*5))];label=n+" osservazioni/cella";}
 else if(op==="compare"){label=p.confronto;color={"Entrambe":"#487d68","Solo riferimento":"#b97755","Solo altre":"#427eac"}[label];}
 else if(op==="clusters"){label=p.cluster==="Isolata"?"Non assegnata":"Gruppo "+(Number(p.cluster)+1);color=p.cluster==="Isolata"?"#9ca3af":clusterColors[Number(p.cluster)%clusterColors.length];}
 else if(op==="extract"){label=unifiedSources[p.fonte]?.label||p.fonte;color=unifiedSources[p.fonte]?.color||"#64748b";}
 else if(op==="nearest"){const d=Number(p.distanza_m);label=d<100?"< 100 m":d<500?"100–499 m":d<1000?"500–999 m":d<5000?"1–5 km":"≥ 5 km";color=d<100?"#487d68":d<500?"#7da26e":d<1000?"#d3a449":d<5000?"#c97955":"#9f4160";}
 p.classe_colore=color;legend.set(label,color);}
 if(op==="grid")summary+=" · "+fc.features.length+" celle occupate · max "+fc.max_cella+" per cella";
 if(op==="clusters")summary+=" · "+fc.cluster+" gruppi · "+fc.isolati+" punti non assegnati";
 if(op==="compare")summary+=" (escluso riferimento) · "+fc.n_riferimento+" riferimento · "+fc.features.length+" celle";
 if(op==="nearest")summary+=" · mediana "+fc.distanza_mediana_m+" m · media "+fc.distanza_media_m+" m";
 if(["hull","buffer","zonal"].includes(op)){const p=fc.features[0].properties;summary+=" · "+Number(p.area_km2).toFixed(3)+" km²";if(op==="zonal")summary+=" · "+Number(p.densita_km2||0).toFixed(3)+" oss./km²";}
 summary+="\n"+Object.entries(fc.fonti||{}).map(([k,v])=>k+": "+v).join(" · ");
 fc.analysis={operation:op,filters:{source,species:$("ecoSpecies").value,from,to,area,distance,minpts,reference,certain:$("ecoCertain").checked},legend:[...legend]};
 const name=ecoMeta[op][0]+(["grid","clusters","buffer","compare"].includes(op)?" · "+distance+" m":"");
 const group=addAnalysis(name,fc);fitAnalysis(group);gaText(summary);setEcoLegend([...legend]);
});
$("gaExport").onclick=gaGuard(()=>{const data=analysisResults.get(lastResult);if(!data)throw Error("Nessun risultato da esportare.");download("analisi_peonie.geojson",JSON.stringify(data,null,2),"application/geo+json");});
$("gaClear").onclick=()=>{[...analysisGroups.keys()].forEach(removeAnalysis);lastResult=null;$("gaFitResult").disabled=true;$("gaViewResult").disabled=true;gaText("Analisi rimosse.");setEcoLegend([]);};
syncEco();

/* Environmental covariates: only filtered observation points, read-only. */

let geologyData=null,geologyVector=null,geologySerial=0,geologySource=null,geologyBounds=null;
const RAS_GEO_WMS="https://webgis.regione.sardegna.it/geoserver/ows";
const RAS_GEO_WFS=[["https://webgis2.regione.sardegna.it/geoserver/dbu/ows","dbu:GEOLOGIAAREALI"],["https://webgis.regione.sardegna.it/geoserver/ows","dbu:geologiaareali"]];
$("ecoGeologyShow").onclick=()=>{if(!map.hasLayer(geologyLayer))geologyLayer.addTo(map);if(!geologyData)$("ecoGeologyStatus").textContent="Carta WMS attiva. Carica gli attributi vettoriali per l'analisi.";};
$("ecoGeologyLegend").onclick=()=>{const box=$("ecoGeologyLegendBox"),img=$("ecoGeologyLegendImg");box.hidden=!box.hidden;if(!box.hidden&&!img.getAttribute("src")){const u=new URL(RAS_GEO_WMS);for(const [k,v] of Object.entries({SERVICE:"WMS",VERSION:"1.1.1",REQUEST:"GetLegendGraphic",FORMAT:"image/png",LAYER:"dbu:geologiaareali"}))u.searchParams.set(k,v);img.onerror=()=>{$("ecoGeologyStatus").textContent="Legenda WMS non disponibile; consulta la legenda PDF sul geoportale regionale.";};img.src=u.href;}};
function clearGeology(){geologySerial++;geologyData=null;geologySource=null;geologyBounds=null;if(geologyVector){map.removeLayer(geologyVector);layerControl.removeLayer(geologyVector);geologyVector=null;}$("ecoGeologyField").replaceChildren(new Option("Carica prima il dato",""));$("ecoGeologyFile").value="";$("ecoGeologyStatus").textContent="Nessun dato vettoriale caricato.";}
$("ecoGeologyClear").onclick=clearGeology;
function installGeology(data,source,coverage){
 if(!window.turf)throw Error("Turf non disponibile.");
 if(data.type!=="FeatureCollection"||!Array.isArray(data.features)||!data.features.length)throw Error("Serve una FeatureCollection GeoJSON.");
 if(data.crs&&!/4326|CRS84/i.test(JSON.stringify(data.crs)))throw Error("Esporta in WGS84 EPSG:4326.");
 const fs=[];for(const f of data.features){if(!["Polygon","MultiPolygon"].includes(f.geometry?.type))continue;const b=turf.bbox(f);if(b.some(x=>!Number.isFinite(x))||b[0]<-180||b[2]>180||b[1]<-90||b[3]>90)throw Error("Coordinate non WGS84.");fs.push({f,b});}
 if(!fs.length)throw Error("Nessun poligono valido.");
 const fields=[...new Set(fs.slice(0,200).flatMap(x=>Object.keys(x.f.properties||{})))].sort();if(!fields.length)throw Error("Il vettore non contiene attributi geologici.");
 const group=L.geoJSON({type:"FeatureCollection",features:fs.map(x=>x.f)},{style:{color:"#776c58",weight:1,fillOpacity:.16,fillColor:"#b49c73"}});
 clearGeology();geologyData=fs;geologyVector=group;geologySource=source;geologyBounds=coverage;layerControl.addOverlay(group,"Geologia vettoriale di lavoro");
 $("ecoGeologyField").replaceChildren(new Option("Seleziona il campo della legenda",""),...fields.map(k=>new Option(k,k)));
 $("ecoGeologyStatus").textContent=fs.length+" poligoni · "+source+". Scegli il codice o la descrizione dell'unità geologica, non un identificativo univoco.";
}
$("ecoGeologyFile").onchange=async e=>{const file=e.target.files[0];e.target.value="";if(!file||!currentSession)return;const serial=++geologySerial,owner=currentSession.user?.id;try{if(file.size>50000000)throw Error("File troppo grande: massimo 50 MB. Ritaglia o semplifica in QGIS.");const data=JSON.parse(await file.text());if(serial!==geologySerial||currentSession?.user?.id!==owner)return;installGeology(data,"GeoJSON importato",null);}catch(err){$("ecoGeologyStatus").textContent=err.message||"Errore importazione.";}}; 
$("ecoGeologyField").onchange=()=>{const key=$("ecoGeologyField").value;if(!key||!geologyData)return;const values=new Map();for(const {f} of geologyData){const v=f.properties?.[key];if(v!=null&&String(v).trim())values.set(String(v),(values.get(String(v))||0)+1);}const examples=[...values].sort((a,b)=>b[1]-a[1]).slice(0,5).map(([v,n])=>v+" ("+n+")");$("ecoGeologyStatus").textContent=geologyData.length+" poligoni · "+values.size+" classi distinte. "+examples.join(" · ")+(values.size>geologyData.length*.8?" — Attenzione: il campo sembra un identificativo, non una classe geologica.":"");};
function geologyStudyBounds(){const area=ecoArea();return area?turf.bbox(turf.feature(area)):[8,38.8,10,41.4];}
function geologyCovers(bounds){return !geologyBounds||bounds.every((v,i)=>i<2?v>=geologyBounds[i]-1e-8:v<=geologyBounds[i]+1e-8);}
$("ecoGeologyLoad").onclick=async()=>{
 if(!currentSession||analysisBusy)return;if(!window.turf)return say("Turf non disponibile.");
 const serial=++geologySerial,owner=currentSession.user?.id,button=$("ecoGeologyLoad");button.disabled=true;
 try{
 const b=geologyStudyBounds(),active=()=>serial===geologySerial&&currentSession?.user?.id===owner;
 if(b[0]<7||b[2]>11||b[1]<38||b[3]>42)throw Error("Inquadra un’area di studio in Sardegna prima di scaricare la geologia.");
 let lastError;
 for(const [url,type] of RAS_GEO_WFS){
 try{
 const base={service:"WFS",version:"2.0.0",request:"GetFeature",typeNames:type,srsName:"urn:ogc:def:crs:OGC:1.3:CRS84",bbox:b.join(",")+",urn:ogc:def:crs:OGC:1.3:CRS84"};
 const req=async params=>{const u=new URL(url);for(const [k,v] of Object.entries({...base,...params}))u.searchParams.set(k,String(v));const r=await fetch(u,{signal:AbortSignal.timeout(45000),credentials:"omit"});if(!r.ok)throw Error("HTTP "+r.status);return r;};
 $("ecoGeologyStatus").textContent="Verifica numero di poligoni WFS…";
 const hits=await (await req({resultType:"hits"})).text();if(!active())return;
 const doc=new DOMParser().parseFromString(hits,"application/xml"),n=doc.documentElement.getAttribute("numberMatched");
 if(n===null||!/^\d+$/.test(n))throw Error("Il WFS non ha restituito un conteggio verificabile.");
 const total=Number(n);if(total<1)throw Error("Nessun poligono WFS per questa area.");if(total>15000)throw Error("Oltre 15.000 poligoni: restringi l'area o usa il file regionale.");
 const features=[],ids=new Set();let bytes=0;
 for(let offset=0;offset<total;offset+=1000){
 const response=await req({outputFormat:"application/json",count:Math.min(1000,total-offset),startIndex:offset});const raw=await response.text();bytes+=raw.length;if(bytes>50000000)throw Error("Risposta superiore a 50 MB: restringi l'area.");
 if(!active())return;const page=JSON.parse(raw);if(!Array.isArray(page.features)||page.features.length!==Math.min(1000,total-offset))throw Error("Pagina WFS incompleta o limitata dal server.");
 if(page.crs&&!/4326|CRS84/i.test(JSON.stringify(page.crs)))throw Error("Il WFS non ha restituito coordinate geografiche.");
 for(const f of page.features){if(f.id==null||ids.has(String(f.id)))throw Error("Identificativi WFS mancanti o duplicati: download non verificabile.");ids.add(String(f.id));features.push(f);}
 $("ecoGeologyStatus").textContent="Geologia WFS: "+features.length+"/"+total+" poligoni.";
 }
 if(features.length!==total)throw Error("Download incompleto.");if(!active())return;
 installGeology({type:"FeatureCollection",features},"WFS Regione Sardegna · dbu:geologiaareali",b);return;
 }catch(e){if(!active())return;lastError=e;}
 }
 throw Error((lastError?.message||"WFS non accessibile")+". Il download non è stato utilizzato; prova il GeoJSON ufficiale.");
 }catch(e){if(serial===geologySerial)$("ecoGeologyStatus").textContent=e.message||"Errore WFS.";}finally{button.disabled=false;}
};
function rockAt(lon,lat,field){if(!geologyData||!field)return {value:null,status:"non_caricata"};const p=turf.point([lon,lat]);const vals=new Set();let matched=false;for(const {f,b} of geologyData){if(lon<b[0]||lon>b[2]||lat<b[1]||lat>b[3])continue;if(turf.booleanPointInPolygon(p,f)){matched=true;const v=f.properties?.[field];if(v!==null&&v!==undefined&&String(v).trim())vals.add(String(v));}}return {value:vals.size===1?[...vals][0]:null,status:vals.size>1?"sovrapposizione_ambigua":vals.size===1?"ok":matched?"attributo_mancante":"fuori_copertura"};}
function terrainSampler(z=13){
 const n=2**z,size=256,world=n*size,cache=new Map();
 async function pixel(x,y){const tx=((Math.floor(x/size)%n)+n)%n,ty=Math.floor(y/size);if(ty<0||ty>=n)throw Error("Fuori copertura DEM.");const key=tx+"/"+ty;
 if(!cache.has(key))cache.set(key,(async()=>{const r=await fetch("https://s3.amazonaws.com/elevation-tiles-prod/terrarium/"+z+"/"+key+".png",{signal:AbortSignal.timeout(20000),credentials:"omit"});if(!r.ok)throw Error("DEM HTTP "+r.status);const bm=await createImageBitmap(await r.blob());const canvas=document.createElement("canvas");canvas.width=bm.width;canvas.height=bm.height;const ctx=canvas.getContext("2d",{willReadFrequently:true});ctx.drawImage(bm,0,0);bm.close();if(canvas.width!==size||canvas.height!==size)throw Error("Dimensione tessera DEM inattesa.");return ctx.getImageData(0,0,size,size).data;})());
 const bytes=await cache.get(key),i=4*((((y%size)+size)%size)*size+((x%size)+size)%size);if(bytes[i+3]===0)throw Error("NoData DEM");return bytes[i]*256+bytes[i+1]+bytes[i+2]/256-32768;}
 return async(lon,lat)=>{if(!Number.isFinite(lon)||!Number.isFinite(lat)||Math.abs(lat)>85)throw Error("Coordinate non valide.");const x=Math.floor((lon+180)/360*world),y=Math.floor((1-Math.asinh(Math.tan(lat*Math.PI/180))/Math.PI)/2*world);const d=2*Math.PI*6378137*Math.cos(lat*Math.PI/180)/world;
 const a=await Promise.all([-1,0,1].flatMap(dy=>[-1,0,1].map(dx=>pixel(x+dx,y+dy))));const east=((a[2]+2*a[5]+a[8])-(a[0]+2*a[3]+a[6]))/(8*d),north=((a[0]+2*a[1]+a[2])-(a[6]+2*a[7]+a[8]))/(8*d),slope=Math.atan(Math.hypot(east,north))*180/Math.PI,aspect=slope<.5?null:(Math.atan2(-east,-north)*180/Math.PI+360)%360;
 return {quota_m:Math.round(a[4]*10)/10,pendenza_deg:Math.round(slope*10)/10,esposizione_deg:aspect===null?null:Math.round(aspect*10)/10,esposizione_classe:aspect===null?"Pianeggiante":["N","NE","E","SE","S","SO","O","NO"][Math.floor((aspect+22.5)/45)%8],dem_passo_m:Math.round(d*10)/10};};
}
async function environmentAnalysis(fc,filters,owner,epoch){
 const sampler=terrainSampler(),field=$("ecoGeologyField").value,features=fc.features;if(geologyData&&field&&geologyBounds&&!geologyCovers(filters.area?turf.bbox(turf.feature(filters.area)):[8,38.8,10,41.4]))throw Error("La geologia WFS caricata non copre l’area selezionata: ricaricala.");let next=0,done=0,failed=0,geol=0;
 if(features.length>2000)throw Error("Campiona al massimo 2000 osservazioni per elaborazione; restringi i filtri.");
 const workers=Array.from({length:Math.min(5,features.length)},async()=>{while(next<features.length&&epoch===analysisEpoch&&currentSession?.user?.id===owner){const i=next++,f=features[i],p=f.properties,[lon,lat]=f.geometry.coordinates;try{Object.assign(p,await sampler(lon,lat));p.dem_stato="ok";}catch(e){Object.assign(p,{quota_m:null,pendenza_deg:null,esposizione_deg:null,esposizione_classe:null,dem_passo_m:null,dem_stato:"non_disponibile"});failed++;}
 try{const r=rockAt(lon,lat,field);p.substrato_geologico=r.value;p.geologia_stato=r.status;if(r.value!==null)geol++;}catch(e){p.substrato_geologico=null;p.geologia_stato="errore";}
 done++;if(epoch===analysisEpoch&&currentSession?.user?.id===owner)gaText("Campionamento DEM e geologia: "+done+"/"+features.length);}});
 await Promise.all(workers);if(epoch!==analysisEpoch||currentSession?.user?.id!==owner)return;
 const valid=features.filter(f=>Number.isFinite(f.properties.quota_m));const median=a=>{const s=a.filter(Number.isFinite).sort((a,b)=>a-b),i=Math.floor(s.length/2);return s.length?(s.length%2?s[i]:(s[i-1]+s[i])/2):null;};
 const counts=new Map(),legend=new Map();for(const f of features){const p=f.properties,z=p.quota_m;const k=z===null?"DEM non disponibile":z<300?"< 300 m":z<600?"300–599 m":z<900?"600–899 m":z<1200?"900–1199 m":"≥ 1200 m";const color={"DEM non disponibile":"#9ca3af","< 300 m":"#a9c999","300–599 m":"#6a9f75","600–899 m":"#d6a64c","900–1199 m":"#b97755","≥ 1200 m":"#815269"}[k];p.classe_colore=color;legend.set(k,color);const asp=p.esposizione_classe;if(asp)counts.set(asp,(counts.get(asp)||0)+1);}
 const q=median(valid.map(f=>f.properties.quota_m)),sl=median(valid.map(f=>f.properties.pendenza_deg)),rocks=new Map();for(const f of features){const v=f.properties.substrato_geologico;if(v!==null)rocks.set(v,(rocks.get(v)||0)+1);}
 fc.analysis={operation:"environment",filters,dem:"AWS Terrain Tiles Terrarium z13; Horn 3x3",geology_field:field||null,geology_source:field?geologySource:null,legend:[...legend]};const name="Caratteristiche ambientali";const group=addAnalysis(name,fc);fitAnalysis(group);setEcoLegend([...legend]);
 gaText(features.length+" osservazioni · DEM valido "+valid.length+" · DEM mancante "+failed+"\nQuota mediana: "+(q===null?"n.d.":q.toFixed(1)+" m")+"\nPendenza mediana: "+(sl===null?"n.d.":sl.toFixed(1)+"°")+"\nEsposizioni: "+([...counts].map(([k,v])=>k+" "+v).join(" · ")||"n.d.")+"\nSubstrato associato: "+geol+"/"+features.length+(rocks.size?"\n"+[...rocks].sort((a,b)=>b[1]-a[1]).slice(0,10).map(([k,v])=>k+": "+v).join("\n"):""));
}
$("btnLogout").addEventListener("click",clearGeology);
sb.auth.onAuthStateChange((_e,s)=>{if(!s)clearGeology();});


/* Exploratory, presence/background suitability model, not an occurrence probability. */
function ecoProject(lon,lat){const r=6371008.8,c=Math.cos(40*Math.PI/180);return [r*lon*Math.PI/180*c,r*Math.sin(lat*Math.PI/180)/c];}
function ecoInverse(x,y){const r=6371008.8,c=Math.cos(40*Math.PI/180);return [x/(r*c)*180/Math.PI,Math.asin(Math.max(-1,Math.min(1,y*c/r)))*180/Math.PI];}
function ecoSigmoid(v){return 1/(1+Math.exp(-Math.max(-35,Math.min(35,v))));}
function ecoRaw(p){const a=p.esposizione_deg===null?null:p.esposizione_deg*Math.PI/180;return [p.quota_m,p.pendenza_deg,a===null?0:Math.cos(a),a===null?0:Math.sin(a),a===null?1:0];}
function ecoFit(rows,useRock){
 const nP=rows.filter(r=>r.y===1).length,nB=rows.length-nP;if(nP<5||nB<10)throw Error("Campioni insufficienti per il modello.");
 const raw=rows.map(r=>ecoRaw(r.env)),mean=raw[0].map((_,i)=>raw.reduce((s,x)=>s+x[i],0)/raw.length),sd=mean.map((v,i)=>Math.sqrt(raw.reduce((s,x)=>s+(x[i]-v)**2,0)/raw.length)||1);
 const counts=new Map();if(useRock)for(const r of rows)counts.set(r.env.substrato_geologico,(counts.get(r.env.substrato_geologico)||0)+1);
 const rocks=[...counts].filter(([k,n])=>k!==null&&n>=5).sort((a,b)=>b[1]-a[1]||String(a[0]).localeCompare(String(b[0]))).slice(0,12).map(([k])=>k);
 function features(env){const a=ecoRaw(env).map((v,i)=>Math.max(-5,Math.min(5,(v-mean[i])/sd[i])));return [1,...a,a[0]**2,a[1]**2,...rocks.map(k=>env.substrato_geologico===k?1:0),...(useRock?[rocks.includes(env.substrato_geologico)?0:1]:[])];}
 const samples=rows.map(r=>({x:features(r.env),y:r.y,w:r.y?0.5/nP:0.5/nB})),w=Array(samples[0].x.length).fill(0),lambda=.08;
 for(let iter=0;iter<500;iter++){const grad=w.map((v,i)=>i?lambda*v:0);for(const r of samples){const z=w.reduce((s,v,i)=>s+v*r.x[i],0),err=r.w*(ecoSigmoid(z)-r.y);for(let i=0;i<w.length;i++)grad[i]+=err*r.x[i];}const rate=.12/Math.sqrt(1+iter/100);for(let i=0;i<w.length;i++)w[i]-=rate*grad[i];if(Math.max(...grad.map(Math.abs))<1e-6)break;}
 return {predict:env=>ecoSigmoid(w.reduce((s,v,i)=>s+v*features(env)[i],0)),coefficients:w,mean,sd,rocks,lambda};
}
function ecoAuc(rows){const p=rows.filter(r=>r.y===1),b=rows.filter(r=>r.y===0);if(!p.length||!b.length)return null;let score=0;for(const a of p)for(const c of b)score+=a.score>c.score?1:a.score===c.score?.5:0;return score/(p.length*b.length);}
function ecoSpatialCV(rows,useRock){const folds=[];for(let fold=0;fold<4;fold++){const test=rows.filter(r=>r.fold===fold),train=rows.filter(r=>r.fold!==fold);if(test.filter(r=>r.y===1).length<3||test.filter(r=>r.y===0).length<10||train.filter(r=>r.y===1).length<10)continue;const model=ecoFit(train,useRock),auc=ecoAuc(test.map(r=>({...r,score:model.predict(r.env)})));if(auc!==null)folds.push({fold:fold+1,auc,presences:test.filter(r=>r.y===1).length,background:test.filter(r=>r.y===0).length});}return folds;}
function ecoFold(x,y){const a=Math.floor(x/20000),b=Math.floor(y/20000);return ((Math.imul(a,73856093)^Math.imul(b,19349663))>>>0)%4;}
let modelCancelled=false;
$("ecoModelCancel").onclick=()=>{modelCancelled=true;$("ecoModelCancel").disabled=true;gaText("Interruzione richiesta…");};
async function suitabilityAnalysis(fc,filters,owner,epoch){
 modelCancelled=false;$("ecoModelCancel").disabled=false;
 try{
 const active=()=>!modelCancelled&&epoch===analysisEpoch&&currentSession?.user?.id===owner;
 const check=()=>{if(!active())throw Error("Modello interrotto.");};
 const step=Number($("ecoModelStep").value),useRock=$("ecoModelRock").checked,field=$("ecoGeologyField").value;
 if(![1000,3000,5000].includes(step))throw Error("Passo griglia non valido.");
 if(useRock&&(!geologyData||!field))throw Error("Carica la geologia WFS o GeoJSON e scegli il campo del substrato.");
 if(!window.turf)throw Error("Turf non disponibile.");
 // The regional default bounds contain the island, not a purported precise coastline.
 const region=filters.area||{type:"Polygon",coordinates:[[[8,38.8],[10,38.8],[10,41.4],[8,41.4],[8,38.8]]]};
 const domain=turf.feature(region),bounds=turf.bbox(domain);if(useRock&&!geologyCovers(bounds))throw Error("La geologia WFS caricata non copre il dominio: ricaricala.");const lo=ecoProject(bounds[0],bounds[1]),hi=ecoProject(bounds[2],bounds[3]);
 const minX=Math.floor(lo[0]/step),maxX=Math.floor(hi[0]/step),minY=Math.floor(lo[1]/step),maxY=Math.floor(hi[1]/step);
 if((maxX-minX+1)*(maxY-minY+1)>2500)throw Error("Area troppo ampia per questo passo. Usa 5 km o ritaglia l'area di studio.");
 const grid=[];for(let iy=minY;iy<=maxY;iy++)for(let ix=minX;ix<=maxX;ix++){const x=(ix+.5)*step,y=(iy+.5)*step,coord=ecoInverse(x,y);if(turf.booleanPointInPolygon(turf.point(coord),domain))grid.push({x,y,ix,iy,coord,yClass:0});}
 const thin=new Map();for(const f of [...fc.features].sort((a,b)=>String(a.id).localeCompare(String(b.id)))){const coord=f.geometry.coordinates;if(!turf.booleanPointInPolygon(turf.point(coord),domain))continue;const [x,y]=ecoProject(...coord),key=Math.floor(x/1000)+","+Math.floor(y/1000);if(!thin.has(key))thin.set(key,{coord,x,y,yClass:1});}
 if(thin.size<20)throw Error("Servono almeno 20 celle di presenza distinte da 1 km. Amplia i filtri; il modello per una specie rara non è affidabile.");
 const sampler=terrainSampler(12),items=[...thin.values(),...grid];let cursor=0,done=0,missing=0;
 const geologySnapshot=geologyData;const workers=Array.from({length:6},async()=>{while(cursor<items.length&&active()){const item=items[cursor++];try{const env=await sampler(...item.coord);if(useRock){if(geologyData!==geologySnapshot)throw Error("Geologia modificata durante il calcolo.");const rock=rockAt(...item.coord,field);env.substrato_geologico=rock.value;}if(env.quota_m>0&&(!useRock||env.substrato_geologico!==null))item.env=env;else item.masked=true;}catch(e){item.failed=true;missing++;}done++;if(active()&&(done%10===0||done===items.length))gaText("Campionamento DEM"+(useRock?" e geologia":"")+": "+done+"/"+items.length+" · dati mancanti "+missing);}});
 await Promise.all(workers);check();
 const pres=[...thin.values()].filter(r=>r.env),background=grid.filter(r=>r.env);
 if(pres.length<20||background.length<50)throw Error("Campioni validi insufficienti: "+pres.length+" presenze e "+background.length+" background. Controlla copertura DEM/geologia e area.");
 if(missing/items.length>.20)throw Error("Copertura DEM insufficiente: oltre il 20% di campioni non disponibili. Nessuna previsione generata.");
 if(pres.length/thin.size<.70)throw Error("Meno del 70% delle presenze ha covariate valide: controlla copertura e maschera.");
 const rows=[...pres,...background].map(r=>({env:r.env,y:r.yClass,fold:ecoFold(r.x,r.y)}));
 gaText("Addestramento e validazione spaziale…");
 await new Promise(resolve=>setTimeout(resolve,0));check();
 const cv=ecoSpatialCV(rows,useRock),fitted=ecoFit(rows,useRock);
 const predictions=background.map(r=>({...r,score:fitted.predict(r.env)})),sorted=predictions.map(r=>r.score).sort((a,b)=>a-b);
 function percentile(score){let less=0,equal=0;for(const v of sorted){if(v<score)less++;else if(v===score)equal++;}return 100*(less+.5*equal)/sorted.length;}
 const colors=["#e5e3d6","#cbd9ab","#8bb17c","#4f8d63","#19533d"],labels=["0–20 · molto bassa","20–40 · bassa","40–60 · media","60–80 · alta","80–100 · molto alta"];
 const features=predictions.map(r=>{const rank=percentile(r.score),i=Math.min(4,Math.floor(rank/20)),x=r.ix*step,y=r.iy*step,ring=[[x,y],[x+step,y],[x+step,y+step],[x,y+step],[x,y]].map(([a,b])=>ecoInverse(a,b));return {type:"Feature",geometry:{type:"Polygon",coordinates:[ring]},properties:{indice_relativo:Math.round(rank*10)/10,classe:labels[i],classe_colore:colors[i],score_modello:Math.round(r.score*10000)/10000,lato_m:step,...r.env}};});
 const auc=cv.length?cv.reduce((s,f)=>s+f.auc,0)/cv.length:null;
 const result={type:"FeatureCollection",features,analysis:{operation:"suitability",filters,legend:labels.map((l,i)=>[l,colors[i]]),method:"Balanced ridge logistic presence/background; percentile rank over prediction grid",grid_m:step,thin_m:1000,block_m:20000,folds:cv,auc_mean:auc,presences:pres.length,background:background.length,dem_missing:missing,masked:items.filter(i=>i.masked).length,dem:"Terrarium z12, Horn 3x3",geology:useRock?field:null,geology_source:useRock?geologySource:null,coefficients:fitted.coefficients,mean:fitted.mean,sd:fitted.sd,rock_levels:fitted.rocks,lambda:fitted.lambda}};
 check();const group=addAnalysis("Vocazione ambientale · "+step/1000+" km",result);fitAnalysis(group);setEcoLegend(result.analysis.legend);
 gaText("Modello esplorativo · "+pres.length+" presenze (da "+fc.features.length+" osservazioni) · "+background.length+" celle di background/previsione\nAUC spaziale: "+(auc===null?"non calcolabile":auc.toFixed(3)+" ("+cv.length+"/4 blocchi-fold validi)")+"\nDEM mancante: "+missing+" · celle/presenze escluse dalla maschera: "+result.analysis.masked+"\nGeologia: "+(useRock?"inclusa ("+field+")":"non inclusa")+"\nIndice percentile relativo al dominio; non probabilità di presenza. Non corretto per lo sforzo di campionamento."+ (cv.length<3?" Validazione debole: interpretare con particolare cautela.":""));
 }finally{$("ecoModelCancel").disabled=true;}
}

/* Progetto locale esplicito, non salva osservazioni né token. */
const projectPrintIds=["unifiedStyle","gisTitle","gisSubtitle","gisAuthor","gisNotes","gisPaper","gisOrientation","gisTheme","gisLegend","gisNorth","gisScale"];
function safeStyle(l){const o=l.options||{};return Object.fromEntries(["color","fillColor","opacity","fillOpacity","weight","radius"].filter(k=>o[k]!=null).map(k=>[k,o[k]]));}
function plainFeature(l){const f=geometryFeature(l);return {feature:f,name:l._gisName||"Geometria",style:safeStyle(l)};}
$("gaSaveProject").onclick=gaGuard(()=>{const known=new Set([layer,historicLayer,rilieviLayer,heatLayer,geologyLayer,selection,work,...analysisGroups.values(),...importedLayerGroups.values()]);const temporary=names().filter(e=>e.overlay&&!known.has(e.layer)).map(e=>{const l=e.layer;if(l instanceof L.TileLayer.WMS)return {name:e.name,kind:"wms",url:l._url,params:{layers:l.wmsParams.layers,styles:l.wmsParams.styles,format:l.wmsParams.format,transparent:l.wmsParams.transparent,version:l.wmsParams.version},visible:map.hasLayer(l)};if(l.toGeoJSON)return {name:e.name,kind:"geojson",data:l.toGeoJSON(),visible:map.hasLayer(l)};return null;}).filter(Boolean);if(temporary.some(x=>x.kind==="wms"&&(()=>{try{const u=new URL(x.url);return !!(u.username||u.password||[...u.searchParams.keys()].some(k=>/token|key|auth|password|signature/i.test(k)));}catch(e){return true;}})()))throw Error("Un URL WMS contiene possibili credenziali: rimuovilo prima di salvare il progetto.");const project={schema:"peonie-gis",version:1,view:{center:[map.getCenter().lat,map.getCenter().lng],zoom:map.getZoom()},layers:names().map(e=>({name:e.name,visible:map.hasLayer(e.layer),opacity:opacityCache.get(e.layer)??e.layer.options?.opacity??1})),drawings:work.getLayers().map(plainFeature),analyses:[...analysisResults].map(([name,data])=>({name,data})),temporary,print:Object.fromEntries(projectPrintIds.map(id=>[id,$(id).type==="checkbox"?$(id).checked:$(id).value])),layout:layoutOffsets};download("progetto_peonie.json",JSON.stringify(project,null,2),"application/json");});
$("gaOpenProject").onclick=()=>$("gaProjectFile").click();
const restored=new Map();
$("gaProjectFile").onchange=async e=>{const file=e.target.files[0];e.target.value="";if(!file||!currentSession)return;try{if(file.size>30000000)throw Error("Progetto troppo grande.");const p=JSON.parse(await file.text());if(p.schema!=="peonie-gis"||p.version!==1||!Array.isArray(p.drawings)||!Array.isArray(p.analyses)||!Array.isArray(p.temporary)||!Array.isArray(p.layers))throw Error("Formato progetto non riconosciuto.");if(!confirm("Sostituire disegni e risultati locali con quelli del progetto?"))return;const newShapes=[];for(const x of p.drawings){let l;if(x.feature?.properties?.radius_m>0&&Number.isFinite(x.feature.properties.center_lat)&&Number.isFinite(x.feature.properties.center_lon)){const a=x.feature.properties;l=L.circle([a.center_lat,a.center_lon],{radius:a.radius_m,...x.style});}else{const g=L.geoJSON(x.feature,{style:x.style||{}});l=g.getLayers()[0];}if(!l)continue;l._gisName=String(x.name||"Geometria");newShapes.push(l);}
 cancel();clearSelection();work.clearLayers();newShapes.forEach(l=>{work.addLayer(l);updateMeasureTip(l);});updateShapes();refreshAnalysis();[...analysisGroups.keys()].forEach(removeAnalysis);for(const [name,l] of restored){map.removeLayer(l);layerControl.removeLayer(l);}restored.clear();for(const a of p.analyses)addAnalysis(String(a.name),a.data);for(const a of p.temporary){if(names().some(e=>e.name===String(a.name)))continue;let l;if(a.kind==="geojson")l=L.geoJSON(a.data);else if(a.kind==="wms"){const u=new URL(a.url);if(u.protocol!=="https:")continue;l=L.tileLayer.wms(u.href,{layers:String(a.params.layers||""),format:"image/png",transparent:true,version:a.params.version==="1.3.0"?"1.3.0":"1.1.1"});}if(l){const name=String(a.name);restored.set(name,l);layerControl.addOverlay(l,escapeHtml(name));if(a.visible)l.addTo(map);}}
 const current=names();for(const a of p.layers){const e=current.find(x=>x.name===a.name);if(!e)continue;if(a.visible&&!map.hasLayer(e.layer))e.layer.addTo(map);else if(!a.visible&&map.hasLayer(e.layer))map.removeLayer(e.layer);if(Number.isFinite(a.opacity)){const v=Math.max(0,Math.min(1,a.opacity));if(e.layer.setOpacity)e.layer.setOpacity(v);else if(e.layer!==heatLayer)walk(e.layer,x=>{if(x.setOpacity)x.setOpacity(v);else if(x.setStyle){const o=styleCache.get(x)||{opacity:x.options.opacity??1,fillOpacity:x.options.fillOpacity??.2};styleCache.set(x,o);x.setStyle({opacity:o.opacity*v,fillOpacity:o.fillOpacity*v});}});opacityCache.set(e.layer,v);}}
 for(const id of projectPrintIds){const v=p.print?.[id];if($(id).type==="checkbox"&&typeof v==="boolean")$(id).checked=v;else if(typeof v==="string")$(id).value=v;}layoutOffsets={};for(const key of ["title","map","legend","north","scale"]){const v=p.layout?.[key];if(Array.isArray(v)&&v.length===2&&v.every(Number.isFinite))layoutOffsets[key]=v.map(x=>Math.max(0,Math.min(1,x)));}unifiedStyle=$("unifiedStyle").value||"fonte";unifiedApplyStyle();renderLayout();if(Array.isArray(p.view?.center)&&p.view.center.length===2&&p.view.center.every(Number.isFinite)&&Number.isFinite(p.view.zoom))map.setView(p.view.center,Math.max(1,Math.min(19,p.view.zoom)));refreshLayers();say("Progetto caricato.");}catch(err){say("Errore progetto: "+err.message);}};
/* Composizione con coordinate normalizzate; il PDF mantiene le dimensioni della mappa. */
let layoutOffsets={};
const layoutKeys=["title","map","legend","north","scale"];
function layoutGeometry(){const portrait=$("gisOrientation").value==="portrait",a3=$("gisPaper").value==="A3";const w=portrait?(a3?297:210):(a3?420:297),h=portrait?(a3?420:297):(a3?297:210),legendW=$("gisLegend").checked?Math.min(57,w*.25):0,mapW=w-20-legendW-(legendW?4:0),mapH=h-55;return {w,h,mapW,mapH,legendW,items:{title:[10,4,w-20,20],map:[10,30,mapW,mapH],legend:[14+mapW,30,legendW,mapH],north:[mapW-4,34,10,19],scale:[10,30+mapH+2,Math.min(100,mapW),9]}};}
function layoutPos(key,x,y,w,h,pw,ph){const offset=layoutOffsets[key];return offset?[Math.max(0,Math.min(pw-w,offset[0]*pw)),Math.max(0,Math.min(ph-h,offset[1]*ph))]:[x,y];}
function renderLayout(){const root=$("gaLayout"),g=layoutGeometry();root.style.aspectRatio=g.w+"/"+g.h;root.replaceChildren();for(const key of layoutKeys){if((key==="legend"&&!$("gisLegend").checked)||(key==="north"&&!$("gisNorth").checked)||(key==="scale"&&!$("gisScale").checked))continue;const [x,y,w,h]=g.items[key],pos=layoutPos(key,x,y,w,h,g.w,g.h),b=document.createElement("button");b.type="button";b.className="ga-layout-item ga-"+key;b.textContent={title:"Titolo",map:"Mappa",legend:"Legenda",north:"N",scale:"Scala"}[key];b.style.cssText="left:"+(pos[0]/g.w*100)+"%;top:"+(pos[1]/g.h*100)+"%;width:"+(w/g.w*100)+"%;height:"+(h/g.h*100)+"%";b.onpointerdown=e=>{if(printing)return;e.preventDefault();b.setPointerCapture(e.pointerId);const r=root.getBoundingClientRect(),sx=e.clientX,sy=e.clientY;b.onpointermove=ev=>{const nx=Math.max(0,Math.min(1-w/g.w,pos[0]/g.w+(ev.clientX-sx)/r.width)),ny=Math.max(0,Math.min(1-h/g.h,pos[1]/g.h+(ev.clientY-sy)/r.height));layoutOffsets[key]=[nx,ny];b.style.left=nx*100+"%";b.style.top=ny*100+"%";};b.onpointerup=()=>{b.onpointermove=null;b.onpointerup=null;invalidatePreview();};b.onpointercancel=b.onpointerup;};b.onkeydown=e=>{const deltas={ArrowLeft:[-.01,0],ArrowRight:[.01,0],ArrowUp:[0,-.01],ArrowDown:[0,.01]};const d=deltas[e.key];if(!d||printing)return;e.preventDefault();layoutOffsets[key]=[Math.max(0,Math.min(1-w/g.w,pos[0]/g.w+d[0])),Math.max(0,Math.min(1-h/g.h,pos[1]/g.h+d[1]))];invalidatePreview();renderLayout();root.querySelector(".ga-"+key)?.focus();};root.append(b);}}
$("gaResetLayout").onclick=()=>{layoutOffsets={};renderLayout();invalidatePreview();};
for(const id of ["gisPaper","gisOrientation","gisLegend","gisNorth","gisScale"])$(id).addEventListener("change",renderLayout);
$("btnLogout").addEventListener("click",()=>{profileSerial++;analysisEpoch++;lastResult=null;$("gaFitResult").disabled=true;$("gaViewResult").disabled=true;[...analysisGroups.keys()].forEach(removeAnalysis);for(const l of restored.values()){map.removeLayer(l);layerControl.removeLayer(l);}restored.clear();gaText("Nessun risultato.");layoutOffsets={};renderLayout();});
sb.auth.onAuthStateChange((_e,s)=>{if(!s){profileSerial++;analysisEpoch++;lastResult=null;$("gaFitResult").disabled=true;$("gaViewResult").disabled=true;[...analysisGroups.keys()].forEach(removeAnalysis);for(const l of restored.values()){map.removeLayer(l);layerControl.removeLayer(l);}restored.clear();gaText("Nessun risultato.");}});
refreshAnalysis();renderLayout();

refreshLayers();updateShapes();
})();
