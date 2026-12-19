/* IPTV account administration — uses the existing admin session and Worker API. */
sections.iptv={title:"IPTV",description:"إدارة حسابات IPTV وخوادم الاشتراك.",icon:"▤"};

let iptvAccounts=[];
let iptvSelectedId=null;
let iptvLoadPromise=null;

function iptvEscape(value){
 return String(value??"").replace(/[&<>"']/g,char=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[char]));
}
function iptvStatus(message,isError=false){
 const node=document.getElementById("iptvStatus");
 if(node){node.textContent=message;node.classList.toggle("is-error",isError);}
}
async function iptvRequest(path,options={}){
 const response=await fetch(WORKER+path,{
  ...options,
  headers:{
   Accept:"application/json",
   ...(options.body?{"Content-Type":"application/json"}:{}),
   Authorization:"Bearer "+sessionToken,
   ...(options.headers||{})
  }
 });
 const result=await response.json().catch(()=>({}));
 if(!response.ok)throw Error(result.error||result.message||("HTTP "+response.status));
 return result;
}
function iptvMarkup(){
 return `
 <section class="panel iptv-panel">
  <div class="iptv-toolbar">
   <div><h2>حسابات IPTV</h2><p>إدارة بيانات الاتصال. كلمات المرور لا تظهر في القائمة وتُخزّن مشفّرة في قاعدة البيانات.</p></div>
   <div class="iptv-actions"><button class="iptv-secondary" id="iptvRefresh" type="button">تحديث</button><button class="iptv-primary" id="iptvAdd" type="button">إضافة حساب</button></div>
  </div>
  <div class="iptv-stats">
   <div><strong id="iptvTotal">—</strong><span>إجمالي الحسابات</span></div>
   <div><strong id="iptvEnabled">—</strong><span>حسابات نشطة</span></div>
   <div><strong id="iptvDisabled">—</strong><span>حسابات معطّلة</span></div>
  </div>
  <div class="iptv-table-wrap"><table class="iptv-table">
   <thead><tr><th>اسم الحساب</th><th>السيرفر</th><th>اسم المستخدم</th><th>الحالة</th><th>الإجراءات</th></tr></thead>
   <tbody id="iptvRows"><tr><td colspan="5">جارٍ تحميل الحسابات...</td></tr></tbody>
  </table></div>
  <p class="iptv-status" id="iptvStatus" role="status" aria-live="polite">يتم تحميل الحسابات...</p>
 </section>
 <section class="panel iptv-editor" id="iptvEditor" hidden>
  <h2 id="iptvEditorTitle">إضافة حساب IPTV</h2>
  <form id="iptvForm">
   <div class="iptv-form-grid">
    <label>اسم الحساب<input id="iptvName" maxlength="100" required></label>
    <label>رابط السيرفر<input id="iptvServer" type="url" maxlength="2048" placeholder="https://example.com:8080" required></label>
    <label>اسم المستخدم<input id="iptvUsername" maxlength="256" autocomplete="off" required></label>
    <label>كلمة المرور<input id="iptvPassword" type="password" maxlength="1024" autocomplete="new-password"><small id="iptvPasswordHint">مطلوبة عند إضافة حساب جديد.</small></label>
    <label class="iptv-enabled iptv-wide"><input id="iptvIsEnabled" type="checkbox" checked> الحساب نشط</label>
   </div>
   <div class="iptv-editor-actions"><button class="iptv-primary" id="iptvSave" type="submit">حفظ الحساب</button><button class="iptv-secondary" id="iptvCancel" type="button">إلغاء</button></div>
  </form>
 </section>`;
}
function iptvRender(){
 const rows=document.getElementById("iptvRows");
 if(!rows)return;
 const enabled=iptvAccounts.filter(item=>Number(item.enabled)===1).length;
 const disabled=iptvAccounts.length-enabled;
 document.getElementById("iptvTotal").textContent=iptvAccounts.length.toLocaleString("en-US");
 document.getElementById("iptvEnabled").textContent=enabled.toLocaleString("en-US");
 document.getElementById("iptvDisabled").textContent=disabled.toLocaleString("en-US");
 if(!iptvAccounts.length){
  rows.innerHTML='<tr><td colspan="5">لا توجد حسابات IPTV حتى الآن.</td></tr>';
  return;
 }
 rows.innerHTML=iptvAccounts.map(item=>`
  <tr>
   <td><strong>${iptvEscape(item.name)}</strong><small>ID: ${iptvEscape(item.id)}</small></td>
   <td><small>${iptvEscape(item.server_url)}</small></td>
   <td>${iptvEscape(item.username)}</td>
   <td><span class="iptv-state ${Number(item.enabled)===1?"on":"off"}">${Number(item.enabled)===1?"نشط":"معطّل"}</span></td>
   <td><div class="iptv-row-actions">
    <button class="iptv-secondary" type="button" data-iptv-edit="${iptvEscape(item.id)}">تعديل</button>
    <button class="iptv-secondary" type="button" data-iptv-toggle="${iptvEscape(item.id)}">${Number(item.enabled)===1?"تعطيل":"تفعيل"}</button>
    <button class="iptv-danger" type="button" data-iptv-delete="${iptvEscape(item.id)}">حذف</button>
   </div></td>
  </tr>`).join("");
}
async function iptvLoad(){
 iptvStatus("جارٍ تحميل الحسابات...");
 try{
  const result=await iptvRequest("/iptv/accounts");
  iptvAccounts=Array.isArray(result.accounts)?result.accounts:[];
  iptvRender();
  iptvStatus("تم تحميل "+iptvAccounts.length+" حساب.");
 }catch(error){
  iptvStatus("تعذر تحميل الحسابات: "+(error.message||String(error)),true);
  const rows=document.getElementById("iptvRows");
  if(rows)rows.innerHTML='<tr><td colspan="5">تعذر تحميل البيانات.</td></tr>';
 }
}
function iptvOpenEditor(item=null){
 iptvSelectedId=item?item.id:null;
 document.getElementById("iptvEditorTitle").textContent=item?"تعديل حساب IPTV":"إضافة حساب IPTV";
 document.getElementById("iptvName").value=item?.name||"";
 document.getElementById("iptvServer").value=item?.server_url||"";
 document.getElementById("iptvUsername").value=item?.username||"";
 document.getElementById("iptvPassword").value="";
 document.getElementById("iptvPassword").required=!item;
 document.getElementById("iptvPasswordHint").textContent=item?"اتركها فارغة للاحتفاظ بكلمة المرور الحالية.":"مطلوبة عند إضافة حساب جديد.";
 document.getElementById("iptvIsEnabled").checked=item?Number(item.enabled)===1:true;
 document.getElementById("iptvEditor").hidden=false;
 document.getElementById("iptvEditor").scrollIntoView({behavior:"smooth",block:"start"});
 document.getElementById("iptvName").focus();
}
function iptvCloseEditor(){
 iptvSelectedId=null;
 const editor=document.getElementById("iptvEditor");
 if(editor)editor.hidden=true;
}
async function iptvSave(event){
 event.preventDefault();
 const isEdit=!!iptvSelectedId;
 const name=document.getElementById("iptvName").value.trim();
 const server_url=document.getElementById("iptvServer").value.trim();
 const username=document.getElementById("iptvUsername").value.trim();
 const password=document.getElementById("iptvPassword").value;
 const enabled=document.getElementById("iptvIsEnabled").checked;
 if(!name||!server_url||!username||(!iptvSelectedId&&!password)){iptvStatus("أكمل الحقول المطلوبة.",true);return;}
 const body={name,server_url,username,enabled};
 if(password)body.password=password;
 const save=document.getElementById("iptvSave");
 save.disabled=true;
 try{
  if(iptvSelectedId){
   await iptvRequest("/iptv/accounts/"+encodeURIComponent(iptvSelectedId),{method:"PUT",body:JSON.stringify(body)});
  }else{
   await iptvRequest("/iptv/accounts",{method:"POST",body:JSON.stringify(body)});
  }
  iptvCloseEditor();
  await iptvLoad();
  iptvStatus(isEdit?"تم تحديث الحساب.":"تمت إضافة الحساب بنجاح.");
 }catch(error){
  iptvStatus("فشل حفظ الحساب: "+(error.message||String(error)),true);
 }finally{save.disabled=false;}
}
async function iptvToggle(id){
 const item=iptvAccounts.find(row=>row.id===id);if(!item)return;
 try{
  await iptvRequest("/iptv/accounts/"+encodeURIComponent(id),{method:"PUT",body:JSON.stringify({enabled:Number(item.enabled)!==1})});
  await iptvLoad();
  iptvStatus("تم تحديث حالة الحساب.");
 }catch(error){iptvStatus("فشل تحديث الحالة: "+(error.message||String(error)),true);}
}
async function iptvDelete(id){
 const item=iptvAccounts.find(row=>row.id===id);if(!item||!confirm("حذف حساب IPTV «"+item.name+"»؟"))return;
 try{
  await iptvRequest("/iptv/accounts/"+encodeURIComponent(id)+"/delete",{method:"POST",body:"{}"});
  await iptvLoad();
  iptvStatus("تم حذف الحساب.");
 }catch(error){iptvStatus("فشل حذف الحساب: "+(error.message||String(error)),true);}
}
function iptvBind(){
 document.getElementById("iptvRefresh")?.addEventListener("click",iptvLoad);
 document.getElementById("iptvAdd")?.addEventListener("click",()=>iptvOpenEditor());
 document.getElementById("iptvCancel")?.addEventListener("click",iptvCloseEditor);
 document.getElementById("iptvForm")?.addEventListener("submit",iptvSave);
 document.getElementById("iptvRows")?.addEventListener("click",event=>{
  const edit=event.target.closest("[data-iptv-edit]");
  const toggle=event.target.closest("[data-iptv-toggle]");
  const remove=event.target.closest("[data-iptv-delete]");
  if(edit)iptvOpenEditor(iptvAccounts.find(item=>item.id===edit.dataset.iptvEdit));
  else if(toggle)iptvToggle(toggle.dataset.iptvToggle);
  else if(remove)iptvDelete(remove.dataset.iptvDelete);
 });
}
const iptvOriginalDashboardMarkup=dashboardMarkup;
dashboardMarkup=function(){
 return iptvOriginalDashboardMarkup().replace(
  '<article class="overview-card"><div class="card-icon">♙</div>',
  '<article class="overview-card overview-card-link" data-open-section="iptv" role="button" tabindex="0" aria-label="فتح إدارة IPTV"><div class="card-icon">▤</div><strong>حسابات IPTV</strong><small>إضافة حسابات الاشتراك وتعديلها وإدارة حالتها.</small><div class="iptv-dashboard-summary" id="iptvDashboardSummary">جارٍ تحميل حسابات IPTV...</div></article><article class="overview-card"><div class="card-icon">♙</div>'
 );
};
const iptvOriginalSectionMarkup=sectionMarkup;
sectionMarkup=function(key){
 if(key==="iptv")return iptvMarkup();
 return iptvOriginalSectionMarkup(key);
};
const iptvOriginalNavigate=navigate;
navigate=function(key){
 iptvOriginalNavigate(key);
 if(key==="iptv"){iptvBind();iptvLoad();}
 if(key==="dashboard")iptvLoadDashboardSummary();
};
async function iptvLoadDashboardSummary(){
 const node=document.getElementById("iptvDashboardSummary");if(!node)return;
 node.textContent="جارٍ تحميل حسابات IPTV...";
 try{
  const result=await iptvRequest("/iptv/accounts");
  const list=Array.isArray(result.accounts)?result.accounts:[];
  const active=list.filter(item=>Number(item.enabled)===1).length;
  node.textContent="الإجمالي: "+list.length+" • نشطة: "+active+" • معطّلة: "+(list.length-active);
 }catch(error){node.textContent="تعذر تحميل بيانات IPTV: "+(error.message||String(error));}
}
