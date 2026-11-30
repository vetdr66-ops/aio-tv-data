
(function () {
  "use strict";
  const VOD_WORKER = "https://aio-tv-admin-api.vetdr66-1fe.workers.dev";
  let catalog = null, sources = null, catalogSha = null, sourcesSha = null;
  let selectedId = null, editingEpisode = null, editingSource = null, loading = false;
  const byId = id => document.getElementById(id);
  const esc = value => String(value == null ? "" : value).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const encode = value => radioEncode64(value);
  const decode = value => radioDecode64(value);
  function status(message, error) {
    const node = byId("vodStatus");
    if (node) { node.textContent = message; node.classList.toggle("is-error", !!error); }
  }
  function itemList() { return (catalog.movies || []).concat(catalog.series || []); }
  function getItem(id) { return itemList().find(item => String(item.id) === String(id)); }
  function isSeries(item) { return item && item.type === "series"; }
  function itemSources(id) { return sources.items.filter(s => String(s.catalog_id) === String(id)); }
  function vodMarkup() {
    return '<div id="vodAdminRoot">' +
      '<section class="panel vod-panel"><div class="vod-toolbar"><div><h2>إدارة مكتبة VOD</h2><p>بيانات الأفلام والمسلسلات منفصلة عن روابط المصادر. الحفظ يحدّث ملفات GitHub ويُفعّل نشر Pages.</p></div><div class="vod-actions"><button id="vodReload" type="button" class="vod-secondary">إعادة تحميل</button><button id="vodAdd" type="button" class="vod-primary">إضافة محتوى</button></div></div>' +
      '<div class="vod-stats"><div><strong id="vodTotal">—</strong><span>إجمالي المحتوى</span></div><div><strong id="vodMovies">—</strong><span>أفلام</span></div><div><strong id="vodSeries">—</strong><span>مسلسلات</span></div><div><strong id="vodWithSources">—</strong><span>لديها مصادر</span></div><div><strong id="vodWithoutSources">—</strong><span>بلا مصادر</span></div></div>' +
      '<div class="vod-list-tools"><select id="vodTypeFilter"><option value="all">كل المحتوى</option><option value="movie">أفلام فقط</option><option value="series">مسلسلات فقط</option></select><input id="vodSearch" type="search" placeholder="بحث بالعنوان أو المعرّف"><span id="vodListCount"></span></div>' +
      '<div class="vod-table-wrap"><table class="vod-table"><thead><tr><th>العنوان</th><th>النوع</th><th>السنة</th><th>التقييم</th><th>المصادر</th><th>الإجراءات</th></tr></thead><tbody id="vodRows"><tr><td colspan="6">جارٍ تحميل ملفات VOD...</td></tr></tbody></table></div><p id="vodStatus" class="vod-status" role="status">يتم تحميل الكتالوج والمصادر...</p></section>' +
      '<section class="panel vod-editor" id="vodEditor" hidden><div class="vod-toolbar"><div><h2 id="vodEditorTitle">إضافة محتوى</h2><p>المعرّف ثابت بعد الإنشاء لتجنب كسر ربط المصادر.</p></div><button id="vodCancel" type="button" class="vod-secondary">إغلاق</button></div>' +
      '<div class="vod-form-grid"><label>معرّف المحتوى<input id="vodId" placeholder="TMDB ID أو local-..." required></label><label>النوع<select id="vodItemType"><option value="movie">فيلم</option><option value="series">مسلسل</option></select></label><label class="vod-wide">العنوان<input id="vodTitle" required></label><label>تاريخ الإصدار<input id="vodDate" type="date"></label><label>التقييم (0–10)<input id="vodRating" type="number" min="0" max="10" step="0.1"></label><label class="vod-wide">رابط الملصق<input id="vodPoster" type="url" placeholder="https://..."></label><label class="vod-wide">الملخص<textarea id="vodOverview" rows="3"></textarea></label><label class="vod-wide">التصنيفات (افصل بينها بفاصلة)<input id="vodGenres" placeholder="Drama, Action"></label></div>' +
      '<div class="vod-editor-actions"><button id="vodSaveItem" type="button" class="vod-primary">حفظ بيانات المحتوى</button><button id="vodDeleteItem" type="button" class="vod-danger" hidden>حذف المحتوى</button></div>' +
      '<section id="vodEpisodesPanel" class="vod-subpanel" hidden><h3>المواسم والحلقات</h3><div class="vod-form-grid"><label>رقم الموسم<input id="vodSeasonNo" type="number" min="1" value="1"></label><label>رقم الحلقة<input id="vodEpisodeNo" type="number" min="1" value="1"></label><label class="vod-wide">عنوان الحلقة<input id="vodEpisodeTitle"></label><label>تاريخ العرض<input id="vodEpisodeDate" type="date"></label><label>المدة بالدقائق<input id="vodEpisodeRuntime" type="number" min="1"></label><label class="vod-wide">ملخص الحلقة<textarea id="vodEpisodeOverview" rows="2"></textarea></label></div><div class="vod-editor-actions"><button id="vodSaveEpisode" type="button" class="vod-primary">إضافة / تحديث الحلقة</button><button id="vodCancelEpisode" type="button" class="vod-secondary" hidden>إلغاء تعديل الحلقة</button></div><div class="vod-table-wrap"><table class="vod-table"><thead><tr><th>الموسم</th><th>الحلقة</th><th>العنوان</th><th>الإجراءات</th></tr></thead><tbody id="vodEpisodeRows"></tbody></table></div></section>' +
      '<section class="vod-subpanel"><h3>مصادر التشغيل / روابط المزود</h3><p class="vod-warning">المصدر لا يُفعّل تلقائيًا إلا عند تحديد حالة ترخيص أو رابط رسمي. تحقق من حق إعادة النشر قبل تشغيل مصدر مباشر.</p><div class="vod-form-grid"><label>نوع الهدف<select id="vodSourceTarget"><option value="movie">الفيلم / المسلسل</option><option value="episode">حلقة</option></select></label><label>الموسم<input id="vodSourceSeason" type="number" min="1" value="1"></label><label>الحلقة<input id="vodSourceEpisode" type="number" min="1" value="1"></label><label>المزود<input id="vodSourceProvider" required placeholder="اسم المنصة أو الجهة"></label><label>نوع الرابط<select id="vodSourceType"><option value="direct_stream">بث مباشر</option><option value="provider_link">رابط مشاهدة رسمي</option></select></label><label class="vod-wide">الرابط<input id="vodSourceUrl" type="url" required placeholder="https://..."></label><label>الجودة<input id="vodSourceQuality" placeholder="1080p / HD"></label><label>اللغة<input id="vodSourceLanguage" placeholder="Arabic"></label><label>المنطقة<input id="vodSourceRegion" placeholder="EG / Worldwide"></label><label>حالة الحقوق<select id="vodSourceRights"><option value="unverified">غير متحقق</option><option value="official">رابط رسمي</option><option value="licensed">ترخيص/حق نشر مؤكد</option><option value="blocked">غير مصرح</option></select></label><label class="vod-wide">ملاحظات<textarea id="vodSourceNotes" rows="2"></textarea></label><label class="vod-check"><input id="vodSourceEnabled" type="checkbox"> تفعيل المصدر</label></div><div class="vod-editor-actions"><button id="vodSaveSource" type="button" class="vod-primary">حفظ المصدر</button><button id="vodCancelSource" type="button" class="vod-secondary" hidden>إلغاء تعديل المصدر</button></div><div class="vod-table-wrap"><table class="vod-table"><thead><tr><th>الهدف</th><th>المزود</th><th>النوع</th><th>الحقوق</th><th>الحالة</th><th>الإجراءات</th></tr></thead><tbody id="vodSourceRows"></tbody></table></div></section></section></div>';
  }
  function render() {
    if (!catalog || !sources || !byId("vodRows")) return;
    const movies = catalog.movies || [], series = catalog.series || [], all = movies.concat(series);
    const ids = new Set(sources.items.map(s => String(s.catalog_id)));
    const values = {vodTotal:all.length,vodMovies:movies.length,vodSeries:series.length,vodWithSources:all.filter(i=>ids.has(String(i.id))).length,vodWithoutSources:all.filter(i=>!ids.has(String(i.id))).length};
    Object.keys(values).forEach(id=>{if(byId(id))byId(id).textContent=Number(values[id]).toLocaleString("en-US");});
    const q=(byId("vodSearch").value||"").trim().toLocaleLowerCase(), type=byId("vodTypeFilter").value;
    const filtered=all.filter(item=>(type==="all"||item.type===type)&&((String(item.title||"")+" "+String(item.id)).toLocaleLowerCase().includes(q)));
    byId("vodListCount").textContent=filtered.length+" / "+all.length;
    byId("vodRows").innerHTML=filtered.map(item=>'<tr><td><div class="vod-title-cell">'+esc(item.title)+'</div><small>'+esc(item.id)+'</small></td><td>'+ (item.type==="series"?"مسلسل":"فيلم")+'</td><td>'+esc(String(item.release_date||"").slice(0,4)||"—")+'</td><td>'+esc(item.rating==null?"—":item.rating)+'</td><td>'+itemSources(item.id).length+'</td><td><button type="button" data-vod-edit="'+esc(item.id)+'" class="vod-small">تعديل</button><button type="button" data-vod-delete="'+esc(item.id)+'" class="vod-small vod-danger">حذف</button></td></tr>').join("")||'<tr><td colspan="6">لا توجد نتائج مطابقة.</td></tr>';
    if(selectedId!==null)renderEpisodesAndSources();
  }
  async function apiRead(kind) {
    const response=await fetch(VOD_WORKER+"/github/vod/"+kind,{headers:{Accept:"application/json",Authorization:"Bearer "+sessionToken},cache:"no-store"});
    const result=await response.json().catch(()=>({}));
    if(!response.ok)throw Error(result.error||result.message||("HTTP "+response.status));
    return {sha:result.sha,data:JSON.parse(decode(result.content))};
  }
  async function load() {
    if(loading)return; loading=true; status("تحميل كتالوج VOD ومصادره...");
    try {
      const pair=await Promise.all([apiRead("catalog"),apiRead("sources")]);
      if(!pair[0].data||!Array.isArray(pair[0].data.movies)||!Array.isArray(pair[0].data.series))throw Error("ملف catalog.json غير مطابق للمخطط.");
      if(!pair[1].data||!Array.isArray(pair[1].data.items))throw Error("ملف sources.json غير مطابق للمخطط.");
      catalog=pair[0].data;catalogSha=pair[0].sha;sources=pair[1].data;sourcesSha=pair[1].sha;
      render();status("تم تحميل "+(catalog.movies.length+catalog.series.length)+" عنصرًا ومصادره من GitHub.");
    } catch(error) {status("فشل التحميل: "+(error.message||String(error)),true);}
    finally {loading=false;}
  }
  async function persist(kind) {
    const data=kind==="catalog"?catalog:sources, sha=kind==="catalog"?catalogSha:sourcesSha;
    if(!sha)throw Error("لم يتم تحميل SHA الحالي للملف؛ أعد تحميل VOD أولًا.");
    data.updatedAt=new Date().toISOString();
    const response=await fetch(VOD_WORKER+"/github/vod/"+kind,{method:"PUT",headers:{Accept:"application/json","Content-Type":"application/json",Authorization:"Bearer "+sessionToken},body:JSON.stringify({message:"admin VOD "+kind+" update",content:encode(JSON.stringify(data,null,2)+"\n"),sha:sha})});
    const result=await response.json().catch(()=>({}));
    if(!response.ok)throw Error(result.error||result.message||("HTTP "+response.status));
    if(kind==="catalog")catalogSha=result.sha;else sourcesSha=result.sha;
  }
  function openNew() {
    selectedId=null;editingEpisode=null;editingSource=null;resetEpisodeForm();resetSourceForm();
    byId("vodEditorTitle").textContent="إضافة محتوى جديد";byId("vodId").disabled=false;byId("vodItemType").disabled=false;
    ["vodId","vodTitle","vodDate","vodRating","vodPoster","vodOverview","vodGenres"].forEach(id=>byId(id).value="");
    byId("vodItemType").value="movie";byId("vodDeleteItem").hidden=true;byId("vodEpisodesPanel").hidden=true;
    byId("vodSourceRows").innerHTML='<tr><td colspan="6">احفظ المحتوى أولًا لإضافة مصدر.</td></tr>';
    byId("vodEditor").hidden=false;byId("vodEditor").scrollIntoView({behavior:"smooth",block:"start"});
  }
  function openEdit(id) {
    const item=getItem(id);if(!item)return;
    selectedId=String(item.id);editingEpisode=null;editingSource=null;
    byId("vodEditorTitle").textContent="تعديل: "+item.title;byId("vodId").value=item.id;byId("vodId").disabled=true;
    byId("vodItemType").value=item.type;byId("vodItemType").disabled=true;
    byId("vodTitle").value=item.title||"";byId("vodDate").value=item.release_date||"";byId("vodRating").value=item.rating==null?"":item.rating;
    byId("vodPoster").value=item.poster||"";byId("vodOverview").value=item.overview||"";byId("vodGenres").value=Array.isArray(item.genres)?item.genres.join(", "):"";
    byId("vodDeleteItem").hidden=false;byId("vodEpisodesPanel").hidden=!isSeries(item);byId("vodEditor").hidden=false;
    resetEpisodeForm();resetSourceForm();renderEpisodesAndSources();byId("vodEditor").scrollIntoView({behavior:"smooth",block:"start"});
  }
  function closeEditor(){byId("vodEditor").hidden=true;selectedId=null;editingEpisode=null;editingSource=null;}
  async function saveItem() {
    const id=byId("vodId").value.trim(),type=byId("vodItemType").value,title=byId("vodTitle").value.trim(),poster=byId("vodPoster").value.trim(),ratingText=byId("vodRating").value;
    if(!id||/\\s/.test(id)||!title)return status("المعرّف والعنوان مطلوبان؛ المعرّف لا يقبل مسافات.",true);
    if(poster){try{const u=new URL(poster);if(!["https:","http:"].includes(u.protocol))throw 0;}catch{return status("رابط الملصق غير صحيح.",true);}}
    const rating=ratingText===""?null:Number(ratingText);if(rating!==null&&(!Number.isFinite(rating)||rating<0||rating>10))return status("التقييم يجب أن يكون بين 0 و10.",true);
    const old=getItem(id);if(!old&&itemList().some(i=>String(i.id)===id))return status("معرّف المحتوى موجود بالفعل.",true);
    const next=JSON.parse(JSON.stringify(catalog)), target=type==="movie"?next.movies:next.series;
    const existingIndex=target.findIndex(i=>String(i.id)===id);
    const item=Object.assign({},old||{},{id:id,type,title,overview:byId("vodOverview").value.trim(),release_date:byId("vodDate").value||null,rating,poster:poster||null,genres:byId("vodGenres").value.split(",").map(x=>x.trim()).filter(Boolean),updated_at:new Date().toISOString()});
    if(old){const oldArr=old.type==="movie"?next.movies:next.series;const oi=oldArr.findIndex(i=>String(i.id)===id);if(oi>=0)oldArr.splice(oi,1);}
    target.push(item);catalog=next;
    try{await persist("catalog");selectedId=id;byId("vodId").disabled=true;byId("vodItemType").disabled=true;byId("vodDeleteItem").hidden=false;byId("vodEpisodesPanel").hidden=!isSeries(item);render();status("تم حفظ بيانات المحتوى في GitHub.");}
    catch(error){await load();status("تعذر الحفظ؛ لم يُعتمد التغيير: "+(error.message||String(error)),true);}
  }
  async function deleteItem(id) {
    const item=getItem(id);if(!item)return;
    const refs=itemSources(id);
    if(refs.length)return status("لا يمكن حذف المحتوى قبل حذف مصادره ("+refs.length+"). احذف المصادر من جدولها أولًا.",true);
    if(!confirm("حذف «"+item.title+"» من الكتالوج؟"))return;
    const next=JSON.parse(JSON.stringify(catalog)),arr=item.type==="movie"?next.movies:next.series;next[item.type==="movie"?"movies":"series"]=arr.filter(x=>String(x.id)!==String(id));catalog=next;
    try{await persist("catalog");if(String(selectedId)===String(id))closeEditor();render();status("تم حذف المحتوى من الكتالوج.");}
    catch(error){await load();status("فشل الحذف: "+(error.message||String(error)),true);}
  }
  function episodes(item) {
    return (item.seasons||[]).flatMap(season=>(season.episodes||[]).map(ep=>({season:Number(season.season_number||season.number||1),episode:Number(ep.episode_number||ep.number||1),data:ep})));
  }
  function resetEpisodeForm(){editingEpisode=null;["vodEpisodeTitle","vodEpisodeDate","vodEpisodeRuntime","vodEpisodeOverview"].forEach(id=>byId(id).value="");byId("vodSeasonNo").value="1";byId("vodEpisodeNo").value="1";byId("vodCancelEpisode").hidden=true;byId("vodSaveEpisode").textContent="إضافة / تحديث الحلقة";}
  function editEpisode(seasonNo,episodeNo) {
    const item=getItem(selectedId),ep=episodes(item).find(x=>x.season===Number(seasonNo)&&x.episode===Number(episodeNo));if(!ep)return;
    editingEpisode={season:ep.season,episode:ep.episode};byId("vodSeasonNo").value=ep.season;byId("vodEpisodeNo").value=ep.episode;byId("vodEpisodeTitle").value=ep.data.title||"";byId("vodEpisodeDate").value=ep.data.air_date||ep.data.release_date||"";byId("vodEpisodeRuntime").value=ep.data.runtime||"";byId("vodEpisodeOverview").value=ep.data.overview||"";byId("vodCancelEpisode").hidden=false;byId("vodSaveEpisode").textContent="حفظ تعديل الحلقة";
  }
  async function saveEpisode() {
    const item=getItem(selectedId);if(!isSeries(item))return;
    const seasonNo=Number(byId("vodSeasonNo").value),episodeNo=Number(byId("vodEpisodeNo").value),title=byId("vodEpisodeTitle").value.trim();
    if(!Number.isInteger(seasonNo)||seasonNo<1||!Number.isInteger(episodeNo)||episodeNo<1||!title)return status("رقم الموسم والحلقة والعنوان مطلوبة.",true);
    const next=JSON.parse(JSON.stringify(catalog)),series=next.series.find(x=>String(x.id)===String(selectedId));series.seasons=Array.isArray(series.seasons)?series.seasons:[];
    let season=series.seasons.find(x=>Number(x.season_number||x.number)===seasonNo);if(!season){season={season_number:seasonNo,episodes:[]};series.seasons.push(season);}
    season.episodes=Array.isArray(season.episodes)?season.episodes:[];
    const idx=season.episodes.findIndex(x=>Number(x.episode_number||x.number)===episodeNo);
    const ep=Object.assign({},idx>=0?season.episodes[idx]:{},{id:"ep-"+series.id+"-s"+seasonNo+"e"+episodeNo,episode_number:episodeNo,title,overview:byId("vodEpisodeOverview").value.trim(),air_date:byId("vodEpisodeDate").value||null,runtime:byId("vodEpisodeRuntime").value?Number(byId("vodEpisodeRuntime").value):null});
    if(idx>=0)season.episodes[idx]=ep;else season.episodes.push(ep);
    season.episodes.sort((a,b)=>Number(a.episode_number||a.number)-Number(b.episode_number||b.number));series.seasons.sort((a,b)=>Number(a.season_number||a.number)-Number(b.season_number||b.number));catalog=next;
    try{await persist("catalog");resetEpisodeForm();renderEpisodesAndSources();render();status("تم حفظ الموسم والحلقة.");}
    catch(error){await load();status("تعذر حفظ الحلقة: "+(error.message||String(error)),true);}
  }
  async function deleteEpisode(seasonNo,episodeNo) {
    const linked=sources.items.filter(s=>String(s.catalog_id)===String(selectedId)&&s.content_type==="episode"&&Number(s.season_number)===Number(seasonNo)&&Number(s.episode_number)===Number(episodeNo));
    if(linked.length)return status("احذف مصادر الحلقة أولًا قبل حذفها.",true);
    if(!confirm("حذف الحلقة "+episodeNo+" من الموسم "+seasonNo+"؟"))return;
    const next=JSON.parse(JSON.stringify(catalog)),series=next.series.find(x=>String(x.id)===String(selectedId)),season=(series.seasons||[]).find(x=>Number(x.season_number||x.number)===Number(seasonNo));
    if(season)season.episodes=(season.episodes||[]).filter(x=>Number(x.episode_number||x.number)!==Number(episodeNo));
    catalog=next;try{await persist("catalog");renderEpisodesAndSources();render();status("تم حذف الحلقة.");}catch(error){await load();status("فشل حذف الحلقة: "+(error.message||String(error)),true);}
  }
  function renderEpisodesAndSources() {
    const item=getItem(selectedId);if(!item)return;
    if(isSeries(item)){
      byId("vodEpisodeRows").innerHTML=episodes(item).map(x=>'<tr><td>'+x.season+'</td><td>'+x.episode+'</td><td>'+esc(x.data.title||"")+'</td><td><button class="vod-small" data-vod-episode-edit="'+x.season+':'+x.episode+'">تعديل</button><button class="vod-small vod-danger" data-vod-episode-delete="'+x.season+':'+x.episode+'">حذف</button></td></tr>').join("")||'<tr><td colspan="4">لا توجد حلقات مسجلة.</td></tr>';
    }
    const rows=itemSources(selectedId);
    byId("vodSourceRows").innerHTML=rows.map(s=>'<tr><td>'+esc(s.content_type==="episode"?"م"+s.season_number+" ح"+s.episode_number:"المحتوى")+'</td><td>'+esc(s.provider)+'</td><td>'+ (s.source_type==="direct_stream"?"بث":"رابط مزود")+'</td><td>'+esc(s.rights_status||"unverified")+'</td><td>'+ (s.enabled===true?"مفعّل":"غير مفعّل")+'</td><td><button class="vod-small" data-vod-source-edit="'+esc(s.id)+'">تعديل</button><button class="vod-small vod-danger" data-vod-source-delete="'+esc(s.id)+'">حذف</button></td></tr>').join("")||'<tr><td colspan="6">لا توجد مصادر لهذا المحتوى.</td></tr>';
  }
  function resetSourceForm(){editingSource=null;byId("vodSourceTarget").value="movie";byId("vodSourceSeason").value="1";byId("vodSourceEpisode").value="1";byId("vodSourceSeason").disabled=true;byId("vodSourceEpisode").disabled=true;["vodSourceProvider","vodSourceUrl","vodSourceQuality","vodSourceLanguage","vodSourceRegion","vodSourceNotes"].forEach(id=>byId(id).value="");byId("vodSourceType").value="direct_stream";byId("vodSourceRights").value="unverified";byId("vodSourceEnabled").checked=false;byId("vodCancelSource").hidden=true;byId("vodSaveSource").textContent="حفظ المصدر";}
  function editSource(id) {
    const s=sources.items.find(x=>x.id===id);if(!s)return;editingSource=id;byId("vodSourceTarget").value=s.content_type||"movie";byId("vodSourceSeason").disabled=s.content_type!=="episode";byId("vodSourceEpisode").disabled=s.content_type!=="episode";byId("vodSourceSeason").value=s.season_number||1;byId("vodSourceEpisode").value=s.episode_number||1;byId("vodSourceProvider").value=s.provider||"";byId("vodSourceUrl").value=s.url||"";byId("vodSourceType").value=s.source_type||"direct_stream";byId("vodSourceQuality").value=s.quality||"";byId("vodSourceLanguage").value=s.language||"";byId("vodSourceRegion").value=s.region||"";byId("vodSourceRights").value=s.rights_status||"unverified";byId("vodSourceEnabled").checked=s.enabled===true;byId("vodSourceNotes").value=s.notes||"";byId("vodCancelSource").hidden=false;byId("vodSaveSource").textContent="حفظ تعديل المصدر";
  }
  async function saveSource() {
    const provider=byId("vodSourceProvider").value.trim(),url=byId("vodSourceUrl").value.trim(),target=byId("vodSourceTarget").value,rights=byId("vodSourceRights").value;
    if(!selectedId||!provider||!url)return status("احفظ المحتوى أولًا، ثم أدخل اسم المزود والرابط.",true);
    try{const u=new URL(url);if(!["https:","http:"].includes(u.protocol))throw 0;}catch{return status("رابط المصدر يجب أن يكون HTTP أو HTTPS.",true);}
    const selectedItem=getItem(selectedId);
    if(target==="episode"&&!isSeries(selectedItem))return status("مصادر الحلقات لا تُضاف إلا إلى مسلسل.",true);
    if(target==="episode"){
      const seasonNo=Number(byId("vodSourceSeason").value),episodeNo=Number(byId("vodSourceEpisode").value);
      if(!episodes(selectedItem).some(x=>x.season===seasonNo&&x.episode===episodeNo))return status("أضف الموسم والحلقة إلى بيانات المسلسل أولًا.",true);
    }
    const enabled=byId("vodSourceEnabled").checked&&(rights==="official"||rights==="licensed");
    if(byId("vodSourceEnabled").checked&&!enabled)status("المصدر غير مفعّل لأن حالة الحقوق ليست رسمية أو مرخصة.",true);
    const source=Object.assign({},editingSource?sources.items.find(x=>x.id===editingSource):{},{
      id:editingSource||("vodsrc-"+Date.now()+"-"+Math.random().toString(36).slice(2,7)),catalog_id:selectedId,content_type:target,
      season_number:target==="episode"?Number(byId("vodSourceSeason").value):null,episode_number:target==="episode"?Number(byId("vodSourceEpisode").value):null,
      provider,source_type:byId("vodSourceType").value,url,quality:byId("vodSourceQuality").value.trim()||null,
      language:byId("vodSourceLanguage").value.trim()||null,region:byId("vodSourceRegion").value.trim()||null,rights_status:rights,enabled,
      notes:byId("vodSourceNotes").value.trim()||null,updated_at:new Date().toISOString()
    });
    if(target==="episode"&&(!Number.isInteger(source.season_number)||source.season_number<1||!Number.isInteger(source.episode_number)||source.episode_number<1))return status("رقم الموسم والحلقة يجب أن يكونا أكبر من صفر.",true);
    const next=JSON.parse(JSON.stringify(sources));if(editingSource){const idx=next.items.findIndex(x=>x.id===editingSource);if(idx>=0)next.items[idx]=source;}else next.items.push(source);sources=next;
    try{await persist("sources");resetSourceForm();renderEpisodesAndSources();render();status("تم حفظ المصدر في GitHub.");}
    catch(error){await load();status("تعذر حفظ المصدر: "+(error.message||String(error)),true);}
  }
  async function deleteSource(id) {
    const s=sources.items.find(x=>x.id===id);if(!s||!confirm("حذف مصدر "+s.provider+"؟"))return;
    const next=JSON.parse(JSON.stringify(sources));next.items=next.items.filter(x=>x.id!==id);sources=next;
    try{await persist("sources");if(editingSource===id)resetSourceForm();renderEpisodesAndSources();render();status("تم حذف المصدر.");}
    catch(error){await load();status("فشل حذف المصدر: "+(error.message||String(error)),true);}
  }
  function bind() {
    if(!byId("vodAdminRoot")||byId("vodAdminRoot").dataset.bound)return;
    byId("vodAdminRoot").dataset.bound="1";
    byId("vodAdd").addEventListener("click",openNew);byId("vodReload").addEventListener("click",load);byId("vodCancel").addEventListener("click",closeEditor);
    byId("vodSearch").addEventListener("input",render);byId("vodTypeFilter").addEventListener("change",render);
    byId("vodSaveItem").addEventListener("click",saveItem);byId("vodDeleteItem").addEventListener("click",()=>deleteItem(selectedId));
    byId("vodSaveEpisode").addEventListener("click",saveEpisode);byId("vodCancelEpisode").addEventListener("click",resetEpisodeForm);
    byId("vodSaveSource").addEventListener("click",saveSource);byId("vodCancelSource").addEventListener("click",resetSourceForm);
    byId("vodSourceTarget").addEventListener("change",()=>{const ep=byId("vodSourceTarget").value==="episode";byId("vodSourceSeason").disabled=!ep;byId("vodSourceEpisode").disabled=!ep;});
    byId("vodRows").addEventListener("click",event=>{const edit=event.target.closest("[data-vod-edit]"),del=event.target.closest("[data-vod-delete]");if(edit)openEdit(edit.dataset.vodEdit);if(del)deleteItem(del.dataset.vodDelete);});
    byId("vodEpisodeRows").addEventListener("click",event=>{const edit=event.target.closest("[data-vod-episode-edit]"),del=event.target.closest("[data-vod-episode-delete]");if(edit){const p=edit.dataset.vodEpisodeEdit.split(":");editEpisode(p[0],p[1]);}if(del){const p=del.dataset.vodEpisodeDelete.split(":");deleteEpisode(p[0],p[1]);}});
    byId("vodSourceRows").addEventListener("click",event=>{const edit=event.target.closest("[data-vod-source-edit]"),del=event.target.closest("[data-vod-source-delete]");if(edit)editSource(edit.dataset.vodSourceEdit);if(del)deleteSource(del.dataset.vodSourceDelete);});
    load();
  }
  const originalMarkup=window.sectionMarkup;
  window.sectionMarkup=function(key){return key==="vod"?vodMarkup():originalMarkup(key);};
  const originalNavigate=window.navigate;
  window.navigate=function(key){originalNavigate(key);if(key==="vod")bind();};
})();
